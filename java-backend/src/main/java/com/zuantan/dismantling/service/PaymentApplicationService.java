package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.util.DingtalkFormType;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 散户业务结账付款申请：提交一律先给赵彩虹财务首审；通过后按金额分流。
 * &lt;1 万（可配）：短链，财务审核并可上传回执后抄送完结；
 * ≥1 万：首审通过后再发工商「资金使用申请」OA；
 * 主链（财务总监等）仅 payload.branch=main 显式指定时走。
 * 财务已上传付款回执却仍卡在高管节点时，启动纠偏 / complete-paid 可直接完结。
 */
@Service
public class PaymentApplicationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentApplicationService.class);
    private static final String BIZ_KEY = "payment-application";
    private static final String SETTLEMENT_BIZ_KEY = "settlement";
    private static final String FORM_NAME = "业务结账付款申请";
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String ZHAO_NAME = "赵彩虹";

    /** 主链推进顺序（不含 start）；仅 payload.branch=main 时走高管链 */
    private static final List<String> MAIN_CHAIN = Arrays.asList(
            "finance_audit", "cfo", "vice_gm", "gm", "gc_gm", "upload_receipt", "cc", "end");
    /** 短链推进顺序（不含 start）：财务审核（可带回执）→ 抄送 → 结束 */
    private static final List<String> SHORT_CHAIN = Arrays.asList(
            "finance_audit_short", "cc_short", "end_short");
    /** 财务付完款后若卡在这些节点，可按已有回执直接完结 */
    private static final List<String> PAID_STUCK_NODES = Arrays.asList(
            "cfo", "vice_gm", "gm", "gc_gm", "upload_receipt",
            "财务总监", "副总经理", "总经理", "共成总经理", "财务上传回执单");

    private final JdbcTemplate jdbcTemplate;
    private final JdyMirrorRepository mirrorRepository;
    private final SysUserMapper sysUserMapper;
    private final DingtalkNotifyService dingtalkNotifyService;
    private final BizOaInstanceService bizOaInstanceService;
    private final JdyBusinessDataService jdyBusinessDataService;
    private final BizLocalService bizLocalService;

    @Value("${dingtalk.payment.oa-amount-threshold:10000}")
    private BigDecimal oaAmountThreshold;

    @Value("${dingtalk.login.frontend-callback:https://hxgc.cc/login}")
    private String frontendCallback;

    public PaymentApplicationService(JdbcTemplate jdbcTemplate,
                                     JdyMirrorRepository mirrorRepository,
                                     SysUserMapper sysUserMapper,
                                     DingtalkNotifyService dingtalkNotifyService,
                                     BizOaInstanceService bizOaInstanceService,
                                     JdyBusinessDataService jdyBusinessDataService,
                                     BizLocalService bizLocalService) {
        this.jdbcTemplate = jdbcTemplate;
        this.mirrorRepository = mirrorRepository;
        this.sysUserMapper = sysUserMapper;
        this.dingtalkNotifyService = dingtalkNotifyService;
        this.bizOaInstanceService = bizOaInstanceService;
        this.jdyBusinessDataService = jdyBusinessDataService;
        this.bizLocalService = bizLocalService;
    }

    /** 按 dataId 取详情（审批抽屉 / 钉钉深链）。 */
    public Map<String, Object> getDetail(String dataId) {
        return jdyBusinessDataService.getPaymentApplicationByDataId(dataId);
    }

    /**
     * 本系统本地提交并启动流程：写单据、时间线、首个待办（固定赵彩虹财务首审）。
     * 金额 ≥ OA 阈值时先记 intendedBranch=oa，首审通过后再发钉钉 OA。
     * 提交成功后把关联散户结账标为已结账。
     */
    @Transactional
    public Map<String, Object> submitToJdy(Map<String, Object> payload, String operator, Long operatorUserId) {
        if (payload == null) {
            payload = new LinkedHashMap<>();
        }
        // 散户付款申请部门固定业务部
        payload.put("department", "业务部");
        if (operatorUserId != null) {
            payload.put("originatorUserId", operatorUserId);
        }
        String dataId = "local-pay-" + System.currentTimeMillis();
        String intendedBranch = resolveBranch(payload);
        payload.put("intendedBranch", intendedBranch);
        // ≥1 万：提交阶段仍走主链财务首审，通过后再发 OA
        String startBranch = "oa".equals(intendedBranch) ? "main" : intendedBranch;

        String firstNodeKey = firstApproveNode(startBranch);
        NodeMeta firstNode = requireNode(firstNodeKey, startBranch);
        List<Assignee> assignees = resolveFirstAssignees(firstNodeKey, startBranch, payload);
        if (assignees.isEmpty()) {
            throw new RuntimeException("无法解析审批人（需赵彩虹或 FINANCE 角色）：" + firstNode.nodeName);
        }

        String handlerNames = joinNames(assignees);
        persistFormRow(dataId, payload, operator, "processing", firstNode.nodeName, handlerNames, startBranch);
        seedProcessTimeline(dataId, operator, payload);
        createPendingTasks(dataId, firstNode, startBranch, assignees);
        notifyAssigneesPending(dataId, firstNode.nodeName, assignees, payload);
        int settledCount = markLinkedSettlementsSettled(payload);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("processStatus", "processing");
        result.put("currentNode", firstNode.nodeName);
        result.put("currentHandler", handlerNames);
        result.put("branch", startBranch);
        result.put("intendedBranch", intendedBranch);
        result.put("settledSettlementCount", settledCount);
        if ("oa".equals(intendedBranch)) {
            result.put("message", "已提交，待赵彩虹财务审核；通过后将发起钉钉「资金使用申请」（工商银行）");
        } else {
            result.put("message", "已在本系统提交并启动流程（未向简道云发送数据）");
        }
        log.info("付款申请已本地提交: dataId={}, operator={}, node={}, handlers={}, intendedBranch={}, settled={}",
                dataId, operator, firstNode.nodeName, handlerNames, intendedBranch, settledCount);
        return result;
    }

    /**
     * 财务首审通过后：发起工商「资金使用申请」OA（更新已有单据，不新建）。
     */
    private Map<String, Object> startDingtalkOaAfterFinance(String dataId, Map<String, Object> payload,
                                                           String operator, Long operatorUserId) {
        String processCode = BizOaInstanceService.icbcProcessCode();
        String oaFormTitle = DingtalkFormType.FUND_USAGE_ICBC_TITLE;
        List<JSONObject> formValues = BizOaInstanceService.buildIcbcFundUsageValues(payload);
        String processInstanceId = bizOaInstanceService.startOa(
                BIZ_KEY, dataId, "retail_pay", processCode, oaFormTitle, operatorUserId, formValues);

        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        String now = LocalDateTime.now().format(DT);
        JSONObject raw = row == null ? new JSONObject(true) : parseRaw(row.getRawData());
        raw.put("dingtalkProcessInstanceId", processInstanceId);
        raw.put("dingtalkProcessCode", processCode);
        raw.put("oaFormTitle", oaFormTitle);
        raw.put("paymentChannel", "retail");
        raw.put("intendedBranch", "oa");
        raw.put("branch", "oa");
        raw.put("processBranch", "oa");
        String nodeName = "钉钉OA·" + oaFormTitle;
        raw.put("flowState", "processing");
        raw.put("processStatus", "processing");
        raw.put("流程状态", "processing");
        raw.put("currentNode", nodeName);
        raw.put("当前节点", nodeName);
        raw.put("currentHandler", "");
        raw.put("当前负责人", "");
        raw.put("updateTime", now);
        if (row != null) {
            mirrorRepository.updateRawData(row.getId(), raw.toJSONString(), now);
        }
        appendTimeline(dataId, "oa_submit", nodeName, "发起钉钉OA", operator,
                "财务首审通过后已发起钉钉审批 instanceId=" + processInstanceId);
        appendDataLog(dataId, "oa_submit", operator, "钉钉OA " + oaFormTitle + ": " + processInstanceId);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("processStatus", "processing");
        result.put("currentNode", nodeName);
        result.put("currentHandler", "");
        result.put("branch", "oa");
        result.put("dingtalkProcessInstanceId", processInstanceId);
        result.put("oaFormTitle", oaFormTitle);
        result.put("message", "财务审核通过，已发起钉钉「" + oaFormTitle + "」");
        log.info("散户付款财务通过后走工商OA: dataId={}, instanceId={}, operator={}",
                dataId, processInstanceId, operator);
        return result;
    }

    /** OA 写回散户付款申请状态。 */
    @Transactional
    public void applyOaResult(String dataId, String approvalResult) {
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        if (row == null) {
            return;
        }
        JSONObject raw = parseRaw(row.getRawData());
        String next;
        if ("agree".equalsIgnoreCase(approvalResult)) {
            next = "completed";
        } else if ("refuse".equalsIgnoreCase(approvalResult)) {
            next = "rejected";
        } else if ("revoke".equalsIgnoreCase(approvalResult)) {
            next = "revoked";
        } else {
            return;
        }
        raw.put("processStatus", next);
        raw.put("flowState", next);
        raw.put("updateTime", LocalDateTime.now().format(DT));
        mirrorRepository.updateRawData(row.getId(), raw.toJSONString(), LocalDateTime.now().format(DT));
        appendTimeline(dataId, "oa_result", "钉钉OA", next, "钉钉", "OA结果=" + approvalResult);
    }

    public Map<String, Object> oaDetail(String dataId) {
        return bizOaInstanceService.getDetailForRecord(BIZ_KEY, dataId);
    }

    @Transactional
    public Map<String, Object> approve(String recordKey, Long userId, String operatorName, String remark) {
        return approve(recordKey, userId, operatorName, remark, null);
    }

    /**
     * 审批通过；财务待办可顺带写入图片 / 付款回执单（短链无独立上传节点）。
     */
    @Transactional
    public Map<String, Object> approve(String recordKey, Long userId, String operatorName, String remark,
                                       Map<String, Object> attachments) {
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        Map<String, Object> pending = findPendingTaskForUser(recordKey, userId);
        if (pending == null) {
            throw new RuntimeException("当前没有待您处理的审批任务");
        }
        Long taskId = ((Number) pending.get("id")).longValue();
        String nodeKey = String.valueOf(pending.get("nodeKey"));
        String nodeName = String.valueOf(pending.get("nodeName"));
        String branch = String.valueOf(pending.get("branch"));
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";

        if (attachments != null && !attachments.isEmpty()
                && (isFinanceNode(nodeKey) || "upload_receipt".equals(nodeKey))) {
            saveAttachments(recordKey, attachments, who);
        }

        completeTask(taskId, "approve", remark);
        cancelSiblingPendingTasks(recordKey, nodeKey, taskId);
        appendTimeline(recordKey, nodeKey, nodeName, "同意", who,
                StringUtils.hasText(remark) ? remark.trim() : "审批通过");
        appendDataLog(recordKey, "approve", who, nodeName + " 通过");

        Map<String, Object> hint = loadPayloadHint(recordKey);
        // 财务审核通过且已上传付款回执：非 OA 直接完结（不再进财务总监等）
        if (isFinanceNode(nodeKey) && !shouldStartOaAfterFinance(hint)
                && hasPaymentReceipt(recordKey)) {
            return finishAfterPayment(recordKey, branch, who, hint);
        }
        return advanceAfterApprove(recordKey, nodeKey, branch, who, hint);
    }

    /**
     * 财务待办中先保存图片/回执（可不通过审批）。
     */
    @Transactional
    public Map<String, Object> saveAttachments(String recordKey, Long userId, String operatorName,
                                               Map<String, Object> attachments) {
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        Map<String, Object> pending = findPendingTaskForUser(recordKey, userId);
        if (pending == null) {
            throw new RuntimeException("当前没有待您处理的审批任务");
        }
        String nodeKey = String.valueOf(pending.get("nodeKey"));
        if (!isFinanceNode(nodeKey) && !"upload_receipt".equals(nodeKey)) {
            throw new RuntimeException("当前节点不允许上传付款回执/图片");
        }
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";
        saveAttachments(recordKey, attachments, who);
        // 已过财务审核且补传回执：按「付完即完结」自动收尾卡在高管节点的单据
        Map<String, Object> completed = tryCompleteAfterPaid(recordKey, who);
        if (completed != null) {
            completed.put("images", attachments == null ? null : attachments.get("images"));
            completed.put("paymentReceipt", attachments == null ? null : attachments.get("paymentReceipt"));
            return completed;
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", recordKey);
        result.put("message", "已保存图片/付款回执单");
        result.put("images", attachments == null ? null : attachments.get("images"));
        result.put("paymentReceipt", attachments == null ? null : attachments.get("paymentReceipt"));
        return result;
    }

    /**
     * 启动时纠偏：已有付款回执却仍卡在财务总监等节点的进行中单据，批量完结。
     */
    public int repairStuckPaidProcesses() {
        String entryId = JdyBusinessForms.entryIdOf(BIZ_KEY);
        String table = mirrorRepository.table();
        List<String> dataIds;
        try {
            dataIds = jdbcTemplate.query(
                    "SELECT data_id FROM " + table + " WHERE entry_id = ? AND ("
                            + "JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.processStatus')) IN ('processing','进行中')"
                            + " OR JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.flowState')) IN ('processing','进行中')"
                            + " OR JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.流程状态')) IN ('processing','进行中')"
                            + ")",
                    (rs, i) -> rs.getString(1),
                    entryId);
        } catch (Exception e) {
            log.warn("扫描待纠偏付款申请失败: {}", e.getMessage());
            return 0;
        }
        int fixed = 0;
        for (String dataId : dataIds) {
            if (!StringUtils.hasText(dataId)) {
                continue;
            }
            try {
                Map<String, Object> done = tryCompleteAfterPaid(dataId, "系统纠偏");
                if (done != null) {
                    fixed++;
                }
            } catch (Exception e) {
                log.warn("纠偏付款申请失败: dataId={}, err={}", dataId, e.getMessage());
            }
        }
        if (fixed > 0) {
            log.info("付款申请已付完结纠偏: {} 条", fixed);
        }
        return fixed;
    }

    /**
     * 财务已付（有付款回执）时强制完结：用于主链误入财务总监等节点的单据纠偏。
     */
    @Transactional
    public Map<String, Object> completeAfterPaid(String recordKey, String operatorName) {
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";
        Map<String, Object> done = tryCompleteAfterPaid(recordKey, who);
        if (done != null) {
            return done;
        }
        Map<String, Object> full = loadFullPayload(recordKey);
        if (full.isEmpty()) {
            throw new RuntimeException("未找到付款申请: " + recordKey);
        }
        String status = firstNonBlank(stringify(full.get("processStatus")), stringify(full.get("flowState")));
        if ("completed".equals(status) || "流转完成".equals(status)) {
            return statusResult(recordKey, "completed",
                    firstNonBlank(stringify(full.get("currentNode")), "流程结束"),
                    "", stringify(full.get("branch")), "流程已结束");
        }
        if (!hasPaymentReceiptFromMap(full)) {
            throw new RuntimeException("尚未上传付款回执单，不能完结");
        }
        if (shouldStartOaAfterFinance(full)) {
            throw new RuntimeException("该单走钉钉 OA，请等待 OA 审批结束");
        }
        String branch = firstNonBlank(stringify(full.get("branch")), stringify(full.get("processBranch")), "main");
        return finishAfterPayment(recordKey, branch, who, full);
    }

    private void saveAttachments(String recordKey, Map<String, Object> attachments, String operator) {
        if (attachments == null || attachments.isEmpty()) {
            return;
        }
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), recordKey);
        if (row == null) {
            throw new RuntimeException("未找到付款申请: " + recordKey);
        }
        JSONObject raw = parseRaw(row.getRawData());
        boolean changed = false;
        if (attachments.containsKey("images") || attachments.containsKey("图片")) {
            Object images = attachments.containsKey("images")
                    ? attachments.get("images") : attachments.get("图片");
            raw.put("images", images);
            raw.put("图片", images);
            if (images instanceof List && !((List<?>) images).isEmpty()) {
                raw.put("image", String.valueOf(((List<?>) images).get(0)));
            } else if (images instanceof String && StringUtils.hasText((String) images)) {
                raw.put("image", images);
            } else {
                raw.put("image", "");
            }
            changed = true;
        }
        if (attachments.containsKey("paymentReceipt") || attachments.containsKey("付款回执单")) {
            Object receipt = attachments.containsKey("paymentReceipt")
                    ? attachments.get("paymentReceipt") : attachments.get("付款回执单");
            raw.put("paymentReceipt", receipt);
            raw.put("付款回执单", receipt);
            changed = true;
        }
        if (!changed) {
            return;
        }
        String now = LocalDateTime.now().format(DT);
        raw.put("updateTime", now);
        mirrorRepository.updateRawData(row.getId(), raw.toJSONString(), now);
        appendDataLog(recordKey, "upload_receipt", operator, "财务上传图片/付款回执单");
    }

    @Transactional
    public Map<String, Object> reject(String recordKey, Long userId, String operatorName, String remark) {
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        Map<String, Object> pending = findPendingTaskForUser(recordKey, userId);
        if (pending == null) {
            throw new RuntimeException("当前没有待您处理的审批任务");
        }
        Long taskId = ((Number) pending.get("id")).longValue();
        String nodeKey = String.valueOf(pending.get("nodeKey"));
        String nodeName = String.valueOf(pending.get("nodeName"));
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";

        completeTask(taskId, "reject", remark);
        cancelAllPendingTasks(recordKey);
        appendTimeline(recordKey, nodeKey, nodeName, "驳回", who,
                StringUtils.hasText(remark) ? remark.trim() : "审批驳回");
        appendDataLog(recordKey, "reject", who, nodeName + " 驳回");
        updateFormProcess(recordKey, "rejected", nodeName, "", null);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", recordKey);
        result.put("processStatus", "rejected");
        result.put("currentNode", nodeName);
        result.put("currentHandler", "");
        result.put("message", "已驳回");
        return result;
    }

    public List<Map<String, Object>> listMyTodos(Long userId) {
        return listMyTasks(userId, true);
    }

    /** 我已办理（同意/驳回）过的付款申请任务 */
    public List<Map<String, Object>> listMyProcessed(Long userId) {
        return listMyTasks(userId, false);
    }

    private List<Map<String, Object>> listMyTasks(Long userId, boolean pendingOnly) {
        if (userId == null) {
            return new ArrayList<>();
        }
        String sql = "SELECT id, biz_key, record_key, node_key, node_name, branch, assignee_user_id, "
                + "assignee_name, status, action, created_at, acted_at FROM biz_process_task "
                + "WHERE biz_key = ? AND assignee_user_id = ? ";
        if (pendingOnly) {
            sql += "AND status = 'pending' ORDER BY id DESC";
        } else {
            sql += "AND status = 'done' AND action IN ('approve','reject') "
                    + "ORDER BY COALESCE(acted_at, created_at) DESC, id DESC";
        }
        return jdbcTemplate.query(sql, (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", rs.getLong("id"));
            row.put("bizKey", rs.getString("biz_key"));
            row.put("recordKey", rs.getString("record_key"));
            row.put("nodeKey", rs.getString("node_key"));
            row.put("nodeName", rs.getString("node_name"));
            row.put("branch", rs.getString("branch"));
            row.put("assigneeUserId", rs.getObject("assignee_user_id"));
            row.put("assigneeName", rs.getString("assignee_name"));
            row.put("status", rs.getString("status"));
            row.put("action", rs.getString("action"));
            row.put("createdAt", rs.getTimestamp("created_at") == null
                    ? null : rs.getTimestamp("created_at").toLocalDateTime().format(DT));
            row.put("actedAt", rs.getTimestamp("acted_at") == null
                    ? null : rs.getTimestamp("acted_at").toLocalDateTime().format(DT));
            return row;
        }, BIZ_KEY, userId);
    }

    public List<Map<String, Object>> listProcessNodes() {
        return jdbcTemplate.query(
                "SELECT id, node_key, node_name, node_type, sort_order, branch, description " +
                        "FROM biz_process_node WHERE biz_key = ? ORDER BY branch, sort_order, id",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("nodeKey", rs.getString("node_key"));
                    row.put("nodeName", rs.getString("node_name"));
                    row.put("nodeType", rs.getString("node_type"));
                    row.put("sortOrder", rs.getInt("sort_order"));
                    row.put("branch", rs.getString("branch"));
                    row.put("description", rs.getString("description"));
                    return row;
                },
                BIZ_KEY);
    }

    public List<Map<String, Object>> listTimeline(String recordKey) {
        if (!StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, record_key, node_key, node_name, action, operator_name, remark, created_at " +
                        "FROM biz_process_timeline WHERE biz_key = ? AND record_key = ? ORDER BY id ASC",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("recordKey", rs.getString("record_key"));
                    row.put("nodeKey", rs.getString("node_key"));
                    row.put("nodeName", rs.getString("node_name"));
                    row.put("action", rs.getString("action"));
                    row.put("operatorName", rs.getString("operator_name"));
                    row.put("remark", rs.getString("remark"));
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().format(DT));
                    return row;
                },
                BIZ_KEY, recordKey);
    }

    public List<Map<String, Object>> listComments(String recordKey) {
        if (!StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, record_key, content, author_name, created_at " +
                        "FROM biz_record_comment WHERE biz_key = ? AND record_key = ? ORDER BY id DESC",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("recordKey", rs.getString("record_key"));
                    row.put("content", rs.getString("content"));
                    row.put("authorName", rs.getString("author_name"));
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().format(DT));
                    return row;
                },
                BIZ_KEY, recordKey);
    }

    public Map<String, Object> addComment(String recordKey, String content, String authorName) {
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        if (!StringUtils.hasText(content)) {
            throw new RuntimeException("评论内容不能为空");
        }
        String author = StringUtils.hasText(authorName) ? authorName.trim() : "系统";
        jdbcTemplate.update(
                "INSERT INTO biz_record_comment (biz_key, record_key, content, author_name) VALUES (?,?,?,?)",
                BIZ_KEY, recordKey.trim(), content.trim(), author);
        Long id = jdbcTemplate.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", id);
        row.put("recordKey", recordKey.trim());
        row.put("content", content.trim());
        row.put("authorName", author);
        row.put("createdAt", LocalDateTime.now().format(DT));
        return row;
    }

    public List<Map<String, Object>> listDataLogs(String recordKey) {
        if (!StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, record_key, action, operator_name, summary, created_at " +
                        "FROM biz_data_log WHERE biz_key = ? AND record_key = ? ORDER BY id DESC",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("recordKey", rs.getString("record_key"));
                    row.put("action", rs.getString("action"));
                    row.put("operatorName", rs.getString("operator_name"));
                    row.put("summary", rs.getString("summary"));
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().format(DT));
                    return row;
                },
                BIZ_KEY, recordKey);
    }

    public void appendDataLog(String recordKey, String action, String operator, String summary) {
        if (!StringUtils.hasText(recordKey)) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO biz_data_log (biz_key, record_key, action, operator_name, summary) VALUES (?,?,?,?,?)",
                BIZ_KEY, recordKey, action, operator, summary);
    }

    // ---------- 推进 ----------

    private Map<String, Object> advanceAfterApprove(String recordKey, String currentNodeKey,
                                                    String branch, String operator,
                                                    Map<String, Object> payloadHint) {
        // 财务首审通过且意图分支为 OA：发起钉钉资金使用申请
        if (isFinanceNode(currentNodeKey) && shouldStartOaAfterFinance(payloadHint)) {
            Map<String, Object> fullPayload = loadFullPayload(recordKey);
            Long originatorId = parseLong(stringify(fullPayload.get("originatorUserId")));
            if (originatorId == null) {
                originatorId = findSubmitterUserId(recordKey);
            }
            return startDingtalkOaAfterFinance(recordKey, fullPayload, operator, originatorId);
        }
        // 财务已付（回执已上传）：抄送后完结，跳过财务总监等主链节点
        if (isFinanceNode(currentNodeKey) && hasPaymentReceipt(recordKey)) {
            return finishAfterPayment(recordKey, branch, operator, payloadHint);
        }
        // 主链「上传回执」节点通过：视同已付款，直接完结
        if ("upload_receipt".equals(currentNodeKey)) {
            return finishAfterPayment(recordKey, branch, operator, payloadHint);
        }

        List<String> chain = "short".equals(branch) ? SHORT_CHAIN : MAIN_CHAIN;
        int idx = chain.indexOf(currentNodeKey);
        if (idx < 0) {
            throw new RuntimeException("未知节点: " + currentNodeKey);
        }
        for (int i = idx + 1; i < chain.size(); i++) {
            String nextKey = chain.get(i);
            NodeMeta next = requireNode(nextKey, branch);
            if ("end".equals(next.nodeType) || nextKey.startsWith("end")) {
                appendTimeline(recordKey, next.nodeKey, next.nodeName, "流程结束", operator, "审批完成");
                updateFormProcess(recordKey, "completed", next.nodeName, "", branch);
                return statusResult(recordKey, "completed", next.nodeName, "", branch, "流程已结束");
            }
            if ("cc".equals(next.nodeType)) {
                List<Assignee> ccUsers = resolveAssignees(next.nodeKey, branch, payloadHint);
                if (ccUsers.isEmpty()) {
                    ccUsers = usersByRoleCode("FINANCE");
                }
                Map<String, Object> notifyResult = notifyAssigneesPending(
                        recordKey, next.nodeName, ccUsers, payloadHint);
                String notifyMsg = notifyResult.get("message") == null
                        ? "已抄送" : String.valueOf(notifyResult.get("message"));
                appendTimeline(recordKey, next.nodeKey, next.nodeName, "抄送", operator, notifyMsg);
                continue;
            }
            // approve / upload：创建待办
            List<Assignee> assignees = resolveAssignees(next.nodeKey, branch, payloadHint);
            if (assignees.isEmpty()) {
                throw new RuntimeException("下一节点无法解析审批人：" + next.nodeName);
            }
            String handlerNames = joinNames(assignees);
            createPendingTasks(recordKey, next, branch, assignees);
            notifyAssigneesPending(recordKey, next.nodeName, assignees, payloadHint);
            updateFormProcess(recordKey, "processing", next.nodeName, handlerNames, branch);
            return statusResult(recordKey, "processing", next.nodeName, handlerNames, branch,
                    "已通过，进入：" + next.nodeName);
        }
        updateFormProcess(recordKey, "completed", "流程结束", "", branch);
        return statusResult(recordKey, "completed", "流程结束", "", branch, "流程已结束");
    }

    private static boolean isFinanceNode(String nodeKey) {
        return "finance_audit".equals(nodeKey) || "finance_audit_short".equals(nodeKey);
    }

    private boolean shouldStartOaAfterFinance(Map<String, Object> payloadHint) {
        if (payloadHint == null) {
            return false;
        }
        String intended = stringify(payloadHint.get("intendedBranch"));
        if ("oa".equalsIgnoreCase(intended)) {
            return true;
        }
        BigDecimal amount = parseAmount(payloadHint.get("totalAmount"));
        BigDecimal oaThreshold = oaAmountThreshold == null ? new BigDecimal("10000") : oaAmountThreshold;
        return amount != null && amount.compareTo(oaThreshold) >= 0;
    }

    private Map<String, Object> statusResult(String recordKey, String processStatus, String currentNode,
                                             String currentHandler, String branch, String message) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", recordKey);
        result.put("processStatus", processStatus);
        result.put("currentNode", currentNode);
        result.put("currentHandler", currentHandler);
        result.put("branch", branch);
        result.put("message", message);
        return result;
    }

    // ---------- 审批人解析 ----------

    /** 首审：优先赵彩虹，找不到再按节点配置 / FINANCE 角色。 */
    private List<Assignee> resolveFirstAssignees(String nodeKey, String branch, Map<String, Object> payload) {
        List<Assignee> zhao = findUsersByNameLike(ZHAO_NAME);
        if (!zhao.isEmpty()) {
            return zhao;
        }
        List<Assignee> fromRules = resolveAssignees(nodeKey, branch, payload);
        if (!fromRules.isEmpty()) {
            return fromRules;
        }
        return usersByRoleCode("FINANCE");
    }

    private List<Assignee> findUsersByNameLike(String name) {
        if (!StringUtils.hasText(name)) {
            return new ArrayList<>();
        }
        String like = "%" + name.trim() + "%";
        return jdbcTemplate.query(
                "SELECT id, nickname, username FROM sys_user "
                        + "WHERE (nickname LIKE ? OR username LIKE ?) AND (status IS NULL OR status = 1) "
                        + "ORDER BY id LIMIT 5",
                (rs, i) -> {
                    Long id = rs.getLong("id");
                    String nick = rs.getString("nickname");
                    String username = rs.getString("username");
                    String display = StringUtils.hasText(nick) ? nick : username;
                    return new Assignee(id, display);
                },
                like, like);
    }

    private List<Assignee> resolveAssignees(String nodeKey, String branch, Map<String, Object> payload) {
        List<Map<String, Object>> rules = jdbcTemplate.query(
                "SELECT resolve_type, resolve_value, sort_order FROM biz_process_assignee "
                        + "WHERE biz_key = ? AND node_key = ? AND branch = ? ORDER BY sort_order, id",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("resolveType", rs.getString("resolve_type"));
                    m.put("resolveValue", rs.getString("resolve_value"));
                    return m;
                },
                BIZ_KEY, nodeKey, branch);
        List<Assignee> out = new ArrayList<>();
        for (Map<String, Object> rule : rules) {
            String type = String.valueOf(rule.get("resolveType"));
            String value = rule.get("resolveValue") == null ? null : String.valueOf(rule.get("resolveValue"));
            if ("fixed_user".equals(type)) {
                Long uid = parseLong(value);
                SysUser u = uid == null ? null : sysUserMapper.selectById(uid);
                if (u != null && (u.getStatus() == null || u.getStatus() == 1)) {
                    out.add(new Assignee(u.getId(), displayName(u)));
                }
            } else if ("role_code".equals(type)) {
                out.addAll(usersByRoleCode(value));
            } else if ("dept_leader".equals(type)) {
                Assignee leader = resolveDeptLeader(payload);
                if (leader != null) {
                    out.add(leader);
                }
            }
        }
        // 去重
        Map<Long, Assignee> uniq = new LinkedHashMap<>();
        for (Assignee a : out) {
            if (a != null && a.userId != null) {
                uniq.putIfAbsent(a.userId, a);
            }
        }
        return new ArrayList<>(uniq.values());
    }

    private List<Assignee> usersByRoleCode(String roleCode) {
        if (!StringUtils.hasText(roleCode)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT u.id, u.nickname, u.username FROM sys_user u "
                        + "INNER JOIN sys_user_role ur ON ur.user_id = u.id "
                        + "INNER JOIN sys_role r ON r.id = ur.role_id "
                        + "WHERE r.code = ? AND (u.status IS NULL OR u.status = 1) "
                        + "ORDER BY u.id",
                (rs, i) -> {
                    Long id = rs.getLong("id");
                    String nick = rs.getString("nickname");
                    String username = rs.getString("username");
                    String name = StringUtils.hasText(nick) ? nick : username;
                    return new Assignee(id, name);
                },
                roleCode.trim());
    }

    private Assignee resolveDeptLeader(Map<String, Object> payload) {
        String deptName = payload == null ? null : stringify(payload.get("department"));
        if (!StringUtils.hasText(deptName)) {
            return null;
        }
        List<Map<String, Object>> rows = jdbcTemplate.query(
                "SELECT leader_user_id FROM sys_dept WHERE name = ? AND (status IS NULL OR status = 1) LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("leaderUserId", rs.getObject("leader_user_id"));
                    return m;
                },
                deptName.trim());
        if (rows.isEmpty() || rows.get(0).get("leaderUserId") == null) {
            return null;
        }
        Long uid = ((Number) rows.get(0).get("leaderUserId")).longValue();
        SysUser u = sysUserMapper.selectById(uid);
        if (u == null || (u.getStatus() != null && u.getStatus() != 1)) {
            return null;
        }
        return new Assignee(u.getId(), displayName(u));
    }

    // ---------- 任务 / 时间线 ----------

    private void createPendingTasks(String recordKey, NodeMeta node, String branch, List<Assignee> assignees) {
        for (Assignee a : assignees) {
            jdbcTemplate.update(
                    "INSERT INTO biz_process_task (biz_key, record_key, node_key, node_name, branch, "
                            + "assignee_user_id, assignee_name, status) VALUES (?,?,?,?,?,?,?,'pending')",
                    BIZ_KEY, recordKey, node.nodeKey, node.nodeName, branch, a.userId, a.name);
        }
    }

    private Map<String, Object> findPendingTaskForUser(String recordKey, Long userId) {
        if (userId == null) {
            return null;
        }
        List<Map<String, Object>> rows = jdbcTemplate.query(
                "SELECT id, node_key, node_name, branch FROM biz_process_task "
                        + "WHERE biz_key = ? AND record_key = ? AND assignee_user_id = ? AND status = 'pending' "
                        + "ORDER BY id ASC LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("id"));
                    m.put("nodeKey", rs.getString("node_key"));
                    m.put("nodeName", rs.getString("node_name"));
                    m.put("branch", rs.getString("branch"));
                    return m;
                },
                BIZ_KEY, recordKey, userId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private void completeTask(Long taskId, String action, String remark) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'done', action = ?, remark = ?, acted_at = NOW() WHERE id = ?",
                action, remark, taskId);
    }

    private void cancelSiblingPendingTasks(String recordKey, String nodeKey, Long exceptTaskId) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'cancelled', acted_at = NOW() "
                        + "WHERE biz_key = ? AND record_key = ? AND node_key = ? AND status = 'pending' AND id <> ?",
                BIZ_KEY, recordKey, nodeKey, exceptTaskId);
    }

    private void cancelAllPendingTasks(String recordKey) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'cancelled', acted_at = NOW() "
                        + "WHERE biz_key = ? AND record_key = ? AND status = 'pending'",
                BIZ_KEY, recordKey);
    }

    private void seedProcessTimeline(String recordKey, String operator, Map<String, Object> payload) {
        String who = StringUtils.hasText(operator) ? operator : "系统";
        appendTimeline(recordKey, "start", "流程发起节点", "提交申请", who, "发起付款申请");
        appendDataLog(recordKey, "create", who,
                payload == null || payload.get("date") == null ? "创建付款申请" : String.valueOf(payload.get("date")));
    }

    private void appendTimeline(String recordKey, String nodeKey, String nodeName,
                                String action, String operator, String remark) {
        jdbcTemplate.update(
                "INSERT INTO biz_process_timeline (biz_key, record_key, node_key, node_name, action, operator_name, remark) "
                        + "VALUES (?,?,?,?,?,?,?)",
                BIZ_KEY, recordKey, nodeKey, nodeName, action, operator, remark);
    }

    // ---------- 单据落库 ----------

    private void persistFormRow(String dataId, Map<String, Object> payload, String operator,
                                String processStatus, String currentNode, String currentHandler, String branch) {
        String entryId = JdyBusinessForms.entryIdOf(BIZ_KEY);
        String appId = mirrorRepository.appId();
        String now = LocalDateTime.now().format(DT);
        String submitDate = firstNonBlank(stringify(payload.get("date")), now.substring(0, 10));

        JSONObject raw = new JSONObject(true);
        putBizFields(raw, payload);
        raw.put("flowState", processStatus);
        raw.put("processStatus", processStatus);
        raw.put("流程状态", processStatus);
        raw.put("currentNode", currentNode);
        raw.put("当前节点", currentNode);
        raw.put("currentHandler", currentHandler);
        raw.put("当前负责人", currentHandler);
        raw.put("branch", branch);
        raw.put("processBranch", branch);
        if (payload.get("intendedBranch") != null) {
            raw.put("intendedBranch", stringify(payload.get("intendedBranch")));
        }
        if (payload.get("originatorUserId") != null) {
            raw.put("originatorUserId", payload.get("originatorUserId"));
        }
        raw.put("submitter", operator);
        raw.put("createTime", now);
        raw.put("updateTime", now);

        JdyMirrorRepository.Row row = new JdyMirrorRepository.Row();
        row.setAppId(appId);
        row.setEntryId(entryId);
        row.setDataId(dataId);
        row.setFormName(FORM_NAME);
        row.setCreatorName(operator);
        row.setCreatorUsername(operator);
        row.setJdyCreateTime(now);
        row.setJdyUpdateTime(now);
        row.setSubmitDate(submitDate);
        row.setRawData(raw.toJSONString());
        mirrorRepository.insert(row);
    }

    private void updateFormProcess(String dataId, String processStatus, String currentNode,
                                   String currentHandler, String branch) {
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        if (row == null) {
            log.warn("更新流程状态失败，未找到单据: {}", dataId);
            return;
        }
        JSONObject raw = parseRaw(row.getRawData());
        String now = LocalDateTime.now().format(DT);
        raw.put("flowState", processStatus);
        raw.put("processStatus", processStatus);
        raw.put("流程状态", processStatus);
        raw.put("currentNode", currentNode);
        raw.put("当前节点", currentNode);
        raw.put("currentHandler", currentHandler == null ? "" : currentHandler);
        raw.put("当前负责人", currentHandler == null ? "" : currentHandler);
        if (StringUtils.hasText(branch)) {
            raw.put("branch", branch);
            raw.put("processBranch", branch);
        }
        raw.put("updateTime", now);
        mirrorRepository.updateRawData(row.getId(), raw.toJSONString(), now);
    }

    private Map<String, Object> loadPayloadHint(String dataId) {
        Map<String, Object> hint = new LinkedHashMap<>();
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        if (row == null) {
            return hint;
        }
        JSONObject raw = parseRaw(row.getRawData());
        Object dept = raw.get("department");
        if (dept == null) {
            dept = raw.get("部门单选");
        }
        if (dept != null) {
            hint.put("department", stringify(dept));
        }
        Object amount = raw.get("totalAmount");
        if (amount == null) {
            amount = raw.get("合计金额(小写)");
        }
        if (amount != null) {
            hint.put("totalAmount", amount);
        }
        Object branch = raw.get("branch");
        if (branch == null) {
            branch = raw.get("processBranch");
        }
        if (branch != null) {
            hint.put("branch", stringify(branch));
        }
        Object intended = raw.get("intendedBranch");
        if (intended != null) {
            hint.put("intendedBranch", stringify(intended));
        }
        return hint;
    }

    private Map<String, Object> loadFullPayload(String dataId) {
        Map<String, Object> out = new LinkedHashMap<>();
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        if (row == null) {
            return out;
        }
        JSONObject raw = parseRaw(row.getRawData());
        for (String key : raw.keySet()) {
            out.put(key, raw.get(key));
        }
        return out;
    }

    private Long findSubmitterUserId(String dataId) {
        JdyMirrorRepository.Row row = mirrorRepository.findByDataId(
                JdyBusinessForms.entryIdOf(BIZ_KEY), dataId);
        if (row == null) {
            return null;
        }
        JSONObject raw = parseRaw(row.getRawData());
        Long fromPayload = parseLong(stringify(raw.get("originatorUserId")));
        if (fromPayload != null) {
            return fromPayload;
        }
        String submitter = firstNonBlank(stringify(raw.get("submitter")), row.getCreatorName());
        if (!StringUtils.hasText(submitter)) {
            return null;
        }
        List<Long> ids = jdbcTemplate.query(
                "SELECT id FROM sys_user WHERE (nickname = ? OR username = ?) "
                        + "AND (status IS NULL OR status = 1) ORDER BY id LIMIT 1",
                (rs, i) -> rs.getLong(1),
                submitter.trim(), submitter.trim());
        return ids.isEmpty() ? null : ids.get(0);
    }

    /** 付款申请新增成功后：明细关联的散户结账标为已结账（biz_local + 镜像）。 */
    @SuppressWarnings("unchecked")
    private int markLinkedSettlementsSettled(Map<String, Object> payload) {
        Object detailsObj = payload == null ? null : payload.get("details");
        if (!(detailsObj instanceof List) || ((List<?>) detailsObj).isEmpty()) {
            return 0;
        }
        java.util.Set<String> ids = new java.util.LinkedHashSet<>();
        java.util.Set<String> dataIds = new java.util.LinkedHashSet<>();
        java.util.Set<String> codes = new java.util.LinkedHashSet<>();
        for (Object item : (List<?>) detailsObj) {
            if (!(item instanceof Map)) {
                continue;
            }
            Map<String, Object> d = (Map<String, Object>) item;
            String sid = trimToEmpty(d.get("settlementId"));
            String sDataId = trimToEmpty(d.get("settlementDataId"));
            String code = trimToEmpty(d.get("vehicleVin"));
            if (sid.isEmpty()) {
                sid = trimToEmpty(d.get("id"));
            }
            if (!sid.isEmpty()) {
                ids.add(sid);
            }
            if (!sDataId.isEmpty()) {
                dataIds.add(sDataId);
            }
            if (!code.isEmpty()) {
                codes.add(code);
            }
        }
        if (ids.isEmpty() && dataIds.isEmpty() && codes.isEmpty()) {
            return 0;
        }

        String now = LocalDateTime.now().format(DT);
        int marked = 0;
        List<Map<String, Object>> localRows = bizLocalService.getRows(SETTLEMENT_BIZ_KEY);
        List<Map<String, Object>> toSave = new ArrayList<>();
        for (Map<String, Object> row : localRows) {
            if (!matchesSettlementRow(row, ids, dataIds, codes)) {
                continue;
            }
            String status = trimToEmpty(row.get("settlementStatus"));
            if ("settled".equalsIgnoreCase(status) || "已结账".equals(status)) {
                continue;
            }
            Map<String, Object> next = new LinkedHashMap<>(row);
            next.put("settlementStatus", "settled");
            next.put("updateTime", now);
            toSave.add(next);
            marked++;
        }
        if (!toSave.isEmpty()) {
            bizLocalService.saveRows(SETTLEMENT_BIZ_KEY, toSave);
        }

        String entryId = JdyBusinessForms.entryIdOf(SETTLEMENT_BIZ_KEY);
        if (StringUtils.hasText(entryId)) {
            for (String code : codes) {
                JdyMirrorRepository.Row mirror = mirrorRepository.findFirstByEntryAndRawLike(entryId, code);
                if (mirror == null) {
                    continue;
                }
                JSONObject raw = parseRaw(mirror.getRawData());
                String mirrorCode = firstNonBlank(
                        stringify(raw.get("code")),
                        stringify(raw.get("编号")),
                        stringify(raw.get("_widget_1714275410766")));
                if (!StringUtils.hasText(mirrorCode) || !codes.contains(mirrorCode.trim())) {
                    continue;
                }
                String st = firstNonBlank(
                        stringify(raw.get("settlementStatus")),
                        stringify(raw.get("结账情况")));
                if ("settled".equalsIgnoreCase(st) || "已结账".equals(st)) {
                    continue;
                }
                raw.put("settlementStatus", "settled");
                raw.put("结账情况", "已结账");
                raw.put("_widget_1731137515357", "已结账");
                raw.put("updateTime", now);
                mirrorRepository.updateRawData(mirror.getId(), raw.toJSONString(), now);
                marked++;
            }
            for (String dataId : dataIds) {
                JdyMirrorRepository.Row mirror = mirrorRepository.findByDataId(entryId, dataId);
                if (mirror == null) {
                    continue;
                }
                JSONObject raw = parseRaw(mirror.getRawData());
                String st = firstNonBlank(
                        stringify(raw.get("settlementStatus")),
                        stringify(raw.get("结账情况")));
                if ("settled".equalsIgnoreCase(st) || "已结账".equals(st)) {
                    continue;
                }
                raw.put("settlementStatus", "settled");
                raw.put("结账情况", "已结账");
                raw.put("_widget_1731137515357", "已结账");
                raw.put("updateTime", now);
                mirrorRepository.updateRawData(mirror.getId(), raw.toJSONString(), now);
                marked++;
            }
        }
        jdyBusinessDataService.clearMappedListCache(SETTLEMENT_BIZ_KEY);
        return marked;
    }

    private static boolean matchesSettlementRow(Map<String, Object> row,
                                                java.util.Set<String> ids,
                                                java.util.Set<String> dataIds,
                                                java.util.Set<String> codes) {
        if (row == null) {
            return false;
        }
        String id = trimToEmpty(row.get("id"));
        String dataId = trimToEmpty(row.get("dataId"));
        String code = trimToEmpty(row.get("code"));
        if (!id.isEmpty() && ids.contains(id)) {
            return true;
        }
        if (!dataId.isEmpty() && dataIds.contains(dataId)) {
            return true;
        }
        return !code.isEmpty() && codes.contains(code);
    }

    private static String trimToEmpty(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static String firstNonBlank(String a, String b, String c) {
        if (StringUtils.hasText(a)) {
            return a.trim();
        }
        if (StringUtils.hasText(b)) {
            return b.trim();
        }
        return c;
    }

    private void putBizFields(JSONObject raw, Map<String, Object> payload) {
        if (payload == null) {
            return;
        }
        copy(raw, payload, "date", "日期");
        copy(raw, payload, "applicant", "申请人");
        copy(raw, payload, "department", "部门单选");
        copy(raw, payload, "details", "付款明细");
        copy(raw, payload, "totalAmount", "合计金额(小写)");
        copy(raw, payload, "totalAmountCapital", "合计金额(大写)");
        copy(raw, payload, "vehicleCount", "车辆数量");
        copy(raw, payload, "totalTonnage", "总吨位");
        copy(raw, payload, "paymentAccount", "付款账户");
        copy(raw, payload, "paymentMethod", "付款方式");
        copy(raw, payload, "payeeName1", "收款单位1");
        copy(raw, payload, "payeeAccount1", "收款账号1");
        copy(raw, payload, "bankName1", "开户行1");
        copy(raw, payload, "bankAccount1", "银行账号1");
        copy(raw, payload, "payeeName2", "收款单位2");
        copy(raw, payload, "payeeAccount2", "收款账号2");
        copy(raw, payload, "bankName2", "开户行2");
        copy(raw, payload, "bankAccount2", "银行账号2");
        copy(raw, payload, "paymentReason", "付款事由");
        copy(raw, payload, "images", "图片");
        copy(raw, payload, "image", null);
        copy(raw, payload, "paymentReceipt", "付款回执单");
        copy(raw, payload, "attachment", "附件");
        copy(raw, payload, "dingtalkProcessInstanceId", "钉钉审批实例ID");
        copy(raw, payload, "dingtalkProcessCode", "钉钉流程码");
        copy(raw, payload, "oaFormTitle", "OA表单名称");
        copy(raw, payload, "intendedBranch", null);
        copy(raw, payload, "originatorUserId", null);
    }

    private void copy(JSONObject raw, Map<String, Object> payload, String en, String zh) {
        Object v = payload.get(en);
        if (v == null) {
            return;
        }
        raw.put(en, v);
        if (StringUtils.hasText(zh)) {
            raw.put(zh, v);
        }
    }

    // ---------- 节点 / 分支 ----------

    /**
     * 分支：short（&lt;OA阈值，默认1万，财务付完即完结）/ oa（≥OA阈值）/ main（仅显式指定）。
     * payload.branch 可显式覆盖（short|main|oa）。
     */
    private String resolveBranch(Map<String, Object> payload) {
        Object explicit = payload.get("branch");
        if (explicit != null && StringUtils.hasText(String.valueOf(explicit))) {
            String b = String.valueOf(explicit).trim().toLowerCase();
            if ("short".equals(b) || "oa".equals(b) || "main".equals(b)) {
                return b;
            }
        }
        BigDecimal amount = parseAmount(payload.get("totalAmount"));
        BigDecimal oaThreshold = oaAmountThreshold == null ? new BigDecimal("10000") : oaAmountThreshold;
        if (amount != null && amount.compareTo(oaThreshold) >= 0) {
            return "oa";
        }
        // 未达 OA 阈值：一律短链（财务审核+回执 → 抄送 → 结束），避免 5千~1万误入财务总监主链
        return "short";
    }

    /** 财务已付后抄送并完结。 */
    private Map<String, Object> finishAfterPayment(String recordKey, String branch, String operator,
                                                   Map<String, Object> payloadHint) {
        cancelAllPendingTasks(recordKey);
        String useBranch = "short".equals(branch) ? "short" : ("oa".equals(branch) ? "short" : branch);
        if (!"short".equals(useBranch) && !"main".equals(useBranch)) {
            useBranch = "short";
        }
        String ccKey = "short".equals(useBranch) ? "cc_short" : "cc";
        String endKey = "short".equals(useBranch) ? "end_short" : "end";
        try {
            NodeMeta cc = requireNode(ccKey, useBranch);
            List<Assignee> ccUsers = resolveAssignees(cc.nodeKey, useBranch, payloadHint);
            if (ccUsers.isEmpty()) {
                ccUsers = usersByRoleCode("FINANCE");
            }
            Map<String, Object> notifyResult = notifyAssigneesPending(
                    recordKey, cc.nodeName, ccUsers, payloadHint);
            String notifyMsg = notifyResult.get("message") == null
                    ? "已抄送" : String.valueOf(notifyResult.get("message"));
            appendTimeline(recordKey, cc.nodeKey, cc.nodeName, "抄送", operator, notifyMsg);
        } catch (RuntimeException e) {
            log.warn("付款完结抄送跳过: dataId={}, err={}", recordKey, e.getMessage());
        }
        NodeMeta end;
        try {
            end = requireNode(endKey, useBranch);
        } catch (RuntimeException e) {
            end = new NodeMeta(endKey, "流程结束", "end");
        }
        appendTimeline(recordKey, end.nodeKey, end.nodeName, "流程结束", operator, "财务已付款，流程完结");
        appendDataLog(recordKey, "complete", operator, "财务已付款，流程完结");
        updateFormProcess(recordKey, "completed", end.nodeName, "", useBranch);
        return statusResult(recordKey, "completed", end.nodeName, "", useBranch, "财务已付款，流程已结束");
    }

    /**
     * 若单据进行中、非 OA、已有回执，且当前卡在高管/上传回执节点，则完结；否则返回 null。
     */
    private Map<String, Object> tryCompleteAfterPaid(String recordKey, String operator) {
        Map<String, Object> full = loadFullPayload(recordKey);
        if (full.isEmpty()) {
            return null;
        }
        String status = firstNonBlank(stringify(full.get("processStatus")), stringify(full.get("flowState")));
        if ("completed".equals(status) || "rejected".equals(status) || "流转完成".equals(status)) {
            return null;
        }
        if (!hasPaymentReceiptFromMap(full)) {
            return null;
        }
        if (shouldStartOaAfterFinance(full)) {
            return null;
        }
        String node = firstNonBlank(stringify(full.get("currentNode")), stringify(full.get("当前节点")));
        String nodeKey = resolveStuckNodeKey(recordKey, node);
        if (nodeKey == null) {
            return null;
        }
        String branch = firstNonBlank(stringify(full.get("branch")), stringify(full.get("processBranch")), "main");
        log.info("付款申请按已付回执自动完结: dataId={}, wasNode={}, operator={}", recordKey, node, operator);
        return finishAfterPayment(recordKey, branch, operator, full);
    }

    private String resolveStuckNodeKey(String recordKey, String currentNodeName) {
        if (!StringUtils.hasText(currentNodeName)) {
            return null;
        }
        String n = currentNodeName.trim();
        if (PAID_STUCK_NODES.contains(n)) {
            return n;
        }
        // 待办表里查当前 pending 节点
        List<Map<String, Object>> pending = jdbcTemplate.query(
                "SELECT node_key, node_name FROM biz_process_task "
                        + "WHERE biz_key = ? AND record_key = ? AND status = 'pending' LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("nodeKey", rs.getString("node_key"));
                    m.put("nodeName", rs.getString("node_name"));
                    return m;
                },
                BIZ_KEY, recordKey);
        if (!pending.isEmpty()) {
            String key = stringify(pending.get(0).get("nodeKey"));
            String name = stringify(pending.get(0).get("nodeName"));
            if (PAID_STUCK_NODES.contains(key) || PAID_STUCK_NODES.contains(name)) {
                return key;
            }
        }
        return null;
    }

    private boolean hasPaymentReceipt(String recordKey) {
        return hasPaymentReceiptFromMap(loadFullPayload(recordKey));
    }

    private static boolean hasPaymentReceiptFromMap(Map<String, Object> raw) {
        if (raw == null || raw.isEmpty()) {
            return false;
        }
        Object receipt = raw.get("paymentReceipt");
        if (receipt == null) {
            receipt = raw.get("付款回执单");
        }
        if (receipt == null) {
            return false;
        }
        if (receipt instanceof List) {
            return !((List<?>) receipt).isEmpty();
        }
        if (receipt instanceof Map) {
            return !((Map<?, ?>) receipt).isEmpty();
        }
        String s = String.valueOf(receipt).trim();
        return StringUtils.hasText(s) && !"[]".equals(s) && !"null".equalsIgnoreCase(s);
    }

    private String firstApproveNode(String branch) {
        return "short".equals(branch) ? "finance_audit_short" : "finance_audit";
    }

    private Map<String, Object> notifyAssigneesPending(String recordKey, String nodeName,
                                                       List<Assignee> assignees,
                                                       Map<String, Object> payload) {
        if (assignees == null || assignees.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("sent", 0);
            empty.put("message", "无抄送/审批人，未发钉钉");
            return empty;
        }
        List<Long> userIds = assignees.stream()
                .filter(a -> a != null && a.userId != null)
                .map(a -> a.userId)
                .collect(java.util.stream.Collectors.toList());
        String amount = payload == null ? "" : stringify(payload.get("totalAmount"));
        String applicant = payload == null ? "" : stringify(payload.get("applicant"));
        // 按钮走 /api 中转页（nginx 必达后端），避免侧栏直接打开 SPA 深链出现 nginx 404
        String encodedId;
        try {
            encodedId = java.net.URLEncoder.encode(recordKey, java.nio.charset.StandardCharsets.UTF_8.name());
        } catch (java.io.UnsupportedEncodingException e) {
            encodedId = recordKey;
        }
        String openUrl = frontendBaseUrl() + "/api/open/payment-application?id=" + encodedId;
        String sentAt = LocalDateTime.now().format(DT);
        String md = "### 业务结账付款申请\n\n"
                + "- 单号：`" + recordKey + "`\n"
                + "- 节点：**" + nodeName + "**\n"
                + (StringUtils.hasText(applicant) ? "- 申请人：" + applicant + "\n" : "")
                + (StringUtils.hasText(amount) ? "- 合计金额：**" + amount + " 元**\n" : "")
                + "\n请点击下方「查看详情」处理或查看。\n\n"
                + "打开地址：" + openUrl + "\n\n"
                + "<font color=\"#999999\">发送于 " + sentAt + "</font>\n";
        return dingtalkNotifyService.notifyUsersWithAction(
                userIds, "付款申请·" + nodeName, md, "查看详情", openUrl);
    }

    private String frontendBaseUrl() {
        String cb = frontendCallback == null ? "https://hxgc.cc/login" : frontendCallback.trim();
        int idx = cb.indexOf("/login");
        if (idx > 0) {
            return cb.substring(0, idx);
        }
        if (cb.endsWith("/")) {
            return cb.substring(0, cb.length() - 1);
        }
        return cb;
    }

    private NodeMeta requireNode(String nodeKey, String branch) {
        List<NodeMeta> list = jdbcTemplate.query(
                "SELECT node_key, node_name, node_type FROM biz_process_node "
                        + "WHERE biz_key = ? AND node_key = ? AND branch = ? LIMIT 1",
                (rs, i) -> new NodeMeta(rs.getString("node_key"), rs.getString("node_name"), rs.getString("node_type")),
                BIZ_KEY, nodeKey, branch);
        if (list.isEmpty()) {
            throw new RuntimeException("流程节点未配置: " + nodeKey + "/" + branch);
        }
        return list.get(0);
    }

    // ---------- utils ----------

    private static String joinNames(List<Assignee> assignees) {
        StringBuilder sb = new StringBuilder();
        for (Assignee a : assignees) {
            if (a == null || !StringUtils.hasText(a.name)) {
                continue;
            }
            if (sb.length() > 0) {
                sb.append('、');
            }
            sb.append(a.name);
        }
        return sb.toString();
    }

    private static String displayName(SysUser u) {
        if (u == null) {
            return "";
        }
        if (StringUtils.hasText(u.getNickname())) {
            return u.getNickname().trim();
        }
        return u.getUsername() == null ? "" : u.getUsername();
    }

    private static Long parseLong(String s) {
        if (!StringUtils.hasText(s)) {
            return null;
        }
        try {
            return Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static BigDecimal parseAmount(Object raw) {
        if (raw == null) {
            return null;
        }
        try {
            String s = String.valueOf(raw).replace(",", "").replace("元", "").trim();
            if (!StringUtils.hasText(s)) {
                return null;
            }
            return new BigDecimal(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static String stringify(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private static String firstNonBlank(String a, String b) {
        if (StringUtils.hasText(a)) {
            return a.trim();
        }
        return b;
    }

    private static JSONObject parseRaw(String rawData) {
        if (!StringUtils.hasText(rawData)) {
            return new JSONObject(true);
        }
        try {
            JSONObject obj = JSON.parseObject(rawData);
            return obj == null ? new JSONObject(true) : obj;
        } catch (Exception e) {
            return new JSONObject(true);
        }
    }

    private static final class NodeMeta {
        final String nodeKey;
        final String nodeName;
        final String nodeType;

        NodeMeta(String nodeKey, String nodeName, String nodeType) {
            this.nodeKey = nodeKey;
            this.nodeName = nodeName;
            this.nodeType = nodeType;
        }
    }

    private static final class Assignee {
        final Long userId;
        final String name;

        Assignee(Long userId, String name) {
            this.userId = userId;
            this.name = name;
        }
    }
}
