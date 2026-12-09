package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 通用业务记录侧栏：数据日志 / 评论 / 流程节点与动态（按 biz_key + record_key）。
 */
@Service
public class BizRecordMetaService {

    private final JdbcTemplate jdbcTemplate;
    private final JdyMirrorRepository mirrorRepository;

    public BizRecordMetaService(JdbcTemplate jdbcTemplate, JdyMirrorRepository mirrorRepository) {
        this.jdbcTemplate = jdbcTemplate;
        this.mirrorRepository = mirrorRepository;
    }

    public List<Map<String, Object>> listComments(String bizKey, String recordKey) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, record_key, content, author_name, created_at "
                        + "FROM biz_record_comment WHERE biz_key = ? AND record_key = ? ORDER BY id DESC",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("recordKey", rs.getString("record_key"));
                    row.put("content", rs.getString("content"));
                    row.put("authorName", rs.getString("author_name"));
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
                    return row;
                },
                bizKey.trim(), recordKey.trim());
    }

    public Map<String, Object> addComment(String bizKey, String recordKey, String content, String authorName) {
        if (!StringUtils.hasText(bizKey)) {
            throw new RuntimeException("bizKey 不能为空");
        }
        if (!StringUtils.hasText(recordKey)) {
            throw new RuntimeException("recordKey 不能为空");
        }
        if (!StringUtils.hasText(content)) {
            throw new RuntimeException("评论内容不能为空");
        }
        String author = StringUtils.hasText(authorName) ? authorName.trim() : "系统";
        jdbcTemplate.update(
                "INSERT INTO biz_record_comment (biz_key, record_key, content, author_name) VALUES (?,?,?,?)",
                bizKey.trim(), recordKey.trim(), content.trim(), author);
        Long id = jdbcTemplate.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", id);
        row.put("recordKey", recordKey.trim());
        row.put("content", content.trim());
        row.put("authorName", author);
        row.put("createdAt", java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        return row;
    }

    public List<Map<String, Object>> listDataLogs(String bizKey, String recordKey) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, record_key, action, operator_name, summary, created_at "
                        + "FROM biz_data_log WHERE biz_key = ? AND record_key = ? ORDER BY id DESC",
                (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("recordKey", rs.getString("record_key"));
                    row.put("action", rs.getString("action"));
                    row.put("operatorName", rs.getString("operator_name"));
                    row.put("summary", rs.getString("summary"));
                    row.put("createdAt", rs.getTimestamp("created_at") == null
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
                    return row;
                },
                bizKey.trim(), recordKey.trim());
    }

    public void appendDataLog(String bizKey, String recordKey, String action, String operator, String summary) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO biz_data_log (biz_key, record_key, action, operator_name, summary) VALUES (?,?,?,?,?)",
                bizKey.trim(), recordKey.trim(),
                StringUtils.hasText(action) ? action : "变更",
                StringUtils.hasText(operator) ? operator : "系统",
                summary);
    }

    public List<Map<String, Object>> listProcessNodes(String bizKey) {
        if (!StringUtils.hasText(bizKey)) {
            return new ArrayList<>();
        }
        return jdbcTemplate.query(
                "SELECT id, node_key, node_name, node_type, sort_order, branch, description "
                        + "FROM biz_process_node WHERE biz_key = ? ORDER BY branch, sort_order, id",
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
                bizKey.trim());
    }

    public List<Map<String, Object>> listTimeline(String bizKey, String recordKey) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return new ArrayList<>();
        }
        // 只读已落库的流程动态，禁止在 GET 时按简道云行“补造”审批记录（会把旧单/空单串成有审批）
        return queryTimeline(bizKey.trim(), recordKey.trim());
    }

    /**
     * 导入/新建后发起审批：按流程节点定义写入「已提交 + 当前审批中」。
     */
    public void startProcess(String bizKey, String recordKey, String operatorName,
                             String currentNode, String processStatus) {
        rebuildProcessTimeline(bizKey, recordKey, operatorName, currentNode, processStatus, operatorName);
        if (StringUtils.hasText(bizKey) && StringUtils.hasText(recordKey)) {
            appendDataLog(bizKey.trim(), recordKey.trim(), "发起流程",
                    StringUtils.hasText(operatorName) ? operatorName.trim() : "系统",
                    "导入/提交后自动发起审批");
        }
    }

    /** 仅重建流程动态（同意推进下一节点时用，不再重复记「发起流程」日志）。 */
    public void rebuildProcessTimeline(String bizKey, String recordKey, String operatorName,
                                       String currentNode, String processStatus, String currentHandler) {
        if (!StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return;
        }
        String key = bizKey.trim();
        String record = recordKey.trim();
        String who = StringUtils.hasText(operatorName) ? operatorName.trim() : "系统";
        String status = StringUtils.hasText(processStatus) ? processStatus.trim() : "审批中";
        String node = StringUtils.hasText(currentNode) ? currentNode.trim() : defaultStartNode(key);
        String handler = StringUtils.hasText(currentHandler) ? currentHandler.trim() : who;
        if (isSalesApproval(key)) {
            writeSalesApprovalTimeline(key, record, who, null, status, node, handler);
            return;
        }
        writeGenericStartTimeline(key, record, who, status, node);
    }

    /** 批量发起，返回 started / failed */
    public Map<String, Object> batchStartProcess(String bizKey, List<String> recordKeys,
                                                 String operatorName, String currentNode,
                                                 String processStatus) {
        int started = 0;
        int failed = 0;
        if (recordKeys != null) {
            for (String rk : recordKeys) {
                if (!StringUtils.hasText(rk)) {
                    continue;
                }
                try {
                    startProcess(bizKey, rk, operatorName, currentNode, processStatus);
                    started++;
                } catch (Exception e) {
                    failed++;
                }
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("started", started);
        result.put("failed", failed);
        return result;
    }

    private String defaultStartNode(String bizKey) {
        List<Map<String, Object>> nodes = listProcessNodes(bizKey);
        for (Map<String, Object> n : nodes) {
            if ("approve".equals(stringify(n.get("nodeType")))) {
                return stringify(n.get("nodeName"));
            }
        }
        return isSalesApproval(bizKey) ? "销售" : "审批";
    }

    private void writeGenericStartTimeline(String bizKey, String recordKey, String operator,
                                           String processStatus, String currentNode) {
        List<Map<String, Object>> nodes = listProcessNodes(bizKey);
        jdbcTemplate.update(
                "DELETE FROM biz_process_timeline WHERE biz_key = ? AND record_key = ?",
                bizKey, recordKey);
        if (nodes.isEmpty()) {
            insertTimeline(bizKey, recordKey, "start", "流程发起节点", "提交申请", operator,
                    "导入触发流程", null);
            insertTimeline(bizKey, recordKey, "approve", currentNode, "处理中", operator,
                    processStatus, null);
            return;
        }
        writeSalesApprovalTimeline(bizKey, recordKey, operator, null, processStatus, currentNode, operator);
    }

    /**
     * 根据简道云同步行重建销售审批流程动态（成品 / 配件）。
     */
    public void rebuildSalesApprovalTimelineFromJdyRow(String bizKey, String dataId, JSONObject row) {
        if (!isSalesApproval(bizKey) || !StringUtils.hasText(dataId) || row == null) {
            return;
        }
        String submitter = extractCreatorName(row);
        String submitTime = firstNonBlank(row.getString("createTime"), row.getString("updateTime"));
        String processStatus = mapFlowState(row.getString("flowState"));
        String currentNode = firstNonBlank(
                extractLabeledText(row, "当前节点"),
                extractFieldByMap(bizKey, row, "currentNode"));
        String currentHandler = firstNonBlank(
                extractLabeledText(row, "当前负责人"),
                extractFieldByMap(bizKey, row, "currentHandler"),
                extractCurrentApprover(row));
        writeSalesApprovalTimeline(bizKey, dataId, submitter, submitTime, processStatus, currentNode, currentHandler);
    }

    /** 打开详情时若尚无时间线，则从本地 jdy_form_data 补建。 */
    public void ensureSalesApprovalTimeline(String bizKey, String recordKey) {
        if (!isSalesApproval(bizKey) || !StringUtils.hasText(recordKey)) {
            return;
        }
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        if (!StringUtils.hasText(entryId)) {
            return;
        }
        List<Map<String, Object>> found = jdbcTemplate.query(
                "SELECT raw_data, creator_name, jdy_create_time, jdy_update_time FROM "
                        + mirrorRepository.table()
                        + " WHERE app_id = ? AND entry_id = ? AND data_id = ? LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("rawData", rs.getString("raw_data"));
                    m.put("creatorName", rs.getString("creator_name"));
                    m.put("jdyCreateTime", rs.getString("jdy_create_time"));
                    m.put("jdyUpdateTime", rs.getString("jdy_update_time"));
                    return m;
                },
                mirrorRepository.appId(), entryId, recordKey.trim());
        if (found.isEmpty()) {
            return;
        }
        Map<String, Object> row = found.get(0);
        JSONObject raw = parseRaw(stringify(row.get("rawData")));
        if (raw == null) {
            raw = new JSONObject();
        }
        String submitter = firstNonBlank(extractCreatorName(raw), stringify(row.get("creatorName")));
        String submitTime = firstNonBlank(
                raw.getString("createTime"),
                stringify(row.get("jdyCreateTime")),
                stringify(row.get("jdyUpdateTime")));
        String processStatus = mapFlowState(firstNonBlank(raw.getString("flowState"), stringify(raw.get("flowState"))));
        String currentNode = firstNonBlank(
                extractLabeledText(raw, "当前节点"),
                extractFieldByMap(bizKey, raw, "currentNode"));
        String currentHandler = firstNonBlank(
                extractLabeledText(raw, "当前负责人"),
                extractFieldByMap(bizKey, raw, "currentHandler"),
                extractCurrentApprover(raw));
        writeSalesApprovalTimeline(bizKey, recordKey.trim(), submitter, submitTime, processStatus, currentNode, currentHandler);
    }

    private void writeSalesApprovalTimeline(String bizKey,
                                            String recordKey,
                                            String submitter,
                                            String submitTime,
                                            String processStatus,
                                            String currentNode,
                                            String currentHandler) {
        List<Map<String, Object>> nodes = listProcessNodes(bizKey);
        if (nodes.isEmpty()) {
            return;
        }
        jdbcTemplate.update(
                "DELETE FROM biz_process_timeline WHERE biz_key = ? AND record_key = ?",
                bizKey, recordKey);

        boolean completed = isCompleted(processStatus);
        boolean rejected = isRejected(processStatus);
        String current = StringUtils.hasText(currentNode) ? currentNode.trim() : "";
        int curIdx = -1;
        if (completed) {
            curIdx = nodes.size();
        } else if (StringUtils.hasText(current)) {
            for (int i = 0; i < nodes.size(); i++) {
                String name = stringify(nodes.get(i).get("nodeName"));
                if (current.equals(name) || current.contains(name) || name.contains(current)) {
                    curIdx = i;
                    break;
                }
            }
        }
        if (curIdx < 0) {
            // 进行中但节点名对不上时，停在第一个审批节点
            curIdx = 1;
            for (int i = 0; i < nodes.size(); i++) {
                if ("approve".equals(stringify(nodes.get(i).get("nodeType")))) {
                    curIdx = i;
                    break;
                }
            }
        }

        String who = StringUtils.hasText(submitter) ? submitter : "系统";
        String time = StringUtils.hasText(submitTime) ? submitTime.replace('T', ' ') : null;

        for (int i = 0; i < nodes.size(); i++) {
            Map<String, Object> node = nodes.get(i);
            String nodeKey = stringify(node.get("nodeKey"));
            String nodeName = stringify(node.get("nodeName"));
            String nodeType = stringify(node.get("nodeType"));
            String action;
            String operator = "-";
            String remark = "";

            if (completed || i < curIdx) {
                if ("start".equals(nodeType)) {
                    action = "提交申请";
                    operator = who;
                    remark = "简道云同步";
                } else if ("end".equals(nodeType)) {
                    action = "流转完成";
                    operator = who;
                } else if ("cc".equals(nodeType)) {
                    action = "已抄送";
                    operator = who;
                } else {
                    action = "已同意";
                    operator = who;
                }
            } else if (i == curIdx) {
                if (rejected) {
                    action = "已驳回";
                    operator = StringUtils.hasText(currentHandler) ? currentHandler : who;
                    remark = "流程驳回";
                } else if ("end".equals(nodeType)) {
                    action = "流转完成";
                    operator = who;
                } else {
                    action = "处理中";
                    operator = StringUtils.hasText(currentHandler) ? currentHandler : "-";
                }
            } else {
                action = "未流转";
            }

            // 未流转节点不落库，避免侧栏噪音；已流转 / 当前节点写入
            if ("未流转".equals(action)) {
                continue;
            }
            insertTimeline(bizKey, recordKey, nodeKey, nodeName, action, operator, remark, time);
        }
    }

    private void insertTimeline(String bizKey, String recordKey, String nodeKey, String nodeName,
                                String action, String operator, String remark, String createdAt) {
        if (StringUtils.hasText(createdAt)) {
            try {
                jdbcTemplate.update(
                        "INSERT INTO biz_process_timeline "
                                + "(biz_key, record_key, node_key, node_name, action, operator_name, remark, created_at) "
                                + "VALUES (?,?,?,?,?,?,?,?)",
                        bizKey, recordKey, nodeKey, nodeName, action, operator, remark, createdAt);
                return;
            } catch (Exception ignored) {
                // created_at 格式异常时退回默认时间戳
            }
        }
        jdbcTemplate.update(
                "INSERT INTO biz_process_timeline "
                        + "(biz_key, record_key, node_key, node_name, action, operator_name, remark) "
                        + "VALUES (?,?,?,?,?,?,?)",
                bizKey, recordKey, nodeKey, nodeName, action, operator, remark);
    }

    private List<Map<String, Object>> queryTimeline(String bizKey, String recordKey) {
        return jdbcTemplate.query(
                "SELECT id, record_key, node_key, node_name, action, operator_name, remark, created_at "
                        + "FROM biz_process_timeline WHERE biz_key = ? AND record_key = ? ORDER BY id ASC",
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
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
                    return row;
                },
                bizKey, recordKey);
    }

    private static boolean isSalesApproval(String bizKey) {
        return "finished-product-approval".equals(bizKey) || "part-approval".equals(bizKey);
    }

    private static boolean isCompleted(String processStatus) {
        String s = processStatus == null ? "" : processStatus.trim().toLowerCase(Locale.ROOT);
        return "completed".equals(s) || "已通过".equals(processStatus) || "已完成".equals(processStatus)
                || "流转完成".equals(processStatus) || "finish".equals(s) || "finished".equals(s);
    }

    private static boolean isRejected(String processStatus) {
        return "已驳回".equals(processStatus) || "rejected".equalsIgnoreCase(processStatus);
    }

    private static String mapFlowState(Object raw) {
        if (raw == null) {
            return "processing";
        }
        String text = String.valueOf(raw).trim();
        if (!StringUtils.hasText(text)) {
            return "processing";
        }
        if ("1".equals(text) || "2".equals(text)
                || "完成".equals(text) || "流转完成".equals(text)
                || "ended".equalsIgnoreCase(text) || "completed".equalsIgnoreCase(text)
                || "finish".equalsIgnoreCase(text) || "finished".equalsIgnoreCase(text)) {
            return "completed";
        }
        if ("0".equals(text) || "进行中".equals(text) || "处理中".equals(text)
                || "processing".equalsIgnoreCase(text) || "in_progress".equalsIgnoreCase(text)) {
            return "processing";
        }
        return text;
    }

    private static String extractCreatorName(JSONObject row) {
        if (row == null) {
            return null;
        }
        JSONObject creator = row.getJSONObject("creator");
        if (creator != null && StringUtils.hasText(creator.getString("name"))) {
            return creator.getString("name");
        }
        return null;
    }

    private static String extractCurrentApprover(JSONObject row) {
        if (row == null) {
            return null;
        }
        Object nodes = row.get("flowNodes");
        if (nodes == null) {
            nodes = row.get("nodes");
        }
        if (!(nodes instanceof com.alibaba.fastjson.JSONArray)) {
            return null;
        }
        com.alibaba.fastjson.JSONArray arr = (com.alibaba.fastjson.JSONArray) nodes;
        for (int i = 0; i < arr.size(); i++) {
            JSONObject n = arr.getJSONObject(i);
            if (n == null) {
                continue;
            }
            String name = firstNonBlank(n.getString("name"), n.getString("nickname"), n.getString("username"));
            if (StringUtils.hasText(name)) {
                return name;
            }
        }
        return null;
    }

    private static String extractLabeledText(JSONObject row, String label) {
        if (row == null || !StringUtils.hasText(label)) {
            return null;
        }
        Object direct = row.get(label);
        if (direct != null) {
            String t = stringifyPersonOrText(direct);
            if (StringUtils.hasText(t)) {
                return t;
            }
        }
        return null;
    }

    private static String extractFieldByMap(String bizKey, JSONObject row, String field) {
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        for (Map.Entry<String, String> e : fieldMap.entrySet()) {
            if (!field.equals(e.getValue())) {
                continue;
            }
            Object val = row.get(e.getKey());
            String text = stringifyPersonOrText(val);
            if (StringUtils.hasText(text)) {
                return text;
            }
        }
        Object direct = row.get(field);
        return stringifyPersonOrText(direct);
    }

    private static String stringifyPersonOrText(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof JSONObject) {
            JSONObject obj = (JSONObject) val;
            if (obj.containsKey("value")) {
                return stringifyPersonOrText(obj.get("value"));
            }
            return firstNonBlank(obj.getString("name"), obj.getString("nickname"), obj.getString("username"));
        }
        String text = String.valueOf(val).trim();
        return "null".equals(text) ? null : text;
    }

    private static JSONObject parseRaw(String rawData) {
        if (!StringUtils.hasText(rawData)) {
            return null;
        }
        try {
            return JSON.parseObject(rawData);
        } catch (Exception e) {
            return null;
        }
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String v : values) {
            if (StringUtils.hasText(v) && !"null".equalsIgnoreCase(v.trim())) {
                return v.trim();
            }
        }
        return null;
    }

    private static String stringify(Object v) {
        return v == null ? null : String.valueOf(v);
    }
}
