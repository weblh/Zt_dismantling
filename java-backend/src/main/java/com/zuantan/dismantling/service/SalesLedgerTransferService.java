package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 销售审批通过后自动入台账：
 * 成品销售审批单 → 成品销售台账；配件销售审批单 → 配件销售台账。
 */
@Service
public class SalesLedgerTransferService {

    private static final Logger log = LoggerFactory.getLogger(SalesLedgerTransferService.class);
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final JdbcTemplate jdbcTemplate;
    private final BizLocalService bizLocalService;
    private final BizRecordMetaService bizRecordMetaService;

    public SalesLedgerTransferService(JdbcTemplate jdbcTemplate,
                                      BizLocalService bizLocalService,
                                      BizRecordMetaService bizRecordMetaService) {
        this.jdbcTemplate = jdbcTemplate;
        this.bizLocalService = bizLocalService;
        this.bizRecordMetaService = bizRecordMetaService;
    }

    public static String ledgerBizKeyOf(String approvalBizKey) {
        if ("finished-product-approval".equals(approvalBizKey)) {
            return "finished-product-ledger";
        }
        if ("part-approval".equals(approvalBizKey)) {
            return "part-ledger";
        }
        return null;
    }

    /** 审批流程结束（已通过）时调用：按编号 upsert 到对应台账本地库 */
    public void transferOnApproved(String approvalBizKey, String recordKey, String operator) {
        String ledgerBizKey = ledgerBizKeyOf(approvalBizKey);
        if (!StringUtils.hasText(ledgerBizKey) || !StringUtils.hasText(recordKey)) {
            return;
        }
        String key = recordKey.trim();
        try {
            Map<String, Object> source = findApprovalRow(approvalBizKey, key);
            if (source == null || source.isEmpty()) {
                log.warn("审批已通过但未找到源单，跳过入台账 approvalBiz={} recordKey={}", approvalBizKey, key);
                return;
            }
            Map<String, Object> ledgerRow = toLedgerRow(source, key, operator);
            upsertLedgerRow(ledgerBizKey, ledgerRow);
            String code = stringify(ledgerRow.get("code"));
            bizRecordMetaService.appendDataLog(
                    ledgerBizKey,
                    StringUtils.hasText(code) ? code : key,
                    "审批入账",
                    StringUtils.hasText(operator) ? operator.trim() : "系统",
                    "销售审批通过后自动写入台账");
            log.info("审批通过已入台账 approvalBiz={} ledgerBiz={} code={}", approvalBizKey, ledgerBizKey, code);
        } catch (Exception e) {
            log.warn("审批通过入台账失败 approvalBiz={} recordKey={}: {}", approvalBizKey, key, e.getMessage());
        }
    }

