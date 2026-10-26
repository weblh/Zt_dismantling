package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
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
 * 散户业务结账付款申请：&lt;5000 短链；≥1 万晋商散户 OA（不走系统内审批）；其余主链。
 * OA 路径不发本系统工作通知（避免与钉钉 OA 通知重复）。
 */
@Service
public class PaymentApplicationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentApplicationService.class);
    private static final String BIZ_KEY = "payment-application";
    private static final String FORM_NAME = "业务结账付款申请";
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 主链推进顺序（不含 start） */
    private static final List<String> MAIN_CHAIN = Arrays.asList(
            "finance_audit", "cfo", "vice_gm", "gm", "gc_gm", "upload_receipt", "cc", "end");
    /** 短链推进顺序（不含 start） */
    private static final List<String> SHORT_CHAIN = Arrays.asList(
            "finance_audit_short", "cc_short", "end_short");
    /** 金额低于此阈值走短链（元）；payload.branch 可覆盖 */
    private static final BigDecimal SHORT_AMOUNT_THRESHOLD = new BigDecimal("5000");

    private final JdbcTemplate jdbcTemplate;
    private final JdyFormDataMapper jdyFormDataMapper;
    private final SysUserMapper sysUserMapper;
    private final DingtalkNotifyService dingtalkNotifyService;
    private final BizOaInstanceService bizOaInstanceService;

    @Value("${dingtalk.payment.oa-amount-threshold:10000}")
    private BigDecimal oaAmountThreshold;

    public PaymentApplicationService(JdbcTemplate jdbcTemplate,
                                     JdyFormDataMapper jdyFormDataMapper,
                                     SysUserMapper sysUserMapper,
                                     DingtalkNotifyService dingtalkNotifyService,
                                     BizOaInstanceService bizOaInstanceService) {
        this.jdbcTemplate = jdbcTemplate;
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.sysUserMapper = sysUserMapper;
        this.dingtalkNotifyService = dingtalkNotifyService;
        this.bizOaInstanceService = bizOaInstanceService;
    }

    /**
     * 本系统本地提交并启动流程：写单据、时间线、首个待办。
     * 金额 ≥ OA 阈值时改为发起钉钉「资金付款申请」OA，本系统仅留痕。
     */
    @Transactional
    public Map<String, Object> submitToJdy(Map<String, Object> payload, String operator, Long operatorUserId) {
        if (payload == null) {
            payload = new LinkedHashMap<>();
        }
        String dataId = "local-pay-" + System.currentTimeMillis();
        String branch = resolveBranch(payload);

        if ("oa".equals(branch)) {
            return submitViaDingtalkOa(dataId, payload, operator, operatorUserId);
        }

        String firstNodeKey = firstApproveNode(branch);
        NodeMeta firstNode = requireNode(firstNodeKey, branch);
        List<Assignee> assignees = resolveAssignees(firstNodeKey, branch, payload);
        if (assignees.isEmpty()) {
            throw new RuntimeException("无法解析审批人，请先配置节点审批人映射或审批角色用户：" + firstNode.nodeName);
        }

        String handlerNames = joinNames(assignees);
        persistFormRow(dataId, payload, operator, "processing", firstNode.nodeName, handlerNames, branch);
        seedProcessTimeline(dataId, operator, payload);
        createPendingTasks(dataId, firstNode, branch, assignees);
        notifyAssigneesPending(dataId, firstNode.nodeName, assignees, payload);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("message", "已在本系统提交并启动流程（未向简道云发送数据）");
        result.put("processStatus", "processing");
        result.put("currentNode", firstNode.nodeName);
        result.put("currentHandler", handlerNames);
        result.put("branch", branch);
        log.info("付款申请已本地提交: dataId={}, operator={}, node={}, handlers={}",
                dataId, operator, firstNode.nodeName, handlerNames);
        return result;
    }

    /**
     * 散户 ≥1 万：发起晋商「散户收车付款申请」OA，不走系统内审批、不发本系统工作通知。
     */
    private Map<String, Object> submitViaDingtalkOa(String dataId, Map<String, Object> payload,
                                                    String operator, Long operatorUserId) {
        String processCode = BizOaInstanceService.retailProcessCode();
        String oaFormTitle = DingtalkFormType.RETAIL_VEHICLE_PAYMENT_TITLE;
        List<JSONObject> formValues = buildOaFormValues(payload);
        String processInstanceId = bizOaInstanceService.startOa(
                BIZ_KEY, dataId, "retail_pay", processCode, oaFormTitle, operatorUserId, formValues);

        payload.put("dingtalkProcessInstanceId", processInstanceId);
        payload.put("dingtalkProcessCode", processCode);
        payload.put("oaFormTitle", oaFormTitle);
        payload.put("paymentChannel", "retail");
        String nodeName = "钉钉OA·" + oaFormTitle;
        SysUser originator = operatorUserId == null ? null : sysUserMapper.selectById(operatorUserId);
        persistFormRow(dataId, payload, operator, "processing", nodeName,
                displayName(originator), "oa");
        seedProcessTimeline(dataId, operator, payload);
        appendTimeline(dataId, "oa_submit", nodeName, "发起钉钉OA", operator,
                "已发起钉钉审批 instanceId=" + processInstanceId);
        appendDataLog(dataId, "oa_submit", operator, "钉钉OA " + oaFormTitle + ": " + processInstanceId);
        // OA 路径：不发本系统工作通知（钉钉 OA 会自行通知审批人）

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("processStatus", "processing");
        result.put("currentNode", nodeName);
        result.put("currentHandler", displayName(originator));
        result.put("branch", "oa");
        result.put("dingtalkProcessInstanceId", processInstanceId);
        result.put("oaFormTitle", oaFormTitle);
        result.put("message", "合计金额≥" + oaAmountThreshold.stripTrailingZeros().toPlainString()
                + " 元，已发起钉钉「" + oaFormTitle + "」（不走系统内审批）");
        log.info("散户付款已走晋商OA: dataId={}, instanceId={}, operator={}",
                dataId, processInstanceId, operator);
        return result;
    }

    /** OA 写回散户付款申请状态。 */
    @Transactional
    public void applyOaResult(String dataId, String approvalResult) {
        JdyFormData row = jdyFormDataMapper.selectOne(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .eq(JdyFormData::getDataId, dataId)
                        .last("LIMIT 1"));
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
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);
        appendTimeline(dataId, "oa_result", "钉钉OA", next, "钉钉", "OA结果=" + approvalResult);
    }

    public Map<String, Object> oaDetail(String dataId) {
        return bizOaInstanceService.getDetailForRecord(BIZ_KEY, dataId);
    }

    @Transactional
    public Map<String, Object> approve(String recordKey, Long userId, String operatorName, String remark) {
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

        completeTask(taskId, "approve", remark);
        cancelSiblingPendingTasks(recordKey, nodeKey, taskId);
        appendTimeline(recordKey, nodeKey, nodeName, "同意", who,
                StringUtils.hasText(remark) ? remark.trim() : "审批通过");
        appendDataLog(recordKey, "approve", who, nodeName + " 通过");

        return advanceAfterApprove(recordKey, nodeKey, branch, who, loadPayloadHint(recordKey));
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
        if (userId == null) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, biz_key, record_key, node_key, node_name, branch, assignee_user_id, assignee_name, "
                        + "status, created_at FROM biz_process_task "
                        + "WHERE biz_key = ? AND assignee_user_id = ? AND status = 'pending' ORDER BY id DESC",
                (rs, i) -> {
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
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().format(DT));
                    return row;
                },
                BIZ_KEY, userId);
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
        String appId = JdyBusinessForms.APP_ID;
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
        raw.put("submitter", operator);
        raw.put("createTime", now);
        raw.put("updateTime", now);

        JdyFormData row = new JdyFormData();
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
        row.setSyncedAt(LocalDateTime.now());
        row.setUpdatedAt(LocalDateTime.now());
        jdyFormDataMapper.insert(row);
    }

    private void updateFormProcess(String dataId, String processStatus, String currentNode,
                                   String currentHandler, String branch) {
        JdyFormData row = jdyFormDataMapper.selectOne(new LambdaQueryWrapper<JdyFormData>()
                .eq(JdyFormData::getDataId, dataId)
                .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                .last("LIMIT 1"));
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
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(now);
        row.setUpdatedAt(LocalDateTime.now());
        jdyFormDataMapper.updateById(row);
    }

    private Map<String, Object> loadPayloadHint(String dataId) {
        Map<String, Object> hint = new LinkedHashMap<>();
        JdyFormData row = jdyFormDataMapper.selectOne(new LambdaQueryWrapper<JdyFormData>()
                .eq(JdyFormData::getDataId, dataId)
                .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                .last("LIMIT 1"));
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
        return hint;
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
     * 分支：short（&lt;5000）/ oa（≥OA阈值，默认1万）/ main（其余）。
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
        if (amount != null && amount.compareTo(SHORT_AMOUNT_THRESHOLD) < 0) {
            return "short";
        }
        return "main";
    }

    private String firstApproveNode(String branch) {
        return "short".equals(branch) ? "finance_audit_short" : "finance_audit";
    }

    private List<JSONObject> buildOaFormValues(Map<String, Object> payload) {
        List<JSONObject> values = new ArrayList<>();
        addFormValue(values, "部门", stringify(payload.get("department")));
        addFormValue(values, "付款事由", firstNonBlank(
                stringify(payload.get("paymentReason")),
                "业务结账付款申请 " + firstNonBlank(stringify(payload.get("date")), "")));
        String amount = stringify(payload.get("totalAmount"));
        addFormValue(values, "总金额", amount);
        addFormValue(values, "合计金额", amount);
        String payType = stringify(payload.get("paymentMethod"));
        if ("cash".equalsIgnoreCase(payType)) {
            payType = "现金";
        } else if ("transfer".equalsIgnoreCase(payType) || "bank".equalsIgnoreCase(payType)) {
            payType = "转账";
        }
        addFormValue(values, "付款类型", payType);
        addFormValue(values, "收款单位", stringify(payload.get("payeeName1")));
        addFormValue(values, "收款账号", firstNonBlank(
                stringify(payload.get("bankAccount1")), stringify(payload.get("payeeAccount1"))));
        addFormValue(values, "开户行", stringify(payload.get("bankName1")));
        return values;
    }

    private static void addFormValue(List<JSONObject> values, String name, String value) {
        if (!StringUtils.hasText(name) || !StringUtils.hasText(value)) {
            return;
        }
        JSONObject item = new JSONObject();
        item.put("name", name);
        item.put("value", value.trim());
        values.add(item);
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
        String md = "### 业务结账付款申请\n\n"
                + "- 单号：`" + recordKey + "`\n"
                + "- 节点：**" + nodeName + "**\n"
                + (StringUtils.hasText(applicant) ? "- 申请人：" + applicant + "\n" : "")
                + (StringUtils.hasText(amount) ? "- 合计金额：**" + amount + " 元**\n" : "")
                + "\n请登录管理后台处理或查看。";
        return dingtalkNotifyService.notifyUsers(userIds, "付款申请·" + nodeName, md);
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
