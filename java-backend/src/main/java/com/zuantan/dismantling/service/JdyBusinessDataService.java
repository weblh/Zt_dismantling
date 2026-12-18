package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.entity.JdyForm;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.entity.JdyPricingFormData;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
import com.zuantan.dismantling.mapper.JdyFormMapper;
import com.zuantan.dismantling.mapper.JdyPricingFormDataMapper;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.lang.ref.SoftReference;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class JdyBusinessDataService {

    private static final Logger log = LoggerFactory.getLogger(JdyBusinessDataService.class);
    private static final DateTimeFormatter DISPLAY_TIME =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter DISPLAY_DATE =
            DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private final JdyFormMapper jdyFormMapper;
    private final JdyFormDataMapper jdyFormDataMapper;
    private final JdyPricingFormDataMapper jdyPricingFormDataMapper;
    private final JdyApiService jdyApiService;
    private final SalesApprovalService salesApprovalService;
    private final BizLocalService bizLocalService;
    private final ObjectProvider<EntryChainSyncService> entryChainSync;
    private final ObjectProvider<BizRecycleService> bizRecycleService;
    /** PC/H5 共用 biz_local_store 的业务：列表需合并本端新增，与「同步简道云」无关。（Java 8 不用 Set.of） */
    private static final Set<String> APP_LOCAL_MERGE_KEYS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "inspection-photo",
            "vehicle-photo",
            "weighing-inspection",
            "weighing-sync",
            "scrapped-vehicle",
            "pick-top-photo",
            "disassembly",
            "comprehensive-disassembly",
            "receipt",
            "settlement",
            "payment-application",
            "finished-product-ledger",
            "part-ledger",
            "finished-product-approval",
            "part-approval",
            "recycle-certificate",
            "recycle-certificate-daily"
    )));
    /** 业务收货全量缓存（同步用）。简道云该表约三万条，拉全量较慢，缓存 15 分钟。 */
    private final Map<String, LiveListCache> receiptCache = new ConcurrentHashMap<>();
    /** 报废车入库全量缓存（同步用）。简道云该表约三万条，拉全量较慢，缓存 15 分钟。 */
    private final Map<String, LiveListCache> scrappedVehicleCache = new ConcurrentHashMap<>();
    /** 拆解等全量筛选/排序用的已映射列表缓存（约 60 秒，SoftReference 便于 OOM 时回收） */
    private final Map<String, MappedListCache> mappedListCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Object> mappedListLocks = new ConcurrentHashMap<>();
    private static final long MAPPED_LIST_TTL_MS = 60_000L;
    /**
     * 超过此行数不再全量进堆做表头筛选/排序（生产镜像常 2 万+，会直接 OOM）。
     * 超出时回退数据库分页，保证站点可访问。
     */
    private static final int MAPPED_LIST_SAFE_MAX = 4000;
    private static final int MAPPED_LOAD_BATCH = 400;

    @Value("${jiandaoyun.image-dir:../admin-app/public/images}")
    private String imageDir;

    /** receipt=读 jdy_form_data；pricing=读 jdy_pricing_form_data（议价独立实例） */
    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    @Value("${jiandaoyun.pricing-app-id:67ff16f5714711e0b87f173b}")
    private String pricingAppId;

    private boolean usePricingMirror() {
        if (!StringUtils.hasText(primarySource)) {
            return false;
        }
        String s = primarySource.trim();
        return "pricing".equalsIgnoreCase(s) || "议价".equals(s);
    }

    /** 实时拉简道云时用的 app_id：议价实例走议价应用 */
    private String resolveLiveAppId() {
        if (usePricingMirror()) {
            return StringUtils.hasText(pricingAppId) ? pricingAppId.trim() : JdyBusinessForms.PRICING_APP_ID;
        }
        String configured = jdyApiService.getEffectiveAppId();
        return StringUtils.hasText(configured) ? configured.trim() : JdyBusinessForms.APP_ID;
    }

    private static final class LiveListCache {
        final long expiresAt;
        final List<Map<String, Object>> rows;

        LiveListCache(long expiresAt, List<Map<String, Object>> rows) {
            this.expiresAt = expiresAt;
            this.rows = rows;
        }
    }

    private static final class MappedListCache {
        final long expiresAt;
        final SoftReference<List<Map<String, Object>>> rowsRef;

        MappedListCache(long expiresAt, List<Map<String, Object>> rows) {
            this.expiresAt = expiresAt;
            this.rowsRef = new SoftReference<>(rows != null ? rows : Collections.emptyList());
        }

        List<Map<String, Object>> getRows() {
            return rowsRef != null ? rowsRef.get() : null;
        }
    }

    /** 同步后清掉全量筛选缓存，避免排序/筛选仍读旧镜像 */
    public void clearMappedListCache(String bizKey) {
        if (!StringUtils.hasText(bizKey)) {
            mappedListCache.clear();
            mappedListLocks.clear();
            return;
        }
        String prefix = bizKey.trim() + ":";
        mappedListCache.keySet().removeIf(k -> k.startsWith(prefix));
        mappedListLocks.keySet().removeIf(k -> k.startsWith(prefix));
    }

    public JdyBusinessDataService(JdyFormMapper jdyFormMapper,
                                  JdyFormDataMapper jdyFormDataMapper,
                                  JdyPricingFormDataMapper jdyPricingFormDataMapper,
                                  JdyApiService jdyApiService,
                                  SalesApprovalService salesApprovalService,
                                  BizLocalService bizLocalService,
                                  ObjectProvider<EntryChainSyncService> entryChainSync,
                                  ObjectProvider<BizRecycleService> bizRecycleService) {
        this.jdyFormMapper = jdyFormMapper;
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.jdyPricingFormDataMapper = jdyPricingFormDataMapper;
        this.jdyApiService = jdyApiService;
        this.salesApprovalService = salesApprovalService;
        this.bizLocalService = bizLocalService;
        this.entryChainSync = entryChainSync;
        this.bizRecycleService = bizRecycleService;
    }

    public Map<String, Object> compareFields(String bizKey) {
        Map<String, Object> empty = new LinkedHashMap<>();
        empty.put("bizKey", bizKey);
        empty.put("message", "简道云镜像已下线");
        empty.put("expectedBizFields", new ArrayList<>());
        empty.put("expectedSysFields", new ArrayList<>());
        empty.put("jdyBizFields", new ArrayList<>());
        empty.put("jdySysFields", new ArrayList<>());
        empty.put("missingInJdy", new ArrayList<>());
        empty.put("extraInJdy", new ArrayList<>());
        return empty;
    }

    @SuppressWarnings("unused")
    private Map<String, Object> compareFieldsLegacy(String bizKey) {
        String entryId = requireEntryId(bizKey);
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        JSONObject schema = loadOrFetchSchema(entryId);
        JSONArray widgets = schema.getJSONArray("widgets");
        JSONArray sysWidgets = schema.getJSONArray("sysWidgets");

        List<String> jdyBizLabels = new ArrayList<>();
        Map<String, String> labelToWidget = new HashMap<>();
        if (widgets != null) {
            for (int i = 0; i < widgets.size(); i++) {
                JSONObject w = widgets.getJSONObject(i);
                String label = w.getString("label");
                jdyBizLabels.add(label);
                labelToWidget.put(label, w.getString("name"));
            }
        }

        List<String> expectedBiz = new ArrayList<>();
        List<String> expectedSys = new ArrayList<>();
        for (Map.Entry<String, String> e : fieldMap.entrySet()) {
            if ("submitter".equals(e.getValue())
                    || "submitTime".equals(e.getValue())
                    || "updateTime".equals(e.getValue())) {
                expectedSys.add(e.getKey());
            } else {
                expectedBiz.add(e.getKey());
            }
        }

        List<String> missingInJdy = new ArrayList<>();
        for (String label : expectedBiz) {
            if (!labelToWidget.containsKey(label) && !labelToWidget.containsKey(normalizeLabel(label))) {
                boolean found = false;
                for (String jdyLabel : labelToWidget.keySet()) {
                    if (normalizeLabel(jdyLabel).equals(normalizeLabel(label))) {
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    missingInJdy.add(label);
                }
            }
        }
        List<String> extraInJdy = new ArrayList<>();
        for (String label : jdyBizLabels) {
            if (!fieldMap.containsKey(label) && !fieldMap.containsKey(normalizeLabel(label))) {
                boolean mapped = false;
                for (String expected : fieldMap.keySet()) {
                    if (normalizeLabel(expected).equals(normalizeLabel(label))) {
                        mapped = true;
                        break;
                    }
                }
                if (!mapped) {
                    extraInJdy.add(label);
                }
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("bizKey", bizKey);
        result.put("entryId", entryId);
        result.put("consistent", missingInJdy.isEmpty());
        result.put("expectedBizFields", expectedBiz);
        result.put("expectedSysFields", expectedSys);
        result.put("jdyBizFields", jdyBizLabels);
        result.put("jdySysFields", sysWidgets);
        result.put("missingInJdy", missingInJdy);
        result.put("extraInJdy", extraInJdy);
        result.put("fieldMap", fieldMap);
        result.put("labelToWidget", labelToWidget);
        return result;
    }

    public PageResult<List<Map<String, Object>>> listBusinessData(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword) {
        return listBusinessData(bizKey, pageNo, pageSize, keyword, null, false);
    }

    public PageResult<List<Map<String, Object>>> listBusinessData(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword,
                                                                  Long id) {
        return listBusinessData(bizKey, pageNo, pageSize, keyword, id, false);
    }

    public PageResult<List<Map<String, Object>>> listBusinessData(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword,
                                                                  Long id,
                                                                  boolean slim) {
        return listBusinessData(bizKey, pageNo, pageSize, keyword, id, slim, null, null, null, null);
    }

    /**
     * 兼容旧调用：无多列 sorts。
     */
    public PageResult<List<Map<String, Object>>> listBusinessData(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword,
                                                                  Long id,
                                                                  boolean slim,
                                                                  String sortField,
                                                                  String sortOrder,
                                                                  String filtersJson) {
        return listBusinessData(bizKey, pageNo, pageSize, keyword, id, slim,
                sortField, sortOrder, filtersJson, null);
    }

    /**
     * 业务列表 / 入场编号选号统一入口：只读本库（jdy 镜像表 + biz_local），不实时调用简道云开放接口。
     * 简道云数据须先经「同步」写入本地后再可查。
     * slim=true 时只保留选号字段与最多 9 张图 URL，供 H5 挑顶等跨端选号使用。
     * sortField/sortOrder/sortsJson/filtersJson：表头排序与分字段筛选，对全量本库生效后再分页。
     * sortsJson 优先：[{ field, order }] 多列同时升/降序；可与 keyword、filters 叠加。
     */
    public PageResult<List<Map<String, Object>>> listBusinessData(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword,
                                                                  Long id,
                                                                  boolean slim,
                                                                  String sortField,
                                                                  String sortOrder,
                                                                  String filtersJson,
                                                                  String sortsJson) {
        PageResult<List<Map<String, Object>>> page;
        boolean mergedAlready = false;
        boolean queryExtras = StringUtils.hasText(sortField)
                || StringUtils.hasText(sortsJson)
                || StringUtils.hasText(filtersJson);
        // 表头筛选/排序：全量镜像(+biz_local)后再分页，避免只筛当前页
        if (queryExtras && supportsFullQuery(bizKey)) {
            page = listBizQueried(bizKey, pageNo, pageSize, keyword, id,
                    sortField, sortOrder, filtersJson, sortsJson);
            mergedAlready = true;
        } else if ("weighing-sync".equals(bizKey)) {
            // 只读本地库（地磅直写 / 已同步进库）。列表与选号均不实时打简道云；缺数据请点「同步」入库后再查。
            page = listWeighingSyncFromDb(pageNo, pageSize, keyword);
        } else if ("receipt".equals(bizKey)) {
            page = listReceiptFromDb(pageNo, pageSize, keyword);
        } else if ("weighing-inspection".equals(bizKey)) {
            page = listWeighingInspectionFromDb(pageNo, pageSize, keyword);
        } else if ("inspection-photo".equals(bizKey)) {
            page = listInspectionPhotoFromDb(pageNo, pageSize, keyword);
        } else if ("vehicle-photo".equals(bizKey)) {
            page = listVehiclePhotoFromDb(pageNo, pageSize, keyword);
        } else if ("scrapped-vehicle".equals(bizKey)) {
            page = listScrappedVehicleFromDb(pageNo, pageSize, keyword);
        } else if ("pick-top-photo".equals(bizKey)) {
            page = listPickTopPhotoFromDb(pageNo, pageSize, keyword);
        } else if ("disassembly".equals(bizKey)) {
            page = listDisassemblyFromDb(pageNo, pageSize, keyword, id);
        } else if ("comprehensive-disassembly".equals(bizKey)) {
            page = listComprehensiveDisassemblyFromDb(pageNo, pageSize, keyword, id);
        } else if ("settlement".equals(bizKey)) {
            page = listSettlementFromDb(pageNo, pageSize, keyword);
        } else if ("payment-application".equals(bizKey)) {
            page = listPaymentApplicationFromDb(pageNo, pageSize, keyword);
        } else if ("finished-product-approval".equals(bizKey)
                || "finished-product-ledger".equals(bizKey)
                || "part-approval".equals(bizKey)
                || "part-ledger".equals(bizKey)
                || "recycle-certificate".equals(bizKey)
                || "recycle-certificate-daily".equals(bizKey)) {
            page = listSalesFromDb(bizKey, pageNo, pageSize, keyword);
        } else {
            // 简道云镜像表已下线
            page = new PageResult<>(0L, new ArrayList<>());
        }
        // PC/H5 新增写入 biz_local_store，与简道云镜像合并后同一列表返回；点「同步」仍只拉简道云
        if (!mergedAlready && APP_LOCAL_MERGE_KEYS.contains(bizKey)) {
            page = mergeAppLocalRows(bizKey, page, pageNo, keyword);
        }
        page = excludeRecycledFromPage(bizKey, page);
        if (slim) {
            return slimPageForSelectable(page);
        }
        return page;
    }

    /** 软删除/彻底删除墓碑：列表不再显示（含简道云镜像行） */
    private PageResult<List<Map<String, Object>>> excludeRecycledFromPage(
            String bizKey, PageResult<List<Map<String, Object>>> page) {
        if (page == null) {
            return new PageResult<>(0L, new ArrayList<>());
        }
        List<Map<String, Object>> records = page.getRecords();
        if (records == null || records.isEmpty()) {
            return page;
        }
        List<Map<String, Object>> kept = excludeRecycledRows(bizKey, records);
        if (kept.size() == records.size()) {
            return page;
        }
        long total = page.getTotal() != null ? page.getTotal() : records.size();
        long removed = records.size() - kept.size();
        return new PageResult<>(Math.max(0L, total - removed), kept);
    }

    private List<Map<String, Object>> excludeRecycledRows(String bizKey, List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) {
            return rows == null ? new ArrayList<>() : rows;
        }
        BizRecycleService recycle = bizRecycleService.getIfAvailable();
        if (recycle == null) {
            return rows;
        }
        List<Map<String, Object>> kept = new ArrayList<>(rows.size());
        for (Map<String, Object> row : rows) {
            if (!recycle.isExcluded(bizKey, row)) {
                kept.add(row);
            }
        }
        return kept;
    }

    private PageResult<List<Map<String, Object>>> slimPageForSelectable(
            PageResult<List<Map<String, Object>>> page) {
        if (page == null) {
            return new PageResult<>(0L, new ArrayList<>());
        }
        List<Map<String, Object>> records = page.getRecords();
        List<Map<String, Object>> slimRecords = bizLocalService.slimRowsForSelectable(
                records != null ? records : Collections.emptyList());
        return new PageResult<>(page.getTotal() != null ? page.getTotal() : 0L, slimRecords);
    }

    /**
     * 将 PC/H5 写入的 biz_local_store 合并进业务列表，保证两端互相同步可见。
     * - 有 dataId：视为对简道云镜像行的本端编辑，覆盖同 id 镜像行
     * - 无 dataId：视为本端新建，第 1 页置顶
     */
    private PageResult<List<Map<String, Object>>> mergeAppLocalRows(String bizKey,
                                                                    PageResult<List<Map<String, Object>>> mirrorPage,
                                                                    int pageNo,
                                                                    String keyword) {
        List<Map<String, Object>> localRows;
        try {
            localRows = bizLocalService.getRows(bizKey);
        } catch (Exception e) {
            log.warn("合并 biz_local 失败 bizKey={}: {}", bizKey, e.getMessage());
            return mirrorPage;
        }
        if (localRows == null || localRows.isEmpty()) {
            return mirrorPage;
        }

        Map<String, Map<String, Object>> localById = new LinkedHashMap<>();
        for (Map<String, Object> row : localRows) {
            String id = appLocalRowId(row);
            if (id != null) {
                localById.put(id, row);
            }
        }

        List<Map<String, Object>> mirrorRecords = mirrorPage.getRecords() != null
                ? new ArrayList<>(mirrorPage.getRecords())
                : new ArrayList<>();
        Set<String> mirrorPageIds = new HashSet<>();
        for (int i = 0; i < mirrorRecords.size(); i++) {
            Map<String, Object> mirror = mirrorRecords.get(i);
            String id = appLocalRowId(mirror);
            if (id != null) {
                mirrorPageIds.add(id);
                Map<String, Object> local = localById.get(id);
                if (local != null) {
                    Map<String, Object> merged = new LinkedHashMap<>(mirror);
                    merged.putAll(local);
                    // 保留镜像 id / dataId，避免本端草稿冲掉简道云主键
                    if (mirror.get("id") != null) {
                        merged.put("id", mirror.get("id"));
                    }
                    if (mirror.get("dataId") != null && StringUtils.hasText(String.valueOf(mirror.get("dataId")))) {
                        merged.put("dataId", mirror.get("dataId"));
                    }
                    syncBizFieldAliases(merged);
                    mirrorRecords.set(i, merged);
                } else {
                    syncBizFieldAliases(mirror);
                }
            }
        }

        List<Map<String, Object>> appCreated = new ArrayList<>();
        for (Map<String, Object> row : localRows) {
            syncBizFieldAliases(row);
            if (!appLocalMatchesKeyword(row, keyword)) {
                continue;
            }
            Object dataId = row.get("dataId");
            boolean noDataId = dataId == null || !StringUtils.hasText(String.valueOf(dataId).trim());
            if (!noDataId) {
                continue;
            }
            String id = appLocalRowId(row);
            if (id != null && mirrorPageIds.contains(id)) {
                continue;
            }
            Map<String, Object> copy = new LinkedHashMap<>(row);
            copy.put("_source", "app-local");
            syncBizFieldAliases(copy);
            appCreated.add(copy);
        }
        appCreated.sort(Comparator.comparing(this::appLocalSortTime, Comparator.reverseOrder()));

        long mirrorTotal = mirrorPage.getTotal() != null ? mirrorPage.getTotal() : 0L;
        long total = mirrorTotal + appCreated.size();
        if (pageNo <= 1 && !appCreated.isEmpty()) {
            List<Map<String, Object>> combined = new ArrayList<>(appCreated.size() + mirrorRecords.size());
            combined.addAll(appCreated);
            combined.addAll(mirrorRecords);
            return new PageResult<>(total, combined);
        }
        return new PageResult<>(total, mirrorRecords);
    }

    private static String appLocalRowId(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        Object id = row.get("id");
        if (id != null && StringUtils.hasText(String.valueOf(id).trim())) {
            return String.valueOf(id).trim();
        }
        Object dataId = row.get("dataId");
        if (dataId != null && StringUtils.hasText(String.valueOf(dataId).trim())) {
            return "dataId:" + String.valueOf(dataId).trim();
        }
        return null;
    }

    private static boolean appLocalMatchesKeyword(Map<String, Object> row, String keyword) {
        if (!StringUtils.hasText(keyword)) {
            return true;
        }
        String kw = keyword.trim().toLowerCase(Locale.ROOT);
        // 结账枚举关键字：走别名精确匹配，避免 unsettled 被「settled」子串误命中
        if (looksLikeSettlementStatus(keyword)) {
            Object status = resolveRowFieldValue(row, "settlementStatus");
            String raw = status == null ? "" : String.valueOf(status);
            if (equalsFilterToken(raw, normalizeFilterText(raw), keyword)) {
                return true;
            }
            // 纯结账词不再扫整行 JSON，防止误命中其它字段里的 settled 子串
            if ("settled".equals(kw) || "unsettled".equals(kw)
                    || "已结账".equals(keyword.trim()) || "未结账".equals(keyword.trim())) {
                return false;
            }
        }
        // 只扫英文字段值，避免「业务员」旧值与 salesperson 新值并存时关键词误命中
        StringBuilder hay = new StringBuilder();
        for (Map.Entry<String, Object> e : row.entrySet()) {
            String key = e.getKey();
            if (key == null || key.isEmpty() || key.startsWith("_")) {
                continue;
            }
            // 跳过中文标签重复键（与英文 key 同步后仍可能残留历史差异）
            if (key.chars().anyMatch(ch -> Character.UnicodeScript.of(ch) == Character.UnicodeScript.HAN)) {
                continue;
            }
            Object val = e.getValue();
            if (val == null) {
                continue;
            }
            if ("salesperson".equals(key) || "salesman".equals(key) || "submitter".equals(key)
                    || "supplier".equals(key)) {
                hay.append(' ').append(extractPersonDisplayName(val).toLowerCase(Locale.ROOT));
            } else {
                hay.append(' ').append(String.valueOf(val).toLowerCase(Locale.ROOT));
            }
        }
        Object status = resolveRowFieldValue(row, "settlementStatus");
        if (status != null) {
            String s = String.valueOf(status).trim();
            if ("settled".equalsIgnoreCase(s) || "已结账".equals(s)) {
                hay.append(" 已结账");
            } else if ("unsettled".equalsIgnoreCase(s) || "未结账".equals(s)) {
                hay.append(" 未结账");
            }
        }
        return hay.toString().contains(kw);
    }

    private String appLocalSortTime(Map<String, Object> row) {
        Object updateTime = row.get("updateTime");
        if (updateTime != null && StringUtils.hasText(String.valueOf(updateTime))) {
            return String.valueOf(updateTime);
        }
        Object submitTime = row.get("submitTime");
        if (submitTime != null && StringUtils.hasText(String.valueOf(submitTime))) {
            return String.valueOf(submitTime);
        }
        return "";
    }

    /**
     * 销售类表单（成品/配件审批单、台账）：只读本地镜像表。
     * 打开页面不请求简道云；点「同步」增量更新，「重新同步所有」全量写入。
     */
    private PageResult<List<Map<String, Object>>> listSalesFromDb(String bizKey,
                                                                  int pageNo,
                                                                  int pageSize,
                                                                  String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId(bizKey);
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        // 回收证明控件名为英文别名（number/car_number 等），与本地字段名不一致；schema 缺失或同名标签覆盖时会整列空白
        Map<String, String> labelToWidget = "recycle-certificate".equals(bizKey)
                ? recycleCertificateWidgetMap()
                : buildLabelToWidget(entryId);

        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, (id, dataId, rawData, creator, createTime, updateTime) -> {
            Map<String, Object> item = mapRow(id, dataId, rawData, creator, createTime, updateTime, fieldMap, labelToWidget);
            if (item.get("description") == null && item.get("remark") != null) {
                item.put("description", item.get("remark"));
            }
            if ("finished-product-approval".equals(bizKey) || "part-approval".equals(bizKey)) {
                item.put("processStatus", toSalesProcessLabel(item.get("processStatus")));
                JSONObject raw = parseRaw(rawData);
                List<String> images = imageUrls(raw.get("_widget_1739950030613"));
                if (images.isEmpty()) {
                    images = mediaUrlList(item.get("image"));
                }
                List<String> attachments = imageUrls(raw.get("_widget_1739950030614"));
                if (attachments.isEmpty()) {
                    attachments = mediaUrlList(item.get("attachment"));
                }
                item.put("image", images);
                item.put("attachment", attachments);
                item.put("hasImage", !images.isEmpty());
                item.put("hasAttachment", !attachments.isEmpty());
                // 编号优先覆盖运行时；兼容历史以 dataId/id 发起的流程
                String code = stringify(item.get("code"));
                String rk = StringUtils.hasText(code)
                        ? code
                        : (dataId != null ? String.valueOf(dataId) : stringify(item.get("id")));
                salesApprovalService.overlayRuntime(bizKey, rk, item);
            }
            return item;
        });
    }

    private static String toSalesProcessLabel(Object status) {
        if (status == null) {
            return "";
        }
        String text = String.valueOf(status).trim();
        if (!StringUtils.hasText(text)) {
            return "";
        }
        if ("completed".equalsIgnoreCase(text) || "已通过".equals(text) || "已完成".equals(text)) {
            return "已通过";
        }
        if ("rejected".equalsIgnoreCase(text) || "已驳回".equals(text)) {
            return "已驳回";
        }
        if ("processing".equalsIgnoreCase(text) || "审批中".equals(text) || "进行中".equals(text)) {
            return "审批中";
        }
        return text;
    }

    private static boolean hasMedia(Object value) {
        return !mediaUrlList(value).isEmpty();
    }

    /** 从已映射字段中筛出可访问的 http(s) 链接（过滤掉仅文件名的情况） */
    private static List<String> mediaUrlList(Object value) {
        List<String> urls = new ArrayList<>();
        if (value == null) {
            return urls;
        }
        if (value instanceof List) {
            for (Object o : (List<?>) value) {
                if (o == null) {
                    continue;
                }
                String text = String.valueOf(o).trim();
                if (isHttpUrl(text)) {
                    urls.add(text);
                }
            }
            return urls;
        }
        String text = String.valueOf(value).trim();
        if (isHttpUrl(text)) {
            urls.add(text);
        }
        return urls;
    }

    private static boolean isHttpUrl(String text) {
        if (!StringUtils.hasText(text)) {
            return false;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        return lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("/images/");
    }

    /**
     * 业务结账付款申请：只读本地镜像表。打开页面不请求简道云；点「同步」增量更新，「重新同步所有」全量写入。
     */
    private PageResult<List<Map<String, Object>>> listPaymentApplicationFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("payment-application");
        if (usePricingMirror()) {
            LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingFormData::getEntryId, entryId);
            if (StringUtils.hasText(keyword)) {
                String kw = keyword.trim();
                wrapper.and(w -> w.eq(JdyPricingFormData::getDataId, kw).or().like(JdyPricingFormData::getRawData, kw));
            }
            wrapper.orderByDesc(JdyPricingFormData::getJdyCreateTime).orderByDesc(JdyPricingFormData::getId);
            Page<JdyPricingFormData> page = jdyPricingFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
            List<Map<String, Object>> records = new ArrayList<>();
            for (JdyPricingFormData row : page.getRecords()) {
                Map<String, Object> item = mapPaymentApplicationRow(row.getId(), row.getDataId(), row.getRawData(),
                        row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime());
                item.put("_source", JdyBusinessForms.SOURCE_PRICING);
                records.add(item);
            }
            return new PageResult<>(page.getTotal(), records);
        }
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            wrapper.and(w -> w.eq(JdyFormData::getDataId, kw).or().like(JdyFormData::getRawData, kw));
        }
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapPaymentApplicationRow(row.getId(), row.getDataId(), row.getRawData(),
                    row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime()));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    /** 按 dataId 取单条付款申请（钉钉工作通知「查看详情」深链用）。 */
    public Map<String, Object> getPaymentApplicationByDataId(String dataId) {
        if (!StringUtils.hasText(dataId)) {
            return null;
        }
        String entryId = requireEntryId("payment-application");
        if (usePricingMirror()) {
            JdyPricingFormData pricing = jdyPricingFormDataMapper.selectOne(new LambdaQueryWrapper<JdyPricingFormData>()
                    .eq(JdyPricingFormData::getEntryId, entryId)
                    .eq(JdyPricingFormData::getDataId, dataId.trim())
                    .last("LIMIT 1"));
            if (pricing == null) {
                return null;
            }
            Map<String, Object> item = mapPaymentApplicationRow(pricing.getId(), pricing.getDataId(), pricing.getRawData(),
                    pricing.getCreatorName(), pricing.getJdyCreateTime(), pricing.getJdyUpdateTime());
            item.put("_source", JdyBusinessForms.SOURCE_PRICING);
            return item;
        }
        JdyFormData row = jdyFormDataMapper.selectOne(new LambdaQueryWrapper<JdyFormData>()
                .eq(JdyFormData::getEntryId, entryId)
                .eq(JdyFormData::getDataId, dataId.trim())
                .last("LIMIT 1"));
        if (row == null) {
            return null;
        }
        return mapPaymentApplicationRow(row.getId(), row.getDataId(), row.getRawData(),
                row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime());
    }

    private Map<String, Object> mapPaymentApplicationRow(Long id, String dataId, String rawData,
                                                         String creatorName, String jdyCreateTime, String jdyUpdateTime) {
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("payment-application");
        Map<String, String> labelToWidget = paymentApplicationWidgetMap();
        Map<String, String> detailWidgets = paymentDetailWidgetMap();
        Map<String, Object> item = mapRow(id, dataId, rawData, creatorName,
                jdyCreateTime, jdyUpdateTime, fieldMap, labelToWidget);
        item.put("details", mapPaymentDetails(item.get("details"), detailWidgets));
        mergePaymentReceiptUpload(item, rawData);
        localizeImageFields(item, dataId);
        enrichPaymentProcessFields(item);
        return item;
    }

    private Map<String, String> paymentApplicationWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("日期", "_widget_1727588392520");
        map.put("申请人", "_widget_1727588392521");
        map.put("部门单选", "_widget_1727588392522");
        map.put("付款明细", "_widget_1727589151914");
        map.put("合计金额(小写)", "_widget_1727589151956");
        map.put("合计金额(大写)", "_widget_1727589151960");
        map.put("车辆数量", "_widget_1731138285087");
        map.put("总吨位", "_widget_1731138285088");
        map.put("付款账户", "_widget_1731138285077");
        map.put("付款方式", "_widget_1731141601437");
        map.put("收款单位1", "_widget_1731141601434");
        map.put("收款账号1", "_widget_1731141601435");
        map.put("开户行1", "_widget_1731141601436");
        map.put("银行账号1", "_widget_1731141601439");
        map.put("图片", "_widget_1732011124281");
        map.put("收款单位2", "_widget_1776481117764");
        map.put("收款账号2", "_widget_1776481117766");
        map.put("开户行2", "_widget_1776481117767");
        map.put("银行账号2", "_widget_1776481117768");
        map.put("附件", "_widget_1732011124282");
        map.put("付款事由", "_widget_1727588392527");
        // 付款回执单：图片 + 附件双控件（样例 dataId=6ad6da134c0851689c1cc5ec）
        map.put("付款回执单", "_widget_1731378617520");
        return map;
    }

    /**
     * 付款明细子表控件（entryId=66f8e827c75fa95816c2bef3，对照真实数据行）。
     * 关联控件 _widget_1727589151919 存 linkDataId；无「自送/扣小件」子列。
     */
    private Map<String, String> paymentDetailWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("_widget_1727589151919", "linkDataId");
        map.put("_widget_1731985678992", "vehicleVin");
        map.put("_widget_1731985678994", "overweightDate");
        map.put("_widget_1731985678995", "plateNo");
        map.put("_widget_1731985678996", "vehicleType");
        map.put("_widget_1731985678997", "vehicleModel");
        map.put("_widget_1731985678999", "supplier");
        map.put("_widget_1731985679000", "salesman");
        map.put("_widget_1731985679001", "returnLocation");
        map.put("_widget_1731985679002", "tonnage");
        map.put("_widget_1731985679003", "iron");
        map.put("_widget_1731985679004", "aluminum");
        map.put("_widget_1731985679005", "ternary");
        map.put("_widget_1731985679006", "battery");
        map.put("_widget_1731985679007", "kgDiff");
        map.put("_widget_1731985679008", "deductNetWeight");
        map.put("_widget_1731985679009", "deductBattery");
        map.put("_widget_1731985679010", "goodCondition");
        map.put("_widget_1731985679011", "deductTwoBox");
        map.put("_widget_1731985679012", "deductBreadBox");
        map.put("_widget_1731985679013", "deductIronRing");
        map.put("_widget_1731985679014", "deductDiesel");
        map.put("_widget_1731985679015", "unitPrice");
        map.put("_widget_1731985679016", "totalPrice");
        map.put("_widget_1731985679017", "remark");
        // 中文标签兜底（本地手填行）
        map.put("编号", "vehicleVin");
        map.put("过磅日期", "overweightDate");
        map.put("车牌号", "plateNo");
        map.put("车辆类型", "vehicleType");
        map.put("车辆型号", "vehicleModel");
        map.put("供应商", "supplier");
        map.put("业务员", "salesman");
        map.put("回车地", "returnLocation");
        map.put("吨位", "tonnage");
        map.put("铁", "iron");
        map.put("铝", "aluminum");
        map.put("三元", "ternary");
        map.put("电瓶", "battery");
        map.put("公斤差", "kgDiff");
        map.put("扣净重", "deductNetWeight");
        map.put("扣电瓶", "deductBattery");
        map.put("车况较好", "goodCondition");
        map.put("扣两厢", "deductTwoBox");
        map.put("扣面包斗斗", "deductBreadBox");
        map.put("扣铁圈", "deductIronRing");
        map.put("扣柴油", "deductDiesel");
        map.put("单价", "unitPrice");
        map.put("总价", "totalPrice");
        map.put("备注", "remark");
        return map;
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> mapPaymentDetails(Object rawDetails, Map<String, String> detailWidgets) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (!(rawDetails instanceof JSONArray) && !(rawDetails instanceof List)) {
            return out;
        }
        List<?> rows = rawDetails instanceof JSONArray
                ? (JSONArray) rawDetails
                : (List<?>) rawDetails;
        int idx = 0;
        for (Object rowObj : rows) {
            idx++;
            JSONObject row;
            if (rowObj instanceof JSONObject) {
                row = (JSONObject) rowObj;
            } else if (rowObj instanceof Map) {
                row = new JSONObject((Map<String, Object>) rowObj);
            } else {
                continue;
            }
            Map<String, Object> mapped = new LinkedHashMap<>();
            mapped.put("key", idx);
            mapped.put("serialNo", idx);
            mapped.put("linkDataId", "");
            for (String field : new String[]{
                    "vehicleVin", "overweightDate", "plateNo", "vehicleType", "vehicleModel",
                    "supplier", "salesman", "returnLocation", "tonnage", "iron", "aluminum",
                    "ternary", "battery", "kgDiff", "deductNetWeight", "deductBattery",
                    "goodCondition", "deductTwoBox", "deductBreadBox", "deductIronRing",
                    "deductDiesel", "selfDelivery", "deductSmallParts", "unitPrice", "totalPrice", "remark"
            }) {
                mapped.put(field, "");
            }
            for (Map.Entry<String, Object> e : row.entrySet()) {
                String key = e.getKey();
                if (key == null || (key.startsWith("_") && !key.startsWith("_widget_"))) {
                    continue;
                }
                String field = detailWidgets.get(key);
                if (field == null) {
                    field = detailWidgets.get(normalizeLabel(key));
                }
                if (field == null && detailWidgets.containsValue(key)) {
                    field = key;
                }
                if (field == null) {
                    continue;
                }
                Object val = e.getValue();
                if (val instanceof JSONObject) {
                    JSONObject obj = (JSONObject) val;
                    if (obj.containsKey("value")) {
                        val = obj.get("value");
                    }
                    if (val instanceof JSONObject) {
                        JSONObject inner = (JSONObject) val;
                        if (inner.containsKey("name")) {
                            val = inner.getString("name");
                        } else if (inner.containsKey("id")) {
                            val = inner.getString("id");
                        }
                    } else if (obj.containsKey("name")) {
                        val = obj.getString("name");
                    } else if (obj.containsKey("id")) {
                        val = obj.getString("id");
                    }
                }
                if (val == null || "null".equals(String.valueOf(val))) {
                    mapped.put(field, "");
                } else if (field.toLowerCase(Locale.ROOT).contains("date")) {
                    mapped.put(field, formatDate(String.valueOf(val)));
                } else {
                    mapped.put(field, String.valueOf(val));
                }
            }
            // 兼容已是前端字段名的本地行
            for (String field : mapped.keySet()) {
                if ("".equals(mapped.get(field)) && row.containsKey(field)) {
                    Object v = row.get(field);
                    mapped.put(field, v == null || "null".equals(String.valueOf(v)) ? "" : String.valueOf(v));
                }
            }
            out.add(mapped);
        }
        return out;
    }

    private void enrichPaymentProcessFields(Map<String, Object> item) {
        Object status = item.get("processStatus");
        if (status == null || !StringUtils.hasText(stringify(status))) {
            status = item.get("流程状态");
        }
        if (status == null || !StringUtils.hasText(stringify(status))) {
            status = item.get("flowState");
        }
        String mapped = mapFlowState(status);
        item.put("processStatus", mapped);
        if (!StringUtils.hasText(stringify(item.get("currentNode")))) {
            Object node = item.get("当前节点");
            if (StringUtils.hasText(stringify(node))) {
                item.put("currentNode", stringify(node));
            } else if ("completed".equals(mapped)) {
                item.put("currentNode", "流程结束");
            } else if ("rejected".equals(mapped)) {
                item.put("currentNode", "已驳回");
            } else {
                item.put("currentNode", "财务审核");
            }
        }
        if (!StringUtils.hasText(stringify(item.get("currentHandler")))) {
            Object handler = item.get("当前负责人");
            if (StringUtils.hasText(stringify(handler))) {
                item.put("currentHandler", stringify(handler));
            } else if ("completed".equals(mapped) || "rejected".equals(mapped)) {
                item.put("currentHandler", "");
            }
        }
    }

    private String mapFlowState(Object raw) {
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
        if (text.contains("否决") || text.contains("驳回")
                || "rejected".equalsIgnoreCase(text) || "reject".equalsIgnoreCase(text)) {
            return "rejected";
        }
        if ("0".equals(text) || "进行中".equals(text) || "处理中".equals(text)
                || "processing".equalsIgnoreCase(text) || "in_progress".equalsIgnoreCase(text)) {
            return "processing";
        }
        return text;
    }

    @SuppressWarnings("unchecked")
    private void mergePaymentReceiptUpload(Map<String, Object> item, String rawData) {
        JSONObject raw = parseRaw(rawData);
        List<String> fromUpload = imageUrls(raw.get("_widget_1731378617521"));
        if (fromUpload.isEmpty()) {
            return;
        }
        List<String> merged = new ArrayList<>();
        Object existing = item.get("paymentReceipt");
        if (existing instanceof List) {
            for (Object o : (List<?>) existing) {
                if (o != null && StringUtils.hasText(String.valueOf(o))) {
                    merged.add(String.valueOf(o));
                }
            }
        }
        for (String u : fromUpload) {
            if (!merged.contains(u)) {
                merged.add(u);
            }
        }
        item.put("paymentReceipt", merged);
    }

    private void localizeImageFields(Map<String, Object> item, String dataId) {
        item.put("images", toLocalImageUrls(item.get("images"), dataId, "images"));
        item.put("paymentReceipt", toLocalImageUrls(item.get("paymentReceipt"), dataId, "receipt"));
        // 兼容旧前端单字段 image
        Object images = item.get("images");
        if (images instanceof List && !((List<?>) images).isEmpty()) {
            item.put("image", ((List<?>) images).get(0));
        } else {
            item.put("image", "");
        }
        Object receipt = item.get("paymentReceipt");
        if (receipt instanceof List && !((List<?>) receipt).isEmpty()) {
            item.put("paymentReceipt", receipt);
        }
    }

    @SuppressWarnings("unchecked")
    private List<String> toLocalImageUrls(Object raw, String dataId, String folder) {
        List<String> urls = new ArrayList<>();
        if (raw instanceof List) {
            for (Object o : (List<?>) raw) {
                if (o != null && StringUtils.hasText(String.valueOf(o))) {
                    urls.add(String.valueOf(o));
                }
            }
        } else if (raw instanceof String && StringUtils.hasText((String) raw)) {
            String s = ((String) raw).trim();
            if (s.startsWith("[")) {
                try {
                    JSONArray arr = JSON.parseArray(s);
                    for (int i = 0; i < arr.size(); i++) {
                        urls.add(String.valueOf(arr.get(i)));
                    }
                } catch (Exception ignored) {
                    urls.add(s);
                }
            } else {
                urls.add(s);
            }
        }
        List<String> local = new ArrayList<>();
        for (String url : urls) {
            if (url.startsWith("/images/")) {
                local.add(url);
                continue;
            }
            String mapped = resolveLocalImageUrl(dataId, folder, url);
            local.add(StringUtils.hasText(mapped) ? mapped : url);
        }
        return local;
    }

    /** 同步后把付款申请图片/回执下载到 admin-app/public/images。 */
    public int downloadPaymentApplicationImages() {
        String entryId = requireEntryId("payment-application");
        Map<String, String> widgets = paymentApplicationWidgetMap();
        String imageWidget = widgets.get("图片");
        String receiptWidget = widgets.get("付款回执单");
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        List<JdyFormData> rows = jdyFormDataMapper.selectList(wrapper);
        int saved = 0;
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            saved += downloadImageArray(raw.get(imageWidget), row.getDataId(), "images");
            saved += downloadImageArray(raw.get(receiptWidget), row.getDataId(), "receipt");
            saved += downloadImageArray(raw.get("_widget_1731378617521"), row.getDataId(), "receipt");
        }
        log.info("付款申请图片落盘完成: {} 个文件", saved);
        return saved;
    }

    private int downloadImageArray(Object rawValue, String dataId, String folder) {
        if (!(rawValue instanceof JSONArray)) {
            return 0;
        }
        int count = 0;
        JSONArray arr = (JSONArray) rawValue;
        for (int i = 0; i < arr.size(); i++) {
            Object item = arr.get(i);
            String url = null;
            if (item instanceof JSONObject) {
                url = firstNonBlank(((JSONObject) item).getString("url"),
                        ((JSONObject) item).getString("previewUrl"));
            } else if (item != null) {
                url = String.valueOf(item);
            }
            if (!StringUtils.hasText(url) || url.startsWith("/images/")) {
                continue;
            }
            String local = downloadOneImage(dataId, folder, url);
            if (StringUtils.hasText(local)) {
                count++;
            }
        }
        return count;
    }

    private String resolveLocalImageUrl(String dataId, String folder, String remoteUrl) {
        if (!StringUtils.hasText(remoteUrl) || !StringUtils.hasText(dataId)) {
            return null;
        }
        try {
            Path file = localImagePath(dataId, folder, remoteUrl);
            if (Files.exists(file)) {
                return "/images/payment-application/" + safeSeg(dataId) + "/" + folder + "/" + file.getFileName();
            }
        } catch (Exception ignored) {
            // fall through
        }
        return null;
    }

    private String downloadOneImage(String dataId, String folder, String remoteUrl) {
        try {
            Path target = localImagePath(dataId, folder, remoteUrl);
            if (Files.exists(target) && Files.size(target) > 0) {
                return "/images/payment-application/" + safeSeg(dataId) + "/" + folder + "/" + target.getFileName();
            }
            Files.createDirectories(target.getParent());
            HttpURLConnection conn = (HttpURLConnection) new URL(remoteUrl).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "ZtDismantling/1.0");
            try (InputStream in = conn.getInputStream()) {
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            }
            return "/images/payment-application/" + safeSeg(dataId) + "/" + folder + "/" + target.getFileName();
        } catch (Exception e) {
            log.debug("下载付款申请图片失败: {} -> {}", remoteUrl, e.getMessage());
            return null;
        }
    }

    private Path localImagePath(String dataId, String folder, String remoteUrl) throws IOException {
        String ext = guessExt(remoteUrl);
        String hash = md5Short(remoteUrl);
        Path root = Paths.get(imageDir).toAbsolutePath().normalize();
        return root.resolve("payment-application").resolve(safeSeg(dataId)).resolve(folder).resolve(hash + ext);
    }

    private String safeSeg(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "unknown";
        }
        return raw.replaceAll("[^a-zA-Z0-9_-]", "_");
    }

    private String guessExt(String url) {
        String path = url;
        int q = path.indexOf('?');
        if (q > 0) {
            path = path.substring(0, q);
        }
        int dot = path.lastIndexOf('.');
        if (dot > 0 && path.length() - dot <= 5) {
            String ext = path.substring(dot).toLowerCase(Locale.ROOT);
            if (ext.matches("\\.(png|jpe?g|gif|webp|bmp)")) {
                return ext.equals(".jpeg") ? ".jpg" : ext;
            }
        }
        return ".png";
    }

    private String md5Short(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] dig = md.digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                sb.append(String.format("%02x", dig[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(Math.abs(text.hashCode()));
        }
    }

    /**
     * 业务收货：只读本地镜像表，按简道云创建时间最新在前。
     * 收车实例读 jdy_form_data；议价实例（primary-source=pricing）读 jdy_pricing_form_data。
     * 打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     * 大板车为空表示散户（不补默认值）；有车牌则为大板车数据。日期按 yyyy-MM-dd 展示。
     */
    private PageResult<List<Map<String, Object>>> listReceiptFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("receipt");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("receipt");
        Map<String, String> labelToWidget = receiptWidgetMap();

        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, null, (id, dataId, raw, creator, createTime, updateTime) -> {
            Map<String, Object> item = mapRow(id, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget);
            Object dt = item.get("datetime");
            if (dt != null && StringUtils.hasText(String.valueOf(dt))) {
                // 简道云存 UTC（如 2026-12-05T16:00:00Z = 上海 12-06），勿直接 substring 前 10 位
                String day = formatDate(String.valueOf(dt).trim());
                if (StringUtils.hasText(day) && day.length() >= 10) {
                    day = day.substring(0, 10);
                }
                item.put("datetime", day);
                item.put("日期时间", day);
            }
            return item;
        });
    }

    @FunctionalInterface
    private interface MirrorRowMapper {
        Map<String, Object> map(Long id, String dataId, String rawData, String creatorName,
                                String jdyCreateTime, String jdyUpdateTime);
    }

    private PageResult<List<Map<String, Object>>> pageMirrorByEntry(String entryId,
                                                                    int safePage,
                                                                    int safeSize,
                                                                    String keyword,
                                                                    boolean orderByJdyCreateTime,
                                                                    MirrorRowMapper mapper) {
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, orderByJdyCreateTime, null, mapper);
    }

    /** 按 primary-source 选择收车/议价镜像表分页。 */
    private PageResult<List<Map<String, Object>>> pageMirrorByEntry(String entryId,
                                                                    int safePage,
                                                                    int safeSize,
                                                                    String keyword,
                                                                    boolean orderByJdyCreateTime,
                                                                    Long idFilter,
                                                                    MirrorRowMapper mapper) {
        if (usePricingMirror()) {
            LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingFormData::getEntryId, entryId);
            if (idFilter != null && idFilter > 0) {
                wrapper.eq(JdyPricingFormData::getId, idFilter);
            }
            if (StringUtils.hasText(keyword)) {
                wrapper.like(JdyPricingFormData::getRawData, keyword.trim());
            }
            if (orderByJdyCreateTime) {
                wrapper.orderByDesc(JdyPricingFormData::getJdyCreateTime).orderByDesc(JdyPricingFormData::getId);
            } else {
                wrapper.orderByDesc(JdyPricingFormData::getId);
            }
            Page<JdyPricingFormData> page = jdyPricingFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
            List<Map<String, Object>> records = new ArrayList<>();
            for (JdyPricingFormData row : page.getRecords()) {
                Map<String, Object> item = mapper.map(row.getId(), row.getDataId(), row.getRawData(),
                        row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime());
                item.put("_source", JdyBusinessForms.SOURCE_PRICING);
                records.add(item);
            }
            return new PageResult<>(page.getTotal(), records);
        }
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (idFilter != null && idFilter > 0) {
            wrapper.eq(JdyFormData::getId, idFilter);
        }
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        if (orderByJdyCreateTime) {
            wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        } else {
            wrapper.orderByDesc(JdyFormData::getId);
        }
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapper.map(row.getId(), row.getDataId(), row.getRawData(),
                    row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime()));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    public void clearReceiptCache() {
        receiptCache.clear();
    }

    /**
     * 过磅查验：只读本地镜像表。打开页面不请求简道云；点「同步」增量更新，「重新同步所有」全量写入。
     */
    private PageResult<List<Map<String, Object>>> listWeighingInspectionFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("weighing-inspection");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("weighing-inspection");
        Map<String, String> labelToWidget = weighingInspectionWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true,
                (id, dataId, raw, creator, createTime, updateTime) ->
                        mapRow(id, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget));
    }

    private static final int WEIGHING_SELECTABLE_RECENT_PAGES = 3;
    private static final int WEIGHING_SELECTABLE_KEYWORD_PAGES = 3;
    private static final int WEIGHING_SELECTABLE_PAGE_SIZE = 100;
    private static final int WEIGHING_SELECTABLE_LIMIT = 300;

    /**
     * 过磅入场编号选号（拆解 / 综合拆解 / 查验照片 / 报废入库）：
     * 一次返回；镜像近期或按编号等字段搜 + biz_local；按入场编号去重；可选排除下游已占用。
     * 关键字只走 JSON 业务字段 / 提交人，禁止 raw_data 全量 LIKE（含图片时极慢）。
     */
    public List<Map<String, Object>> listWeighingSelectable(String keepEntryCode,
                                                           String keyword,
                                                           String excludeUsedBizKey) {
        Set<String> used = collectUsedEntryCodes(excludeUsedBizKey, keepEntryCode);
        Map<String, Map<String, Object>> byCode = new LinkedHashMap<>();

        upsertWeighingSelectableRows(byCode, bizLocalService.getRows("weighing-inspection"), used);

        String kw = StringUtils.hasText(keyword) ? keyword.trim() : "";
        int maxPages = StringUtils.hasText(kw) ? WEIGHING_SELECTABLE_KEYWORD_PAGES : WEIGHING_SELECTABLE_RECENT_PAGES;
        for (int page = 1; page <= maxPages; page++) {
            PageResult<List<Map<String, Object>>> mirrorPage = StringUtils.hasText(kw)
                    ? listWeighingInspectionSelectableFromDb(page, WEIGHING_SELECTABLE_PAGE_SIZE, kw)
                    : listWeighingInspectionFromDb(page, WEIGHING_SELECTABLE_PAGE_SIZE, null);
            List<Map<String, Object>> records = mirrorPage != null ? mirrorPage.getRecords() : null;
            if (records == null || records.isEmpty()) {
                break;
            }
            upsertWeighingSelectableRows(byCode, records, used);
            long total = mirrorPage.getTotal() != null ? mirrorPage.getTotal() : 0L;
            if ((long) page * WEIGHING_SELECTABLE_PAGE_SIZE >= total) {
                break;
            }
        }

        List<Map<String, Object>> list = new ArrayList<>(byCode.values());
        if (StringUtils.hasText(kw)) {
            String norm = kw.toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
            List<Map<String, Object>> filtered = new ArrayList<>();
            for (Map<String, Object> row : list) {
                if (weighingSelectableMatchesKeyword(row, norm)) {
                    filtered.add(row);
                }
            }
            list = filtered;
        }
        list.sort((a, b) -> weighingSelectableSortKey(b).compareTo(weighingSelectableSortKey(a)));
        if (list.size() > WEIGHING_SELECTABLE_LIMIT) {
            list = new ArrayList<>(list.subList(0, WEIGHING_SELECTABLE_LIMIT));
        }
        return bizLocalService.slimRowsForSelectable(list);
    }

    private Set<String> collectUsedEntryCodes(String excludeUsedBizKey, String keepEntryCode) {
        Set<String> used = new LinkedHashSet<>();
        String keep = StringUtils.hasText(keepEntryCode) ? keepEntryCode.trim() : "";
        if (!StringUtils.hasText(excludeUsedBizKey)) {
            return used;
        }
        try {
            for (Map<String, Object> row : bizLocalService.getRows(excludeUsedBizKey.trim())) {
                if (row == null) {
                    continue;
                }
                String code = weighingEntryCodeOf(row);
                if (!StringUtils.hasText(code)) {
                    continue;
                }
                if (StringUtils.hasText(keep) && code.equalsIgnoreCase(keep)) {
                    continue;
                }
                used.add(code);
            }
        } catch (Exception e) {
            log.warn("选号收集已占用编号失败 bizKey={}: {}", excludeUsedBizKey, e.getMessage());
        }
        return used;
    }

    private void upsertWeighingSelectableRows(Map<String, Map<String, Object>> byCode,
                                              List<Map<String, Object>> rows,
                                              Set<String> used) {
        if (rows == null || rows.isEmpty()) {
            return;
        }
        for (Map<String, Object> row : rows) {
            if (row == null) {
                continue;
            }
            String code = weighingEntryCodeOf(row);
            if (!StringUtils.hasText(code) || used.contains(code)) {
                continue;
            }
            Map<String, Object> prev = byCode.get(code);
            if (prev == null) {
                Map<String, Object> copy = new LinkedHashMap<>(row);
                copy.put("entryCode", code);
                copy.put("code", code);
                byCode.put(code, copy);
                continue;
            }
            String prevSort = weighingSelectableSortKey(prev);
            String nextSort = weighingSelectableSortKey(row);
            Map<String, Object> base = nextSort.compareTo(prevSort) >= 0 ? row : prev;
            Map<String, Object> other = base == row ? prev : row;
            Map<String, Object> merged = new LinkedHashMap<>(other);
            merged.putAll(base);
            merged.put("entryCode", code);
            merged.put("code", code);
            byCode.put(code, merged);
        }
    }

    private static String weighingEntryCodeOf(Map<String, Object> row) {
        Object entry = row.get("entryCode");
        if (entry != null && StringUtils.hasText(String.valueOf(entry).trim())) {
            return String.valueOf(entry).trim();
        }
        Object code = row.get("code");
        return code == null ? "" : String.valueOf(code).trim();
    }

    private static String weighingSelectableSortKey(Map<String, Object> row) {
        for (String key : new String[]{"updateTime", "submitTime", "weighDate", "createTime"}) {
            Object v = row.get(key);
            if (v != null && StringUtils.hasText(String.valueOf(v))) {
                return String.valueOf(v).trim();
            }
        }
        Object id = row.get("id");
        return id == null ? "" : String.valueOf(id);
    }

    private static boolean weighingSelectableMatchesKeyword(Map<String, Object> row, String kw) {
        if (!StringUtils.hasText(kw)) {
            return true;
        }
        StringBuilder sb = new StringBuilder();
        for (String key : new String[]{
                "entryCode", "code", "submitter", "vehicleModel", "vehicleType",
                "supplier", "weighDate", "submitTime", "plateNumber", "weighmaster"
        }) {
            Object v = row.get(key);
            if (v != null) {
                sb.append(String.valueOf(v));
            }
        }
        return sb.toString().toLowerCase(Locale.ROOT).replaceAll("\\s+", "").contains(kw);
    }

    /**
     * 选号专用过磅镜像分页：关键字只匹配编号/车牌/提交人等 JSON 字段，避免 raw_data LIKE 扫图片。
     */
    private PageResult<List<Map<String, Object>>> listWeighingInspectionSelectableFromDb(int pageNo,
                                                                                         int pageSize,
                                                                                         String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("weighing-inspection");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("weighing-inspection");
        Map<String, String> labelToWidget = weighingInspectionWidgetMap();
        String like = "%" + keyword.trim() + "%";
        if (usePricingMirror()) {
            LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingFormData::getEntryId, entryId);
            applyWeighingSelectableKeywordPricing(wrapper, like, keyword.trim());
            wrapper.orderByDesc(JdyPricingFormData::getJdyCreateTime).orderByDesc(JdyPricingFormData::getId);
            Page<JdyPricingFormData> page = jdyPricingFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
            List<Map<String, Object>> records = new ArrayList<>();
            for (JdyPricingFormData row : page.getRecords()) {
                Map<String, Object> item = mapRow(row.getId(), row.getDataId(), row.getRawData(),
                        row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget);
                item.put("_source", JdyBusinessForms.SOURCE_PRICING);
                records.add(item);
            }
            return new PageResult<>(page.getTotal(), records);
        }
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        applyWeighingSelectableKeyword(wrapper, like, keyword.trim());
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);
        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapRow(row.getId(), row.getDataId(), row.getRawData(),
                    row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    private static void applyWeighingSelectableKeyword(LambdaQueryWrapper<JdyFormData> wrapper,
                                                       String like,
                                                       String keyword) {
        wrapper.and(w -> w.like(JdyFormData::getCreatorName, keyword)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.entryCode')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.car_number')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.plateNumber')) LIKE {0}", like));
    }

    private static void applyWeighingSelectableKeywordPricing(LambdaQueryWrapper<JdyPricingFormData> wrapper,
                                                             String like,
                                                             String keyword) {
        wrapper.and(w -> w.like(JdyPricingFormData::getCreatorName, keyword)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.entryCode')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.car_number')) LIKE {0}", like)
                .or().apply("JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.plateNumber')) LIKE {0}", like));
    }

    /**
     * 业务结账：只读本地镜像表。打开页面不请求简道云；点「同步」增量更新，「重新同步所有」全量写入。
     * 映射简道云列表全部字段（结账情况～备注）。
     */
    private PageResult<List<Map<String, Object>>> listSettlementFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("settlement");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("settlement");
        Map<String, String> labelToWidget = settlementWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true,
                (id, dataId, raw, creator, createTime, updateTime) ->
                        mapRow(id, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget));
    }

    private Map<String, String> settlementWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("结账情况", "_widget_1731137515357");
        map.put("编号", "_widget_1714275410766");
        map.put("回车日期", "_widget_1714275410768");
        map.put("过磅日期", "_widget_1716802698320");
        map.put("车牌号", "_widget_1714275410769");
        map.put("车辆类型", "_widget_1714275410771");
        map.put("车辆型号", "_widget_1714294318349");
        map.put("供应商", "_widget_1714275410772");
        map.put("业务员", "_widget_1714276096885");
        map.put("回车地", "_widget_1714276096889");
        map.put("吨位", "_widget_1714276096892");
        map.put("铁", "_widget_1715158908534");
        map.put("铝", "_widget_1715158908535");
        map.put("三元", "_widget_1715158908537");
        map.put("电瓶", "_widget_1715158908536");
        map.put("公斤差", "_widget_1716803961758");
        map.put("扣净重", "_widget_1716803961757");
        map.put("扣电瓶", "_widget_1716798305905");
        map.put("车况较好", "_widget_1716798305908");
        map.put("扣两厢", "_widget_1716798305909");
        map.put("扣面包斗斗", "_widget_1716798305910");
        map.put("扣铁圈", "_widget_1716798305911");
        map.put("扣柴油", "_widget_1716798305914");
        map.put("自送", "_widget_1777278914268");
        map.put("扣小件", "_widget_1777278914269");
        map.put("单价", "_widget_1715158908542");
        map.put("总价", "_widget_1715158908543");
        map.put("备注", "_widget_1715150400651");
        return map;
    }

    private Map<String, String> weighingInspectionWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("编号", "number");
        map.put("销户/议价", "procurement_type");
        map.put("过磅日期", "eighing_date");
        map.put("车牌号", "car_number");
        map.put("回车日期", "return_date");
        map.put("车辆类型", "car_type");
        map.put("车辆型号", "vehicle_type");
        map.put("供应商", "supplier");
        map.put("业务员", "salesperson");
        map.put("回车地", "return_address");
        map.put("吨位", "tonnage");
        map.put("压扁", "_widget_1718854113794");
        map.put("营运", "_widget_1718854113796");
        map.put("B 级", "_widget_1718854113798");
        map.put("B级", "_widget_1718854113798");
        map.put("铁", "iron");
        map.put("铝", "aluminium");
        map.put("三元", "sanyuan");
        map.put("电瓶", "battery");
        // 轮胎控件：议价镜像(jdy_pricing_form_data) 为 _widget_1753845662924；
        // 收车 schema/部分历史为 _widget_1753845474778。mapRow 会双键回退。
        // 拆解选过磅编号带入轮胎依赖此映射（收车/议价共用）。
        map.put("轮胎", "_widget_1753845662924");
        map.put("备注", "remark");
        return map;
    }

    /**
     * 手续-回收证明：与过磅验车共用英文控件别名；另有注销单/移交/回收证明等手续字段。
     * 两个「回收证明」同名：单选状态 / 备注文本，需分开映射。
     */
    private Map<String, String> recycleCertificateWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>(weighingInspectionWidgetMap());
        map.put("注销单", "_widget_1742794706692");
        map.put("注销单备注", "_widget_1744944791609");
        map.put("移交手续", "_widget_1742794706694");
        map.put("移交手续备注", "_widget_1744944791610");
        map.put("回收证明", "_widget_1742794706726");
        map.put("回收证明状态", "_widget_1742794706726");
        map.put("回收证明编号", "_widget_1744944791611");
        map.put("回收证明备注", "_widget_1744944791611");
        return map;
    }

    private Map<String, String> receiptWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("供应商名称", "_widget_1714274782100");
        map.put("回车地", "_widget_1715151402907");
        map.put("联系电话", "_widget_1714274782101");
        map.put("日期时间", "_widget_1714274782102");
        map.put("大板车", "_widget_1718853215057");
        map.put("车牌号", "_widget_1714274754595");
        map.put("销户/议价", "_widget_1714274754596");
        map.put("车主身份信息", "_widget_1714274782096");
        map.put("行车本", "_widget_1714274782094");
        map.put("登记证书", "_widget_1714274782092");
        map.put("需说明事项", "_widget_1714274754606");
        map.put("是否查验", "_widget_1715151500531");
        return map;
    }

    private Map<String, String> loadReceiptWidgets(String appId, String entryId) {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("供应商名称", "_widget_1714274782100");
        map.put("回车地", "_widget_1715151402907");
        map.put("联系电话", "_widget_1714274782101");
        map.put("日期时间", "_widget_1714274782102");
        map.put("大板车", "_widget_1718853215057");
        map.put("车牌号", "_widget_1714274754595");
        map.put("销户/议价", "_widget_1714274754596");
        map.put("车主身份信息", "_widget_1714274782096");
        map.put("行车本", "_widget_1714274782094");
        map.put("登记证书", "_widget_1714274782092");
        map.put("需说明事项", "_widget_1714274754606");
        map.put("是否查验", "_widget_1715151500531");
        try {
            JSONObject schema = jdyApiService.getWidgetSchema(appId, entryId);
            JSONArray widgets = schema == null ? null : schema.getJSONArray("widgets");
            if (widgets != null) {
                for (int i = 0; i < widgets.size(); i++) {
                    JSONObject w = widgets.getJSONObject(i);
                    if (w != null && StringUtils.hasText(w.getString("label")) && StringUtils.hasText(w.getString("name"))) {
                        map.put(w.getString("label"), w.getString("name"));
                    }
                }
            }
        } catch (Exception ignored) {
            // 控件清单拉取失败时使用已核对的业务收货字段
        }
        return map;
    }

    /**
     * 查验照片：只读本地镜像表。打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listInspectionPhotoFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("inspection-photo");
        String entryWidget = "_widget_1714276637630";
        String plateWidget = "_widget_1718500021055";
        String imageWidget = "_widget_1714455437727";
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, (id, dataId, rawData, creator, createTime, updateTime) -> {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimInspectionPhoto(id == null ? 0L : id, raw, entryWidget, plateWidget, imageWidget);
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        });
    }

    /**
     * 异地车回车照片：只读本地镜像表。打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listVehiclePhotoFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("vehicle-photo");
        String dateWidget = "_widget_1715154710007";
        String imageWidget = "_widget_1715154710008";
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, (id, dataId, rawData, creator, createTime, updateTime) -> {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimVehiclePhoto(id == null ? 0L : id, raw, dateWidget, imageWidget);
            if (StringUtils.hasText(dataId)) {
                item.put("dataId", dataId);
            }
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        });
    }

    /** 只保留列表要用的字段和图片地址，避免把简道云原始报文再解析一份。 */
    private Map<String, Object> slimInspectionPhoto(long id, JSONObject raw,
                                                     String entryWidget, String plateWidget, String imageWidget) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("dataId", firstNonBlank(raw.getString("_id"), raw.getString("data_id")));
        item.put("entryCode", textOrEmpty(raw.get(entryWidget)));
        item.put("plateNumber", textOrEmpty(raw.get(plateWidget)));
        item.put("images", imageUrls(raw.get(imageWidget)));
        item.put("submitter", resolvePersonName(raw));
        item.put("submitTime", formatDateTime(raw.getString("createTime")));
        item.put("updateTime", formatDateTime(raw.getString("updateTime")));
        return item;
    }

    private Map<String, Object> slimVehiclePhoto(long id, JSONObject raw, String dateWidget, String imageWidget) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("dataId", firstNonBlank(raw.getString("_id"), raw.getString("data_id")));
        String photoDate = formatDate(textOrEmpty(raw.get(dateWidget)));
        if (photoDate != null && photoDate.length() >= 10) {
            photoDate = photoDate.substring(0, 10);
        }
        item.put("photoDate", photoDate == null ? "" : photoDate);
        item.put("images", imageUrls(raw.get(imageWidget)));
        item.put("plateNo", "");
        item.put("remark", "");
        item.put("submitter", resolvePersonName(raw));
        item.put("submitTime", formatDateTime(raw.getString("createTime")));
        item.put("updateTime", formatDateTime(raw.getString("updateTime")));
        return item;
    }

    private String textOrEmpty(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private List<String> imageUrls(Object rawValue) {
        List<String> urls = new ArrayList<>();
        if (!(rawValue instanceof JSONArray)) {
            return urls;
        }
        JSONArray arr = (JSONArray) rawValue;
        for (int i = 0; i < arr.size(); i++) {
            Object item = arr.get(i);
            if (item instanceof JSONObject) {
                String url = firstNonBlank(((JSONObject) item).getString("url"),
                        ((JSONObject) item).getString("previewUrl"));
                if (StringUtils.hasText(url)) {
                    urls.add(url);
                }
            } else if (item != null && StringUtils.hasText(String.valueOf(item))) {
                urls.add(String.valueOf(item));
            }
        }
        return urls;
    }

    /**
     * 挑顶照片：只读本地镜像表。打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listPickTopPhotoFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("pick-top-photo");
        String entryWidget = "_widget_1714276637630";
        String pickTopWidget = "_widget_1714455413994";
        String inspectionWidget = "_widget_1715160005953";
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, (id, dataId, rawData, creator, createTime, updateTime) -> {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimPickTopPhoto(id == null ? 0L : id, raw, entryWidget, pickTopWidget, inspectionWidget);
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        });
    }

    private Map<String, Object> slimPickTopPhoto(long id, JSONObject raw,
                                                 String entryWidget, String pickTopWidget, String inspectionWidget) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("dataId", firstNonBlank(raw.getString("_id"), raw.getString("data_id")));
        item.put("entryCode", textOrEmpty(raw.get(entryWidget)));
        item.put("pickTopPhotos", imageUrls(raw.get(pickTopWidget)));
        item.put("inspectionPhotos", imageUrls(raw.get(inspectionWidget)));
        item.put("submitter", resolvePersonName(raw));
        item.put("submitTime", formatDateTime(raw.getString("createTime")));
        item.put("updateTime", formatDateTime(raw.getString("updateTime")));
        return item;
    }

    /**
     * 拆解：只读本地镜像表（收车 jdy_form_data / 议价 jdy_pricing_form_data，由 primary-source 决定）。
     * 打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listDisassemblyFromDb(int pageNo, int pageSize, String keyword) {
        return listDisassemblyFromDb(pageNo, pageSize, keyword, null);
    }

    private PageResult<List<Map<String, Object>>> listDisassemblyFromDb(int pageNo, int pageSize, String keyword, Long id) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("disassembly");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("disassembly");
        Map<String, String> labelToWidget = disassemblyWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, id,
                (rowId, dataId, raw, creator, createTime, updateTime) ->
                        mapRow(rowId, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget));
    }

    private static boolean supportsFullQuery(String bizKey) {
        return "weighing-sync".equals(bizKey)
                || "receipt".equals(bizKey)
                || "weighing-inspection".equals(bizKey)
                || "inspection-photo".equals(bizKey)
                || "vehicle-photo".equals(bizKey)
                || "scrapped-vehicle".equals(bizKey)
                || "pick-top-photo".equals(bizKey)
                || "disassembly".equals(bizKey)
                || "comprehensive-disassembly".equals(bizKey)
                || "settlement".equals(bizKey)
                || "payment-application".equals(bizKey)
                || "finished-product-approval".equals(bizKey)
                || "finished-product-ledger".equals(bizKey)
                || "part-approval".equals(bizKey)
                || "part-ledger".equals(bizKey)
                || "recycle-certificate".equals(bizKey)
                || "recycle-certificate-daily".equals(bizKey);
    }

    /**
     * 全量镜像(+biz_local)后筛选/排序再分页，供各业务列表表头条件使用。
     * 行数过大时在截断数据集上筛选/排序（避免 OOM），不再丢弃筛选条件。
     */
    private PageResult<List<Map<String, Object>>> listBizQueried(String bizKey,
                                                                 int pageNo,
                                                                 int pageSize,
                                                                 String keyword,
                                                                 Long id,
                                                                 String sortField,
                                                                 String sortOrder,
                                                                 String filtersJson,
                                                                 String sortsJson) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId(bizKey);
        long mirrorCount = countMirrorRows(entryId);
        if (mirrorCount > MAPPED_LIST_SAFE_MAX) {
            // 仍走截断后的内存筛选/排序，禁止回退到「无筛选」数据库分页（否则未结账等条件全部失效）
            log.warn("bizKey={} mirrorRows={} 超过安全上限 {}，在截断数据集上筛选/排序（结果可能不完整）",
                    bizKey, mirrorCount, MAPPED_LIST_SAFE_MAX);
        }
        List<Map<String, Object>> all = new ArrayList<>(loadBizMergedAll(bizKey));
        for (Map<String, Object> row : all) {
            syncBizFieldAliases(row);
            normalizeSettlementStatusField(row);
        }
        if (id != null && id > 0) {
            all.removeIf(row -> {
                Object rowId = row.get("id");
                return rowId == null || !String.valueOf(id).equals(String.valueOf(rowId).trim());
            });
        }
        if (StringUtils.hasText(keyword)) {
            all.removeIf(row -> !appLocalMatchesKeyword(row, keyword));
        }
        List<FieldFilterCond> filters = parseFieldFilters(filtersJson);
        if (StringUtils.hasText(filtersJson) && filters.isEmpty()) {
            log.warn("bizKey={} filters 解析后为空，原始={}", bizKey,
                    filtersJson.length() > 200 ? filtersJson.substring(0, 200) + "..." : filtersJson);
        }
        if (!filters.isEmpty()) {
            all.removeIf(row -> !matchesAllFieldFilters(row, filters));
        }
        List<SortCond> sorts = parseSorts(sortsJson, sortField, sortOrder);
        if (!sorts.isEmpty()) {
            all.sort((a, b) -> {
                for (SortCond s : sorts) {
                    int cmp = compareFieldValues(a.get(s.field), b.get(s.field));
                    if (cmp != 0) {
                        return s.descend ? -cmp : cmp;
                    }
                }
                return 0;
            });
        }
        long total = all.size();
        int from = Math.min((safePage - 1) * safeSize, all.size());
        int to = Math.min(from + safeSize, all.size());
        return new PageResult<>(total, new ArrayList<>(all.subList(from, to)));
    }

    private static final class SortCond {
        final String field;
        final boolean descend;

        SortCond(String field, boolean descend) {
            this.field = field;
            this.descend = descend;
        }
    }

    /** sortsJson 优先；否则回退单列 sortField/sortOrder */
    private List<SortCond> parseSorts(String sortsJson, String sortField, String sortOrder) {
        if (StringUtils.hasText(sortsJson)) {
            try {
                JSONArray arr = JSON.parseArray(sortsJson);
                if (arr != null && !arr.isEmpty()) {
                    List<SortCond> out = new ArrayList<>();
                    Set<String> seen = new HashSet<>();
                    for (int i = 0; i < arr.size(); i++) {
                        JSONObject obj = arr.getJSONObject(i);
                        if (obj == null) {
                            continue;
                        }
                        String field = obj.getString("field");
                        if (!StringUtils.hasText(field)) {
                            field = obj.getString("key");
                        }
                        if (!StringUtils.hasText(field)) {
                            continue;
                        }
                        field = field.trim();
                        if (!seen.add(field)) {
                            continue;
                        }
                        String order = obj.getString("order");
                        boolean descend = !"ascend".equalsIgnoreCase(String.valueOf(order == null ? "" : order).trim());
                        out.add(new SortCond(field, descend));
                    }
                    if (!out.isEmpty()) {
                        return out;
                    }
                }
            } catch (Exception e) {
                log.warn("解析 sorts 失败: {}", e.getMessage());
            }
        }
        if (!StringUtils.hasText(sortField)) {
            return Collections.emptyList();
        }
        boolean descend = !"ascend".equalsIgnoreCase(String.valueOf(sortOrder == null ? "" : sortOrder).trim());
        return Collections.singletonList(new SortCond(sortField.trim(), descend));
    }

    private long countMirrorRows(String entryId) {
        if (!StringUtils.hasText(entryId)) {
            return 0L;
        }
        Long cnt;
        if (usePricingMirror()) {
            cnt = jdyPricingFormDataMapper.selectCount(
                    new LambdaQueryWrapper<JdyPricingFormData>()
                            .eq(JdyPricingFormData::getEntryId, entryId));
        } else {
            cnt = jdyFormDataMapper.selectCount(
                    new LambdaQueryWrapper<JdyFormData>()
                            .eq(JdyFormData::getEntryId, entryId));
        }
        return cnt != null ? cnt : 0L;
    }

    private List<Map<String, Object>> loadBizMergedAll(String bizKey) {
        String entryId = requireEntryId(bizKey);
        String cacheKey = bizKey + ":" + entryId + ":" + (usePricingMirror() ? "p" : "r");
        long now = System.currentTimeMillis();
        MappedListCache cached = mappedListCache.get(cacheKey);
        if (cached != null && cached.expiresAt > now) {
            List<Map<String, Object>> rows = cached.getRows();
            if (rows != null) {
                return rows;
            }
            mappedListCache.remove(cacheKey);
        }
        Object lock = mappedListLocks.computeIfAbsent(cacheKey, k -> new Object());
        synchronized (lock) {
            cached = mappedListCache.get(cacheKey);
            now = System.currentTimeMillis();
            if (cached != null && cached.expiresAt > now) {
                List<Map<String, Object>> rows = cached.getRows();
                if (rows != null) {
                    return rows;
                }
                mappedListCache.remove(cacheKey);
            }
            List<Map<String, Object>> mirror = loadMirrorMappedBatched(bizKey, entryId);
            List<Map<String, Object>> merged = APP_LOCAL_MERGE_KEYS.contains(bizKey)
                    ? mergeLocalIntoFullList(bizKey, mirror)
                    : mirror;
            merged = excludeRecycledRows(bizKey, merged);
            mappedListCache.put(cacheKey, new MappedListCache(now + MAPPED_LIST_TTL_MS, merged));
            return merged;
        }
    }

    /** 分批加载并映射，硬顶 MAPPED_LIST_SAFE_MAX，避免一次 selectList 撑爆堆。 */
    private List<Map<String, Object>> loadMirrorMappedBatched(String bizKey, String entryId) {
        long total = countMirrorRows(entryId);
        int limit = (int) Math.min(total, MAPPED_LIST_SAFE_MAX);
        if (limit <= 0) {
            return new ArrayList<>();
        }
        if (total > MAPPED_LIST_SAFE_MAX) {
            log.warn("bizKey={} entryId={} mirrorRows={}，全量映射截断为 {}",
                    bizKey, entryId, total, MAPPED_LIST_SAFE_MAX);
        }
        List<Map<String, Object>> mirror = new ArrayList<>(limit);
        int pageNo = 1;
        while (mirror.size() < limit) {
            int batch = Math.min(MAPPED_LOAD_BATCH, limit - mirror.size());
            if (usePricingMirror()) {
                Page<JdyPricingFormData> page = jdyPricingFormDataMapper.selectPage(
                        new Page<>(pageNo, batch),
                        new LambdaQueryWrapper<JdyPricingFormData>()
                                .eq(JdyPricingFormData::getEntryId, entryId)
                                .orderByDesc(JdyPricingFormData::getJdyCreateTime)
                                .orderByDesc(JdyPricingFormData::getId));
                List<JdyPricingFormData> rows = page.getRecords();
                if (rows == null || rows.isEmpty()) {
                    break;
                }
                for (JdyPricingFormData row : rows) {
                    Map<String, Object> item = mapBizMirrorRow(bizKey, row.getId(), row.getDataId(), row.getRawData(),
                            row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime());
                    item.put("_source", JdyBusinessForms.SOURCE_PRICING);
                    mirror.add(item);
                }
                if (rows.size() < batch) {
                    break;
                }
            } else {
                Page<JdyFormData> page = jdyFormDataMapper.selectPage(
                        new Page<>(pageNo, batch),
                        new LambdaQueryWrapper<JdyFormData>()
                                .eq(JdyFormData::getEntryId, entryId)
                                .orderByDesc(JdyFormData::getJdyCreateTime)
                                .orderByDesc(JdyFormData::getId));
                List<JdyFormData> rows = page.getRecords();
                if (rows == null || rows.isEmpty()) {
                    break;
                }
                for (JdyFormData row : rows) {
                    mirror.add(mapBizMirrorRow(bizKey, row.getId(), row.getDataId(), row.getRawData(),
                            row.getCreatorName(), row.getJdyCreateTime(), row.getJdyUpdateTime()));
                }
                if (rows.size() < batch) {
                    break;
                }
            }
            pageNo++;
        }
        return mirror;
    }

    private Map<String, Object> mapBizMirrorRow(String bizKey,
                                                Long id,
                                                String dataId,
                                                String rawData,
                                                String creator,
                                                String createTime,
                                                String updateTime) {
        if ("inspection-photo".equals(bizKey)) {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimInspectionPhoto(id == null ? 0L : id, raw,
                    "_widget_1714276637630", "_widget_1718500021055", "_widget_1714455437727");
            if (StringUtils.hasText(dataId)) {
                item.put("dataId", dataId);
            }
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        }
        if ("vehicle-photo".equals(bizKey)) {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimVehiclePhoto(id == null ? 0L : id, raw,
                    "_widget_1715154710007", "_widget_1715154710008");
            if (StringUtils.hasText(dataId)) {
                item.put("dataId", dataId);
            }
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        }
        if ("pick-top-photo".equals(bizKey)) {
            JSONObject raw = parseRaw(rawData);
            Map<String, Object> item = slimPickTopPhoto(id == null ? 0L : id, raw,
                    "_widget_1714276637630", "_widget_1714455413994", "_widget_1715160005953");
            if (StringUtils.hasText(dataId)) {
                item.put("dataId", dataId);
            }
            if (StringUtils.hasText(creator)) {
                item.put("submitter", creator);
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(createTime));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(updateTime));
            }
            return item;
        }
        if ("payment-application".equals(bizKey)) {
            return mapPaymentApplicationRow(id, dataId, rawData, creator, createTime, updateTime);
        }
        if ("finished-product-approval".equals(bizKey)
                || "finished-product-ledger".equals(bizKey)
                || "part-approval".equals(bizKey)
                || "part-ledger".equals(bizKey)
                || "recycle-certificate".equals(bizKey)
                || "recycle-certificate-daily".equals(bizKey)) {
            Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
            Map<String, String> labelToWidget = "recycle-certificate".equals(bizKey)
                    ? recycleCertificateWidgetMap()
                    : buildLabelToWidget(requireEntryId(bizKey));
            Map<String, Object> item = mapRow(id, dataId, rawData, creator, createTime, updateTime, fieldMap, labelToWidget);
            if (item.get("description") == null && item.get("remark") != null) {
                item.put("description", item.get("remark"));
            }
            if ("finished-product-approval".equals(bizKey) || "part-approval".equals(bizKey)) {
                item.put("processStatus", toSalesProcessLabel(item.get("processStatus")));
                JSONObject raw = parseRaw(rawData);
                List<String> images = imageUrls(raw.get("_widget_1739950030613"));
                if (images.isEmpty()) {
                    images = mediaUrlList(item.get("image"));
                }
                List<String> attachments = imageUrls(raw.get("_widget_1739950030614"));
                if (attachments.isEmpty()) {
                    attachments = mediaUrlList(item.get("attachment"));
                }
                item.put("image", images);
                item.put("attachment", attachments);
                item.put("hasImage", !images.isEmpty());
                item.put("hasAttachment", !attachments.isEmpty());
                String code = stringify(item.get("code"));
                String rk = StringUtils.hasText(code)
                        ? code
                        : (dataId != null ? String.valueOf(dataId) : stringify(item.get("id")));
                salesApprovalService.overlayRuntime(bizKey, rk, item);
            }
            return item;
        }
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        Map<String, String> labelToWidget = widgetMapForBiz(bizKey);
        Map<String, Object> item = mapRow(id, dataId, rawData, creator, createTime, updateTime, fieldMap, labelToWidget);
        if ("receipt".equals(bizKey) && item.get("datetime") instanceof String) {
            String dt = (String) item.get("datetime");
            if (StringUtils.hasText(dt)) {
                String day = formatDate(dt.trim());
                if (StringUtils.hasText(day) && day.length() >= 10) {
                    item.put("datetime", day.substring(0, 10));
                }
            }
        }
        return item;
    }

    private Map<String, String> widgetMapForBiz(String bizKey) {
        if ("weighing-sync".equals(bizKey)) {
            return weighingSyncWidgetMap();
        }
        if ("receipt".equals(bizKey)) {
            return receiptWidgetMap();
        }
        if ("weighing-inspection".equals(bizKey)) {
            return weighingInspectionWidgetMap();
        }
        if ("scrapped-vehicle".equals(bizKey)) {
            return scrappedVehicleWidgetMap();
        }
        if ("disassembly".equals(bizKey)) {
            return disassemblyWidgetMap();
        }
        if ("comprehensive-disassembly".equals(bizKey)) {
            return comprehensiveDisassemblyWidgetMap();
        }
        if ("settlement".equals(bizKey)) {
            return settlementWidgetMap();
        }
        return Collections.emptyMap();
    }

    /** 全量合并：有 dataId/同 id 的本端编辑覆盖镜像；无 dataId 的本端新建追加 */
    private List<Map<String, Object>> mergeLocalIntoFullList(String bizKey, List<Map<String, Object>> mirrorRows) {
        List<Map<String, Object>> localRows;
        try {
            localRows = bizLocalService.getRows(bizKey);
        } catch (Exception e) {
            log.warn("全量合并 biz_local 失败 bizKey={}: {}", bizKey, e.getMessage());
            return mirrorRows;
        }
        if (localRows == null || localRows.isEmpty()) {
            return mirrorRows;
        }
        Map<String, Map<String, Object>> localById = new LinkedHashMap<>();
        for (Map<String, Object> row : localRows) {
            String id = appLocalRowId(row);
            if (id != null) {
                localById.put(id, row);
            }
        }
        Set<String> mirrorIds = new HashSet<>();
        List<Map<String, Object>> merged = new ArrayList<>(mirrorRows.size());
        for (Map<String, Object> mirror : mirrorRows) {
            String id = appLocalRowId(mirror);
            if (id != null) {
                mirrorIds.add(id);
                Map<String, Object> local = localById.get(id);
                if (local != null) {
                    Map<String, Object> item = new LinkedHashMap<>(mirror);
                    item.putAll(local);
                    if (mirror.get("id") != null) {
                        item.put("id", mirror.get("id"));
                    }
                    if (mirror.get("dataId") != null && StringUtils.hasText(String.valueOf(mirror.get("dataId")))) {
                        item.put("dataId", mirror.get("dataId"));
                    }
                    // 本端只写英文 key 时，避免残留镜像中文键（如 业务员=赵景景 而 salesperson=杨涛）导致筛错
                    syncBizFieldAliases(item);
                    merged.add(item);
                    continue;
                }
            }
            syncBizFieldAliases(mirror);
            merged.add(mirror);
        }
        for (Map<String, Object> row : localRows) {
            Object dataId = row.get("dataId");
            boolean noDataId = dataId == null || !StringUtils.hasText(String.valueOf(dataId).trim());
            if (!noDataId) {
                continue;
            }
            String id = appLocalRowId(row);
            if (id != null && mirrorIds.contains(id)) {
                continue;
            }
            Map<String, Object> copy = new LinkedHashMap<>(row);
            copy.put("_source", "app-local");
            syncBizFieldAliases(copy);
            merged.add(copy);
        }
        return excludeRecycledRows(bizKey, merged);
    }

    /**
     * 英文业务字段 ↔ 中文标签键对齐。merge 后以英文 key 为准覆盖中文键，
     * 避免筛选 salesperson 与展示/关键词命中「业务员」不一致。
     */
    private static void syncBizFieldAliases(Map<String, Object> row) {
        if (row == null || row.isEmpty()) {
            return;
        }
        syncAliasPair(row, "salesperson", "业务员");
        syncAliasPair(row, "salesman", "业务员");
        syncAliasPair(row, "supplier", "供应商");
        syncAliasPair(row, "plateNumber", "车牌号");
        syncAliasPair(row, "returnLocation", "回车地");
        syncAliasPair(row, "vehicleType", "车辆类型");
        syncAliasPair(row, "vehicleModel", "车辆型号");
        syncAliasPair(row, "submitter", "提交人");
        syncAliasPair(row, "settlementStatus", "结账情况");
        syncAliasPair(row, "code", "编号");
        // 成员控件可能残留 JSON，筛选用纯姓名
        Object sp = row.get("salesperson");
        if (sp != null) {
            String name = extractPersonDisplayName(sp);
            if (StringUtils.hasText(name)) {
                row.put("salesperson", name);
                row.put("业务员", name);
            }
        } else if (row.get("业务员") != null) {
            String name = extractPersonDisplayName(row.get("业务员"));
            if (StringUtils.hasText(name)) {
                row.put("salesperson", name);
                row.put("业务员", name);
            }
        }
    }

    private static void syncAliasPair(Map<String, Object> row, String enKey, String zhKey) {
        Object en = row.get(enKey);
        Object zh = row.get(zhKey);
        boolean enBlank = en == null || !StringUtils.hasText(String.valueOf(en).trim());
        boolean zhBlank = zh == null || !StringUtils.hasText(String.valueOf(zh).trim());
        if (!enBlank) {
            row.put(zhKey, en);
        } else if (!zhBlank) {
            row.put(enKey, zh);
        }
    }

    /** 成员/部门控件 → 展示名（多选用顿号拼接） */
    private static String extractPersonDisplayName(Object raw) {
        if (raw == null) {
            return "";
        }
        if (raw instanceof JSONArray) {
            JSONArray arr = (JSONArray) raw;
            List<String> names = new ArrayList<>();
            for (int i = 0; i < arr.size(); i++) {
                String n = extractPersonDisplayName(arr.get(i));
                if (StringUtils.hasText(n)) {
                    names.add(n);
                }
            }
            return names.isEmpty() ? "" : String.join("、", names);
        }
        if (raw instanceof JSONObject) {
            JSONObject obj = (JSONObject) raw;
            if (obj.containsKey("name")) {
                return String.valueOf(obj.getString("name")).trim();
            }
            if (obj.containsKey("nickname") || obj.containsKey("username")) {
                String nick = obj.getString("nickname");
                String user = obj.getString("username");
                if (StringUtils.hasText(nick)) {
                    return nick.trim();
                }
                if (StringUtils.hasText(user)) {
                    return user.trim();
                }
            }
            if (obj.containsKey("value")) {
                return extractPersonDisplayName(obj.get("value"));
            }
            return obj.toJSONString();
        }
        String s = String.valueOf(raw).trim();
        if (s.startsWith("{") || s.startsWith("[")) {
            try {
                Object parsed = JSON.parse(s);
                if (parsed instanceof JSONObject || parsed instanceof JSONArray) {
                    return extractPersonDisplayName(parsed);
                }
            } catch (Exception ignore) {
                // keep raw text
            }
        }
        return s;
    }

    private static final class FieldFilterCond {
        final String field;
        final String op;
        final String value;

        FieldFilterCond(String field, String op, String value) {
            this.field = field;
            this.op = op;
            this.value = value;
        }
    }

    private List<FieldFilterCond> parseFieldFilters(String filtersJson) {
        if (!StringUtils.hasText(filtersJson)) {
            return Collections.emptyList();
        }
        try {
            JSONArray arr = JSON.parseArray(filtersJson);
            if (arr == null || arr.isEmpty()) {
                return Collections.emptyList();
            }
            List<FieldFilterCond> out = new ArrayList<>();
            for (int i = 0; i < arr.size(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                if (obj == null) {
                    continue;
                }
                String field = obj.getString("field");
                if (!StringUtils.hasText(field)) {
                    continue;
                }
                String op = obj.getString("op");
                if (!StringUtils.hasText(op)) {
                    op = "contains";
                }
                String value = obj.getString("value");
                if (value == null) {
                    value = "";
                }
                String opNorm = op.trim();
                if (!"empty".equals(opNorm) && !"notEmpty".equals(opNorm) && !StringUtils.hasText(value)) {
                    continue;
                }
                out.add(new FieldFilterCond(field.trim(), opNorm, value.trim()));
            }
            return out;
        } catch (Exception e) {
            log.warn("解析 filters 失败: {}", e.getMessage());
            return Collections.emptyList();
        }
    }

    private boolean matchesAllFieldFilters(Map<String, Object> row, List<FieldFilterCond> filters) {
        for (FieldFilterCond f : filters) {
            if (!matchFieldFilter(resolveRowFieldValue(row, f.field), f.op, f.value)) {
                return false;
            }
        }
        return true;
    }

    /** 取筛选字段值：英文 key 优先，兼容中文标签键与 salesman/salesperson 别名 */
    private static Object resolveRowFieldValue(Map<String, Object> row, String field) {
        if (row == null || !StringUtils.hasText(field)) {
            return null;
        }
        String f = field.trim();
        Object v = row.get(f);
        if (isPresentFieldValue(v)) {
            return normalizeFilterFieldValue(f, v);
        }
        for (String alt : fieldAliasesForFilter(f)) {
            v = row.get(alt);
            if (isPresentFieldValue(v)) {
                return normalizeFilterFieldValue(f, v);
            }
        }
        return row.get(f);
    }

    private static boolean isPresentFieldValue(Object v) {
        return v != null && StringUtils.hasText(String.valueOf(v).trim());
    }

    private static Object normalizeFilterFieldValue(String field, Object v) {
        if ("salesperson".equals(field) || "salesman".equals(field) || "业务员".equals(field)
                || "submitter".equals(field) || "提交人".equals(field)
                || "supplier".equals(field) || "供应商".equals(field)) {
            String name = extractPersonDisplayName(v);
            return StringUtils.hasText(name) ? name : v;
        }
        return v;
    }

    private static List<String> fieldAliasesForFilter(String field) {
        if ("salesperson".equals(field) || "salesman".equals(field) || "业务员".equals(field)) {
            return Arrays.asList("salesperson", "salesman", "业务员");
        }
        if ("supplier".equals(field) || "供应商".equals(field)) {
            return Arrays.asList("supplier", "供应商");
        }
        if ("submitter".equals(field) || "提交人".equals(field)) {
            return Arrays.asList("submitter", "提交人");
        }
        if ("plateNumber".equals(field) || "车牌号".equals(field)) {
            return Arrays.asList("plateNumber", "车牌号");
        }
        if ("settlementStatus".equals(field) || "结账情况".equals(field)) {
            return Arrays.asList("settlementStatus", "结账情况");
        }
        return Collections.emptyList();
    }

    private boolean matchFieldFilter(Object raw, String op, String keyword) {
        if ("empty".equals(op)) {
            return raw == null || !StringUtils.hasText(String.valueOf(raw).trim());
        }
        if ("notEmpty".equals(op)) {
            return raw != null && StringUtils.hasText(String.valueOf(raw).trim());
        }
        String needle = keyword == null ? "" : keyword.trim();
        if (!StringUtils.hasText(needle)) {
            return true;
        }
        // 日期区间：2026-12-01~2026-12-03（介于 / 包含 / 等于 均按闭区间）
        String[] dateRange = parseDateRangeValue(needle);
        if (dateRange != null && ("between".equals(op) || "contains".equals(op) || "eq".equals(op))) {
            return dateInRange(raw, dateRange[0], dateRange[1]);
        }
        // 数值区间：1.5~3（左边大于、右边小于；可单侧）
        Double[] numRange = parseNumberRangeValue(needle);
        if (numRange != null && ("between".equals(op) || "contains".equals(op))) {
            return numberInRange(raw, numRange[0], numRange[1]);
        }
        if ("between".equals(op)) {
            String one = extractDateKey(needle);
            if (one != null) {
                return dateInRange(raw, one, one);
            }
            Double n = tryParseDouble(String.valueOf(needle).trim());
            Double rawN = tryParseDouble(raw == null ? "" : String.valueOf(raw).trim());
            return n != null && rawN != null && Double.compare(n, rawN) == 0;
        }
        String rawStr = raw == null ? "" : String.valueOf(raw);
        String rawN = normalizeFilterText(rawStr);
        String needleN = normalizeFilterText(needle);
        String rawDate = extractDateKey(rawStr);
        String needleDate = extractDateKey(needle);
        boolean dateHit = rawDate != null && needleDate != null && rawDate.equals(needleDate);
        boolean dateContains = rawDate != null && (rawDate.contains(needleN) || normalizeFilterText(rawDate).contains(needleN));
        switch (op) {
            case "eq":
            case "eqAny":
                if ("eqAny".equals(op)) {
                    for (String token : splitAnyValues(needle)) {
                        if (equalsFilterToken(rawStr, rawN, token)) {
                            return true;
                        }
                    }
                    return false;
                }
                return equalsFilterToken(rawStr, rawN, needle) || dateHit;
            case "ne":
                return !(equalsFilterToken(rawStr, rawN, needle) || dateHit);
            case "neAny":
                for (String token : splitAnyValues(needle)) {
                    if (equalsFilterToken(rawStr, rawN, token)) {
                        return false;
                    }
                }
                return true;
            case "notContains":
                if (looksLikeSettlementStatus(needle) || looksLikeSettlementStatus(rawStr)) {
                    return !equalsFilterToken(rawStr, rawN, needle);
                }
                return !(rawN.contains(needleN) || dateHit || dateContains
                        || settlementStatusTextMatches(rawStr, needle));
            case "contains":
            default:
                // 结账枚举用精确别名匹配：避免 unsettled.contains(settled) 误伤，也保证 未结账↔unsettled
                if (looksLikeSettlementStatus(needle) || looksLikeSettlementStatus(rawStr)) {
                    return equalsFilterToken(rawStr, rawN, needle);
                }
                return rawN.contains(needleN) || dateHit || dateContains
                        || settlementStatusTextMatches(rawStr, needle);
        }
    }

    /** 结账情况展示文案模糊匹配（未结账↔unsettled）；仅当两端涉及结账枚举时生效 */
    private static boolean settlementStatusTextMatches(String rawStr, String needle) {
        if (!looksLikeSettlementStatus(rawStr) && !looksLikeSettlementStatus(needle)) {
            return false;
        }
        Set<String> rawAliases = settlementStatusAliases(rawStr);
        Set<String> needleAliases = settlementStatusAliases(needle);
        if (rawAliases.size() <= 1 && needleAliases.size() <= 1) {
            return false;
        }
        for (String a : rawAliases) {
            if (needleAliases.contains(a)) {
                return true;
            }
        }
        String needleN = normalizeFilterText(needle);
        if (!StringUtils.hasText(needleN)) {
            return false;
        }
        for (String alias : rawAliases) {
            if (alias.contains(needleN)) {
                return true;
            }
        }
        return false;
    }

    private static boolean looksLikeSettlementStatus(String value) {
        String n = normalizeFilterText(value);
        return "settled".equals(n) || "unsettled".equals(n)
                || "已结账".equals(n) || "未结账".equals(n)
                || (n != null && (n.contains("结账") || n.contains("settled")));
    }

    private static boolean equalsFilterToken(String rawStr, String rawN, String token) {
        String t = normalizeFilterText(token);
        if (!StringUtils.hasText(t)) {
            return false;
        }
        String tokenDate = extractDateKey(token);
        String rawDate = extractDateKey(rawStr);
        if (tokenDate != null && rawDate != null && tokenDate.equals(rawDate)) {
            return true;
        }
        if (rawN.equals(t)) {
            return true;
        }
        // 结账情况：未结账↔unsettled、已结账↔settled
        Set<String> rawAliases = settlementStatusAliases(rawStr);
        Set<String> tokenAliases = settlementStatusAliases(token);
        if (!rawAliases.isEmpty() && !tokenAliases.isEmpty()) {
            for (String a : rawAliases) {
                if (tokenAliases.contains(a)) {
                    return true;
                }
            }
        }
        return false;
    }

    /** 结账情况中英文别名，便于筛选/模糊匹配 */
    private static Set<String> settlementStatusAliases(String value) {
        String n = normalizeFilterText(value);
        if (!StringUtils.hasText(n)) {
            return Collections.emptySet();
        }
        Set<String> out = new LinkedHashSet<>();
        out.add(n);
        if ("未结账".equals(n) || "unsettled".equals(n)) {
            out.add("未结账");
            out.add("unsettled");
        } else if ("已结账".equals(n) || "settled".equals(n)) {
            out.add("已结账");
            out.add("settled");
        }
        return out;
    }

    private static List<String> splitAnyValues(String value) {
        String[] parts = String.valueOf(value).split("[,，;\\n\\r]+");
        List<String> out = new ArrayList<>();
        for (String p : parts) {
            if (StringUtils.hasText(p)) {
                out.add(p.trim());
            }
        }
        return out;
    }

    private static String normalizeFilterText(String value) {
        return String.valueOf(value == null ? "" : value)
                .toLowerCase(Locale.ROOT)
                .replaceAll("\\s+", "");
    }

    private static String extractDateKey(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("(\\d{4})[-/.年](\\d{1,2})[-/.月](\\d{1,2})")
                .matcher(value.trim());
        if (m.find()) {
            return m.group(1) + "-" + pad2(m.group(2)) + "-" + pad2(m.group(3));
        }
        String s = value.trim();
        if (s.matches("\\d{8}")) {
            return s.substring(0, 4) + "-" + s.substring(4, 6) + "-" + s.substring(6, 8);
        }
        return null;
    }

    /** 解析日期区间：start~end / start,end / start至end → [start,end] */
    private static String[] parseDateRangeValue(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        String[] parts = value.trim().split("\\s*[~,，、至到]\\s*");
        if (parts.length < 2) {
            return null;
        }
        String start = extractDateKey(parts[0]);
        String end = extractDateKey(parts[1]);
        if (start == null || end == null) {
            return null;
        }
        if (start.compareTo(end) <= 0) {
            return new String[]{start, end};
        }
        return new String[]{end, start};
    }

    private static boolean dateInRange(Object raw, String start, String end) {
        if (raw == null || !StringUtils.hasText(start) || !StringUtils.hasText(end)) {
            return false;
        }
        String rawDate = extractDateKey(String.valueOf(raw));
        if (rawDate == null) {
            return false;
        }
        return rawDate.compareTo(start) >= 0 && rawDate.compareTo(end) <= 0;
    }

    /**
     * 数值区间编码：gt~lt / gt~ / ~lt。
     * 返回 [gt, lt]，缺失侧为 null；无法解析则 null。
     */
    private static Double[] parseNumberRangeValue(String value) {
        if (!StringUtils.hasText(value) || !value.contains("~")) {
            return null;
        }
        if (parseDateRangeValue(value) != null) {
            return null;
        }
        String[] parts = value.trim().split("~", -1);
        if (parts.length < 2) {
            return null;
        }
        Double gt = parseNumberBound(parts[0]);
        Double lt = parseNumberBound(parts[1]);
        if (gt == null && lt == null) {
            return null;
        }
        return new Double[]{gt, lt};
    }

    private static Double parseNumberBound(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        String t = raw.trim().replaceFirst("^[><=]+", "").replace(",", "");
        if (!StringUtils.hasText(t)) {
            return null;
        }
        return tryParseDouble(t);
    }

    /** 数值区间：value > gt 且 value < lt（与前端「大于 / 小于」一致） */
    private static boolean numberInRange(Object raw, Double gt, Double lt) {
        Double n;
        if (raw instanceof Number) {
            n = ((Number) raw).doubleValue();
        } else {
            n = tryParseDouble(raw == null ? "" : String.valueOf(raw).trim().replace(",", ""));
        }
        if (n == null || n.isNaN() || n.isInfinite()) {
            return false;
        }
        if (gt != null && !(n > gt)) {
            return false;
        }
        if (lt != null && !(n < lt)) {
            return false;
        }
        return true;
    }

    private static String pad2(String n) {
        return n.length() >= 2 ? n : ("0" + n);
    }

    /** 中文按拼音（首字母 A-Z）排序；供应商等姓名字段依赖此 Collator */
    private static final Collator CHINESE_COLLATOR = Collator.getInstance(Locale.CHINA);

    static {
        CHINESE_COLLATOR.setStrength(Collator.PRIMARY);
    }

    private int compareFieldValues(Object a, Object b) {
        if (a == null && b == null) {
            return 0;
        }
        if (a == null) {
            return -1;
        }
        if (b == null) {
            return 1;
        }
        if (a instanceof Number && b instanceof Number) {
            return Double.compare(((Number) a).doubleValue(), ((Number) b).doubleValue());
        }
        String as = String.valueOf(a).trim();
        String bs = String.valueOf(b).trim();
        if (!StringUtils.hasText(as) && !StringUtils.hasText(bs)) {
            return 0;
        }
        if (!StringUtils.hasText(as)) {
            return -1;
        }
        if (!StringUtils.hasText(bs)) {
            return 1;
        }
        Double an = tryParseDouble(as);
        Double bn = tryParseDouble(bs);
        if (an != null && bn != null) {
            return Double.compare(an, bn);
        }
        // 中文姓名/供应商：拼音首字母序（A-Z）；英文与数字自然比较
        int cmp = CHINESE_COLLATOR.compare(as, bs);
        if (cmp != 0) {
            return cmp;
        }
        return as.compareToIgnoreCase(bs);
    }

    /** 结账情况统一成 settled / unsettled，避免中英文混存导致筛选失效 */
    private static void normalizeSettlementStatusField(Map<String, Object> row) {
        if (row == null || !row.containsKey("settlementStatus")) {
            return;
        }
        Object raw = row.get("settlementStatus");
        if (raw == null || !StringUtils.hasText(String.valueOf(raw).trim())) {
            row.put("settlementStatus", "unsettled");
            return;
        }
        String text = String.valueOf(raw).trim();
        if ("已结账".equals(text) || "settled".equalsIgnoreCase(text)) {
            row.put("settlementStatus", "settled");
        } else {
            row.put("settlementStatus", "unsettled");
        }
    }

    private static Double tryParseDouble(String text) {
        if (!StringUtils.hasText(text)) {
            return null;
        }
        try {
            return Double.parseDouble(text.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Map<String, String> disassemblyWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("司磅员", "_widget_1714281773371");
        map.put("营运", "_widget_1715153290944");
        map.put("B 级", "_widget_1715153290945");
        map.put("B级", "_widget_1715153290945");
        map.put("压扁", "_widget_1715153290946");
        map.put("铁", "_widget_1715153290947");
        map.put("铝", "_widget_1715153290948");
        map.put("三元", "_widget_1715153290949");
        map.put("电瓶", "_widget_1715153290950");
        map.put("轮胎", "_widget_1753845567453");
        map.put("拆解日期", "_widget_1714288940790");
        map.put("车辆类型", "_widget_1715759541286");
        map.put("车辆型号", "_widget_1714294637883");
        map.put("照片", "_widget_1715826542866");
        map.put("拆解人员", "_widget_1714289134310");
        return map;
    }

    /**
     * 综合拆解：只读本地镜像表（收车 jdy_form_data / 议价 jdy_pricing_form_data，由 primary-source 决定）。
     * 打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listComprehensiveDisassemblyFromDb(int pageNo, int pageSize, String keyword) {
        return listComprehensiveDisassemblyFromDb(pageNo, pageSize, keyword, null);
    }

    private PageResult<List<Map<String, Object>>> listComprehensiveDisassemblyFromDb(int pageNo, int pageSize, String keyword, Long id) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("comprehensive-disassembly");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("comprehensive-disassembly");
        Map<String, String> labelToWidget = comprehensiveDisassemblyWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, id,
                (rowId, dataId, raw, creator, createTime, updateTime) ->
                        mapRow(rowId, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget));
    }

    private Map<String, String> comprehensiveDisassemblyWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("司磅员", "_widget_1714281773371");
        map.put("综合拆解日期", "_widget_1714289157285");
        map.put("综合拆解人员", "_widget_1714289157287");
        map.put("车辆型号", "_widget_1714294670653");
        map.put("车辆照片", "_widget_1714440706743");
        map.put("撕碎料", "_widget_1718855405330");
        map.put("废钢", "_widget_1718855405332");
        map.put("底盘料", "_widget_1718855405333");
        map.put("铜线", "_widget_1718855405334");
        map.put("铝件", "_widget_1718855405335");
        map.put("塑料", "_widget_1718855405336");
        map.put("小件", "_widget_1718855405337");
        map.put("橡胶", "_widget_1718855405338");
        map.put("其他", "_widget_1718855405340");
        map.put("价格", "_widget_1777279293056");
        return map;
    }

    /**
     * 报废车入库：只读本地镜像表。打开页面不再请求简道云；点「同步」增量更新，「重新同步所有」全量拉取。
     */
    private PageResult<List<Map<String, Object>>> listScrappedVehicleFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("scrapped-vehicle");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("scrapped-vehicle");
        Map<String, String> labelToWidget = scrappedVehicleWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true,
                (id, dataId, raw, creator, createTime, updateTime) ->
                        mapRow(id, dataId, raw, creator, createTime, updateTime, fieldMap, labelToWidget));
    }

    public void clearScrappedVehicleCache() {
        scrappedVehicleCache.clear();
    }

    private Map<String, String> scrappedVehicleWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("销户/议价", "_widget_1715325459902");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("供应商", "_widget_1716010134192");
        map.put("车辆类型", "_widget_1714281773377");
        map.put("车辆型号", "_widget_1714294408469");
        map.put("司磅员", "_widget_1714281773371");
        map.put("压扁", "_widget_1715152475297");
        map.put("营运", "_widget_1715152475293");
        map.put("B 级", "_widget_1715152475295");
        map.put("B级", "_widget_1715152475295");
        map.put("铁", "_widget_1715149705565");
        map.put("铝", "_widget_1715149705566");
        map.put("三元", "_widget_1715152573099");
        map.put("电瓶", "_widget_1714284642680");
        map.put("轮胎", "_widget_1753845619051");
        map.put("备注", "_widget_1715153261580");
        return map;
    }

    private Map<String, String> loadScrappedVehicleWidgets(String appId, String entryId) {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("销户/议价", "_widget_1715325459902");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("供应商", "_widget_1716010134192");
        map.put("车辆类型", "_widget_1714281773377");
        map.put("车辆型号", "_widget_1714294408469");
        map.put("司磅员", "_widget_1714281773371");
        map.put("压扁", "_widget_1715152475297");
        map.put("营运", "_widget_1715152475293");
        map.put("B 级", "_widget_1715152475295");
        map.put("B级", "_widget_1715152475295");
        map.put("铁", "_widget_1715149705565");
        map.put("铝", "_widget_1715149705566");
        map.put("三元", "_widget_1715152573099");
        map.put("电瓶", "_widget_1714284642680");
        map.put("轮胎", "_widget_1753845619051");
        map.put("备注", "_widget_1715153261580");
        try {
            JSONObject schema = jdyApiService.getWidgetSchema(appId, entryId);
            JSONArray widgets = schema == null ? null : schema.getJSONArray("widgets");
            if (widgets != null) {
                for (int i = 0; i < widgets.size(); i++) {
                    JSONObject w = widgets.getJSONObject(i);
                    if (w != null && StringUtils.hasText(w.getString("label")) && StringUtils.hasText(w.getString("name"))) {
                        map.put(w.getString("label"), w.getString("name"));
                    }
                }
            }
        } catch (Exception ignored) {
            // 控件清单拉取失败时使用已核对的报废车入库字段
        }
        return map;
    }

    /**
     * 过磅同步数据：列表 / 选号只读本地镜像（地磅直写或「同步」入库）。
     * entry：66a20b980183b692cab589c9；字段：编号、议价/销户、吨位、状态。
     * 历史从简道云补齐请走 POST /business/weighing-sync/sync，禁止列表实时打开放接口。
     */
    private static final String WEIGHING_SYNC_CODE_WIDGET = "_widget_1721895833885";
    private static final String WEIGHING_SYNC_NEGOTIATION_WIDGET = "_widget_1721895833886";
    private static final String WEIGHING_SYNC_TONNAGE_WIDGET = "_widget_1721895833887";
    private static final String WEIGHING_SYNC_STATUS_WIDGET = "_widget_1721986619625";

    /**
     * 更新过磅同步状态（仅允许 0=已同步 / 1=待同步）。
     * 只写本地库，不向简道云回写。
     */
    public void updateWeighingSyncStatus(String dataId, String status) {
        if (!StringUtils.hasText(dataId)) {
            throw new RuntimeException("缺少数据 ID");
        }
        String normalized = normalizeWeighingSyncStatus(status);
        if (normalized == null) {
            throw new RuntimeException("状态仅支持：已同步、待同步");
        }
        String entryId = requireEntryId("weighing-sync");
        String appId = resolveLiveAppId();
        boolean localUpdated = updateWeighingSyncFieldsLocal(
                appId, entryId, dataId.trim(), null, null, null, normalized);
        if (!localUpdated) {
            throw new RuntimeException("未找到过磅同步记录: " + dataId);
        }
    }

    /**
     * 编辑过磅同步镜像行（编号 / 议价销户 / 吨位 / 状态）。
     * 只写本地库，不向简道云回写。
     */
    public void updateWeighingSyncRecord(String dataId,
                                         String code,
                                         String negotiation,
                                         Object tonnage,
                                         String status) {
        if (!StringUtils.hasText(dataId)) {
            throw new RuntimeException("缺少数据 ID");
        }
        String normalized = null;
        if (StringUtils.hasText(status)) {
            normalized = normalizeWeighingSyncStatus(status);
            if (normalized == null) {
                throw new RuntimeException("状态仅支持：已同步、待同步");
            }
        }
        String entryId = requireEntryId("weighing-sync");
        String appId = resolveLiveAppId();
        boolean localUpdated = updateWeighingSyncFieldsLocal(
                appId, entryId, dataId.trim(), code, negotiation, tonnage, normalized);
        if (!localUpdated) {
            throw new RuntimeException("未找到过磅同步记录: " + dataId);
        }
        clearMappedListCache("weighing-sync");
        EntryChainSyncService sync = entryChainSync.getIfAvailable();
        if (sync != null) {
            String entryCode = StringUtils.hasText(code) ? code.trim() : resolveWeighingSyncCode(dataId.trim());
            sync.afterWeighingSyncUpdated(entryCode, negotiation, tonnage, normalized, dataId.trim());
        }
    }

    /** 编辑时未传编号则从镜像 raw 回读。 */
    private String resolveWeighingSyncCode(String dataId) {
        try {
            String entryId = requireEntryId("weighing-sync");
            String appId = resolveLiveAppId();
            if (usePricingMirror()) {
                LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
                wrapper.eq(JdyPricingFormData::getAppId, appId)
                        .eq(JdyPricingFormData::getEntryId, entryId)
                        .eq(JdyPricingFormData::getDataId, dataId);
                JdyPricingFormData existing = jdyPricingFormDataMapper.selectOne(wrapper);
                JSONObject raw = existing == null ? null : parseRaw(existing.getRawData());
                return raw == null ? null : raw.getString(WEIGHING_SYNC_CODE_WIDGET);
            }
            LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyFormData::getAppId, appId)
                    .eq(JdyFormData::getEntryId, entryId)
                    .eq(JdyFormData::getDataId, dataId);
            JdyFormData existing = jdyFormDataMapper.selectOne(wrapper);
            JSONObject raw = existing == null ? null : parseRaw(existing.getRawData());
            return raw == null ? null : raw.getString(WEIGHING_SYNC_CODE_WIDGET);
        } catch (Exception e) {
            return null;
        }
    }

    private boolean updateWeighingSyncFieldsLocal(String appId,
                                                  String entryId,
                                                  String dataId,
                                                  String code,
                                                  String negotiation,
                                                  Object tonnage,
                                                  String status) {
        Instant nowInstant = Instant.now();
        String nowIso = nowInstant.toString();
        LocalDateTime nowLocal = LocalDateTime.now(ZONE);
        if (usePricingMirror()) {
            LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingFormData::getAppId, appId)
                    .eq(JdyPricingFormData::getEntryId, entryId)
                    .eq(JdyPricingFormData::getDataId, dataId);
            JdyPricingFormData existing = jdyPricingFormDataMapper.selectOne(wrapper);
            if (existing == null) {
                return false;
            }
            JSONObject raw = parseRaw(existing.getRawData());
            if (raw == null) {
                raw = new JSONObject();
            }
            applyWeighingSyncFields(raw, code, negotiation, tonnage, status, nowIso);
            existing.setRawData(raw.toJSONString());
            existing.setJdyUpdateTime(nowIso);
            existing.setUpdatedAt(nowLocal);
            jdyPricingFormDataMapper.updateById(existing);
            return true;
        }
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getAppId, appId)
                .eq(JdyFormData::getEntryId, entryId)
                .eq(JdyFormData::getDataId, dataId);
        JdyFormData existing = jdyFormDataMapper.selectOne(wrapper);
        if (existing == null) {
            return false;
        }
        JSONObject raw = parseRaw(existing.getRawData());
        if (raw == null) {
            raw = new JSONObject();
        }
        applyWeighingSyncFields(raw, code, negotiation, tonnage, status, nowIso);
        existing.setRawData(raw.toJSONString());
        existing.setJdyUpdateTime(nowIso);
        existing.setUpdatedAt(nowLocal);
        jdyFormDataMapper.updateById(existing);
        return true;
    }

    private void applyWeighingSyncFields(JSONObject raw,
                                         String code,
                                         String negotiation,
                                         Object tonnage,
                                         String status,
                                         String nowIso) {
        if (StringUtils.hasText(code)) {
            raw.put(WEIGHING_SYNC_CODE_WIDGET, code.trim());
        }
        if (negotiation != null) {
            raw.put(WEIGHING_SYNC_NEGOTIATION_WIDGET, negotiation);
        }
        if (tonnage != null) {
            raw.put(WEIGHING_SYNC_TONNAGE_WIDGET, toWeighingSyncNumber(tonnage));
        }
        if (StringUtils.hasText(status)) {
            raw.put(WEIGHING_SYNC_STATUS_WIDGET, status);
        }
        raw.put("updateTime", nowIso);
    }

    private static Object toWeighingSyncNumber(Object tonnage) {
        if (tonnage instanceof Number) {
            return tonnage;
        }
        try {
            return Double.parseDouble(String.valueOf(tonnage).trim());
        } catch (Exception e) {
            return tonnage;
        }
    }

    /**
     * 过磅同步：只读本地镜像表（地磅直写或历史从简道云同步）。
     */
    private PageResult<List<Map<String, Object>>> listWeighingSyncFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("weighing-sync");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("weighing-sync");
        // 硬编码控件映射，列表/选号不请求简道云 widget schema
        Map<String, String> labelToWidget = weighingSyncWidgetMap();
        return pageMirrorByEntry(entryId, safePage, safeSize, keyword, true, (id, dataId, rawData, creator, createTime, updateTime) -> {
            Map<String, Object> item = mapRow(id, dataId, rawData, creator, createTime, updateTime, fieldMap, labelToWidget);
            if (!StringUtils.hasText((String) item.get("submitter"))) {
                String fallback = resolvePersonName(parseRaw(rawData));
                if (StringUtils.hasText(fallback)) {
                    item.put("submitter", fallback);
                } else if (StringUtils.hasText(creator)) {
                    item.put("submitter", creator);
                }
            }
            return item;
        });
    }

    /** 0/已同步 → "0"；1/待同步 → "1"；其它返回 null。 */
    private String normalizeWeighingSyncStatus(String status) {
        if (!StringUtils.hasText(status)) {
            return null;
        }
        String s = status.trim();
        if ("0".equals(s) || "已同步".equals(s)) {
            return "0";
        }
        if ("1".equals(s) || "待同步".equals(s)) {
            return "1";
        }
        return null;
    }

    /** 过磅同步记录的创建人经常为空，提交人回退到更新人。 */
    private String resolvePersonName(JSONObject raw) {
        String fromCreator = personName(raw.get("creator"));
        if (StringUtils.hasText(fromCreator)) {
            return fromCreator;
        }
        return personName(raw.get("updater"));
    }

    private String personName(Object person) {
        if (person instanceof JSONObject) {
            return ((JSONObject) person).getString("name");
        }
        return null;
    }

    /** 过磅同步字段映射（本地硬编码，列表路径不打简道云）。 */
    private Map<String, String> weighingSyncWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("编号", "_widget_1721895833885");
        map.put("议价/销户", "_widget_1721895833886");
        map.put("销户/议价", "_widget_1721895833886");
        map.put("吨位", "_widget_1721895833887");
        map.put("状态", "_widget_1721986619625");
        return map;
    }

    /** 议价应用镜像分页（与收车分表；合屏合并统计依赖此方法）。 */
    public PageResult<List<Map<String, Object>>> listPricingBusinessData(String bizKey,
                                                                         int pageNo,
                                                                         int pageSize,
                                                                         String keyword) {
        return listPricingBusinessDataLegacy(bizKey, pageNo, pageSize, keyword);
    }

    /** 原收车镜像分页实现保留。 */
    @SuppressWarnings("unused")
    private PageResult<List<Map<String, Object>>> listBusinessDataLegacy(String bizKey,
                                                                         int pageNo,
                                                                         int pageSize,
                                                                         String keyword) {
        String entryId = requireEntryId(bizKey);
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        Map<String, String> labelToWidget = buildLabelToWidget(entryId);

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(pageNo, pageSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    private PageResult<List<Map<String, Object>>> listPricingBusinessDataLegacy(String bizKey,
                                                                                int pageNo,
                                                                                int pageSize,
                                                                                String keyword) {
        String entryId = requireEntryId(bizKey);
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf(bizKey);
        Map<String, String> labelToWidget = buildLabelToWidget(entryId);

        LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyPricingFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyPricingFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyPricingFormData::getId);
        Page<JdyPricingFormData> page = jdyPricingFormDataMapper.selectPage(new Page<>(pageNo, pageSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyPricingFormData row : page.getRecords()) {
            Map<String, Object> item = mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget);
            item.put("_source", JdyBusinessForms.SOURCE_PRICING);
            records.add(item);
        }
        return new PageResult<>(page.getTotal(), records);
    }

    public int refreshAllSchemas() {
        return 0;
    }

    public JSONObject refreshSchema(String entryId) {
        return new JSONObject();
    }

    private Map<String, Object> mapRow(Long id,
                                       String dataId,
                                       String rawData,
                                       String creatorName,
                                       String jdyCreateTime,
                                       String jdyUpdateTime,
                                       Map<String, String> fieldMap,
                                       Map<String, String> labelToWidget) {
        JSONObject raw = parseRaw(rawData);
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("dataId", dataId);

        for (Map.Entry<String, String> e : fieldMap.entrySet()) {
            String label = e.getKey();
            String field = e.getValue();
            Object value;
            if ("submitter".equals(field)) {
                value = extractCreatorName(raw, creatorName);
            } else if ("submitTime".equals(field)) {
                value = formatDateTime(firstNonBlank(raw.getString("createTime"), jdyCreateTime));
            } else if ("updateTime".equals(field)) {
                value = formatDateTime(firstNonBlank(raw.getString("updateTime"), jdyUpdateTime));
            } else if ("processStatus".equals(field)) {
                // 本地单据写 flowState/processStatus/流程状态；简道云同步可能只有其一
                value = mapFlowState(firstNonBlank(
                        firstNonBlank(raw.getString("flowState"), raw.getString("processStatus")),
                        firstNonBlank(stringify(raw.get("流程状态")), stringify(raw.get("flowState")))));
            } else {
                String widget = resolveWidget(labelToWidget, label);
                value = widget == null ? null : normalizeValue(raw.get(widget), field, label);
                if (value == null) {
                    // 英文控件名 / 字段名直接存在于 raw_data
                    value = normalizeValue(raw.get(label), field, label);
                }
                if (value == null) {
                    value = normalizeValue(raw.get(field), field, label);
                }
                // 过磅查验轮胎：兼容历史/错误控件 ID，避免选号带入为空
                if (value == null && "tire".equals(field) && raw != null) {
                    for (String alt : new String[]{"_widget_1753845662924", "_widget_1753845474778"}) {
                        if (alt.equals(widget)) {
                            continue;
                        }
                        value = normalizeValue(raw.get(alt), field, label);
                        if (value != null) {
                            break;
                        }
                    }
                }
            }
            // 同一 field 可能对应多个简道云标签；后出现的空 widget 不应覆盖已有值
            if (value != null) {
                item.put(field, value);
            } else if (!item.containsKey(field)) {
                item.put(field, null);
            }
            item.put(label, value);
        }
        return item;
    }

    private Object extractCreatorName(JSONObject raw, String fallbackName) {
        if (StringUtils.hasText(fallbackName)) {
            return fallbackName;
        }
        if (raw != null) {
            Object creator = raw.get("creator");
            if (creator instanceof JSONObject) {
                String name = ((JSONObject) creator).getString("name");
                if (StringUtils.hasText(name)) {
                    return name;
                }
            }
        }
        return null;
    }

    private Object normalizeValue(Object rawValue, String field, String label) {
        if (rawValue == null) {
            return null;
        }
        // 简道云控件常见包装：{ "value": ... }
        if (rawValue instanceof JSONObject) {
            JSONObject obj = (JSONObject) rawValue;
            if (obj.containsKey("value") && obj.size() <= 3) {
                return normalizeValue(obj.get("value"), field, label);
            }
            if (obj.containsKey("name")) {
                return obj.getString("name");
            }
            if (obj.containsKey("username")) {
                return firstNonBlank(obj.getString("nickname"), obj.getString("username"));
            }
            return obj.toJSONString();
        }
        if (rawValue instanceof JSONArray) {
            JSONArray arr = (JSONArray) rawValue;
            if ("photos".equals(field) || "pickTopPhotos".equals(field)
                    || "inspectionPhotos".equals(field) || "images".equals(field)
                    || "paymentReceipt".equals(field) || "attachments".equals(field)
                    || "image".equals(field) || "attachment".equals(field)) {
                java.util.List<String> urls = new java.util.ArrayList<>();
                for (int i = 0; i < arr.size(); i++) {
                    Object item = arr.get(i);
                    if (item instanceof JSONObject) {
                        JSONObject obj = (JSONObject) item;
                        String url = firstNonBlank(obj.getString("url"), obj.getString("previewUrl"));
                        if (!StringUtils.hasText(url)) {
                            url = obj.getString("name");
                        }
                        urls.add(StringUtils.hasText(url) ? url : ("img-" + i));
                    } else if (item != null) {
                        urls.add(String.valueOf(item));
                    }
                }
                return urls;
            }
            if ("details".equals(field)) {
                return arr;
            }
            // 成员/部门等多选：取 name 拼接
            if ("applicant".equals(field) || "department".equals(field)
                    || "salesperson".equals(field) || "salesman".equals(field)
                    || "submitter".equals(field) || "currentHandler".equals(field)) {
                java.util.List<String> names = new java.util.ArrayList<>();
                for (int i = 0; i < arr.size(); i++) {
                    Object item = arr.get(i);
                    if (item instanceof JSONObject) {
                        JSONObject obj = (JSONObject) item;
                        String name = firstNonBlank(obj.getString("name"),
                                firstNonBlank(obj.getString("nickname"), obj.getString("username")));
                        if (StringUtils.hasText(name)) {
                            names.add(name);
                        }
                    } else if (item != null && StringUtils.hasText(String.valueOf(item))) {
                        names.add(String.valueOf(item));
                    }
                }
                return names.isEmpty() ? null : String.join("、", names);
            }
            return arr.toJSONString();
        }
        String text = String.valueOf(rawValue).trim();
        if ("settlementStatus".equals(field)) {
            if ("已结账".equals(text) || "settled".equalsIgnoreCase(text)) {
                return "settled";
            }
            return "unsettled";
        }
        if (isBooleanLikeField(field, label)) {
            return toBoolean(text);
        }
        if (isNumberLikeField(field)) {
            return toNumber(text);
        }
        if (field.toLowerCase(Locale.ROOT).contains("date")
                || field.toLowerCase(Locale.ROOT).contains("time")
                || "datetime".equals(field)) {
            // datetime / *Date：按上海日历日；含 time 的提交/更新时间保留时分秒
            String lower = field.toLowerCase(Locale.ROOT);
            if ("datetime".equals(lower)
                    || (lower.endsWith("date") && !lower.contains("time"))) {
                return formatDate(text);
            }
            return formatDateTime(text);
        }
        return text;
    }

    private boolean isBooleanLikeField(String field, String label) {
        return "isNegotiated".equals(field)
                || "ownerIdInfo".equals(field)
                || "drivingLicense".equals(field)
                || "registrationCert".equals(field)
                || "isChecked".equals(field)
                || "flattened".equals(field)
                || "commercial".equals(field)
                || "gradeB".equals(field);
    }

    private boolean isNumberLikeField(String field) {
        // ternary/battery 为 √/×（或是/否）标记字段，勿按数字解析
        return "tonnage".equals(field)
                || "iron".equals(field)
                || "aluminum".equals(field)
                || "tire".equals(field)
                || "netWeight".equals(field)
                || "kgDiff".equals(field)
                || "deductNetWeight".equals(field)
                || "deductBattery".equals(field)
                || "goodCondition".equals(field)
                || "deductTwoBox".equals(field)
                || "deductBreadBox".equals(field)
                || "deductIronRing".equals(field)
                || "deductDiesel".equals(field)
                || "selfDelivery".equals(field)
                || "deductSmallParts".equals(field)
                || "unitPrice".equals(field)
                || "totalPrice".equals(field)
                || "price".equals(field)
                || "totalAmount".equals(field)
                || "vehicleCount".equals(field)
                || "totalTonnage".equals(field)
                || "shredding".equals(field)
                || "scrapSteel".equals(field)
                || "chassis".equals(field)
                || "copper".equals(field)
                || "aluminum".equals(field)
                || "plastic".equals(field)
                || "smallParts".equals(field)
                || "rubber".equals(field)
                || "other".equals(field)
                || "grossWeight".equals(field)
                || "tareWeight".equals(field)
                || "outWeight".equals(field)
                || "actualAmount".equals(field)
                || "timeAmount".equals(field);
    }

    private Boolean toBoolean(String text) {
        if (!StringUtils.hasText(text)) {
            return false;
        }
        String v = text.trim();
        return "是".equals(v) || "true".equalsIgnoreCase(v) || "1".equals(v) || "议价".equals(v)
                || "√".equals(v) || "✓".equals(v) || "✔".equals(v);
    }

    private Object toNumber(String text) {
        if (!StringUtils.hasText(text)) {
            return null;
        }
        try {
            if (text.contains(".")) {
                return Double.parseDouble(text);
            }
            return Long.parseLong(text);
        } catch (NumberFormatException e) {
            return text;
        }
    }

    private String formatDateTime(String iso) {
        LocalDateTime dt = parseDateTime(iso);
        return dt == null ? iso : DISPLAY_TIME.format(dt);
    }

    private String formatDate(String iso) {
        LocalDateTime dt = parseDateTime(iso);
        return dt == null ? iso : DISPLAY_DATE.format(dt);
    }

    private LocalDateTime parseDateTime(String iso) {
        if (!StringUtils.hasText(iso)) {
            return null;
        }
        String text = iso.trim();
        try {
            if (text.endsWith("Z")) {
                return LocalDateTime.ofInstant(Instant.parse(text), ZONE);
            }
            if (text.contains("T")) {
                // 带偏移（+08:00 / -05:00）按瞬时转上海；无偏移按墙上时间
                try {
                    return LocalDateTime.ofInstant(java.time.OffsetDateTime.parse(text).toInstant(), ZONE);
                } catch (Exception ignore) {
                    String body = text.length() >= 19 ? text.substring(0, 19) : text;
                    return LocalDateTime.parse(body);
                }
            }
            if (text.length() >= 19) {
                return LocalDateTime.parse(text.substring(0, 19).replace(' ', 'T'));
            }
            if (text.length() >= 10 && text.charAt(4) == '-' && text.charAt(7) == '-') {
                return LocalDateTime.parse(text.substring(0, 10) + "T00:00:00");
            }
        } catch (Exception ignored) {
            // ignore
        }
        return null;
    }

    private String resolveWidget(Map<String, String> labelToWidget, String label) {
        if (labelToWidget.containsKey(label)) {
            return labelToWidget.get(label);
        }
        String normalized = normalizeLabel(label);
        for (Map.Entry<String, String> e : labelToWidget.entrySet()) {
            if (normalizeLabel(e.getKey()).equals(normalized)) {
                return e.getValue();
            }
        }
        return null;
    }

    private String normalizeLabel(String label) {
        if (label == null) {
            return "";
        }
        return label.replace(" ", "").replace("　", "").trim();
    }

    private Map<String, String> buildLabelToWidget(String entryId) {
        JSONObject schema = loadOrFetchSchema(entryId);
        Map<String, String> map = new HashMap<>();
        JSONArray widgets = schema.getJSONArray("widgets");
        if (widgets != null) {
            for (int i = 0; i < widgets.size(); i++) {
                JSONObject w = widgets.getJSONObject(i);
                map.put(w.getString("label"), w.getString("name"));
            }
        }
        return map;
    }

    private JSONObject loadOrFetchSchema(String entryId) {
        JdyForm form = findForm(entryId);
        if (form != null && StringUtils.hasText(form.getWidgetSchema())) {
            return JSON.parseObject(form.getWidgetSchema());
        }
        return refreshSchema(entryId);
    }

    private void saveSchema(String appId, String entryId, JSONObject schema) {
        JdyForm form = findForm(entryId);
        LocalDateTime now = LocalDateTime.now();
        if (form == null) {
            form = new JdyForm();
            form.setAppId(appId);
            form.setEntryId(entryId);
            form.setFormName(entryId);
            form.setStatus(1);
            form.setDataCount(0);
            form.setCreatedAt(now);
        }
        form.setWidgetSchema(schema.toJSONString());
        form.setUpdatedAt(now);
        if (form.getId() == null) {
            jdyFormMapper.insert(form);
        } else {
            jdyFormMapper.updateById(form);
        }
    }

    private JdyForm findForm(String entryId) {
        LambdaQueryWrapper<JdyForm> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyForm::getEntryId, entryId).last("limit 1");
        return jdyFormMapper.selectOne(wrapper);
    }

    private String requireEntryId(String bizKey) {
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        if (!StringUtils.hasText(entryId)) {
            throw new RuntimeException("未知业务表单: " + bizKey);
        }
        return entryId;
    }

    private JSONObject parseRaw(String raw) {
        if (!StringUtils.hasText(raw)) {
            return new JSONObject();
        }
        try {
            return JSON.parseObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private String stringify(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private String firstNonBlank(String a, String b) {
        if (StringUtils.hasText(a)) {
            return a;
        }
        return b;
    }
}
