package com.zuantan.dismantling.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 成品/配件销售审批：发起待办、同意推进、驳回。
 * 流程：发起 → 销售(上传/提交即视为完成) → 库管 → 财务 → 副总经理 → 抄送 → 结束。
 * 导入或提交后直接进入「库管」待办，销售员无需再点通过。
 */
@Service
public class SalesApprovalService {

    public static final String[] CHAIN = {"start", "sales", "warehouse", "finance", "vice_gm", "cc", "end"};
    /** 提交后首个需人工审批的节点 */
    public static final String FIRST_APPROVE_NODE = "warehouse";

    private final JdbcTemplate jdbcTemplate;
    private final BizRecordMetaService bizRecordMetaService;
    private final SalesLedgerTransferService salesLedgerTransferService;

    public SalesApprovalService(JdbcTemplate jdbcTemplate,
                                BizRecordMetaService bizRecordMetaService,
                                SalesLedgerTransferService salesLedgerTransferService) {
        this.jdbcTemplate = jdbcTemplate;
        this.bizRecordMetaService = bizRecordMetaService;
        this.salesLedgerTransferService = salesLedgerTransferService;
    }

    public static boolean isSalesApproval(String bizKey) {
        return "finished-product-approval".equals(bizKey) || "part-approval".equals(bizKey);
    }

    /** 导入/提交后发起：写时间线 + 库管待办 + 运行时状态（可幂等，不重复写「发起流程」日志） */
    @Transactional
    public Map<String, Object> start(String bizKey, String recordKey, String operatorName,
                                     String currentNode, String processStatus) {
        return start(bizKey, recordKey, operatorName, currentNode, processStatus, false);
    }

    /**
     * @param forceRestart true=新建/导入覆盖旧流程（解决编号复用后仍挂着上一单审批动态）
     */
    @Transactional
    public Map<String, Object> start(String bizKey, String recordKey, String operatorName,
                                     String currentNode, String processStatus, boolean forceRestart) {
        if (!isSalesApproval(bizKey) || !StringUtils.hasText(recordKey)) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("started", 0);
            return empty;
        }
        String key = bizKey.trim();
        String record = recordKey.trim();
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";

        Map<String, Object> existing = getRuntime(key, record);
        if (existing != null && !forceRestart) {
            String st = existing.get("processStatus") == null ? "" : String.valueOf(existing.get("processStatus"));
            String cur = existing.get("currentNode") == null ? "" : String.valueOf(existing.get("currentNode"));
            // 已通过：不再重复发起；已驳回允许重新提交
            if (isPassedStatus(st)) {
                return statusResult(record, st, cur,
                        existing.get("currentHandler") == null ? "" : String.valueOf(existing.get("currentHandler")),
                        "流程已结束，跳过重复发起");
            }
            // 审批中且已在库管及之后：只保证待办存在，绝不重复记「发起流程」
            if (isProcessingStatus(st) && isAtOrAfterWarehouse(key, cur)) {
                ensurePendingForRuntime(key, record);
                dedupeStartLogs(key, record);
                Map<String, Object> rt = getRuntime(key, record);
                return statusResult(record,
                        rt == null ? st : String.valueOf(rt.get("processStatus")),
                        rt == null ? cur : String.valueOf(rt.get("currentNode")),
                        rt == null || rt.get("currentHandler") == null ? "" : String.valueOf(rt.get("currentHandler")),
                        "已在审批中，跳过重复发起");
            }
        }

        boolean rejectedRestart = !forceRestart && existing != null && isRejectedStatus(
                existing.get("processStatus") == null ? "" : String.valueOf(existing.get("processStatus")));
        boolean firstStart = forceRestart || !hasStartLog(key, record);
        if (forceRestart) {
            // 清掉旧时间线/待办，避免新单继承上一轮审批动态
            cancelAllPending(key, record);
            jdbcTemplate.update(
                    "DELETE FROM biz_process_timeline WHERE biz_key = ? AND record_key = ?",
                    key, record);
        }