    private Map<String, Object> findApprovalRow(String approvalBizKey, String recordKey) {
        // 1) 本地扩展库（导入/新建）
        List<Map<String, Object>> local = bizLocalService.getRows(approvalBizKey);
        Map<String, Object> hit = findInList(local, recordKey);
        if (hit != null) {
            return hit;
        }
        // 2) 简道云镜像表
        String entryId = JdyBusinessForms.entryIdOf(approvalBizKey);
        if (!StringUtils.hasText(entryId)) {
            return null;
        }
        List<Map<String, Object>> mirrors = jdbcTemplate.query(
                "SELECT data_id, raw_data, creator_name, jdy_create_time, jdy_update_time "
                        + "FROM jdy_form_data WHERE entry_id = ? AND ("
                        + "data_id = ? OR raw_data LIKE ? OR raw_data LIKE ? OR raw_data LIKE ?"
                        + ") LIMIT 20",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("dataId", rs.getString("data_id"));
                    m.put("rawData", rs.getString("raw_data"));
                    m.put("creatorName", rs.getString("creator_name"));
                    m.put("jdyCreateTime", rs.getString("jdy_create_time"));
                    m.put("jdyUpdateTime", rs.getString("jdy_update_time"));
                    return m;
                },
                entryId,
                recordKey,
                "%\"" + recordKey + "\"%",
                "%\"number\":\"" + recordKey + "\"%",
                "%\"编号\":\"" + recordKey + "\"%");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(approvalBizKey);
        for (Map<String, Object> mirror : mirrors) {
            Map<String, Object> mapped = mapMirrorRow(mirror, fieldMap);
            if (matchesKey(mapped, recordKey) || recordKey.equals(stringify(mirror.get("dataId")))) {
                return mapped;
            }
        }
        return null;
    }

    private Map<String, Object> mapMirrorRow(Map<String, Object> mirror, Map<String, String> fieldMap) {
        Map<String, Object> item = new LinkedHashMap<>();
        String dataId = stringify(mirror.get("dataId"));
        item.put("dataId", dataId);
        item.put("submitter", firstNonBlank(stringify(mirror.get("creatorName")), "系统"));
        item.put("submitTime", firstNonBlank(stringify(mirror.get("jdyCreateTime")), now()));
        item.put("updateTime", firstNonBlank(stringify(mirror.get("jdyUpdateTime")), now()));
        JSONObject raw = parseRaw(stringify(mirror.get("rawData")));
        if (raw == null) {
            return item;
        }
        if (fieldMap != null) {
            for (Map.Entry<String, String> e : fieldMap.entrySet()) {
                Object val = raw.get(e.getKey());
                if (val == null) continue;
                String field = e.getValue();
                if (!StringUtils.hasText(field)) continue;
                if (!item.containsKey(field) || item.get(field) == null || !StringUtils.hasText(stringify(item.get(field)))) {
                    item.put(field, flattenValue(val));
                }
            }
        }
        // 常见兜底
        if (!StringUtils.hasText(stringify(item.get("code")))) {
            item.put("code", firstNonBlank(raw.getString("number"), raw.getString("编号"), dataId));
        }
        if (!StringUtils.hasText(stringify(item.get("description"))) && item.get("remark") != null) {
            item.put("description", item.get("remark"));
        }
        return item;
    }

    private Map<String, Object> toLedgerRow(Map<String, Object> source, String recordKey, String operator) {
        Map<String, Object> row = new LinkedHashMap<>();
        String code = firstNonBlank(stringify(source.get("code")), recordKey);
        copy(source, row, "code", code);
        copy(source, row, "deliveryDate", "");
        copy(source, row, "syncDate", "");
        copy(source, row, "carNo", "");
        copy(source, row, "receiver", "");
        copy(source, row, "warehouse", "");
        copy(source, row, "productName", "");
        copy(source, row, "productNameColor", "default");
        copy(source, row, "model", "");
        copy(source, row, "grossWeight", 0);
        copy(source, row, "tareWeight", 0);
        copy(source, row, "netWeight", 0);
        copy(source, row, "contractNo", "");
        copy(source, row, "unitPrice", 0);
        copy(source, row, "totalPrice", 0);
        copy(source, row, "customer", "");
        copy(source, row, "address", "");
        copy(source, row, "contact", "");
        copy(source, row, "paymentStatus", "");
        copy(source, row, "outWeight", 0);
        // 审批单 timeAmount → 台账 actualAmount
        Object actual = source.get("actualAmount");
        if (actual == null) actual = source.get("timeAmount");
        row.put("actualAmount", actual != null ? actual : 0);
        String desc = firstNonBlank(stringify(source.get("description")), stringify(source.get("remark")));
        row.put("description", desc);
        row.put("submitter", firstNonBlank(stringify(source.get("submitter")), operator, "系统"));
        row.put("submitTime", firstNonBlank(stringify(source.get("submitTime")), now()));
        row.put("updateTime", now());
        row.put("key", code);
        row.put("id", System.currentTimeMillis());
        // 不把审批 dataId 带入台账，避免串键
        row.put("sourceApprovalCode", code);
        row.put("fromApproval", true);
        return row;
    }

    private synchronized void upsertLedgerRow(String ledgerBizKey, Map<String, Object> ledgerRow) {
        String code = stringify(ledgerRow.get("code"));
        List<Map<String, Object>> rows = new ArrayList<>(bizLocalService.getRows(ledgerBizKey));
        int idx = -1;
        for (int i = 0; i < rows.size(); i++) {
            if (code.equals(stringify(rows.get(i).get("code")))) {
                idx = i;
                break;
            }
        }
        if (idx >= 0) {
            Map<String, Object> merged = new LinkedHashMap<>(rows.get(idx));
            merged.putAll(ledgerRow);
            // 保留原本地 id
            if (rows.get(idx).get("id") != null) {
                merged.put("id", rows.get(idx).get("id"));
            }
            rows.set(idx, merged);
        } else {
            rows.add(0, ledgerRow);
        }
        bizLocalService.saveRows(ledgerBizKey, rows);
    }

    private static Map<String, Object> findInList(List<Map<String, Object>> rows, String recordKey) {
        if (rows == null) return null;
        for (Map<String, Object> row : rows) {
            if (matchesKey(row, recordKey)) return row;
        }
        return null;
    }

    private static boolean matchesKey(Map<String, Object> row, String recordKey) {
        if (row == null || !StringUtils.hasText(recordKey)) return false;
        return recordKey.equals(stringify(row.get("code")))
                || recordKey.equals(stringify(row.get("dataId")))
                || recordKey.equals(stringify(row.get("id")))
                || recordKey.equals(stringify(row.get("key")));
    }

    private static void copy(Map<String, Object> src, Map<String, Object> dst, String field, Object fallback) {
        Object v = src.get(field);
        if (v == null || (v instanceof String && !StringUtils.hasText((String) v))) {
            dst.put(field, fallback);
        } else {
            dst.put(field, v);
        }
    }

    private static Object flattenValue(Object val) {
        if (val == null) return null;
        if (val instanceof JSONObject) {
            JSONObject o = (JSONObject) val;
            if (o.containsKey("name")) return o.get("name");
            if (o.containsKey("text")) return o.get("text");
            if (o.containsKey("value")) return o.get("value");
        }
        return val;
    }

    private static JSONObject parseRaw(String raw) {
        if (!StringUtils.hasText(raw)) return null;
        try {
            return JSON.parseObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static String stringify(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static String firstNonBlank(String... vals) {
        if (vals == null) return "";
        for (String v : vals) {
            if (StringUtils.hasText(v)) return v.trim();
        }
        return "";
    }

    private static String now() {
        return LocalDateTime.now().format(DT);
    }
}
