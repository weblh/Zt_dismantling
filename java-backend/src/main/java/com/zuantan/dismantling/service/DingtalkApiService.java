package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.util.DingtalkApprovalDetailNormalizer;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import com.alibaba.fastjson.JSONArray;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

@Service
public class DingtalkApiService {

    private static final Logger log = LoggerFactory.getLogger(DingtalkApiService.class);
    private static final MediaType JSON_TYPE = MediaType.parse("application/json; charset=utf-8");
    private static final String ACCESS_TOKEN_URL = "https://api.dingtalk.com/v1.0/oauth2/accessToken";
    private static final String PROCESS_INSTANCE_URL = "https://api.dingtalk.com/v1.0/workflow/processInstances";
    private static final String ATTACHMENT_DOWNLOAD_URL = "https://api.dingtalk.com/v1.0/workflow/processInstances/spaces/files/urls/download";
    private static final String LEGACY_PROCESS_INSTANCE_URL = "https://oapi.dingtalk.com/topapi/processinstance/get";
    private static final String LEGACY_CREATE_PROCESS_URL = "https://oapi.dingtalk.com/topapi/processinstance/create";
    private static final String LEGACY_ASYNC_SEND_URL = "https://oapi.dingtalk.com/topapi/message/corpconversation/asyncsend_v2";
    private static final String LEGACY_GET_SEND_PROGRESS_URL =
            "https://oapi.dingtalk.com/topapi/message/corpconversation/getsendprogress";
    private static final String LEGACY_GET_SEND_RESULT_URL =
            "https://oapi.dingtalk.com/topapi/message/corpconversation/getsendresult";

    /** 等待异步投递完成的最长毫秒数 */
    private static final long SEND_RESULT_WAIT_MS = 15_000L;
    private static final long SEND_RESULT_POLL_INTERVAL_MS = 500L;

    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build();

    @Value("${dingtalk.stream.client-id:}")
    private String defaultClientId;

    @Value("${dingtalk.stream.client-secret:}")
    private String defaultClientSecret;

    /** 工作通知 AgentId（企业内部应用） */
    @Value("${dingtalk.agent-id:}")
    private String agentId;

    @Value("${dingtalk.corp-id:}")
    private String corpId;

    private volatile String runtimeClientId;
    private volatile String runtimeClientSecret;
    private volatile String cachedAccessToken;
    private volatile long tokenExpireAtMs;

    public void updateCredentials(String clientId, String clientSecret) {
        this.runtimeClientId = clientId;
        this.runtimeClientSecret = clientSecret;
        this.cachedAccessToken = null;
        this.tokenExpireAtMs = 0;
    }

    public JSONObject getProcessInstanceDetail(String processInstanceId) throws IOException {
        JSONObject detail = fetchProcessInstanceDetail(processInstanceId);
        if (!DingtalkApprovalDetailNormalizer.hasFormComponents(detail)) {
            log.warn("审批详情未返回表单字段, 尝试 legacy API: processInstanceId={}", processInstanceId);
            JSONObject legacyDetail = fetchLegacyProcessInstanceDetail(processInstanceId);
            if (DingtalkApprovalDetailNormalizer.hasFormComponents(legacyDetail)) {
                return legacyDetail;
            }
            if (detail == null) {
                return legacyDetail;
            }
        }
        return detail;
    }

    public String getApprovalAttachmentDownloadUrl(String processInstanceId, String fileId) throws IOException {
        if (!StringUtils.hasText(processInstanceId) || !StringUtils.hasText(fileId)) {
            throw new IOException("processInstanceId 或 fileId 为空");
        }

        String accessToken = getAccessToken();
        JSONObject requestBody = new JSONObject();
        requestBody.put("processInstanceId", processInstanceId);
        requestBody.put("fileId", fileId);
        requestBody.put("withCommentAttatchment", false);

        Request request = new Request.Builder()
                .url(ATTACHMENT_DOWNLOAD_URL)
                .post(RequestBody.create(requestBody.toJSONString(), JSON_TYPE))
                .addHeader("x-acs-dingtalk-access-token", accessToken)
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String body = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("获取审批附件下载地址失败, http=" + response.code() + ", body=" + body);
            }

            JSONObject json = JSON.parseObject(body);
            if (json == null) {
                throw new IOException("获取审批附件下载地址失败: 响应为空");
            }