        cancelAllPending(key, record);
        // 销售上传/提交即视为销售节点完成，首个待办直接落在库管
        NodeMeta first = requireApproveNode(key, FIRST_APPROVE_NODE);
        List<Assignee> assignees = resolveAssignees(key, first.nodeKey);
        if (assignees.isEmpty()) {
            throw new RuntimeException("库管节点未配置审批人，请检查种子账号/角色");
        }
        String handlers = joinNames(assignees);
        bizRecordMetaService.rebuildProcessTimeline(key, record, who, first.nodeName, "审批中", handlers);
        if (firstStart) {
            bizRecordMetaService.appendDataLog(key, record, "发起流程", who,
                    "销售上传/提交后自动进入库管审批");
        } else if (rejectedRestart) {
            bizRecordMetaService.appendDataLog(key, record, "重新提交", who,
                    "驳回后重新提交，再次进入库管审批");
        }
        dedupeStartLogs(key, record);
        createPendingTasks(key, record, first, assignees);
        upsertRuntime(key, record, "审批中", first.nodeName, handlers);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", record);
        result.put("processStatus", "审批中");
        result.put("currentNode", first.nodeName);
        result.put("currentHandler", handlers);
        result.put("message", rejectedRestart
                ? "已重新提交，当前节点：" + first.nodeName
                : "已发起审批，当前节点：" + first.nodeName);
        return result;
    }

    @Transactional
    public Map<String, Object> batchStart(String bizKey, List<String> recordKeys, String operatorName,
                                          String currentNode, String processStatus) {
        return batchStart(bizKey, recordKeys, operatorName, currentNode, processStatus, false);
    }

    @Transactional
    public Map<String, Object> batchStart(String bizKey, List<String> recordKeys, String operatorName,
                                          String currentNode, String processStatus, boolean forceRestart) {
        int started = 0;
        int failed = 0;
        if (recordKeys != null) {
            for (String rk : recordKeys) {
                if (!StringUtils.hasText(rk)) continue;
                try {
                    start(bizKey, rk, operatorName, currentNode, processStatus, forceRestart);
                    started++;
                } catch (Exception e) {
                    failed++;
                    // 便于排查导入发起失败（节点/审批人种子缺失等）
                    org.slf4j.LoggerFactory.getLogger(SalesApprovalService.class)
                            .warn("销售审批发起失败 bizKey={} recordKey={}: {}", bizKey, rk, e.getMessage());
                }
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("started", started);
        result.put("failed", failed);
        return result;
    }

    @Transactional
    public Map<String, Object> approve(String bizKey, String recordKey, Long userId,
                                       String operatorName, String remark) {
        requireSales(bizKey);
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        Map<String, Object> pending = findPendingTask(bizKey, recordKey.trim(), userId);
        if (pending == null) {
            throw new RuntimeException("当前没有待您处理的审批任务");
        }
        Long taskId = ((Number) pending.get("id")).longValue();
        String nodeKey = String.valueOf(pending.get("nodeKey"));
        String nodeName = String.valueOf(pending.get("nodeName"));
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";

        completeTask(taskId, "approve", remark);
        cancelSiblingPending(bizKey, recordKey.trim(), nodeKey, taskId);
        bizRecordMetaService.appendDataLog(bizKey, recordKey.trim(), "同意", who,
                nodeName + " 通过" + (StringUtils.hasText(remark) ? ("：" + remark.trim()) : ""));

        return advance(bizKey, recordKey.trim(), nodeKey, who);
    }

    @Transactional
    public Map<String, Object> reject(String bizKey, String recordKey, Long userId,
                                      String operatorName, String remark) {
        requireSales(bizKey);
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        Map<String, Object> pending = findPendingTask(bizKey, recordKey.trim(), userId);
        if (pending == null) {
            throw new RuntimeException("当前没有待您处理的审批任务");
        }
        Long taskId = ((Number) pending.get("id")).longValue();
        String nodeKey = String.valueOf(pending.get("nodeKey"));
        String nodeName = String.valueOf(pending.get("nodeName"));
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";

        completeTask(taskId, "reject", remark);
        cancelAllPending(bizKey, recordKey.trim());
        bizRecordMetaService.appendDataLog(bizKey, recordKey.trim(), "驳回", who,
                nodeName + " 驳回" + (StringUtils.hasText(remark) ? ("：" + remark.trim()) : ""));
        // 重建流程动态为「已驳回」，避免界面仍显示审批中/处理中
        bizRecordMetaService.rebuildProcessTimeline(
                bizKey, recordKey.trim(), who, nodeName, "已驳回", who);
        upsertRuntime(bizKey, recordKey.trim(), "已驳回", nodeName, "");

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", recordKey.trim());
        result.put("processStatus", "已驳回");
        result.put("currentNode", nodeName);
        result.put("currentHandler", "");
        result.put("message", "已驳回，可修改后重新提交");
        return result;
    }

    public List<Map<String, Object>> listMyTodos(String bizKey, Long userId) {
        return listMyTasks(bizKey, userId, true);
    }

    /** 我已办理（同意/驳回）过的销售审批任务 */
    public List<Map<String, Object>> listMyProcessed(String bizKey, Long userId) {
        return listMyTasks(bizKey, userId, false);
    }

    private List<Map<String, Object>> listMyTasks(String bizKey, Long userId, boolean pendingOnly) {
        if (userId == null) return new ArrayList<>();
        String sql = "SELECT id, biz_key, record_key, node_key, node_name, branch, assignee_user_id, "
                + "assignee_name, status, action, created_at, acted_at FROM biz_process_task "
                + "WHERE assignee_user_id = ? ";
        List<Object> args = new ArrayList<>();
        args.add(userId);
        if (pendingOnly) {
            sql += "AND status = 'pending' ";
        } else {
            sql += "AND status = 'done' AND action IN ('approve','reject') ";
        }
        if (StringUtils.hasText(bizKey)) {
            sql += "AND biz_key = ? ";
            args.add(bizKey.trim());
        } else {
            sql += "AND biz_key IN ('finished-product-approval','part-approval') ";
        }
        sql += pendingOnly ? "ORDER BY id DESC" : "ORDER BY COALESCE(acted_at, created_at) DESC, id DESC";
        return jdbcTemplate.query(sql, args.toArray(), (rs, i) -> {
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
                    ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
            row.put("actedAt", rs.getTimestamp("acted_at") == null
                    ? null : rs.getTimestamp("acted_at").toLocalDateTime().toString().replace('T', ' '));
            return row;
        });
    }

    /** 打开详情/日志时清理重复的「发起流程」记录 */
    public void cleanupDuplicateStartLogs(String bizKey, String recordKey) {
        if (!isSalesApproval(bizKey) || !StringUtils.hasText(recordKey)) return;
        dedupeStartLogs(bizKey, recordKey.trim());
    }

    /**
     * 解析可操作态：优先主 recordKey（业务编号）。
     * 仅当主 key 无任何 runtime/timeline/task 时，才回退 altKeys，避免新单串到旧流程。
     */
    public Map<String, Object> resolveCanAct(String bizKey, String recordKey, String altKeysCsv, Long userId) {
        String primary = StringUtils.hasText(recordKey) ? recordKey.trim() : "";
        Map<String, Object> primaryRt = StringUtils.hasText(primary) ? getRuntime(bizKey, primary) : null;
        boolean primaryHasTrace = primaryRt != null
                || (StringUtils.hasText(primary) && hasTimelineOrTask(bizKey, primary));

        String effective = primary;
        Map<String, Object> rt = primaryRt;

        if (!primaryHasTrace && StringUtils.hasText(altKeysCsv)) {
            for (String p : altKeysCsv.split(",")) {
                if (!StringUtils.hasText(p)) continue;
                String s = p.trim();
                if (!StringUtils.hasText(s) || s.equals(primary)) continue;
                Map<String, Object> found = getRuntime(bizKey, s);
                if (found != null) {
                    effective = s;
                    rt = found;
                    break;
                }
                if (findPendingTask(bizKey, s, userId) != null) {
                    effective = s;
                    break;
                }
            }
        }

        if (!StringUtils.hasText(effective)) {
            effective = primary;
        }
        boolean ok = StringUtils.hasText(effective) && hasPendingTask(bizKey, effective, userId);
        if (rt == null && StringUtils.hasText(effective)) {
            rt = getRuntime(bizKey, effective);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("canAct", ok);
        m.put("recordKey", effective);
        // 只有 effective 就是主编号（或主编号本就无流程）时才回写状态，防止把别的单状态盖到当前单
        if (rt != null && (effective.equals(primary) || !primaryHasTrace)) {
            m.put("processStatus", rt.get("processStatus"));
            m.put("currentNode", rt.get("currentNode"));
            m.put("currentHandler", rt.get("currentHandler"));
        }
        return m;
    }

    private boolean hasTimelineOrTask(String bizKey, String recordKey) {
        Integer tl = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_process_timeline WHERE biz_key = ? AND record_key = ?",
                Integer.class, bizKey, recordKey);
        if (tl != null && tl > 0) return true;
        Integer tk = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_process_task WHERE biz_key = ? AND record_key = ?",
                Integer.class, bizKey, recordKey);
        return tk != null && tk > 0;
    }

    public boolean hasPendingTask(String bizKey, String recordKey, Long userId) {
        if (StringUtils.hasText(recordKey)) {
            dedupeStartLogs(bizKey, recordKey.trim());
        }
        if (findPendingTask(bizKey, recordKey, userId) != null) {
            return true;
        }
        // 补偿：运行时仍在审批中但无 pending 任务时，按当前节点补建待办
        ensurePendingForRuntime(bizKey, recordKey);
        return findPendingTask(bizKey, recordKey, userId) != null;
    }

    private void ensurePendingForRuntime(String bizKey, String recordKey) {
        if (!isSalesApproval(bizKey) || !StringUtils.hasText(recordKey)) return;
        Map<String, Object> rt = getRuntime(bizKey, recordKey);
        if (rt == null) return;
        String status = rt.get("processStatus") == null ? "" : String.valueOf(rt.get("processStatus"));
        if (!("审批中".equals(status) || "processing".equalsIgnoreCase(status) || "处理中".equals(status))) {
            return;
        }
        Integer pending = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_process_task WHERE biz_key = ? AND record_key = ? AND status = 'pending'",
                Integer.class, bizKey, recordKey.trim());
        if (pending != null && pending > 0) return;
        String nodeName = rt.get("currentNode") == null ? "" : String.valueOf(rt.get("currentNode"));
        NodeMeta node = findNodeByName(bizKey, nodeName);
        // 历史单据停在「销售」：按新规则迁到库管，销售无需再审
        if (node != null && "sales".equals(node.nodeKey)) {
            node = findNode(bizKey, FIRST_APPROVE_NODE);
        }
        if (node == null || !"approve".equals(node.nodeType)) {
            node = findNode(bizKey, FIRST_APPROVE_NODE);
        }
        if (node == null || !"approve".equals(node.nodeType)) return;
        List<Assignee> assignees = resolveAssignees(bizKey, node.nodeKey);
        if (assignees.isEmpty()) return;
        createPendingTasks(bizKey, recordKey.trim(), node, assignees);
        upsertRuntime(bizKey, recordKey.trim(), "审批中", node.nodeName, joinNames(assignees));
    }

    private NodeMeta findNodeByName(String bizKey, String nodeName) {
        if (!StringUtils.hasText(nodeName)) return null;
        List<NodeMeta> list = jdbcTemplate.query(
                "SELECT node_key, node_name, node_type, sort_order FROM biz_process_node "
                        + "WHERE biz_key = ? AND branch = 'main' ORDER BY sort_order, id",
                (rs, i) -> new NodeMeta(
                        rs.getString("node_key"),
                        rs.getString("node_name"),
                        rs.getString("node_type"),
                        rs.getInt("sort_order")),
                bizKey);
        for (NodeMeta n : list) {
            if (nodeName.equals(n.nodeName) || nodeName.contains(n.nodeName) || n.nodeName.contains(nodeName)) {
                return n;
            }
        }
        return null;
    }

    public Map<String, Object> getRuntime(String bizKey, String recordKey) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return null;
        }
        List<Map<String, Object>> rows = jdbcTemplate.query(
                "SELECT process_status, current_node, current_handler FROM biz_process_runtime "
                        + "WHERE biz_key = ? AND record_key = ? LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("processStatus", rs.getString("process_status"));
                    m.put("currentNode", rs.getString("current_node"));
                    m.put("currentHandler", rs.getString("current_handler"));
                    return m;
                },
                bizKey.trim(), recordKey.trim());
        return rows.isEmpty() ? null : rows.get(0);
    }

    public void overlayRuntime(String bizKey, String recordKey, Map<String, Object> item) {
        if (item == null) return;
        // 有业务编号时只认编号上的流程，绝不回退到 id/dataId（否则新单会串到旧审批）
        String code = item.get("code") == null ? "" : String.valueOf(item.get("code")).trim();
        Map<String, Object> rt = null;
        if (StringUtils.hasText(code)) {
            rt = getRuntime(bizKey, code);
        } else if (StringUtils.hasText(recordKey)) {
            rt = getRuntime(bizKey, recordKey.trim());
        }
        if (rt == null && !StringUtils.hasText(code)) {
            for (String rk : candidateRecordKeys(item)) {
                rt = getRuntime(bizKey, rk);
                if (rt != null) break;
            }
        }
        if (rt == null) return;
        if (rt.get("processStatus") != null) item.put("processStatus", rt.get("processStatus"));
        if (rt.get("currentNode") != null) item.put("currentNode", rt.get("currentNode"));
        if (rt.get("currentHandler") != null) item.put("currentHandler", rt.get("currentHandler"));
    }

    /** 销售审批候选 recordKey：编号优先，兼容历史 dataId/id */
    public static List<String> candidateRecordKeys(Map<String, Object> item) {
        List<String> keys = new ArrayList<>();
        if (item == null) return keys;
        Object[] vals = {item.get("code"), item.get("dataId"), item.get("id"), item.get("key")};
        for (Object v : vals) {
            if (v == null) continue;
            String s = String.valueOf(v).trim();
            if (!StringUtils.hasText(s) || keys.contains(s)) continue;
            keys.add(s);
        }
        return keys;
    }

    // ---------- internals ----------

    private Map<String, Object> advance(String bizKey, String recordKey, String currentNodeKey, String operator) {
        int idx = -1;
        for (int i = 0; i < CHAIN.length; i++) {
            if (CHAIN[i].equals(currentNodeKey)) {
                idx = i;
                break;
            }
        }
        if (idx < 0) {
            throw new RuntimeException("未知节点: " + currentNodeKey);
        }
        for (int i = idx + 1; i < CHAIN.length; i++) {
            String nextKey = CHAIN[i];
            NodeMeta next = findNode(bizKey, nextKey);
            if (next == null) continue;
            if ("end".equals(next.nodeType)) {
                insertTimeline(bizKey, recordKey, next.nodeKey, next.nodeName, "流程结束", operator, "审批完成");
                upsertRuntime(bizKey, recordKey, "已通过", next.nodeName, "");
                salesLedgerTransferService.transferOnApproved(bizKey, recordKey, operator);
                return statusResult(recordKey, "已通过", next.nodeName, "", "流程已结束，已写入销售台账");
            }
            if ("cc".equals(next.nodeType)) {
                insertTimeline(bizKey, recordKey, next.nodeKey, next.nodeName, "已抄送", operator, "抄送相关人员");
                continue;
            }
            if (!"approve".equals(next.nodeType)) continue;
            List<Assignee> assignees = resolveAssignees(bizKey, next.nodeKey);
            if (assignees.isEmpty()) {
                throw new RuntimeException("下一节点无法解析审批人：" + next.nodeName);
            }
            String handlers = joinNames(assignees);
            createPendingTasks(bizKey, recordKey, next, assignees);
            upsertRuntime(bizKey, recordKey, "审批中", next.nodeName, handlers);
            bizRecordMetaService.rebuildProcessTimeline(
                    bizKey, recordKey, operator, next.nodeName, "审批中", handlers);
            return statusResult(recordKey, "审批中", next.nodeName, handlers, "已通过，进入：" + next.nodeName);
        }
        upsertRuntime(bizKey, recordKey, "已通过", "流程结束", "");
        salesLedgerTransferService.transferOnApproved(bizKey, recordKey, operator);
        return statusResult(recordKey, "已通过", "流程结束", "", "流程已结束，已写入销售台账");
    }

    private Map<String, Object> statusResult(String recordKey, String processStatus, String currentNode,
                                             String currentHandler, String message) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", recordKey);
        result.put("processStatus", processStatus);
        result.put("currentNode", currentNode);
        result.put("currentHandler", currentHandler);
        result.put("message", message);
        return result;
    }

    private void requireSales(String bizKey) {
        if (!isSalesApproval(bizKey)) {
            throw new RuntimeException("不支持的业务类型: " + bizKey);
        }
    }

    private NodeMeta requireApproveNode(String bizKey, String nodeKey) {
        NodeMeta n = findNode(bizKey, nodeKey);
        if (n == null) {
            throw new RuntimeException("流程节点不存在: " + nodeKey);
        }
        return n;
    }

    private NodeMeta findNode(String bizKey, String nodeKey) {
        List<NodeMeta> list = jdbcTemplate.query(
                "SELECT node_key, node_name, node_type, sort_order FROM biz_process_node "
                        + "WHERE biz_key = ? AND node_key = ? AND branch = 'main' LIMIT 1",
                (rs, i) -> new NodeMeta(
                        rs.getString("node_key"),
                        rs.getString("node_name"),
                        rs.getString("node_type"),
                        rs.getInt("sort_order")),
                bizKey, nodeKey);
        return list.isEmpty() ? null : list.get(0);
    }

    private List<Assignee> resolveAssignees(String bizKey, String nodeKey) {
        List<Map<String, Object>> rules = jdbcTemplate.query(
                "SELECT resolve_type, resolve_value FROM biz_process_assignee "
                        + "WHERE biz_key = ? AND node_key = ? AND branch = 'main' ORDER BY sort_order, id",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("type", rs.getString("resolve_type"));
                    m.put("value", rs.getString("resolve_value"));
                    return m;
                },
                bizKey, nodeKey);
        List<Assignee> out = new ArrayList<>();
        for (Map<String, Object> rule : rules) {
            String type = String.valueOf(rule.get("type"));
            String value = rule.get("value") == null ? "" : String.valueOf(rule.get("value"));
            if ("role_code".equals(type)) {
                out.addAll(usersByRole(value));
            } else if ("fixed_user".equals(type) || "username".equals(type)) {
                Assignee a = userByUsername(value);
                if (a != null) out.add(a);
            }
        }
        Map<Long, Assignee> uniq = new LinkedHashMap<>();
        for (Assignee a : out) {
            if (a != null && a.userId != null) uniq.putIfAbsent(a.userId, a);
        }
        return new ArrayList<>(uniq.values());
    }

    private List<Assignee> usersByRole(String roleCode) {
        if (!StringUtils.hasText(roleCode)) return new ArrayList<>();
        // 超管走代批逻辑，不进入节点审批人列表，避免「当前负责人」刷成一长串
        return jdbcTemplate.query(
                "SELECT u.id, u.nickname, u.username FROM sys_user u "
                        + "INNER JOIN sys_user_role ur ON ur.user_id = u.id "
                        + "INNER JOIN sys_role r ON r.id = ur.role_id "
                        + "WHERE r.code = ? AND (u.status IS NULL OR u.status = 1) "
                        + "AND (u.role IS NULL OR u.role <> 'SUPER_ADMIN')",
                (rs, i) -> new Assignee(
                        rs.getLong("id"),
                        firstNonBlank(rs.getString("nickname"), rs.getString("username"))),
                roleCode.trim());
    }

    private Assignee userByUsername(String username) {
        if (!StringUtils.hasText(username)) return null;
        List<Assignee> list = jdbcTemplate.query(
                "SELECT id, nickname, username FROM sys_user WHERE username = ? AND (status IS NULL OR status = 1) LIMIT 1",
                (rs, i) -> new Assignee(
                        rs.getLong("id"),
                        firstNonBlank(rs.getString("nickname"), rs.getString("username"))),
                username.trim());
        return list.isEmpty() ? null : list.get(0);
    }

    private void createPendingTasks(String bizKey, String recordKey, NodeMeta node, List<Assignee> assignees) {
        for (Assignee a : assignees) {
            jdbcTemplate.update(
                    "INSERT INTO biz_process_task "
                            + "(biz_key, record_key, node_key, node_name, branch, assignee_user_id, assignee_name, status) "
                            + "VALUES (?,?,?,?, 'main', ?, ?, 'pending')",
                    bizKey, recordKey, node.nodeKey, node.nodeName, a.userId, a.name);
        }
    }

    private Map<String, Object> findPendingTask(String bizKey, String recordKey, Long userId) {
        if (userId == null || !StringUtils.hasText(recordKey)) return null;
        // 超管：可代办当前任意 pending 任务
        boolean superAdmin = isSuperAdmin(userId);
        String sql = "SELECT id, node_key, node_name, branch FROM biz_process_task "
                + "WHERE biz_key = ? AND record_key = ? AND status = 'pending' ";
        List<Object> args = new ArrayList<>();
        args.add(bizKey);
        args.add(recordKey.trim());
        if (!superAdmin) {
            sql += "AND assignee_user_id = ? ";
            args.add(userId);
        }
        sql += "ORDER BY id ASC LIMIT 1";
        List<Map<String, Object>> rows = jdbcTemplate.query(sql, args.toArray(), (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", rs.getLong("id"));
            m.put("nodeKey", rs.getString("node_key"));
            m.put("nodeName", rs.getString("node_name"));
            m.put("branch", rs.getString("branch"));
            return m;
        });
        return rows.isEmpty() ? null : rows.get(0);
    }

    private boolean isSuperAdmin(Long userId) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_user WHERE id = ? AND role = 'SUPER_ADMIN'",
                Integer.class, userId);
        return n != null && n > 0;
    }

    private void completeTask(Long taskId, String action, String remark) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'done', action = ?, remark = ?, acted_at = NOW() WHERE id = ?",
                action, remark, taskId);
    }

    private void cancelSiblingPending(String bizKey, String recordKey, String nodeKey, Long keepId) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'cancelled' "
                        + "WHERE biz_key = ? AND record_key = ? AND node_key = ? AND status = 'pending' AND id <> ?",
                bizKey, recordKey, nodeKey, keepId);
    }

    private void cancelAllPending(String bizKey, String recordKey) {
        jdbcTemplate.update(
                "UPDATE biz_process_task SET status = 'cancelled' "
                        + "WHERE biz_key = ? AND record_key = ? AND status = 'pending'",
                bizKey, recordKey);
    }

    private void insertTimeline(String bizKey, String recordKey, String nodeKey, String nodeName,
                                String action, String operator, String remark) {
        jdbcTemplate.update(
                "INSERT INTO biz_process_timeline "
                        + "(biz_key, record_key, node_key, node_name, action, operator_name, remark) "
                        + "VALUES (?,?,?,?,?,?,?)",
                bizKey, recordKey, nodeKey, nodeName, action, operator, remark);
    }

    private void upsertRuntime(String bizKey, String recordKey, String processStatus,
                               String currentNode, String currentHandler) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_process_runtime WHERE biz_key = ? AND record_key = ?",
                Integer.class, bizKey, recordKey);
        if (exists != null && exists > 0) {
            jdbcTemplate.update(
                    "UPDATE biz_process_runtime SET process_status = ?, current_node = ?, current_handler = ?, "
                            + "updated_at = NOW() WHERE biz_key = ? AND record_key = ?",
                    processStatus, currentNode, currentHandler, bizKey, recordKey);
        } else {
            jdbcTemplate.update(
                    "INSERT INTO biz_process_runtime (biz_key, record_key, process_status, current_node, current_handler) "
                            + "VALUES (?,?,?,?,?)",
                    bizKey, recordKey, processStatus, currentNode, currentHandler);
        }
    }

    private static String joinNames(List<Assignee> list) {
        StringBuilder sb = new StringBuilder();
        for (Assignee a : list) {
            if (a == null || !StringUtils.hasText(a.name)) continue;
            if (sb.length() > 0) sb.append('、');
            sb.append(a.name);
        }
        return sb.toString();
    }

    private static boolean isProcessingStatus(String status) {
        String s = status == null ? "" : status.trim();
        return "审批中".equals(s) || "processing".equalsIgnoreCase(s) || "处理中".equals(s) || "进行中".equals(s);
    }

    private static boolean isPassedStatus(String status) {
        String s = status == null ? "" : status.trim();
        return "已通过".equals(s) || "已完成".equals(s)
                || "completed".equalsIgnoreCase(s)
                || s.contains("流转完成") || s.contains("手动结束");
    }

    private static boolean isRejectedStatus(String status) {
        String s = status == null ? "" : status.trim();
        return "已驳回".equals(s) || "rejected".equalsIgnoreCase(s) || s.contains("驳回") || s.contains("否决");
    }

    /** 当前节点是否已到库管或更后（含抄送/结束）。 */
    private boolean isAtOrAfterWarehouse(String bizKey, String nodeName) {
        if (!StringUtils.hasText(nodeName)) return false;
        String n = nodeName.trim();
        if ("库管".equals(n) || n.contains("库管") || "财务".equals(n) || n.contains("财务")
                || n.contains("副总") || n.contains("抄送") || n.contains("结束")) {
            return true;
        }
        NodeMeta node = findNodeByName(bizKey, n);
        if (node == null) return false;
        int idx = -1;
        int wh = -1;
        for (int i = 0; i < CHAIN.length; i++) {
            if (CHAIN[i].equals(node.nodeKey)) idx = i;
            if ("warehouse".equals(CHAIN[i])) wh = i;
        }
        return idx >= 0 && wh >= 0 && idx >= wh;
    }

    private boolean hasStartLog(String bizKey, String recordKey) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_data_log WHERE biz_key = ? AND record_key = ? AND action = '发起流程'",
                Integer.class, bizKey, recordKey);
        return n != null && n > 0;
    }

    /** 同一单据只保留最早一条「发起流程」日志，清理历史重复。 */
    private void dedupeStartLogs(String bizKey, String recordKey) {
        List<Long> ids = jdbcTemplate.query(
                "SELECT id FROM biz_data_log WHERE biz_key = ? AND record_key = ? AND action = '发起流程' ORDER BY id ASC",
                (rs, i) -> rs.getLong(1),
                bizKey, recordKey);
        if (ids.size() <= 1) return;
        for (int i = 1; i < ids.size(); i++) {
            jdbcTemplate.update("DELETE FROM biz_data_log WHERE id = ?", ids.get(i));
        }
    }

    private static String firstNonBlank(String a, String b) {
        if (StringUtils.hasText(a)) return a.trim();
        if (StringUtils.hasText(b)) return b.trim();
        return "";
    }

    private static class NodeMeta {
        final String nodeKey;
        final String nodeName;
        final String nodeType;
        final int sortOrder;

        NodeMeta(String nodeKey, String nodeName, String nodeType, int sortOrder) {
            this.nodeKey = nodeKey;
            this.nodeName = nodeName;
            this.nodeType = nodeType;
            this.sortOrder = sortOrder;
        }
    }

    private static class Assignee {
        final Long userId;
        final String name;

        Assignee(Long userId, String name) {
            this.userId = userId;
            this.name = name;
        }
    }
}
