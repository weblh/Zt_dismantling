package com.zuantan.dismantling.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 业务结账付款申请：仅本系统本地提交与流程记录，不向简道云/ERP 写入。
 */
@Service
public class PaymentApplicationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentApplicationService.class);
    private static final String BIZ_KEY = "payment-application";

    private final JdbcTemplate jdbcTemplate;

    public PaymentApplicationService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * 本系统本地提交并启动流程动态（不调用简道云 create）。
     */
    public Map<String, Object> submitToJdy(Map<String, Object> payload, String operator) {
        String dataId = "local-pay-" + System.currentTimeMillis();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("message", "已在本系统提交并启动流程（未向简道云发送数据）");
        result.put("processStatus", "processing");
        result.put("currentNode", "财务审核");
        result.put("currentHandler", "");
        seedProcessTimeline(dataId, operator, payload);
        log.info("付款申请已本地提交: dataId={}, operator={}", dataId, operator);
        return result;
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
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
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
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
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
        row.put("createdAt", java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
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
                            ? null : rs.getTimestamp("created_at").toLocalDateTime().toString().replace('T', ' '));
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

    private void seedProcessTimeline(String recordKey, String operator, Map<String, Object> payload) {
        String key = StringUtils.hasText(recordKey)
                ? recordKey
                : ("local-" + System.currentTimeMillis());
        String who = StringUtils.hasText(operator) ? operator : "系统";
        jdbcTemplate.update(
                "INSERT INTO biz_process_timeline (biz_key, record_key, node_key, node_name, action, operator_name, remark) " +
                        "VALUES (?,?,?,?,?,?,?)",
                BIZ_KEY, key, "start", "流程发起节点", "提交申请", who, "发起付款申请");
        jdbcTemplate.update(
                "INSERT INTO biz_data_log (biz_key, record_key, action, operator_name, summary) VALUES (?,?,?,?,?)",
                BIZ_KEY, key, "创建", who,
                payload == null || payload.get("date") == null ? "创建付款申请" : String.valueOf(payload.get("date")));
    }
}