            JSONObject result = json.getJSONObject("result");
            if (result == null) {
                result = json;
            }

            String downloadUri = result.getString("downloadUri");
            if (!StringUtils.hasText(downloadUri)) {
                throw new IOException("获取审批附件下载地址失败: downloadUri 为空, body=" + body);
            }
            return downloadUri;
        }
    }

    public byte[] downloadFile(String downloadUrl) throws IOException {
        Request request = new Request.Builder()
                .url(downloadUrl)
                .get()
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            if (!response.isSuccessful() || response.body() == null) {
                throw new IOException("下载附件失败, http=" + response.code());
            }
            return response.body().bytes();
        }
    }

    /**
     * 发起钉钉 OA 审批实例（新版 API，失败时回退 legacy create）。
     *
     * @param formComponentValues 表单控件列表，元素含 name/value
     * @return processInstanceId
     */
    public String createProcessInstance(String processCode,
                                        String originatorUserId,
                                        Long deptId,
                                        List<JSONObject> formComponentValues) throws IOException {
        if (!StringUtils.hasText(processCode) || !StringUtils.hasText(originatorUserId)) {
            throw new IOException("processCode / originatorUserId 不能为空");
        }
        try {
            return createProcessInstanceNewApi(processCode, originatorUserId, deptId, formComponentValues);
        } catch (IOException e) {
            log.warn("新版发起审批失败，尝试 legacy API: {}", e.getMessage());
            return createProcessInstanceLegacy(processCode, originatorUserId, deptId, formComponentValues);
        }
    }

    /**
     * 向指定钉钉用户发送工作通知（markdown）。
     *
     * @return 钉钉 task_id（仅表示任务已受理，不代表已投递）
     */
    public Long sendWorkNotification(List<String> dingtalkUserIds, String title, String markdownText)
            throws IOException {
        return sendWorkNotificationMsg(dingtalkUserIds, buildMarkdownMsg(title, markdownText));
    }

    /**
     * 整体跳转 ActionCard：PC 端点按钮在钉钉侧边栏打开页面（pc_slide）。
     */
    public Long sendWorkNotificationActionCard(List<String> dingtalkUserIds,
                                               String title,
                                               String markdownText,
                                               String singleTitle,
                                               String pageHttpsUrl)
            throws IOException {
        return sendWorkNotificationMsg(
                dingtalkUserIds,
                buildActionCardMsg(title, markdownText, singleTitle, pageHttpsUrl));
    }

    /**
     * 发送工作通知并轮询 getsendprogress / getsendresult，确认实际投递结果。
     * 已读/未读均视为投递成功；无效、受限、发送失败视为未投递。
     */
    public WorkNotifyDeliveryResult sendWorkNotificationVerified(List<String> dingtalkUserIds,
                                                                  String title,
                                                                  String markdownText)
            throws IOException {
        return sendWorkNotificationVerified(dingtalkUserIds, buildMarkdownMsg(title, markdownText));
    }

    /**
     * ActionCard 工作通知 + 投递确认；按钮链接在钉钉内打开。
     */
    public WorkNotifyDeliveryResult sendWorkNotificationActionCardVerified(List<String> dingtalkUserIds,
                                                                            String title,
                                                                            String markdownText,
                                                                            String singleTitle,
                                                                            String pageHttpsUrl)
            throws IOException {
        return sendWorkNotificationVerified(
                dingtalkUserIds,
                buildActionCardMsg(title, markdownText, singleTitle, pageHttpsUrl));
    }

    public WorkNotifyDeliveryResult sendWorkNotificationVerified(List<String> dingtalkUserIds,
                                                                  JSONObject msg)
            throws IOException {
        List<String> requested = normalizeUserIds(dingtalkUserIds);
        Long taskId = sendWorkNotificationMsg(requested, msg);
        waitUntilSendComplete(taskId);
        JSONObject sendResult = fetchSendResult(taskId);
        return WorkNotifyDeliveryResult.fromSendResult(taskId, requested, sendResult);
    }

    /**
     * 构造钉钉内打开链接：PC 侧边栏（pc_slide=true），移动端客户端内打开。
     */
    public String buildInAppOpenUrl(String pageHttpsUrl) throws IOException {
        if (!StringUtils.hasText(pageHttpsUrl)) {
            throw new IOException("页面地址为空");
        }
        String encodedPage = URLEncoder.encode(pageHttpsUrl.trim(), StandardCharsets.UTF_8.name());
        // 有 corpId + agentId 时用微应用打开（免登更稳）；否则侧边栏打开普通 H5
        if (StringUtils.hasText(corpId) && StringUtils.hasText(agentId)) {
            return "dingtalk://dingtalkclient/action/openapp"
                    + "?corpid=" + URLEncoder.encode(corpId.trim(), StandardCharsets.UTF_8.name())
                    + "&container_type=work_platform"
                    + "&app_id=0_" + agentId.trim()
                    + "&redirect_type=jump"
                    + "&redirect_url=" + encodedPage;
        }
        return "dingtalk://dingtalkclient/page/link?url=" + encodedPage + "&pc_slide=true";
    }

    public String getConfiguredAgentId() {
        return agentId;
    }

    private JSONObject buildMarkdownMsg(String title, String markdownText) {
        JSONObject markdown = new JSONObject();
        markdown.put("title", StringUtils.hasText(title) ? title : "系统通知");
        markdown.put("text", StringUtils.hasText(markdownText) ? markdownText : title);
        JSONObject msg = new JSONObject();
        msg.put("msgtype", "markdown");
        msg.put("markdown", markdown);
        return msg;
    }

    private JSONObject buildActionCardMsg(String title,
                                          String markdownText,
                                          String singleTitle,
                                          String pageHttpsUrl) throws IOException {
        String page = pageHttpsUrl == null ? "" : pageHttpsUrl.trim();
        if (!StringUtils.hasText(page)) {
            throw new IOException("ActionCard 页面地址为空");
        }
        // ActionCard 直接用 https（PC 默认侧栏）。勿套 dingtalk://，易解坏路径成 nginx 404。
        String buttonUrl = page;
        JSONObject card = new JSONObject();
        card.put("title", StringUtils.hasText(title) ? title : "系统通知");
        card.put("markdown", StringUtils.hasText(markdownText) ? markdownText : title);
        card.put("single_title", StringUtils.hasText(singleTitle) ? singleTitle : "查看详情");
        card.put("single_url", buttonUrl);
        JSONObject msg = new JSONObject();
        msg.put("msgtype", "action_card");
        msg.put("action_card", card);
        log.info("工作通知 ActionCard 跳转: single_url={}", buttonUrl);
        return msg;
    }

    private Long sendWorkNotificationMsg(List<String> dingtalkUserIds, JSONObject msg) throws IOException {
        if (dingtalkUserIds == null || dingtalkUserIds.isEmpty()) {
            throw new IOException("接收人 userid 列表为空");
        }
        if (!StringUtils.hasText(agentId)) {
            throw new IOException("未配置 dingtalk.agent-id（工作通知 AgentId）");
        }
        if (msg == null || !StringUtils.hasText(msg.getString("msgtype"))) {
            throw new IOException("工作通知消息体为空");
        }
        String accessToken = getAccessToken();
        String userIdList = String.join(",", dingtalkUserIds);

        JSONObject body = new JSONObject();
        body.put("agent_id", Long.parseLong(agentId.trim()));
        body.put("userid_list", userIdList);
        body.put("msg", msg);

        String url = LEGACY_ASYNC_SEND_URL + "?access_token="
                + URLEncoder.encode(accessToken, StandardCharsets.UTF_8.name());
        Request request = new Request.Builder()
                .url(url)
                .post(RequestBody.create(body.toJSONString(), JSON_TYPE))
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String respBody = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("发送工作通知失败, http=" + response.code() + ", body=" + respBody);
            }
            JSONObject json = JSON.parseObject(respBody);
            Integer errcode = json == null ? null : json.getInteger("errcode");
            if (errcode == null || errcode != 0) {
                throw new IOException("发送工作通知失败: " + respBody);
            }
            Long taskId = json.getLong("task_id");
            log.info("钉钉工作通知已受理: users={}, taskId={}, msgtype={}",
                    userIdList, taskId, msg.getString("msgtype"));
            return taskId;
        }
    }

    /** 工作通知投递确认结果 */
    public static final class WorkNotifyDeliveryResult {
        private final Long taskId;
        private final List<String> requestedUserIds;
        private final List<String> deliveredUserIds;
        private final List<String> invalidUserIds;
        private final List<String> forbiddenUserIds;
        private final List<String> failedUserIds;
        private final List<String> forbiddenDetails;
        private final String failureSummary;

        private WorkNotifyDeliveryResult(Long taskId,
                                         List<String> requestedUserIds,
                                         List<String> deliveredUserIds,
                                         List<String> invalidUserIds,
                                         List<String> forbiddenUserIds,
                                         List<String> failedUserIds,
                                         List<String> forbiddenDetails,
                                         String failureSummary) {
            this.taskId = taskId;
            this.requestedUserIds = requestedUserIds;
            this.deliveredUserIds = deliveredUserIds;
            this.invalidUserIds = invalidUserIds;
            this.forbiddenUserIds = forbiddenUserIds;
            this.failedUserIds = failedUserIds;
            this.forbiddenDetails = forbiddenDetails;
            this.failureSummary = failureSummary;
        }

        static WorkNotifyDeliveryResult fromSendResult(Long taskId,
                                                       List<String> requested,
                                                       JSONObject sendResult) {
            List<String> read = jsonStringList(sendResult, "read_user_id_list");
            List<String> unread = jsonStringList(sendResult, "unread_user_id_list");
            List<String> invalid = jsonStringList(sendResult, "invalid_user_id_list");
            List<String> forbidden = jsonStringList(sendResult, "forbidden_user_id_list");
            List<String> failed = jsonStringList(sendResult, "failed_user_id_list");
            List<String> forbiddenDetails = parseForbiddenDetails(sendResult.getJSONArray("forbidden_list"));

            Set<String> deliveredSet = new LinkedHashSet<>();
            deliveredSet.addAll(read);
            deliveredSet.addAll(unread);

            List<String> delivered = new ArrayList<>();
            List<String> invalidHit = new ArrayList<>();
            List<String> forbiddenHit = new ArrayList<>();
            List<String> failedHit = new ArrayList<>();
            List<String> unknown = new ArrayList<>();
            for (String uid : requested) {
                if (deliveredSet.contains(uid)) {
                    delivered.add(uid);
                } else if (containsIgnoreCase(invalid, uid)) {
                    invalidHit.add(uid);
                } else if (containsIgnoreCase(forbidden, uid)) {
                    forbiddenHit.add(uid);
                } else if (containsIgnoreCase(failed, uid)) {
                    failedHit.add(uid);
                } else {
                    unknown.add(uid);
                }
            }

            String summary = buildFailureSummary(taskId, invalidHit, forbiddenHit, failedHit, unknown, forbiddenDetails);
            log.info("钉钉工作通知投递结果: taskId={}, delivered={}, invalid={}, forbidden={}, failed={}, unknown={}",
                    taskId, delivered, invalidHit, forbiddenHit, failedHit, unknown);
            return new WorkNotifyDeliveryResult(
                    taskId,
                    Collections.unmodifiableList(requested),
                    Collections.unmodifiableList(delivered),
                    Collections.unmodifiableList(invalidHit),
                    Collections.unmodifiableList(forbiddenHit),
                    Collections.unmodifiableList(failedHit),
                    Collections.unmodifiableList(forbiddenDetails),
                    summary);
        }

        public Long getTaskId() {
            return taskId;
        }

        public List<String> getRequestedUserIds() {
            return requestedUserIds;
        }

        public List<String> getDeliveredUserIds() {
            return deliveredUserIds;
        }

        public List<String> getInvalidUserIds() {
            return invalidUserIds;
        }

        public List<String> getForbiddenUserIds() {
            return forbiddenUserIds;
        }

        public List<String> getFailedUserIds() {
            return failedUserIds;
        }

        public List<String> getForbiddenDetails() {
            return forbiddenDetails;
        }

        public String getFailureSummary() {
            return failureSummary;
        }

        public boolean allDelivered() {
            return deliveredUserIds.size() == requestedUserIds.size() && !requestedUserIds.isEmpty();
        }

        private static String buildFailureSummary(Long taskId,
                                                  List<String> invalid,
                                                  List<String> forbidden,
                                                  List<String> failed,
                                                  List<String> unknown,
                                                  List<String> forbiddenDetails) {
            List<String> parts = new ArrayList<>();
            if (!invalid.isEmpty()) {
                parts.add("无效userid: " + String.join(",", invalid));
            }
            if (!forbidden.isEmpty()) {
                parts.add("受限/流控userid: " + String.join(",", forbidden));
            }
            if (!failed.isEmpty()) {
                parts.add("发送失败userid: " + String.join(",", failed));
            }
            if (!unknown.isEmpty()) {
                parts.add("投递结果未包含userid: " + String.join(",", unknown));
            }
            if (!forbiddenDetails.isEmpty()) {
                parts.add("流控明细: " + String.join("; ", forbiddenDetails));
            }
            if (parts.isEmpty()) {
                return null;
            }
            // 原因在前，便于列表截断后仍能看懂
            return String.join("；", parts) + "（taskId=" + taskId + "）";
        }

        private static List<String> jsonStringList(JSONObject obj, String key) {
            if (obj == null) {
                return Collections.emptyList();
            }
            return toStringList(obj.getJSONArray(key));
        }

        private static List<String> toStringList(JSONArray arr) {
            if (arr == null || arr.isEmpty()) {
                return Collections.emptyList();
            }
            List<String> out = new ArrayList<>(arr.size());
            for (int i = 0; i < arr.size(); i++) {
                Object o = arr.get(i);
                if (o == null) {
                    continue;
                }
                String s = String.valueOf(o).trim();
                if (StringUtils.hasText(s)) {
                    out.add(s);
                }
            }
            return out;
        }

        private static List<String> parseForbiddenDetails(JSONArray arr) {
            if (arr == null || arr.isEmpty()) {
                return Collections.emptyList();
            }
            List<String> out = new ArrayList<>();
            for (int i = 0; i < arr.size(); i++) {
                JSONObject item = arr.getJSONObject(i);
                if (item == null) {
                    continue;
                }
                String userid = item.getString("userid");
                String code = item.getString("code");
                String reason = describeForbiddenCode(code);
                out.add((StringUtils.hasText(userid) ? userid : "?")
                        + "(" + (StringUtils.hasText(code) ? code : "?")
                        + (StringUtils.hasText(reason) ? ":" + reason : "") + ")");
            }
            return out;
        }

        private static String describeForbiddenCode(String code) {
            if (!StringUtils.hasText(code)) {
                return null;
            }
            if ("143105".equals(code)) {
                return "每日推送上限";
            }
            if ("143106".equals(code)) {
                return "重复消息内容";
            }
            return null;
        }

        private static boolean containsIgnoreCase(List<String> list, String uid) {
            if (list == null || uid == null) {
                return false;
            }
            for (String s : list) {
                if (uid.equalsIgnoreCase(s)) {
                    return true;
                }
            }
            return false;
        }
    }

    private void waitUntilSendComplete(Long taskId) throws IOException {
        if (taskId == null) {
            throw new IOException("task_id 为空，无法查询投递进度");
        }
        long deadline = System.currentTimeMillis() + SEND_RESULT_WAIT_MS;
        IOException lastError = null;
        while (System.currentTimeMillis() <= deadline) {
            try {
                JSONObject progress = fetchSendProgress(taskId);
                Integer status = progress == null ? null : progress.getInteger("status");
                Integer pct = progress == null ? null : progress.getInteger("progress_in_percent");
                if ((status != null && status == 2) || (pct != null && pct >= 100)) {
                    return;
                }
            } catch (IOException e) {
                lastError = e;
                log.debug("查询钉钉投递进度暂失败 taskId={}: {}", taskId, e.getMessage());
            }
            try {
                Thread.sleep(SEND_RESULT_POLL_INTERVAL_MS);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw new IOException("等待钉钉投递结果被中断, taskId=" + taskId, ie);
            }
        }
        if (lastError != null) {
            throw new IOException("等待钉钉投递完成超时且进度查询失败, taskId=" + taskId
                    + ": " + lastError.getMessage(), lastError);
        }
        throw new IOException("等待钉钉投递完成超时, taskId=" + taskId);
    }

    private JSONObject fetchSendProgress(Long taskId) throws IOException {
        JSONObject json = postAgentTaskApi(LEGACY_GET_SEND_PROGRESS_URL, taskId);
        JSONObject progress = json.getJSONObject("progress");
        if (progress == null) {
            progress = json.getJSONObject("send_progress");
        }
        if (progress == null) {
            throw new IOException("getsendprogress 未返回 progress: " + json.toJSONString());
        }
        return progress;
    }

    private JSONObject fetchSendResult(Long taskId) throws IOException {
        JSONObject json = postAgentTaskApi(LEGACY_GET_SEND_RESULT_URL, taskId);
        JSONObject sendResult = json.getJSONObject("send_result");
        if (sendResult == null) {
            throw new IOException("getsendresult 未返回 send_result: " + json.toJSONString());
        }
        return sendResult;
    }

    private JSONObject postAgentTaskApi(String baseUrl, Long taskId) throws IOException {
        if (!StringUtils.hasText(agentId)) {
            throw new IOException("未配置 dingtalk.agent-id（工作通知 AgentId）");
        }
        String accessToken = getAccessToken();
        JSONObject body = new JSONObject();
        body.put("agent_id", Long.parseLong(agentId.trim()));
        body.put("task_id", taskId);

        String url = baseUrl + "?access_token="
                + URLEncoder.encode(accessToken, StandardCharsets.UTF_8.name());
        Request request = new Request.Builder()
                .url(url)
                .post(RequestBody.create(body.toJSONString(), JSON_TYPE))
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String respBody = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException(baseUrl + " 失败, http=" + response.code() + ", body=" + respBody);
            }
            JSONObject json = JSON.parseObject(respBody);
            if (json == null) {
                throw new IOException(baseUrl + " 响应为空");
            }
            Integer errcode = json.getInteger("errcode");
            if (errcode == null || errcode != 0) {
                throw new IOException(baseUrl + " 失败: " + respBody);
            }
            return json;
        }
    }

    private static List<String> normalizeUserIds(List<String> dingtalkUserIds) throws IOException {
        if (dingtalkUserIds == null || dingtalkUserIds.isEmpty()) {
            throw new IOException("接收人 userid 列表为空");
        }
        LinkedHashSet<String> set = new LinkedHashSet<>();
        for (String id : dingtalkUserIds) {
            if (StringUtils.hasText(id)) {
                set.add(id.trim());
            }
        }
        if (set.isEmpty()) {
            throw new IOException("接收人 userid 列表为空");
        }
        return new ArrayList<>(set);
    }

    private String createProcessInstanceNewApi(String processCode,
                                               String originatorUserId,
                                               Long deptId,
                                               List<JSONObject> formComponentValues) throws IOException {
        String accessToken = getAccessToken();
        JSONObject body = new JSONObject();
        body.put("processCode", processCode);
        body.put("originatorUserId", originatorUserId);
        if (deptId != null) {
            body.put("deptId", deptId);
        }
        JSONArray values = new JSONArray();
        if (formComponentValues != null) {
            values.addAll(formComponentValues);
        }
        body.put("formComponentValues", values);

        Request request = new Request.Builder()
                .url(PROCESS_INSTANCE_URL)
                .post(RequestBody.create(body.toJSONString(), JSON_TYPE))
                .addHeader("x-acs-dingtalk-access-token", accessToken)
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String respBody = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("发起审批失败, http=" + response.code() + ", body=" + respBody);
            }
            JSONObject json = JSON.parseObject(respBody);
            if (json == null) {
                throw new IOException("发起审批失败: 响应为空");
            }
            String instanceId = json.getString("instanceId");
            if (!StringUtils.hasText(instanceId)) {
                JSONObject result = json.getJSONObject("result");
                if (result != null) {
                    instanceId = result.getString("instanceId");
                    if (!StringUtils.hasText(instanceId)) {
                        instanceId = result.getString("processInstanceId");
                    }
                }
            }
            if (!StringUtils.hasText(instanceId)) {
                instanceId = json.getString("processInstanceId");
            }
            if (!StringUtils.hasText(instanceId)) {
                throw new IOException("发起审批失败: 未返回 instanceId, body=" + respBody);
            }
            return instanceId;
        }
    }

    private String createProcessInstanceLegacy(String processCode,
                                               String originatorUserId,
                                               Long deptId,
                                               List<JSONObject> formComponentValues) throws IOException {
        String accessToken = getAccessToken();
        JSONObject body = new JSONObject();
        body.put("process_code", processCode);
        body.put("originator_user_id", originatorUserId);
        body.put("dept_id", deptId == null ? -1L : deptId);
        JSONArray values = new JSONArray();
        if (formComponentValues != null) {
            values.addAll(formComponentValues);
        }
        body.put("form_component_values", values);

        String url = LEGACY_CREATE_PROCESS_URL + "?access_token="
                + URLEncoder.encode(accessToken, StandardCharsets.UTF_8.name());
        Request request = new Request.Builder()
                .url(url)
                .post(RequestBody.create(body.toJSONString(), JSON_TYPE))
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String respBody = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("legacy 发起审批失败, http=" + response.code() + ", body=" + respBody);
            }
            JSONObject json = JSON.parseObject(respBody);
            Integer errcode = json == null ? null : json.getInteger("errcode");
            if (errcode == null || errcode != 0) {
                throw new IOException("legacy 发起审批失败: " + respBody);
            }
            String instanceId = json.getString("process_instance_id");
            if (!StringUtils.hasText(instanceId)) {
                throw new IOException("legacy 发起审批失败: 未返回 process_instance_id");
            }
            return instanceId;
        }
    }

    private JSONObject fetchProcessInstanceDetail(String processInstanceId) throws IOException {
        String accessToken = getAccessToken();
        String encodedId = URLEncoder.encode(processInstanceId, StandardCharsets.UTF_8.name());
        String url = PROCESS_INSTANCE_URL
                + "?processInstanceId=" + encodedId
                + "&includeFormComponentValues=true";

        Request request = new Request.Builder()
                .url(url)
                .get()
                .addHeader("x-acs-dingtalk-access-token", accessToken)
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String body = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("获取审批实例详情失败, http=" + response.code() + ", body=" + body);
            }

            JSONObject json = JSON.parseObject(body);
            if (json == null) {
                throw new IOException("获取审批实例详情失败: 响应为空");
            }

            return DingtalkApprovalDetailNormalizer.normalize(json);
        }
    }

    private JSONObject fetchLegacyProcessInstanceDetail(String processInstanceId) throws IOException {
        String accessToken = getAccessToken();
        JSONObject requestBody = new JSONObject();
        requestBody.put("process_instance_id", processInstanceId);

        Request request = new Request.Builder()
                .url(LEGACY_PROCESS_INSTANCE_URL + "?access_token=" + URLEncoder.encode(accessToken, StandardCharsets.UTF_8.name()))
                .post(RequestBody.create(requestBody.toJSONString(), JSON_TYPE))
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String body = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                log.warn("legacy 审批详情 API 失败, http={}, body={}", response.code(), body);
                return null;
            }

            JSONObject json = JSON.parseObject(body);
            if (json == null) {
                return null;
            }
            Integer errcode = json.getInteger("errcode");
            if (errcode != null && errcode != 0) {
                log.warn("legacy 审批详情 API 返回错误: {}", body);
                return null;
            }

            JSONObject processInstance = json.getJSONObject("process_instance");
            if (processInstance == null) {
                return null;
            }
            return DingtalkApprovalDetailNormalizer.normalize(processInstance);
        }
    }

    private synchronized String getAccessToken() throws IOException {
        long now = System.currentTimeMillis();
        if (StringUtils.hasText(cachedAccessToken) && now < tokenExpireAtMs - 60_000) {
            return cachedAccessToken;
        }

        String clientId = StringUtils.hasText(runtimeClientId) ? runtimeClientId : defaultClientId;
        String clientSecret = StringUtils.hasText(runtimeClientSecret) ? runtimeClientSecret : defaultClientSecret;
        if (!StringUtils.hasText(clientId) || !StringUtils.hasText(clientSecret)) {
            throw new IOException("钉钉 Client ID / Client Secret 未配置");
        }

        JSONObject requestBody = new JSONObject();
        requestBody.put("appKey", clientId);
        requestBody.put("appSecret", clientSecret);

        Request request = new Request.Builder()
                .url(ACCESS_TOKEN_URL)
                .post(RequestBody.create(requestBody.toJSONString(), JSON_TYPE))
                .addHeader("Content-Type", "application/json")
                .build();

        try (Response response = httpClient.newCall(request).execute()) {
            String body = response.body() != null ? response.body().string() : "";
            if (!response.isSuccessful()) {
                throw new IOException("获取 access_token 失败, http=" + response.code() + ", body=" + body);
            }

            JSONObject json = JSON.parseObject(body);
            String accessToken = json.getString("accessToken");
            if (!StringUtils.hasText(accessToken)) {
                throw new IOException("获取 access_token 失败: " + body);
            }

            long expireInSeconds = json.getLongValue("expireIn");
            if (expireInSeconds <= 0) {
                expireInSeconds = 7200;
            }

            cachedAccessToken = accessToken;
            tokenExpireAtMs = now + expireInSeconds * 1000;
            log.debug("钉钉 access_token 已刷新");
            return accessToken;
        }
    }
}
