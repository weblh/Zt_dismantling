package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 入场编号整线关联：以 entry_code 为主键维护共享字段，
 * 任一环节写入后回写主档并同步到链上其它单据（biz_local + 过磅同步镜像）。
 */
@Service
public class EntryChainSyncService {

    private static final Logger log = LoggerFactory.getLogger(EntryChainSyncService.class);
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TS =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 参与整线联动的业务键 */
    private static final Set<String> CHAIN_BIZ_KEYS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "weighing-sync",
            "weighing-inspection",
            "settlement",
            "scrapped-vehicle",
            "inspection-photo",
            "vehicle-photo",
            "pick-top-photo",
            "disassembly",
            "comprehensive-disassembly",
            "payment-application"
    )));

    private static final String WS_ENTRY = "66a20b980183b692cab589c9";
    private static final String WS_CODE = "_widget_1721895833885";
    private static final String WS_NEGOTIATION = "_widget_1721895833886";
    private static final String WS_TONNAGE = "_widget_1721895833887";
    private static final String WS_STATUS = "_widget_1721986619625";

    private final ThreadLocal<Boolean> suppressing = new ThreadLocal<>();

    private final JdbcTemplate jdbcTemplate;
    private final BizLocalService bizLocalService;
    private final JdyMirrorRepository mirrorRepository;

    public EntryChainSyncService(JdbcTemplate jdbcTemplate,
                                 @Lazy BizLocalService bizLocalService,
                                 JdyMirrorRepository mirrorRepository) {
        this.jdbcTemplate = jdbcTemplate;
        this.bizLocalService = bizLocalService;
        this.mirrorRepository = mirrorRepository;
    }

    public boolean isChainBiz(String bizKey) {
        return StringUtils.hasText(bizKey) && CHAIN_BIZ_KEYS.contains(bizKey.trim());
    }

    /** biz_local 保存后：登记链接 + 主档 + 整线同步。 */
    public void afterBizLocalSaved(String bizKey, List<Map<String, Object>> rows) {
        if (isSuppressed() || !isChainBiz(bizKey) || rows == null || rows.isEmpty()) {
            return;
        }
        for (Map<String, Object> row : rows) {
            if (row == null) {
                continue;
            }
            String code = extractEntryCode(row);
            if (!StringUtils.hasText(code)) {
                continue;
            }
            String recordKey = recordKeyOf(row);
            Map<String, Object> shared = extractSharedFields(row, bizKey);
            if (shared.isEmpty() && !StringUtils.hasText(recordKey)) {
                continue;
            }
            try {
                upsertLink(code, bizKey, recordKey);
                if (!shared.isEmpty()) {
                    shared.put("entryCode", code);
                    upsertMaster(code, shared, bizKey);
                    propagate(code, shared, bizKey, recordKey);
                }
            } catch (Exception e) {
                log.warn("入场整线同步失败 bizKey={} code={}: {}", bizKey, code, e.getMessage());
            }
        }
    }

    /** 过磅同步镜像更新后触发整线同步。 */
    public void afterWeighingSyncUpdated(String code,
                                         String negotiation,
                                         Object tonnage,
                                         String status,
                                         String dataId) {
        if (isSuppressed() || !StringUtils.hasText(code)) {
            return;
        }
        Map<String, Object> shared = new LinkedHashMap<>();
        if (negotiation != null) {
            shared.put("negotiation", negotiation);
        }
        if (tonnage != null) {
            shared.put("tonnage", toNumber(tonnage));
        }
        if (StringUtils.hasText(status)) {
            shared.put("syncStatus", status.trim());
        }
        String normalized = normalizeCode(code);
        String recordKey = StringUtils.hasText(dataId) ? dataId.trim() : normalized;
        shared.put("entryCode", normalized);
        try {
            upsertLink(normalized, "weighing-sync", recordKey);
            if (shared.size() > 1) {
                upsertMaster(normalized, shared, "weighing-sync");
                propagate(normalized, shared, "weighing-sync", recordKey);
            }
        } catch (Exception e) {
            log.warn("过磅同步整线同步失败 code={}: {}", code, e.getMessage());
        }
    }

    /** 按入场编号读取主档（前端/排查用）。 */
    public Map<String, Object> getMaster(String entryCode) {
        String code = normalizeCode(entryCode);
        if (!StringUtils.hasText(code)) {
            return null;
        }
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT entry_code, negotiation, tonnage, plate_number, weigh_date, return_date, "
                        + "vehicle_type, vehicle_model, supplier, salesperson, return_location, "
                        + "sync_status, updated_from_biz, updated_at "
                        + "FROM biz_entry_master WHERE entry_code = ?",
                code);
        if (rows.isEmpty()) {
            return null;
        }
        Map<String, Object> db = rows.get(0);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("entryCode", db.get("entry_code"));
        out.put("negotiation", db.get("negotiation"));
        out.put("tonnage", db.get("tonnage"));
        out.put("plateNumber", db.get("plate_number"));
        out.put("weighDate", db.get("weigh_date"));
        out.put("returnDate", db.get("return_date"));
        out.put("vehicleType", db.get("vehicle_type"));
        out.put("vehicleModel", db.get("vehicle_model"));
        out.put("supplier", db.get("supplier"));
        out.put("salesperson", db.get("salesperson"));
        out.put("returnLocation", db.get("return_location"));
        out.put("syncStatus", db.get("sync_status"));
        out.put("updatedFromBiz", db.get("updated_from_biz"));
        out.put("updatedAt", db.get("updated_at"));
        return out;
    }

    public List<Map<String, Object>> listLinks(String entryCode) {
        String code = normalizeCode(entryCode);
        if (!StringUtils.hasText(code)) {
            return Collections.emptyList();
        }
        return jdbcTemplate.queryForList(
                "SELECT entry_code, biz_key, record_key, created_at FROM biz_entry_link "
                        + "WHERE entry_code = ? ORDER BY id ASC",
                code);
    }

    private void propagate(String entryCode,
                           Map<String, Object> shared,
                           String sourceBizKey,
                           String sourceRecordKey) {
        if (shared == null || shared.isEmpty()) {
            return;
        }
        suppressing.set(Boolean.TRUE);
        try {
            for (String bizKey : CHAIN_BIZ_KEYS) {
                if ("weighing-sync".equals(bizKey)) {
                    continue;
                }
                if (bizKey.equals(sourceBizKey)) {
                    // 同源 biz 也要覆盖同编号其它行（极少见）；仍跳过整包源行由调用方已写入
                }
                try {
                    patchBizLocalByCode(bizKey, entryCode, shared, sourceBizKey, sourceRecordKey);
                } catch (Exception e) {
                    log.warn("整线回写 biz_local 失败 bizKey={} code={}: {}", bizKey, entryCode, e.getMessage());
                }
            }
            if (!"weighing-sync".equals(sourceBizKey)) {
                try {
                    patchWeighingSyncMirror(entryCode, shared);
                } catch (Exception e) {
                    log.warn("整线回写过磅同步失败 code={}: {}", entryCode, e.getMessage());
                }
            }
        } finally {
            suppressing.remove();
        }
    }

    private void patchBizLocalByCode(String bizKey,
                                     String entryCode,
                                     Map<String, Object> shared,
                                     String sourceBizKey,
                                     String sourceRecordKey) {
        List<Map<String, Object>> rows = bizLocalService.getRows(bizKey);
        if (rows == null || rows.isEmpty()) {
            return;
        }
        boolean changed = false;
        String now = LocalDateTime.now(ZONE).format(TS);
        for (Map<String, Object> row : rows) {
            if (!rowMatchesEntry(row, entryCode, bizKey)) {
                continue;
            }
            String rk = recordKeyOf(row);
            if (bizKey.equals(sourceBizKey) && StringUtils.hasText(sourceRecordKey)
                    && sourceRecordKey.equals(rk)) {
                // 源行已由本次保存写入，跳过
                upsertLink(entryCode, bizKey, rk);
                continue;
            }
            if (applySharedToRow(row, shared, bizKey)) {
                row.put("updateTime", now);
                changed = true;
            }
            upsertLink(entryCode, bizKey, rk);
        }
        if (changed) {
            bizLocalService.replaceAllRowsSilent(bizKey, rows);
        }
    }

    private boolean rowMatchesEntry(Map<String, Object> row, String entryCode, String bizKey) {
        if (entryCodeEquals(extractEntryCode(row), entryCode)) {
            return true;
        }
        if (!"payment-application".equals(bizKey)) {
            return false;
        }
        Object detailsObj = row.get("details");
        if (!(detailsObj instanceof List)) {
            return false;
        }
        for (Object item : (List<?>) detailsObj) {
            if (!(item instanceof Map)) {
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> d = (Map<String, Object>) item;
            String vin = str(first(d, "vehicleVin", "code", "entryCode"));
            if (entryCodeEquals(vin, entryCode)) {
                return true;
            }
        }
        return false;
    }

    private void patchWeighingSyncMirror(String entryCode, Map<String, Object> shared) {
        JdyMirrorRepository.Row existing = mirrorRepository.findFirstByEntryAndRawLike(
                WS_ENTRY, "\"" + WS_CODE + "\":\"" + entryCode + "\"");
        if (existing == null || !StringUtils.hasText(existing.getRawData())) {
            return;
        }
        JSONObject raw = JSON.parseObject(existing.getRawData());
        if (raw == null) {
            return;
        }
        boolean changed = false;
        if (shared.containsKey("negotiation") && shared.get("negotiation") != null) {
            raw.put(WS_NEGOTIATION, shared.get("negotiation"));
            changed = true;
        }
        if (shared.containsKey("tonnage") && shared.get("tonnage") != null) {
            raw.put(WS_TONNAGE, toNumber(shared.get("tonnage")));
            changed = true;
        }
        if (shared.containsKey("syncStatus") && shared.get("syncStatus") != null) {
            raw.put(WS_STATUS, String.valueOf(shared.get("syncStatus")));
            changed = true;
        }
        if (!changed) {
            return;
        }
        String nowIso = Instant.now().toString();
        raw.put("updateTime", nowIso);
        mirrorRepository.updateRawData(existing.getId(), raw.toJSONString(), nowIso);
        String dataId = firstNonBlank(raw.getString("_id"), existing.getDataId(), entryCode);
        upsertLink(entryCode, "weighing-sync", dataId);
    }

    private void upsertMaster(String entryCode, Map<String, Object> shared, String fromBiz) {
        ensureTables();
        String code = normalizeCode(entryCode);
        Map<String, Object> existing = getMaster(code);
        Map<String, Object> merged = existing != null ? new LinkedHashMap<>(existing) : new LinkedHashMap<>();
        merged.put("entryCode", code);
        for (Map.Entry<String, Object> e : shared.entrySet()) {
            if (e.getValue() != null) {
                merged.put(e.getKey(), e.getValue());
            }
        }
        jdbcTemplate.update(
                "INSERT INTO biz_entry_master ("
                        + "entry_code, negotiation, tonnage, plate_number, weigh_date, return_date, "
                        + "vehicle_type, vehicle_model, supplier, salesperson, return_location, "
                        + "sync_status, updated_from_biz, updated_at"
                        + ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NOW()) "
                        + "ON DUPLICATE KEY UPDATE "
                        + "negotiation=VALUES(negotiation), "
                        + "tonnage=VALUES(tonnage), "
                        + "plate_number=VALUES(plate_number), "
                        + "weigh_date=VALUES(weigh_date), "
                        + "return_date=VALUES(return_date), "
                        + "vehicle_type=VALUES(vehicle_type), "
                        + "vehicle_model=VALUES(vehicle_model), "
                        + "supplier=VALUES(supplier), "
                        + "salesperson=VALUES(salesperson), "
                        + "return_location=VALUES(return_location), "
                        + "sync_status=VALUES(sync_status), "
                        + "updated_from_biz=VALUES(updated_from_biz), "
                        + "updated_at=NOW()",
                code,
                str(merged.get("negotiation")),
                toDecimal(merged.get("tonnage")),
                str(merged.get("plateNumber")),
                str(merged.get("weighDate")),
                str(merged.get("returnDate")),
                str(merged.get("vehicleType")),
                str(merged.get("vehicleModel")),
                str(merged.get("supplier")),
                str(merged.get("salesperson")),
                str(merged.get("returnLocation")),
                str(merged.get("syncStatus")),
                fromBiz
        );
    }

    private void upsertLink(String entryCode, String bizKey, String recordKey) {
        if (!StringUtils.hasText(entryCode) || !StringUtils.hasText(bizKey) || !StringUtils.hasText(recordKey)) {
            return;
        }
        ensureTables();
        jdbcTemplate.update(
                "INSERT INTO biz_entry_link (entry_code, biz_key, record_key) VALUES (?,?,?) "
                        + "ON DUPLICATE KEY UPDATE entry_code=VALUES(entry_code)",
                normalizeCode(entryCode), bizKey.trim(), recordKey.trim());
    }

    private Map<String, Object> extractSharedFields(Map<String, Object> row, String bizKey) {
        Map<String, Object> out = new LinkedHashMap<>();
        putIfPresent(out, "negotiation", first(row, "negotiation"));
        Object tonnage = first(row, "tonnage", "netWeight");
        if (tonnage != null && StringUtils.hasText(String.valueOf(tonnage))) {
            out.put("tonnage", toNumber(tonnage));
        }
        putIfPresent(out, "plateNumber", first(row, "plateNumber", "plateNo", "plate"));
        putIfPresent(out, "weighDate", first(row, "weighDate", "overweightDate"));
        putIfPresent(out, "returnDate", first(row, "returnDate"));
        putIfPresent(out, "vehicleType", first(row, "vehicleType"));
        putIfPresent(out, "vehicleModel", first(row, "vehicleModel"));
        putIfPresent(out, "supplier", first(row, "supplier"));
        putIfPresent(out, "salesperson", first(row, "salesperson", "salesman"));
        putIfPresent(out, "returnLocation", first(row, "returnLocation"));
        if ("weighing-sync".equals(bizKey)) {
            putIfPresent(out, "syncStatus", first(row, "status", "syncStatus"));
        }
        // 付款申请：明细里可能带本编号
        if ("payment-application".equals(bizKey)) {
            Object details = row.get("details");
            if (details instanceof List) {
                for (Object item : (List<?>) details) {
                    if (!(item instanceof Map)) {
                        continue;
                    }
                    @SuppressWarnings("unchecked")
                    Map<String, Object> d = (Map<String, Object>) item;
                    String vin = str(first(d, "vehicleVin", "code", "entryCode"));
                    if (!entryCodeEquals(vin, extractEntryCode(row)) && StringUtils.hasText(vin)) {
                        // detail-level sync handled in apply
                    }
                }
            }
        }
        return out;
    }

    private boolean applySharedToRow(Map<String, Object> row, Map<String, Object> shared, String bizKey) {
        if ("payment-application".equals(bizKey)) {
            return patchPaymentDetails(row, shared);
        }
        boolean changed = false;
        if ("scrapped-vehicle".equals(bizKey)) {
            if (shared.containsKey("tonnage")) {
                changed |= putAlias(row, "netWeight", shared.get("tonnage"));
            }
            changed |= putSharedIf(row, shared, "negotiation", "negotiation");
            changed |= putSharedIf(row, shared, "weighDate", "weighDate");
            changed |= putSharedIf(row, shared, "vehicleType", "vehicleType");
            changed |= putSharedIf(row, shared, "vehicleModel", "vehicleModel");
            changed |= putSharedIf(row, shared, "supplier", "supplier");
            return changed;
        }
        // 过磅查验 / 结账 / 拆解等：有则改，核心字段无 key 也写入
        boolean core = "weighing-inspection".equals(bizKey) || "settlement".equals(bizKey);
        changed |= putSharedIf(row, shared, "negotiation", "negotiation");
        if (shared.containsKey("tonnage") && (core || row.containsKey("tonnage"))) {
            changed |= putAlias(row, "tonnage", shared.get("tonnage"));
        }
        if (shared.containsKey("plateNumber") && (core || row.containsKey("plateNumber") || row.containsKey("plateNo"))) {
            if (row.containsKey("plateNo") && !row.containsKey("plateNumber")) {
                changed |= putAlias(row, "plateNo", shared.get("plateNumber"));
            } else {
                changed |= putAlias(row, "plateNumber", shared.get("plateNumber"));
            }
        }
        changed |= putSharedCore(row, shared, "weighDate", core);
        changed |= putSharedCore(row, shared, "returnDate", core);
        changed |= putSharedCore(row, shared, "vehicleType", core);
        changed |= putSharedCore(row, shared, "vehicleModel", core);
        changed |= putSharedCore(row, shared, "supplier", core);
        changed |= putSharedCore(row, shared, "returnLocation", core);
        if (shared.containsKey("salesperson")) {
            if (row.containsKey("salesman") && !row.containsKey("salesperson")) {
                changed |= putAlias(row, "salesman", shared.get("salesperson"));
            } else if (core || row.containsKey("salesperson")) {
                changed |= putAlias(row, "salesperson", shared.get("salesperson"));
            }
        }
        return changed;
    }

    private boolean putSharedIf(Map<String, Object> row, Map<String, Object> shared, String sharedKey, String rowKey) {
        if (!shared.containsKey(sharedKey)) {
            return false;
        }
        if (!row.containsKey(rowKey) && shared.get(sharedKey) == null) {
            return false;
        }
        return putAlias(row, rowKey, shared.get(sharedKey));
    }

    private boolean putSharedCore(Map<String, Object> row, Map<String, Object> shared, String key, boolean force) {
        if (!shared.containsKey(key)) {
            return false;
        }
        if (!force && !row.containsKey(key)) {
            return false;
        }
        return putAlias(row, key, shared.get(key));
    }

    @SuppressWarnings("unchecked")
    private boolean patchPaymentDetails(Map<String, Object> row, Map<String, Object> shared) {
        Object detailsObj = row.get("details");
        if (!(detailsObj instanceof List)) {
            return false;
        }
        List<Object> details = (List<Object>) detailsObj;
        boolean changed = false;
        String targetCode = str(shared.get("entryCode"));
        // 若未带 entryCode，用 shared 外层无法定位；调用方应保证 shared 含编号上下文
        // 这里用「明细 vehicleVin/code」与主档编号比对：由 propagate 传入的 entryCode 写入 shared
        if (!StringUtils.hasText(targetCode)) {
            return false;
        }
        BigDecimal sum = BigDecimal.ZERO;
        int matched = 0;
        for (Object item : details) {
            if (!(item instanceof Map)) {
                continue;
            }
            Map<String, Object> d = (Map<String, Object>) item;
            String vin = str(first(d, "vehicleVin", "code", "entryCode"));
            if (!entryCodeEquals(vin, targetCode)) {
                if (d.containsKey("tonnage")) {
                    sum = sum.add(toDecimal(d.get("tonnage")) == null
                            ? BigDecimal.ZERO : toDecimal(d.get("tonnage")));
                }
                continue;
            }
            matched++;
            if (shared.containsKey("tonnage")) {
                changed |= putAlias(d, "tonnage", shared.get("tonnage"));
            }
            if (shared.containsKey("plateNumber")) {
                changed |= putAlias(d, "plateNo", shared.get("plateNumber"));
            }
            if (shared.containsKey("supplier")) {
                changed |= putAlias(d, "supplier", shared.get("supplier"));
            }
            if (shared.containsKey("salesperson")) {
                changed |= putAlias(d, "salesman", shared.get("salesperson"));
            }
            if (shared.containsKey("returnLocation")) {
                changed |= putAlias(d, "returnLocation", shared.get("returnLocation"));
            }
            if (shared.containsKey("vehicleType")) {
                changed |= putAlias(d, "vehicleType", shared.get("vehicleType"));
            }
            if (shared.containsKey("vehicleModel")) {
                changed |= putAlias(d, "vehicleModel", shared.get("vehicleModel"));
            }
            if (shared.containsKey("weighDate")) {
                changed |= putAlias(d, "overweightDate", shared.get("weighDate"));
            }
            if (d.containsKey("tonnage")) {
                sum = sum.add(toDecimal(d.get("tonnage")) == null
                        ? BigDecimal.ZERO : toDecimal(d.get("tonnage")));
            }
        }
        if (matched > 0 && row.containsKey("totalTonnage")) {
            changed |= putAlias(row, "totalTonnage", sum);
        }
        return changed;
    }

    private boolean putAlias(Map<String, Object> row, String key, Object value) {
        if (value == null) {
            return false;
        }
        Object old = row.get(key);
        if (valuesEqual(old, value)) {
            return false;
        }
        row.put(key, value);
        return true;
    }

    private static boolean valuesEqual(Object a, Object b) {
        if (a == null && b == null) {
            return true;
        }
        if (a == null || b == null) {
            return false;
        }
        if (a instanceof Number || b instanceof Number) {
            BigDecimal da = toDecimal(a);
            BigDecimal db = toDecimal(b);
            if (da != null && db != null) {
                return da.compareTo(db) == 0;
            }
        }
        return String.valueOf(a).trim().equals(String.valueOf(b).trim());
    }

    static String extractEntryCode(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        String code = str(first(row, "code", "entryCode", "entry_code"));
        if (StringUtils.hasText(code)) {
            return normalizeCode(code);
        }
        // 付款申请：取第一条明细编号（仅用于登记；propagate 用显式 code）
        Object details = row.get("details");
        if (details instanceof List && !((List<?>) details).isEmpty()) {
            Object first = ((List<?>) details).get(0);
            if (first instanceof Map) {
                @SuppressWarnings("unchecked")
                Map<String, Object> d = (Map<String, Object>) first;
                return normalizeCode(str(first(d, "vehicleVin", "code", "entryCode")));
            }
        }
        return null;
    }

    private static String recordKeyOf(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        Object id = row.get("id");
        if (id != null && StringUtils.hasText(String.valueOf(id))) {
            return String.valueOf(id).trim();
        }
        Object dataId = row.get("dataId");
        if (dataId != null && StringUtils.hasText(String.valueOf(dataId))) {
            return String.valueOf(dataId).trim();
        }
        return extractEntryCode(row);
    }

    private static void putIfPresent(Map<String, Object> out, String key, Object value) {
        if (value == null) {
            return;
        }
        String s = String.valueOf(value).trim();
        if (s.isEmpty() || "null".equalsIgnoreCase(s)) {
            return;
        }
        out.put(key, value instanceof Number ? value : s);
    }

    private static Object first(Map<String, Object> row, String... keys) {
        for (String k : keys) {
            if (row.containsKey(k) && row.get(k) != null) {
                Object v = row.get(k);
                if (StringUtils.hasText(String.valueOf(v))) {
                    return v;
                }
            }
        }
        return null;
    }

    private static String str(Object v) {
        if (v == null) {
            return null;
        }
        String s = String.valueOf(v).trim();
        return s.isEmpty() || "null".equalsIgnoreCase(s) ? null : s;
    }

    private static String normalizeCode(String code) {
        String s = str(code);
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }

    private static boolean entryCodeEquals(String a, String b) {
        String na = normalizeCode(a);
        String nb = normalizeCode(b);
        return na != null && na.equals(nb);
    }

    private static Object toNumber(Object tonnage) {
        if (tonnage instanceof Number) {
            return tonnage;
        }
        try {
            return Double.parseDouble(String.valueOf(tonnage).trim());
        } catch (Exception e) {
            return tonnage;
        }
    }

    private static BigDecimal toDecimal(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof BigDecimal) {
            return (BigDecimal) v;
        }
        if (v instanceof Number) {
            return BigDecimal.valueOf(((Number) v).doubleValue());
        }
        try {
            return new BigDecimal(String.valueOf(v).trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String v : values) {
            if (StringUtils.hasText(v)) {
                return v.trim();
            }
        }
        return null;
    }

    private boolean isSuppressed() {
        return Boolean.TRUE.equals(suppressing.get());
    }

    private void ensureTables() {
        // 表由 DatabaseMigrationRunner 创建；此处仅兜底，避免测试库未跑迁移
        try {
            jdbcTemplate.queryForObject("SELECT 1 FROM biz_entry_master LIMIT 1", Integer.class);
        } catch (Exception ignored) {
            try {
                jdbcTemplate.execute(
                        "CREATE TABLE IF NOT EXISTS biz_entry_master ("
                                + "entry_code VARCHAR(64) NOT NULL PRIMARY KEY, "
                                + "negotiation VARCHAR(64), tonnage DECIMAL(18,4), "
                                + "plate_number VARCHAR(64), weigh_date VARCHAR(32), return_date VARCHAR(32), "
                                + "vehicle_type VARCHAR(128), vehicle_model VARCHAR(128), "
                                + "supplier VARCHAR(256), salesperson VARCHAR(128), return_location VARCHAR(128), "
                                + "sync_status VARCHAR(16), updated_from_biz VARCHAR(128), "
                                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
                                + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
                jdbcTemplate.execute(
                        "CREATE TABLE IF NOT EXISTS biz_entry_link ("
                                + "id BIGINT AUTO_INCREMENT PRIMARY KEY, "
                                + "entry_code VARCHAR(64) NOT NULL, "
                                + "biz_key VARCHAR(128) NOT NULL, "
                                + "record_key VARCHAR(128) NOT NULL, "
                                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                                + "UNIQUE KEY uk_biz_entry_link (entry_code, biz_key, record_key)"
                                + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
            } catch (Exception e) {
                log.warn("创建入场关联表失败: {}", e.getMessage());
            }
        }
    }
}
