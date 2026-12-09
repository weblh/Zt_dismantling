package com.zuantan.dismantling.service;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.dto.JdyStatusResponse;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
import com.zuantan.dismantling.mapper.JdyPricingFormDataMapper;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * 简道云镜像数据大屏统计，对齐简道云 ERP 业务看板口径。
 */
@Service
public class JdyDashboardService {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE;
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm");

    private static final String[] PRODUCT_NAMES = {
            "撕碎料", "废钢", "底盘料", "铜线", "铝件", "塑料", "小件", "橡胶", "其他"
    };
    private static final String[] PRODUCT_FIELDS = {
            "shredding", "scrapSteel", "chassis", "copper", "aluminum", "plastic", "smallParts", "rubber", "other"
    };

    private static final String[][] BUSINESS_STAGES = {
            {"receipt", "收货", "false"},
            {"weighing-inspection", "查验", "true"},
            {"scrapped-vehicle", "入库", "false"},
            {"pick-top-photo", "放油", "true"},
            {"disassembly", "拆解", "false"},
            {"comprehensive-disassembly", "综合拆解", "true"},
    };

    /** 大屏「提交时间」筛选与各业务环节对齐的日期字段（优先 submitTime） */
    private static final Map<String, String[]> BIZ_DATE_FIELDS = new LinkedHashMap<>();

    static {
        BIZ_DATE_FIELDS.put("receipt", new String[]{"submitTime", "datetime"});
        BIZ_DATE_FIELDS.put("weighing-inspection", new String[]{"submitTime", "weighDate", "returnDate"});
        BIZ_DATE_FIELDS.put("inspection-photo", new String[]{"submitTime"});
        BIZ_DATE_FIELDS.put("scrapped-vehicle", new String[]{"submitTime", "weighDate"});
        BIZ_DATE_FIELDS.put("pick-top-photo", new String[]{"submitTime"});
        BIZ_DATE_FIELDS.put("disassembly", new String[]{"submitTime", "disassemblyDate", "weighDate"});
        BIZ_DATE_FIELDS.put("comprehensive-disassembly", new String[]{"submitTime", "disassemblyDate", "weighDate"});
        BIZ_DATE_FIELDS.put("product-inbound", new String[]{"submitTime", "inboundDate"});
        BIZ_DATE_FIELDS.put("finished-product-ledger", new String[]{"submitTime", "deliveryDate", "syncDate"});
        BIZ_DATE_FIELDS.put("part-ledger", new String[]{"submitTime", "deliveryDate", "syncDate"});
        BIZ_DATE_FIELDS.put("settlement", new String[]{"submitTime", "weighDate", "returnDate"});
    }

    private final JdyFormDataMapper jdyFormDataMapper;
    private final JdyPricingFormDataMapper jdyPricingFormDataMapper;
    private final JdyBusinessDataService jdyBusinessDataService;
    private final JdySyncService jdySyncService;
    private final JdyMirrorStoreService jdyMirrorStoreService;
    private final JdbcTemplate jdbcTemplate;

    /** 议价独立实例仅展示议价来源，避免与收车双应用合并统计 */
    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    /** 有日期范围时缓存 3 分钟；「全部」全表聚合更重，缓存 10 分钟 */
    private static final long DASHBOARD_CACHE_TTL_MS = 180_000L;
    private static final long DASHBOARD_CACHE_TTL_ALL_MS = 600_000L;
    private final ConcurrentHashMap<String, CachedDashboard> dashboardCache = new ConcurrentHashMap<>();
    /** 单次请求内复用已加载的业务行，避免重复全表扫描 */
    private final ThreadLocal<Map<String, List<Map<String, Object>>>> requestRowCache = new ThreadLocal<>();
    /** all=合屏；receipt=仅收车；pricing=仅议价（含议价实例默认） */
    private final ThreadLocal<String> dashboardScope = new ThreadLocal<>();

    public JdyDashboardService(JdyFormDataMapper jdyFormDataMapper,
                               JdyPricingFormDataMapper jdyPricingFormDataMapper,
                               JdyBusinessDataService jdyBusinessDataService,
                               JdySyncService jdySyncService,
                               JdyMirrorStoreService jdyMirrorStoreService,
                               JdbcTemplate jdbcTemplate) {
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.jdyPricingFormDataMapper = jdyPricingFormDataMapper;
        this.jdyBusinessDataService = jdyBusinessDataService;
        this.jdySyncService = jdySyncService;
        this.jdyMirrorStoreService = jdyMirrorStoreService;
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * 业务一览看板：基于本地业务表（jdy_form_data / 议价表）聚合。
     */
    public Map<String, Object> getBusinessOverview(Integer year, String startDate, String endDate) {
        DateRange range = resolveDashboardRange(year, startDate, endDate);
        String cacheKey = dashboardCacheKey("overview", range);
        Map<String, Object> cached = getCachedDashboard(cacheKey);
        if (cached != null) {
            return cached;
        }

        requestRowCache.set(new HashMap<>());
        try {
            LocalDate today = LocalDate.now(ZONE);
            LocalDate monthStart = today.withDayOfMonth(1);
            LocalDate monthEnd = monthStart.plusMonths(1);
            LocalDate dayStart = today;
            LocalDate dayEnd = today.plusDays(1);
            List<Map<String, Object>> rows = buildStageOverviewRows(range, monthStart, monthEnd, dayStart, dayEnd);

            List<Map<String, Object>> sources = new ArrayList<>();
            for (JdyBusinessForms.AppSource source : resolveDashboardSources()) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("label", source.getLabel());
                item.put("code", source.getCode());
                item.put("appId", source.getAppId());
                sources.add(item);
            }

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("title", "华成攒碳汽车拆解有限公司业务一览");
            result.put("year", range.year);
            result.put("rangeLabel", range.label);
            result.put("rows", rows);
            result.put("dataSource", "local");
            result.put("sources", sources);
            result.put("jdyStatus", liteLocalStatus(estimateLocalDataCount()));
            putCachedDashboard(cacheKey, result, range.start == null);
            return result;
        } finally {
            requestRowCache.remove();
        }
    }

    public void clearDashboardCache() {
        dashboardCache.clear();
    }

    private LocalDate intersectStart(LocalDate a, LocalDate rangeStart) {
        if (rangeStart == null) {
            return a;
        }
        return a.isBefore(rangeStart) ? rangeStart : a;
    }

    private LocalDate intersectEnd(LocalDate a, LocalDate rangeEndExclusive) {
        if (rangeEndExclusive == null) {
            return a;
        }
        return a.isAfter(rangeEndExclusive) ? rangeEndExclusive : a;
    }

    /**
     * 数字化可视大屏：基于本地业务表（收货/入库/拆解/销售台账等）聚合。
     *
     * @param source all/空=合屏；receipt=仅收车；pricing=仅议价
     */
    public Map<String, Object> getDigitalDashboard(Integer year, String startDate, String endDate) {
        return getDigitalDashboard(year, startDate, endDate, null);
    }

    public Map<String, Object> getDigitalDashboard(Integer year, String startDate, String endDate, String source) {
        DateRange range = resolveDashboardRange(year, startDate, endDate);
        String scope = resolveDashboardScope(source);
        String cacheKey = dashboardCacheKey("digital", range, scope);
        Map<String, Object> cached = getCachedDashboard(cacheKey);
        if (cached != null) {
            return cached;
        }

        requestRowCache.set(new HashMap<>());
        dashboardScope.set(scope);
        try {
            Map<String, Object> result = buildDigitalDashboardUncached(range, cacheKey, scope);
            result.put("scope", scope);
            return result;
        } finally {
            requestRowCache.remove();
            dashboardScope.remove();
        }
    }

    private Map<String, Object> buildDigitalDashboardUncached(DateRange range, String cacheKey, String scope) {
        int y = range.year;
        LocalDate today = LocalDate.now(ZONE);
        LocalDate yearStart = LocalDate.of(y, 1, 1);
        LocalDate yearEnd = yearStart.plusYears(1);
        LocalDate monthStart = today.withDayOfMonth(1);
        LocalDate monthEnd = monthStart.plusMonths(1);

        // 对比口径：主值=筛选区间；次值=本年（全部时次值也用全部）
        // 筛选为「今年」时主值改用自然月，便于本月/本年对照
        LocalDate compareStart = range.start == null ? null : yearStart;
        LocalDate compareEnd = range.start == null ? null : yearEnd;
        boolean yearView = isCalendarYearRange(range, yearStart, yearEnd);
        LocalDate primaryStart = yearView ? monthStart : range.start;
        LocalDate primaryEnd = yearView ? monthEnd : range.endExclusive;

        // 独立聚合并行执行，缩短首屏等待（拆解只计一次）；异步线程需继承 scope
        CompletableFuture<CountWithSources> receiptF =
                supplyScoped(scope, () -> countBizDetailed("receipt", range.start, range.endExclusive));
        CompletableFuture<CountWithSources> inboundF =
                supplyScoped(scope, () -> countBizDetailed("scrapped-vehicle", range.start, range.endExclusive));
        CompletableFuture<CountWithSources> disassemblyF =
                supplyScoped(scope, () -> countBizDetailed("disassembly", range.start, range.endExclusive));
        CompletableFuture<CountWithSources> oilF =
                supplyScoped(scope, () -> countBizDetailed("pick-top-photo", range.start, range.endExclusive));
        CompletableFuture<CountWithSources> comprehensiveF =
                supplyScoped(scope, () -> countBizDetailed("comprehensive-disassembly", range.start, range.endExclusive));
        CompletableFuture<Double> tonnageF =
                supplyScoped(scope, () -> sumTonnage(range.start, range.endExclusive));
        CompletableFuture<AmountWithSources> salesF =
                supplyScoped(scope, () -> sumLedgerAmountDetailed(range.start, range.endExclusive));
        CompletableFuture<Double> monthSalesF =
                supplyScoped(scope, () -> sumSalesLineAmount("finished", monthStart, monthEnd));
        CompletableFuture<List<Map<String, Object>>> productionTrendF =
                supplyScoped(scope, () -> buildProductionTrendFast(range, 8));
        CompletableFuture<List<Map<String, Object>>> salesTrendF =
                supplyScoped(scope, () -> buildSalesTrendFast(range, 8));
        CompletableFuture<List<Map<String, Object>>> staffMonthF =
                supplyScoped(scope, () -> buildStaffRanking(monthStart, monthEnd));
        CompletableFuture<List<Map<String, Object>>> staffYearF =
                supplyScoped(scope, () -> buildStaffRanking(
                        compareStart == null ? null : yearStart,
                        compareEnd == null ? null : yearEnd));
        CompletableFuture<List<Map<String, Object>>> salespersonMonthF =
                supplyScoped(scope, () -> buildSalespersonReceiptRanking(monthStart, monthEnd));
        CompletableFuture<List<Map<String, Object>>> salespersonYearF =
                supplyScoped(scope, () -> buildSalespersonReceiptRanking(
                        compareStart == null ? null : yearStart,
                        compareEnd == null ? null : yearEnd));
        CompletableFuture<Map<String, Object>> partStatsF =
                supplyScoped(scope, () -> buildPartSalesStats(
                        compareStart, compareEnd, primaryStart, primaryEnd));

        CountWithSources receiptCs = receiptF.join();
        CountWithSources inboundCs = inboundF.join();
        CountWithSources disassemblyCs = disassemblyF.join();
        CountWithSources oilCs = oilF.join();
        CountWithSources comprehensiveCs = comprehensiveF.join();
        double totalTonnage = tonnageF.join();
        AmountWithSources salesCs = salesF.join();
        double totalSales = salesCs.total;
        double calendarMonthSales = monthSalesF.join();
        double yearSales = range.start == null
                ? totalSales
                : (yearView ? totalSales : sumSalesLineAmount("finished", yearStart, yearEnd));
        double monthSales = yearView ? calendarMonthSales : totalSales;

        List<Map<String, Object>> kpiCards = new ArrayList<>();
        kpiCards.add(kpiWithSources("入库车辆", inboundCs.total, "辆",
                range.label + " · 过磅 " + round1(totalTonnage) + " 吨",
                "#00b894", "scrapped-vehicle", inboundCs.bySource));
        kpiCards.add(kpiWithSources("收货车辆", receiptCs.total, "辆",
                range.label,
                "#00d9ff", "receipt", receiptCs.bySource));
        kpiCards.add(kpiWithSources("拆解车辆", disassemblyCs.total, "辆",
                range.label,
                "#6c5ce7", "disassembly", disassemblyCs.bySource));
        Map<String, Object> salesKpi = kpiWithSources("销售金额", roundWan(totalSales), "万元",
                "本月 " + roundWan(calendarMonthSales) + " 万 · 本年 " + roundWan(yearSales) + " 万",
                "#fdcb6e", "finished-product-ledger", salesCs.bySource);
        salesKpi.put("monthValue", roundWan(calendarMonthSales));
        salesKpi.put("yearValue", roundWan(yearSales));
        kpiCards.add(salesKpi);
        kpiCards.add(kpiWithSources("放油", oilCs.total, "辆",
                range.label,
                "#4ea1e8", "pick-top-photo", oilCs.bySource));
        kpiCards.add(kpiWithSources("拆解", disassemblyCs.total, "辆",
                range.label,
                "#6ec6ff", "disassembly", disassemblyCs.bySource));
        kpiCards.add(kpiWithSources("综合拆解", comprehensiveCs.total, "辆",
                range.label,
                "#9ec0e6", "comprehensive-disassembly", comprehensiveCs.bySource));

        List<Map<String, Object>> productionTrend = productionTrendF.join();
        Map<String, Object> productionSummary = buildProductionSummaryLite(productionTrend, totalTonnage);
        List<Map<String, Object>> staffRankingMonth = staffMonthF.join();
        List<Map<String, Object>> staffRankingYear = staffYearF.join();
        // 本月本地无拆解记录时，回退到镜像里最近有数据的自然月（不请求简道云）
        String staffRankingMonthHint = null;
        if (staffRankingMonth.isEmpty()) {
            YearMonth latest = findLatestDisassemblyMonth(today);
            if (latest != null) {
                staffRankingMonth = buildStaffRanking(latest.atDay(1), latest.plusMonths(1).atDay(1));
                if (!staffRankingMonth.isEmpty()) {
                    staffRankingMonthHint = latest.getYear() + "年" + latest.getMonthValue() + "月（本月本地暂无，已用最近月份）";
                }
            }
        }
        List<Map<String, Object>> salespersonRankingMonth = salespersonMonthF.join();
        List<Map<String, Object>> salespersonRankingYear = salespersonYearF.join();
        // 本月本地无过磅查验业务员数据时，回退最近有数据的自然月
        String salespersonRankingMonthHint = null;
        if (salespersonRankingMonth.isEmpty()) {
            YearMonth latest = findLatestSalespersonReceiptMonth(today);
            if (latest != null) {
                salespersonRankingMonth = buildSalespersonReceiptRanking(
                        latest.atDay(1), latest.plusMonths(1).atDay(1));
                if (!salespersonRankingMonth.isEmpty()) {
                    salespersonRankingMonthHint = latest.getYear() + "年" + latest.getMonthValue()
                            + "月（本月本地暂无，已用最近月份）";
                }
            }
        }
        // 「今年」视图：区间合计即本年，复用 KPI 计数，避免再扫一遍
        Map<String, Object> sourcePeriodStats = yearView
                ? buildSourcePeriodStatsReuse(receiptCs, inboundCs, primaryStart, primaryEnd)
                : buildSourcePeriodStats(compareStart, compareEnd, primaryStart, primaryEnd);
        Map<String, Object> salesSummary = buildSalesSummaryLite(monthSales, yearSales, primaryStart, primaryEnd,
                compareStart, compareEnd, salesCs.bySource);
        Map<String, Object> partStats = partStatsF.join();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("kpiCards", kpiCards);
        result.put("productionTrend", productionTrend);
        result.put("productionSummary", productionSummary);
        result.put("staffRanking", staffRankingMonth);
        result.put("staffRankingMonth", staffRankingMonth);
        result.put("staffRankingYear", staffRankingYear);
        result.put("staffRankingMonthHint", staffRankingMonthHint);
        result.put("salespersonRanking", salespersonRankingMonth);
        result.put("salespersonRankingMonth", salespersonRankingMonth);
        result.put("salespersonRankingYear", salespersonRankingYear);
        result.put("salespersonRankingMonthHint", salespersonRankingMonthHint);
        result.put("negotiationStats", emptyNegotiationLite());
        result.put("sourcePeriodStats", sourcePeriodStats);
        result.put("salesSummary", salesSummary);
        result.put("partStats", partStats);
        result.put("salesTrend", salesTrendF.join());
        result.put("activities", new ArrayList<>());
        result.put("year", y);
        result.put("rangeLabel", range.label);
        result.put("startDate", range.start == null ? null : DATE_FMT.format(range.start));
        result.put("endDate", range.endExclusive == null ? null : DATE_FMT.format(range.endExclusive.minusDays(1)));
        result.put("dataSource", "local");
        long localRows = estimateLocalDataCount();
        result.put("localDataCount", localRows);
        result.put("jdyStatus", liteLocalStatus(localRows));
        putCachedDashboard(cacheKey, result, range.start == null);
        return result;
    }

    /** 业务环节一览：累计(=筛选区间) / 月度 / 今日 × 收货查验入库放油拆解综合拆解 */
    private List<Map<String, Object>> buildStageOverviewRows(DateRange range,
                                                             LocalDate monthStart, LocalDate monthEnd,
                                                             LocalDate dayStart, LocalDate dayEnd) {
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(buildOverviewRow("累计", range.start, range.endExclusive, "累计"));
        rows.add(buildOverviewRow("月度", monthStart, monthEnd, "月度"));
        rows.add(buildOverviewRow("今日", dayStart, dayEnd, "今日"));
        return rows;
    }

    /** 本地库业务行数：优先 information_schema 估算（毫秒级），避免对 jdy_form_data 全表 COUNT。 */
    private volatile long cachedLocalDataCount = -1L;
    private volatile long cachedLocalDataCountAtMs = 0L;
    private static final long LOCAL_DATA_COUNT_TTL_MS = 600_000L;

    private long estimateLocalDataCount() {
        long now = System.currentTimeMillis();
        if (cachedLocalDataCount >= 0 && now - cachedLocalDataCountAtMs < LOCAL_DATA_COUNT_TTL_MS) {
            return cachedLocalDataCount;
        }
        long total = 0L;
        try {
            if (isPricingPrimary()) {
                Long pricingRows = jdbcTemplate.queryForObject(
                        "SELECT COALESCE(TABLE_ROWS, 0) FROM information_schema.TABLES "
                                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_pricing_form_data'",
                        Long.class);
                total = pricingRows == null ? 0L : pricingRows;
                if (total <= 0L) {
                    Long exactPricing = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM jdy_pricing_form_data", Long.class);
                    total = exactPricing == null ? 0L : exactPricing;
                }
            } else {
                Long formRows = jdbcTemplate.queryForObject(
                        "SELECT COALESCE(TABLE_ROWS, 0) FROM information_schema.TABLES "
                                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form_data'",
                        Long.class);
                Long pricingRows = jdbcTemplate.queryForObject(
                        "SELECT COALESCE(TABLE_ROWS, 0) FROM information_schema.TABLES "
                                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_pricing_form_data'",
                        Long.class);
                total = (formRows == null ? 0L : formRows) + (pricingRows == null ? 0L : pricingRows);
                // 估算为 0 时再兜底精确计数（空库或统计未刷新）
                if (total <= 0L) {
                    Long exactForm = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM jdy_form_data", Long.class);
                    Long exactPricing = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM jdy_pricing_form_data", Long.class);
                    total = (exactForm == null ? 0L : exactForm) + (exactPricing == null ? 0L : exactPricing);
                }
            }
        } catch (Exception ignored) {
            total = Math.max(cachedLocalDataCount, 0L);
        }
        cachedLocalDataCount = total;
        cachedLocalDataCountAtMs = now;
        return total;
    }

    private JdyStatusResponse liteLocalStatus(long localRows) {
        JdyStatusResponse status = new JdyStatusResponse();
        status.setConfigured(true);
        status.setFormCount(0);
        status.setDataCount((int) Math.min(Math.max(localRows, 0), Integer.MAX_VALUE));
        status.setScheduledEnabled(false);
        status.setMessage("本地业务数据");
        return status;
    }

    private Map<String, Object> buildSalesSummaryLite(double monthSales, double yearSales,
                                                      LocalDate monthStart, LocalDate monthEnd,
                                                      LocalDate yearStart, LocalDate yearEnd,
                                                      List<Map<String, Object>> yearBySource) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("monthAmount", Math.round(monthSales));
        summary.put("yearAmount", Math.round(yearSales));
        summary.put("monthWan", roundWan(monthSales));
        summary.put("yearWan", roundWan(yearSales));
        summary.put("monthCount", countSalesLine("finished", monthStart, monthEnd));
        summary.put("yearCount", countSalesLine("finished", yearStart, yearEnd));
        summary.put("monthBySource", new ArrayList<>());
        summary.put("yearBySource", yearBySource == null ? new ArrayList<>() : yearBySource);
        return summary;
    }

    private Map<String, Object> buildProductionSummaryLite(List<Map<String, Object>> trend, double totalTonnage) {
        long totalReceipt = trend.stream()
                .mapToLong(m -> ((Number) m.get("receipt")).longValue())
                .sum();
        long totalDisassembly = trend.stream()
                .mapToLong(m -> ((Number) m.get("disassembly")).longValue())
                .sum();
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalReceipt", totalReceipt);
        summary.put("totalDisassembly", totalDisassembly);
        summary.put("totalWeight", round1(totalTonnage));
        summary.put("avgPrice", 0);
        return summary;
    }

    /** 近 N 月趋势：各 1 条 GROUP BY，避免按月循环扫表。 */
    private List<Map<String, Object>> buildProductionTrendFast(DateRange range, int maxMonths) {
        YearMonth endMonth = range.endExclusive == null
                ? YearMonth.now(ZONE)
                : YearMonth.from(range.endExclusive.minusDays(1));
        YearMonth nowMonth = YearMonth.now(ZONE);
        if (endMonth.isAfter(nowMonth)) {
            endMonth = nowMonth;
        }
        YearMonth startMonth = endMonth.minusMonths(maxMonths - 1L);
        if (range.start != null && YearMonth.from(range.start).isAfter(startMonth)) {
            startMonth = YearMonth.from(range.start);
        }
        LocalDate start = startMonth.atDay(1);
        LocalDate endExclusive = endMonth.plusMonths(1).atDay(1);
        if (range.endExclusive != null && endExclusive.isAfter(range.endExclusive)) {
            endExclusive = range.endExclusive;
        }

        Map<String, Long> receiptByMonth = countBizByMonth("receipt", start, endExclusive);
        Map<String, Long> disassemblyByMonth = countBizByMonth("disassembly", start, endExclusive);
        Map<String, Double> weightByMonth = sumTonnageByMonth(start, endExclusive);

        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth cursor = startMonth;
        while (!cursor.isAfter(endMonth)) {
            String key = cursor.toString();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", cursor.getMonthValue() + "月");
            item.put("receipt", receiptByMonth.getOrDefault(key, 0L));
            item.put("disassembly", disassemblyByMonth.getOrDefault(key, 0L));
            item.put("weight", round1(weightByMonth.getOrDefault(key, 0.0)));
            trend.add(item);
            cursor = cursor.plusMonths(1);
        }
        return trend;
    }

    private List<Map<String, Object>> buildSalesTrendFast(DateRange range, int maxMonths) {
        YearMonth endMonth = range.endExclusive == null
                ? YearMonth.now(ZONE)
                : YearMonth.from(range.endExclusive.minusDays(1));
        YearMonth nowMonth = YearMonth.now(ZONE);
        if (endMonth.isAfter(nowMonth)) {
            endMonth = nowMonth;
        }
        YearMonth startMonth = endMonth.minusMonths(maxMonths - 1L);
        if (range.start != null && YearMonth.from(range.start).isAfter(startMonth)) {
            startMonth = YearMonth.from(range.start);
        }
        LocalDate start = startMonth.atDay(1);
        LocalDate endExclusive = endMonth.plusMonths(1).atDay(1);
        if (range.endExclusive != null && endExclusive.isAfter(range.endExclusive)) {
            endExclusive = range.endExclusive;
        }

        StringBuilder sql = new StringBuilder(
                "SELECT DATE_FORMAT(biz_date,'%Y-%m') AS ym, "
                        + "COALESCE(SUM(total_price),0) AS amount, COUNT(*) AS cnt "
                        + "FROM v_sales_line WHERE sales_type = 'finished' "
                        + "AND biz_date >= ? AND biz_date < ?");
        List<Object> args = new ArrayList<>();
        args.add(DATE_FMT.format(start));
        args.add(DATE_FMT.format(endExclusive));
        appendSalesAppScope(sql, args);
        sql.append(" GROUP BY DATE_FORMAT(biz_date,'%Y-%m')");
        Map<String, Map<String, Object>> byMonth = new HashMap<>();
        for (Map<String, Object> row : jdbcTemplate.queryForList(sql.toString(), args.toArray())) {
            byMonth.put(String.valueOf(row.get("ym")), row);
        }

        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth cursor = startMonth;
        while (!cursor.isAfter(endMonth)) {
            String key = cursor.toString();
            Map<String, Object> src = byMonth.get(key);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", cursor.getMonthValue() + "月");
            item.put("amount", src == null ? 0 : Math.round(toDouble(src.get("amount"))));
            item.put("count", src == null ? 0 : ((Number) src.getOrDefault("cnt", 0)).longValue());
            trend.add(item);
            cursor = cursor.plusMonths(1);
        }
        return trend;
    }

    private Map<String, Long> countBizByMonth(String bizKey, LocalDate start, LocalDate endExclusive) {
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        Map<String, Long> map = new HashMap<>();
        if (!StringUtils.hasText(entryId)) {
            return map;
        }
        // 使用 submit_date 走 (entry_id, submit_date) 索引，避免 COALESCE 表达式扫表
        if (includeReceiptInScope()) {
            mergeMonthCounts(map, "jdy_form_data", entryId, start, endExclusive);
        }
        if (includePricingInScope()) {
            mergeMonthCounts(map, "jdy_pricing_form_data", entryId, start, endExclusive);
        }
        return map;
    }

    private void mergeMonthCounts(Map<String, Long> map, String table, String entryId,
                                  LocalDate start, LocalDate endExclusive) {
        String sql = "SELECT LEFT(submit_date, 7) AS ym, COUNT(*) AS cnt FROM " + table
                + " WHERE entry_id = ? AND submit_date >= ? AND submit_date < ? "
                + "GROUP BY LEFT(submit_date, 7)";
        for (Map<String, Object> row : jdbcTemplate.queryForList(sql, entryId,
                DATE_FMT.format(start), DATE_FMT.format(endExclusive))) {
            String ym = String.valueOf(row.get("ym"));
            long cnt = ((Number) row.get("cnt")).longValue();
            map.put(ym, map.getOrDefault(ym, 0L) + cnt);
        }
    }

    private Map<String, Double> sumTonnageByMonth(LocalDate start, LocalDate endExclusive) {
        String entryId = JdyBusinessForms.entryIdOf("weighing-inspection");
        Map<String, Double> map = new HashMap<>();
        if (!StringUtils.hasText(entryId)) {
            return map;
        }
        if (includeReceiptInScope()) {
            mergeTonnageByMonth(map, "jdy_form_data", JdyBusinessForms.APP_ID, entryId, start, endExclusive);
        }
        if (includePricingInScope()) {
            mergeTonnageByMonth(map, "jdy_pricing_form_data", JdyBusinessForms.PRICING_APP_ID, entryId, start, endExclusive);
        }
        return map;
    }

    private void mergeTonnageByMonth(Map<String, Double> map, String table, String appId, String entryId,
                                     LocalDate start, LocalDate endExclusive) {
        String sql = "SELECT LEFT(submit_date, 7) AS ym, "
                + "COALESCE(SUM(CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.tonnage')),'') AS DECIMAL(18,4))),0) AS w "
                + "FROM " + table + " WHERE app_id = ? AND entry_id = ? AND submit_date >= ? AND submit_date < ? "
                + "GROUP BY LEFT(submit_date, 7)";
        for (Map<String, Object> row : jdbcTemplate.queryForList(sql, appId, entryId,
                DATE_FMT.format(start), DATE_FMT.format(endExclusive))) {
            String ym = String.valueOf(row.get("ym"));
            map.put(ym, map.getOrDefault(ym, 0D) + toDouble(row.get("w")));
        }
    }

    private String dashboardCacheKey(String type, DateRange range) {
        return dashboardCacheKey(type, range, currentDashboardScope());
    }

    private String dashboardCacheKey(String type, DateRange range, String scope) {
        String start = range.start == null ? "all" : DATE_FMT.format(range.start);
        String end = range.endExclusive == null ? "all" : DATE_FMT.format(range.endExclusive);
        return type + ":" + scope + ":" + start + ":" + end;
    }

    private <T> CompletableFuture<T> supplyScoped(String scope, Supplier<T> supplier) {
        return CompletableFuture.supplyAsync(() -> {
            dashboardScope.set(scope);
            try {
                return supplier.get();
            } finally {
                dashboardScope.remove();
            }
        });
    }

    private String resolveDashboardScope(String source) {
        if (isPricingPrimary()) {
            return "pricing";
        }
        if (!StringUtils.hasText(source)) {
            return "all";
        }
        String s = source.trim().toLowerCase();
        if ("receipt".equals(s) || "收车".equals(source.trim())) {
            return "receipt";
        }
        if ("pricing".equals(s) || "议价".equals(source.trim())) {
            return "pricing";
        }
        return "all";
    }

    private String currentDashboardScope() {
        String scope = dashboardScope.get();
        if (StringUtils.hasText(scope)) {
            return scope;
        }
        return isPricingPrimary() ? "pricing" : "all";
    }

    private boolean includeReceiptInScope() {
        String scope = currentDashboardScope();
        return "all".equals(scope) || "receipt".equals(scope);
    }

    private boolean includePricingInScope() {
        String scope = currentDashboardScope();
        return "all".equals(scope) || "pricing".equals(scope);
    }

    private Map<String, Object> getCachedDashboard(String key) {
        CachedDashboard entry = dashboardCache.get(key);
        if (entry == null) {
            return null;
        }
        if (entry.expiresAtMs < System.currentTimeMillis()) {
            dashboardCache.remove(key);
            return null;
        }
        return entry.payload;
    }

    private void putCachedDashboard(String key, Map<String, Object> payload) {
        putCachedDashboard(key, payload, false);
    }

    private void putCachedDashboard(String key, Map<String, Object> payload, boolean allRange) {
        long ttl = allRange ? DASHBOARD_CACHE_TTL_ALL_MS : DASHBOARD_CACHE_TTL_MS;
        dashboardCache.put(key, new CachedDashboard(payload, System.currentTimeMillis() + ttl));
    }

    /**
     * 日期条件走 submit_date 列，命中 (entry_id, submit_date) 索引。
     * submit_date 为 YYYY-MM-DD 字符串，可直接按字典序比较。
     */
    private void appendSubmitDateRange(StringBuilder sql, List<Object> args, LocalDate start, LocalDate end) {
        if (start == null || end == null) {
            return;
        }
        sql.append(" AND submit_date >= ? AND submit_date < ?");
        args.add(DATE_FMT.format(start));
        args.add(DATE_FMT.format(end));
    }

    private static final class CachedDashboard {
        private final Map<String, Object> payload;
        private final long expiresAtMs;

        private CachedDashboard(Map<String, Object> payload, long expiresAtMs) {
            this.payload = payload;
            this.expiresAtMs = expiresAtMs;
        }
    }

    /**
     * 解析大屏时间范围。默认（无参数）= 自然年「今年」，仅 start/end 为 all 时查全量。
     */
    private DateRange resolveDashboardRange(Integer year, String startDate, String endDate) {
        if ("all".equalsIgnoreCase(trimToEmpty(startDate))
                || "all".equalsIgnoreCase(trimToEmpty(endDate))) {
            int y = year == null ? LocalDate.now(ZONE).getYear() : year;
            return new DateRange(null, null, y, "全部");
        }
        if (StringUtils.hasText(startDate) && StringUtils.hasText(endDate)) {
            LocalDate start = parseDate(startDate);
            LocalDate endInclusive = parseDate(endDate);
            if (start != null && endInclusive != null) {
                LocalDate endExclusive = endInclusive.plusDays(1);
                return new DateRange(start, endExclusive, endInclusive.getYear(), formatRangeLabel(start, endInclusive));
            }
        }
        // 默认最多查今年，避免无筛选时扫历史全表
        int y = year == null ? LocalDate.now(ZONE).getYear() : year;
        LocalDate yearStart = LocalDate.of(y, 1, 1);
        LocalDate yearEnd = yearStart.plusYears(1);
        return new DateRange(yearStart, yearEnd, y, "今年");
    }

    private static String trimToEmpty(String value) {
        return value == null ? "" : value.trim();
    }

    private boolean isCalendarYearRange(DateRange range, LocalDate yearStart, LocalDate yearEnd) {
        return range.start != null
                && range.endExclusive != null
                && range.start.equals(yearStart)
                && range.endExclusive.equals(yearEnd);
    }

    private String formatRangeLabel(LocalDate start, LocalDate endInclusive) {
        if (start.equals(endInclusive)) {
            return DATE_FMT.format(start);
        }
        return DATE_FMT.format(start) + " ~ " + DATE_FMT.format(endInclusive);
    }

    private void persistSnapshot(String key, int year, Map<String, Object> payload) {
        try {
            JdyStatusResponse status = jdySyncService.getStatus();
            jdyMirrorStoreService.saveDashboardSnapshot(key, year, payload,
                    status.getFormCount(), status.getDataCount());
        } catch (Exception ignored) {
            // 快照失败不影响接口返回
        }
    }

    private Map<String, Object> buildOverviewRow(String rowTitle,
                                                 LocalDate start,
                                                 LocalDate end,
                                                 String labelPrefix) {
        List<Map<String, Object>> stats = new ArrayList<>();
        for (String[] stage : BUSINESS_STAGES) {
            String bizKey = stage[0];
            String name = stage[1];
            boolean isCircle = Boolean.parseBoolean(stage[2]);
            CountWithSources cs = countBizDetailed(bizKey, start, end);
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("label", labelPrefix + name);
            stat.put("value", cs.total);
            stat.put("isCircle", isCircle);
            stat.put("bizKey", bizKey);
            stat.put("bySource", cs.bySource);
            stats.add(stat);
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("title", rowTitle);
        row.put("stats", stats);
        return row;
    }

    private long countBiz(String bizKey, LocalDate start, LocalDate end) {
        return countBizDetailed(bizKey, start, end).total;
    }

    private CountWithSources countBizDetailed(String bizKey, LocalDate start, LocalDate end) {
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        List<Map<String, Object>> bySource = new ArrayList<>();
        long total = 0L;
        if (!StringUtils.hasText(entryId)) {
            return new CountWithSources(0L, bySource);
        }
        // 主应用按 entry 计数（不再强制 app_id，兼容历史数据）；议价表单独统计
        long receiptValue = includeReceiptInScope() ? countEntrySql(entryId, null, false, start, end) : 0L;
        long pricingValue = includePricingInScope() ? countEntrySql(entryId, null, true, start, end) : 0L;
        for (JdyBusinessForms.AppSource source : resolveDashboardSources()) {
            boolean pricing = JdyBusinessForms.SOURCE_PRICING.equals(source.getLabel())
                    || "pricing".equals(source.getCode());
            long value = pricing ? pricingValue : receiptValue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("source", source.getLabel());
            item.put("code", source.getCode());
            item.put("appId", source.getAppId());
            item.put("table", pricing ? "jdy_pricing_form_data" : "jdy_form_data");
            item.put("value", value);
            bySource.add(item);
        }
        total = receiptValue + pricingValue;
        return new CountWithSources(total, bySource);
    }

    private long countEntrySql(String entryId, String appId, boolean pricing,
                               LocalDate start, LocalDate end) {
        String table = pricing ? "jdy_pricing_form_data" : "jdy_form_data";
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM ").append(table).append(" WHERE entry_id = ?");
        List<Object> args = new ArrayList<>();
        args.add(entryId);
        if (StringUtils.hasText(appId)) {
            sql.append(" AND app_id = ?");
            args.add(appId);
        }
        appendSubmitDateRange(sql, args, start, end);
        Long value = jdbcTemplate.queryForObject(sql.toString(), Long.class, args.toArray());
        return value == null ? 0L : value;
    }

    private Map<String, Object> kpiWithSources(String title, Number value, String unit, String sub,
                                               String color, String bizKey,
                                               List<Map<String, Object>> bySource) {
        Map<String, Object> card = kpi(title, value, unit, sub, color);
        card.put("bizKey", bizKey);
        card.put("bySource", bySource);
        return card;
    }

    private static final class CountWithSources {
        private final long total;
        private final List<Map<String, Object>> bySource;

        private CountWithSources(long total, List<Map<String, Object>> bySource) {
            this.total = total;
            this.bySource = bySource;
        }
    }

    private double sumTonnage(LocalDate start, LocalDate end) {
        String entryId = JdyBusinessForms.entryIdOf("weighing-inspection");
        if (!StringUtils.hasText(entryId)) {
            return 0;
        }
        return sumJsonFieldAcrossScope(entryId, "$.tonnage", start, end);
    }

    private double sumSettlementAmount(LocalDate start, LocalDate end) {
        String entryId = JdyBusinessForms.entryIdOf("settlement");
        if (!StringUtils.hasText(entryId)) {
            return 0;
        }
        return sumJsonFieldAcrossScope(entryId, "$.total_price", start, end);
    }

    /** 按当前看板数据范围（合屏/仅收车/仅议价）汇总镜像表字段，议价实例不会读到收车表。 */
    private double sumJsonFieldAcrossScope(String entryId, String jsonPath, LocalDate start, LocalDate end) {
        double total = 0;
        if (includeReceiptInScope()) {
            total += sumJsonField("jdy_form_data", JdyBusinessForms.APP_ID, entryId, jsonPath, start, end);
        }
        if (includePricingInScope()) {
            total += sumJsonField("jdy_pricing_form_data", JdyBusinessForms.PRICING_APP_ID, entryId, jsonPath, start, end);
        }
        return total;
    }

    private double sumJsonField(String table, String appId, String entryId, String jsonPath,
                                LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT COALESCE(SUM(CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'" + jsonPath + "')),'') AS DECIMAL(18,4))),0) "
                        + "FROM " + table + " WHERE app_id = ? AND entry_id = ?");
        List<Object> args = new ArrayList<>();
        args.add(appId);
        args.add(entryId);
        appendSubmitDateRange(sql, args, start, end);
        Double value = jdbcTemplate.queryForObject(sql.toString(), Double.class, args.toArray());
        return value == null ? 0 : value;
    }

    private Map<String, Object> emptyNegotiationLite() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("negotiated", 0);
        m.put("cancelled", 0);
        m.put("total", 0);
        m.put("negotiatedRatio", 0);
        return m;
    }

    private double sumNumericField(String bizKey, String field, LocalDate start, LocalDate end) {
        List<Map<String, Object>> rows = loadAllRows(bizKey);
        String[] dateFields = BIZ_DATE_FIELDS.getOrDefault(bizKey, new String[]{"submitTime"});
        double sum = 0;
        for (Map<String, Object> row : rows) {
            if (!inDateRange(row, start, end, dateFields)) {
                continue;
            }
            Object val = row.get(field);
            if (val instanceof Number) {
                sum += ((Number) val).doubleValue();
            } else if (val != null) {
                try {
                    sum += Double.parseDouble(String.valueOf(val));
                } catch (NumberFormatException ignored) {
                    // skip invalid
                }
            }
        }
        return sum;
    }

    private List<Map<String, Object>> buildProductionTrend(DateRange range, int maxMonths) {
        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth endMonth = range.endExclusive == null
                ? YearMonth.now(ZONE)
                : YearMonth.from(range.endExclusive.minusDays(1));
        YearMonth nowMonth = YearMonth.now(ZONE);
        if (endMonth.isAfter(nowMonth)) {
            endMonth = nowMonth;
        }
        YearMonth startMonth = endMonth.minusMonths(maxMonths - 1L);
        if (range.start != null && YearMonth.from(range.start).isAfter(startMonth)) {
            startMonth = YearMonth.from(range.start);
        }
        YearMonth cursor = startMonth;
        while (!cursor.isAfter(endMonth)) {
            LocalDate start = cursor.atDay(1);
            LocalDate end = cursor.plusMonths(1).atDay(1);
            if (range.start != null && start.isBefore(range.start)) {
                start = range.start;
            }
            if (range.endExclusive != null && end.isAfter(range.endExclusive)) {
                end = range.endExclusive;
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", cursor.getMonthValue() + "月");
            item.put("receipt", countBiz("receipt", start, end));
            item.put("disassembly", countBiz("disassembly", start, end));
            item.put("weight", round1(sumTonnage(start, end)));
            trend.add(item);
            cursor = cursor.plusMonths(1);
        }
        if (trend.isEmpty()) {
            return buildProductionTrendMonths(maxMonths);
        }
        return trend;
    }

    private List<Map<String, Object>> buildProductionTrendMonths(int months) {
        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth current = YearMonth.now(ZONE);
        for (int i = months - 1; i >= 0; i--) {
            YearMonth ym = current.minusMonths(i);
            LocalDate start = ym.atDay(1);
            LocalDate end = ym.plusMonths(1).atDay(1);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", ym.getMonthValue() + "月");
            item.put("receipt", countBiz("receipt", start, end));
            item.put("disassembly", countBiz("disassembly", start, end));
            item.put("weight", round1(sumTonnage(start, end)));
            trend.add(item);
        }
        return trend;
    }

    private Map<String, Object> buildProductionSummary(List<Map<String, Object>> trend, double totalTonnage) {
        long totalReceipt = trend.stream()
                .mapToLong(m -> ((Number) m.get("receipt")).longValue())
                .sum();
        long totalDisassembly = trend.stream()
                .mapToLong(m -> ((Number) m.get("disassembly")).longValue())
                .sum();
        double avgPrice = totalTonnage > 0 ? sumSettlementAmount(null, null) / totalTonnage : 0;
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalReceipt", totalReceipt);
        summary.put("totalDisassembly", totalDisassembly);
        summary.put("totalWeight", round1(totalTonnage));
        summary.put("avgPrice", Math.round(avgPrice));
        return summary;
    }

    private List<Map<String, Object>> buildSalesTrend(int months) {
        return buildSalesTrendFromLedgerMonths(months);
    }

    private List<Map<String, Object>> buildSalesTrendFromLedger(DateRange range, int maxMonths) {
        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth endMonth = range.endExclusive == null
                ? YearMonth.now(ZONE)
                : YearMonth.from(range.endExclusive.minusDays(1));
        YearMonth nowMonth = YearMonth.now(ZONE);
        if (endMonth.isAfter(nowMonth)) {
            endMonth = nowMonth;
        }
        YearMonth startMonth = endMonth.minusMonths(maxMonths - 1L);
        if (range.start != null && YearMonth.from(range.start).isAfter(startMonth)) {
            startMonth = YearMonth.from(range.start);
        }
        YearMonth cursor = startMonth;
        while (!cursor.isAfter(endMonth)) {
            LocalDate start = cursor.atDay(1);
            LocalDate end = cursor.plusMonths(1).atDay(1);
            if (range.start != null && start.isBefore(range.start)) {
                start = range.start;
            }
            if (range.endExclusive != null && end.isAfter(range.endExclusive)) {
                end = range.endExclusive;
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", cursor.getMonthValue() + "月");
            item.put("amount", Math.round(sumLedgerAmount(start, end)));
            item.put("count", countLedgerInRange(start, end));
            trend.add(item);
            cursor = cursor.plusMonths(1);
        }
        if (trend.isEmpty()) {
            return buildSalesTrendFromLedgerMonths(maxMonths);
        }
        return trend;
    }

    private List<Map<String, Object>> buildSalesTrendFromLedgerMonths(int months) {
        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth current = YearMonth.now(ZONE);
        for (int i = months - 1; i >= 0; i--) {
            YearMonth ym = current.minusMonths(i);
            LocalDate start = ym.atDay(1);
            LocalDate end = ym.plusMonths(1).atDay(1);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("month", ym.getMonthValue() + "月");
            item.put("amount", Math.round(sumLedgerAmount(start, end)));
            item.put("count", countLedgerInRange(start, end));
            trend.add(item);
        }
        return trend;
    }

    private double sumProductInboundTonnage(LocalDate start, LocalDate end) {
        double sum = 0;
        String[] dateFields = BIZ_DATE_FIELDS.get("product-inbound");
        for (Map<String, Object> row : loadAllRows("product-inbound")) {
            if (!inDateRange(row, start, end, dateFields)) {
                continue;
            }
            sum += sumProductFields(row);
        }
        return sum;
    }

    private double sumLedgerAmount(LocalDate start, LocalDate end) {
        return sumLedgerAmountDetailed(start, end).total;
    }

    /** 成品销售：走 v_sales_line（与成品销售统计页同源）。按 app_id 一次 GROUP BY，避免 N+1。 */
    private AmountWithSources sumLedgerAmountDetailed(LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT app_id, COALESCE(SUM(total_price),0) AS amount FROM v_sales_line WHERE sales_type = 'finished'");
        List<Object> args = new ArrayList<>();
        appendSalesBizDate(sql, args, start, end);
        appendSalesAppScope(sql, args);
        sql.append(" GROUP BY app_id");
        Map<String, Double> byApp = new HashMap<>();
        double total = 0;
        for (Map<String, Object> row : jdbcTemplate.queryForList(sql.toString(), args.toArray())) {
            double amount = toDouble(row.get("amount"));
            byApp.put(String.valueOf(row.get("app_id")), amount);
            total += amount;
        }
        List<Map<String, Object>> bySource = new ArrayList<>();
        for (JdyBusinessForms.AppSource source : resolveDashboardSources()) {
            double sum = byApp.getOrDefault(source.getAppId(), 0.0);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("source", source.getLabel());
            item.put("code", source.getCode());
            item.put("appId", source.getAppId());
            item.put("value", roundWan(sum));
            item.put("rawValue", Math.round(sum));
            bySource.add(item);
        }
        return new AmountWithSources(total, bySource);
    }

    private long countLedgerInRange(LocalDate start, LocalDate end) {
        return countSalesLine("finished", start, end);
    }

    private double sumSalesLineAmount(String salesType, LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT COALESCE(SUM(total_price),0) FROM v_sales_line WHERE sales_type = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        appendSalesBizDate(sql, args, start, end);
        appendSalesAppScope(sql, args);
        Double value = jdbcTemplate.queryForObject(sql.toString(), Double.class, args.toArray());
        return value == null ? 0 : value;
    }

    private double sumSalesLineAmountByApp(String salesType, String appId, LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT COALESCE(SUM(total_price),0) FROM v_sales_line WHERE sales_type = ? AND app_id = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        args.add(appId);
        appendSalesBizDate(sql, args, start, end);
        Double value = jdbcTemplate.queryForObject(sql.toString(), Double.class, args.toArray());
        return value == null ? 0 : value;
    }

    private long countSalesLine(String salesType, LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT COUNT(*) FROM v_sales_line WHERE sales_type = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        appendSalesBizDate(sql, args, start, end);
        appendSalesAppScope(sql, args);
        Long value = jdbcTemplate.queryForObject(sql.toString(), Long.class, args.toArray());
        return value == null ? 0L : value;
    }

    private void appendSalesBizDate(StringBuilder sql, List<Object> args, LocalDate start, LocalDate end) {
        if (start != null) {
            sql.append(" AND biz_date >= ?");
            args.add(DATE_FMT.format(start));
        }
        if (end != null) {
            sql.append(" AND biz_date < ?");
            args.add(DATE_FMT.format(end));
        }
    }

    /** 按大屏 scope 限制销售视图 app_id（合屏不过滤）。 */
    private void appendSalesAppScope(StringBuilder sql, List<Object> args) {
        String scope = currentDashboardScope();
        if ("receipt".equals(scope)) {
            sql.append(" AND app_id = ?");
            args.add(JdyBusinessForms.APP_ID);
        } else if ("pricing".equals(scope)) {
            sql.append(" AND app_id = ?");
            args.add(JdyBusinessForms.PRICING_APP_ID);
        }
    }

    private Map<String, Object> buildSourcePeriodStats(LocalDate yearStart, LocalDate yearEnd,
                                                       LocalDate monthStart, LocalDate monthEnd) {
        CountWithSources receiptYear = countBizDetailed("receipt", yearStart, yearEnd);
        CountWithSources receiptMonth = countBizDetailed("receipt", monthStart, monthEnd);
        CountWithSources inboundYear = countBizDetailed("scrapped-vehicle", yearStart, yearEnd);
        CountWithSources inboundMonth = countBizDetailed("scrapped-vehicle", monthStart, monthEnd);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("receipt", periodBySource(receiptYear, receiptMonth));
        result.put("inbound", periodBySource(inboundYear, inboundMonth));
        return result;
    }

    /** 「今年」视图复用 KPI 本年计数，只补查本月。 */
    private Map<String, Object> buildSourcePeriodStatsReuse(CountWithSources receiptYear,
                                                            CountWithSources inboundYear,
                                                            LocalDate monthStart, LocalDate monthEnd) {
        CountWithSources receiptMonth = countBizDetailed("receipt", monthStart, monthEnd);
        CountWithSources inboundMonth = countBizDetailed("scrapped-vehicle", monthStart, monthEnd);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("receipt", periodBySource(receiptYear, receiptMonth));
        result.put("inbound", periodBySource(inboundYear, inboundMonth));
        return result;
    }

    private Map<String, Object> periodBySource(CountWithSources yearCs, CountWithSources monthCs) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (JdyBusinessForms.AppSource source : resolveDashboardSources()) {
            long yearVal = findSourceValue(yearCs.bySource, source.getCode());
            long monthVal = findSourceValue(monthCs.bySource, source.getCode());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("source", source.getLabel());
            item.put("code", source.getCode());
            item.put("year", yearVal);
            item.put("month", monthVal);
            out.put(source.getCode(), item);
        }
        Map<String, Object> total = new LinkedHashMap<>();
        total.put("year", yearCs.total);
        total.put("month", monthCs.total);
        out.put("total", total);
        return out;
    }

    private long findSourceValue(List<Map<String, Object>> bySource, String code) {
        if (bySource == null) {
            return 0L;
        }
        for (Map<String, Object> item : bySource) {
            if (code.equals(String.valueOf(item.get("code")))) {
                Object v = item.get("value");
                return v instanceof Number ? ((Number) v).longValue() : 0L;
            }
        }
        return 0L;
    }

    private Map<String, Object> buildSalesSummary(double monthSales, double yearSales,
                                                  LocalDate monthStart, LocalDate monthEnd,
                                                  LocalDate yearStart, LocalDate yearEnd) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("monthAmount", Math.round(monthSales));
        summary.put("yearAmount", Math.round(yearSales));
        summary.put("monthWan", roundWan(monthSales));
        summary.put("yearWan", roundWan(yearSales));
        summary.put("monthCount", countLedgerInRange(monthStart, monthEnd));
        summary.put("yearCount", countLedgerInRange(yearStart, yearEnd));
        AmountWithSources monthBySource = sumLedgerAmountDetailed(monthStart, monthEnd);
        AmountWithSources yearBySource = sumLedgerAmountDetailed(yearStart, yearEnd);
        summary.put("monthBySource", monthBySource.bySource);
        summary.put("yearBySource", yearBySource.bySource);
        return summary;
    }

    private Map<String, Object> buildPartSalesStats(LocalDate yearStart, LocalDate yearEnd,
                                                    LocalDate monthStart, LocalDate monthEnd) {
        Map<String, Object> yearAgg = aggregateSalesTypeSql("part", yearStart, yearEnd);
        Map<String, Object> monthAgg = aggregateSalesTypeSql("part", monthStart, monthEnd);
        double yearAmount = toDouble(yearAgg.get("amount"));
        double monthAmount = toDouble(monthAgg.get("amount"));
        double yearWeight = toDouble(yearAgg.get("weight"));
        double monthWeight = toDouble(monthAgg.get("weight"));
        long yearCount = ((Number) yearAgg.getOrDefault("count", 0L)).longValue();
        long monthCount = ((Number) monthAgg.getOrDefault("count", 0L)).longValue();

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("yearAmount", Math.round(yearAmount));
        stats.put("monthAmount", Math.round(monthAmount));
        stats.put("yearWan", roundWan(yearAmount));
        stats.put("monthWan", roundWan(monthAmount));
        stats.put("yearWeight", round1(yearWeight));
        stats.put("monthWeight", round1(monthWeight));
        stats.put("yearCount", yearCount);
        stats.put("monthCount", monthCount);
        stats.put("categoryYear", listSalesCategoriesSql("part", yearStart, yearEnd, 8));
        stats.put("categoryMonth", listSalesCategoriesSql("part", monthStart, monthEnd, 8));
        return stats;
    }

    private Map<String, Object> aggregateSalesTypeSql(String salesType, LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder(
                "SELECT COALESCE(SUM(total_price),0) AS amount, "
                        + "COALESCE(SUM(net_weight),0) AS weight, "
                        + "COUNT(*) AS cnt "
                        + "FROM v_sales_line WHERE sales_type = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        appendSalesBizDate(sql, args, start, end);
        appendSalesAppScope(sql, args);
        return jdbcTemplate.query(sql.toString(), rs -> {
            Map<String, Object> m = new LinkedHashMap<>();
            if (rs.next()) {
                m.put("amount", rs.getDouble("amount"));
                m.put("weight", rs.getDouble("weight"));
                m.put("count", rs.getLong("cnt"));
            } else {
                m.put("amount", 0);
                m.put("weight", 0);
                m.put("count", 0L);
            }
            return m;
        }, args.toArray());
    }

    private List<Map<String, Object>> listSalesCategoriesSql(String salesType, LocalDate start,
                                                             LocalDate end, int limit) {
        StringBuilder sql = new StringBuilder(
                "SELECT COALESCE(NULLIF(product_name,''),'其他') AS name, "
                        + "ROUND(SUM(total_price),2) AS amount "
                        + "FROM v_sales_line WHERE sales_type = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        appendSalesBizDate(sql, args, start, end);
        appendSalesAppScope(sql, args);
        sql.append(" GROUP BY COALESCE(NULLIF(product_name,''),'其他') "
                + "ORDER BY amount DESC LIMIT ?");
        args.add(limit);
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> list = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            double amount = toDouble(row.get("amount"));
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("name", stringify(row.get("name")));
            item.put("amount", Math.round(amount));
            item.put("wan", roundWan(amount));
            list.add(item);
        }
        return list;
    }

    private List<Map<String, Object>> toNamedAmountList(Map<String, Double> amounts, int limit) {
        return amounts.entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue(Comparator.reverseOrder()))
                .limit(limit)
                .map(e -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", e.getKey());
                    item.put("amount", Math.round(e.getValue()));
                    item.put("wan", roundWan(e.getValue()));
                    return item;
                })
                .collect(Collectors.toList());
    }

    private static final class AmountWithSources {
        private final double total;
        private final List<Map<String, Object>> bySource;

        private AmountWithSources(double total, List<Map<String, Object>> bySource) {
            this.total = total;
            this.bySource = bySource;
        }
    }

    private List<Map<String, Object>> buildActivities(LocalDate start, LocalDate end) {
        List<Map<String, Object>> items = new ArrayList<>();

        for (Map<String, Object> row : loadAllRows("product-inbound")) {
            if (!inDateRange(row, start, end, BIZ_DATE_FIELDS.get("product-inbound"))) {
                continue;
            }
            ActivityCandidate c = buildInboundActivity(row);
            if (c != null) {
                items.add(c.toMap());
            }
        }
        for (Map<String, Object> row : loadAllRows("finished-product-ledger")) {
            if (!inDateRange(row, start, end, BIZ_DATE_FIELDS.get("finished-product-ledger"))) {
                continue;
            }
            ActivityCandidate c = buildSalesActivity(row);
            if (c != null) {
                items.add(c.toMap());
            }
        }
        for (Map<String, Object> row : loadAllRows("comprehensive-disassembly")) {
            if (!inDateRange(row, start, end, BIZ_DATE_FIELDS.get("comprehensive-disassembly"))) {
                continue;
            }
            ActivityCandidate c = buildDisassemblyActivity(row, "综合拆解");
            if (c != null) {
                items.add(c.toMap());
            }
        }
        for (Map<String, Object> row : loadAllRows("disassembly")) {
            if (!inDateRange(row, start, end, BIZ_DATE_FIELDS.get("disassembly"))) {
                continue;
            }
            ActivityCandidate c = buildDisassemblyActivity(row, "拆解");
            if (c != null) {
                items.add(c.toMap());
            }
        }
        for (Map<String, Object> row : loadAllRows("receipt")) {
            if (!inDateRange(row, start, end, BIZ_DATE_FIELDS.get("receipt"))) {
                continue;
            }
            ActivityCandidate c = buildReceiptActivity(row);
            if (c != null) {
                items.add(c.toMap());
            }
        }

        return items.stream()
                .sorted(Comparator.comparing((Map<String, Object> m) -> stringify(m.get("_sortKey"))).reversed())
                .limit(6)
                .map(m -> {
                    Map<String, Object> out = new LinkedHashMap<>(m);
                    out.remove("_sortKey");
                    return out;
                })
                .collect(Collectors.toList());
    }

    private ActivityCandidate buildInboundActivity(Map<String, Object> row) {
        int maxIdx = -1;
        double maxVal = 0;
        for (int i = 0; i < PRODUCT_FIELDS.length; i++) {
            double val = toDouble(row.get(PRODUCT_FIELDS[i]));
            if (val > maxVal) {
                maxVal = val;
                maxIdx = i;
            }
        }
        if (maxIdx < 0 || maxVal <= 0) {
            return null;
        }
        String code = stringify(row.get("vehicleCode"));
        String text = (StringUtils.hasText(code) ? code + " " : "") + "入库 "
                + PRODUCT_NAMES[maxIdx] + " " + round1(maxVal) + "吨";
        return new ActivityCandidate(activitySortKey(row, "inboundDate"), formatActivityTime(row, "inboundDate"),
                "入库", text, "#00b894");
    }

    private ActivityCandidate buildSalesActivity(Map<String, Object> row) {
        String product = stringify(row.get("productName"));
        double weight = toDouble(row.get("netWeight"));
        double amount = toDouble(row.get("totalPrice"));
        if (!StringUtils.hasText(product) || weight <= 0) {
            return null;
        }
        String receiver = stringify(row.get("receiver"));
        String text = (StringUtils.hasText(receiver) ? receiver + " " : "")
                + "销售" + product + " " + round1(weight) + "吨";
        if (amount > 0) {
            text += " ¥" + String.format("%,.0f", amount);
        }
        return new ActivityCandidate(activitySortKey(row, "deliveryDate"), formatActivityTime(row, "deliveryDate"),
                "销售", text, "#00d9ff");
    }

    private ActivityCandidate buildDisassemblyActivity(Map<String, Object> row, String type) {
        String code = stringify(row.get("entryCode"));
        if (!StringUtils.hasText(code)) {
            return null;
        }
        String text = "车辆 " + code + " 完成" + type;
        return new ActivityCandidate(activitySortKey(row, "disassemblyDate"), formatActivityTime(row, "disassemblyDate"),
                type, text, "#6c5ce7");
    }

    private ActivityCandidate buildReceiptActivity(Map<String, Object> row) {
        String plate = stringify(row.get("plateNo"));
        String submitter = stringify(row.get("submitter"));
        if (!StringUtils.hasText(plate) && !StringUtils.hasText(submitter)) {
            return null;
        }
        String text = (StringUtils.hasText(submitter) ? submitter + " " : "") + "收货 "
                + (StringUtils.hasText(plate) ? plate : "车辆");
        return new ActivityCandidate(activitySortKey(row, "datetime"), formatActivityTime(row, "datetime"),
                "收货", text, "#fd79a8");
    }

    private String activitySortKey(Map<String, Object> row, String... dateFields) {
        for (String field : dateFields) {
            Object val = row.get(field);
            if (val != null && StringUtils.hasText(String.valueOf(val))) {
                return String.valueOf(val);
            }
        }
        Object submitTime = row.get("submitTime");
        return submitTime == null ? "" : String.valueOf(submitTime);
    }

    private String formatActivityTime(Map<String, Object> row, String... dateFields) {
        for (String field : dateFields) {
            Object val = row.get(field);
            if (val == null) {
                continue;
            }
            LocalDateTime dt = parseDateTime(String.valueOf(val));
            if (dt != null) {
                return TIME_FMT.format(dt);
            }
        }
        LocalDateTime dt = parseDateTime(stringify(row.get("submitTime")));
        return dt == null ? "--:--" : TIME_FMT.format(dt);
    }

    private LocalDateTime parseDateTime(String text) {
        if (!StringUtils.hasText(text)) {
            return null;
        }
        LocalDate date = parseDate(text);
        if (date == null) {
            return null;
        }
        try {
            if (text.contains("T") && text.length() >= 19) {
                return LocalDateTime.parse(text.substring(0, 19));
            }
        } catch (Exception ignored) {
            // ignore
        }
        return date.atTime(LocalTime.MIN);
    }

    private double sumProductFields(Map<String, Object> row) {
        double sum = 0;
        for (String field : PRODUCT_FIELDS) {
            sum += toDouble(row.get(field));
        }
        return sum;
    }

    private double toDouble(Object val) {
        if (val instanceof Number) {
            return ((Number) val).doubleValue();
        }
        if (val == null) {
            return 0;
        }
        try {
            return Double.parseDouble(String.valueOf(val).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private boolean inDateRange(Map<String, Object> row, LocalDate start, LocalDate end, String... dateFields) {
        if (start == null || end == null) {
            return true;
        }
        LocalDate date = dateFields.length == 0 ? parseRowDate(row) : parseRowDate(row, dateFields);
        return date != null && !date.isBefore(start) && date.isBefore(end);
    }

    private LocalDate parseRowDate(Map<String, Object> row, String... preferredFields) {
        if (preferredFields != null) {
            for (String key : preferredFields) {
                Object val = row.get(key);
                if (val != null) {
                    LocalDate parsed = parseDate(String.valueOf(val));
                    if (parsed != null) {
                        return parsed;
                    }
                }
            }
        }
        return parseRowDate(row);
    }

    private static final class ActivityCandidate {
        private final String sortKey;
        private final String time;
        private final String type;
        private final String text;
        private final String color;

        private ActivityCandidate(String sortKey, String time, String type, String text, String color) {
            this.sortKey = sortKey;
            this.time = time;
            this.type = type;
            this.text = text;
            this.color = color;
        }

        private Map<String, Object> toMap() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("_sortKey", sortKey);
            map.put("time", time);
            map.put("type", type);
            map.put("text", text);
            map.put("color", color);
            return map;
        }
    }

    /**
     * 议价 / 销户统计：来自简道云镜像中收货、过磅查验、报废车入库的「销户/议价」字段。
     * 汇总口径以过磅查验为准（与业务页展示一致），并附各环节拆分。
     */
    private Map<String, Object> buildNegotiationStats(LocalDate start, LocalDate end) {
        long[] receipt = countNegotiationSplit("receipt", start, end);
        long[] inspection = countNegotiationSplit("weighing-inspection", start, end);
        long[] inbound = countNegotiationSplit("scrapped-vehicle", start, end);

        long negotiated = inspection[0];
        long cancelled = inspection[1];
        long total = negotiated + cancelled;
        double ratio = total > 0 ? (negotiated * 100.0 / total) : 0;

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("negotiated", negotiated);
        stats.put("cancelled", cancelled);
        stats.put("total", total);
        stats.put("negotiatedRatio", Math.round(ratio * 10.0) / 10.0);
        stats.put("receiptNegotiated", receipt[0]);
        stats.put("receiptCancelled", receipt[1]);
        stats.put("inspectionNegotiated", inspection[0]);
        stats.put("inspectionCancelled", inspection[1]);
        stats.put("inboundNegotiated", inbound[0]);
        stats.put("inboundCancelled", inbound[1]);
        stats.put("source", "jdy");
        return stats;
    }

    /** @return [议价数, 销户数] */
    private long[] countNegotiationSplit(String bizKey, LocalDate start, LocalDate end) {
        long negotiated = 0;
        long cancelled = 0;
        String[] dateFields = BIZ_DATE_FIELDS.getOrDefault(bizKey, new String[]{"submitTime"});
        for (Map<String, Object> row : loadAllRows(bizKey)) {
            if (!inDateRange(row, start, end, dateFields)) {
                continue;
            }
            if (isNegotiatedRow(row)) {
                negotiated++;
            } else {
                cancelled++;
            }
        }
        return new long[]{negotiated, cancelled};
    }

    private boolean isNegotiatedRow(Map<String, Object> row) {
        Object negotiatedFlag = row.get("isNegotiated");
        if (negotiatedFlag instanceof Boolean) {
            return (Boolean) negotiatedFlag;
        }
        if (negotiatedFlag != null) {
            String flag = String.valueOf(negotiatedFlag).trim();
            if ("true".equalsIgnoreCase(flag) || "是".equals(flag) || "1".equals(flag) || "议价".equals(flag) || "议".equals(flag)) {
                return true;
            }
            if ("false".equalsIgnoreCase(flag) || "否".equals(flag) || "0".equals(flag) || "销户".equals(flag) || "销".equals(flag)) {
                return false;
            }
        }
        String negotiation = stringify(row.get("negotiation"));
        if (!StringUtils.hasText(negotiation)) {
            return false;
        }
        String v = negotiation.trim();
        return "议价".equals(v) || "议".equals(v) || v.contains("议价");
    }

    /** 拆解人员姓名：联系人控件取 .name */
    private static final String STAFF_NAME_EXPR = "TRIM(BOTH FROM COALESCE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$._widget_1714289134310.name')),'null'),"
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.disassembler.name')),'null'),"
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.disassembler')),'null')"
            + "))";

    /**
     * 拆解业务日：ISO(UTC) +8 小时落到东八区日期，避免 16:00Z 被算成前一天；再回退 submit_date。
     */
    private static final String STAFF_DATE_EXPR = "DATE_FORMAT(COALESCE("
            + "DATE_ADD(STR_TO_DATE(LEFT(REPLACE(REPLACE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$._widget_1714288940790')),'null'),"
            + "'T',' '), 'Z', ''), 19), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),"
            + "DATE_ADD(STR_TO_DATE(LEFT(REPLACE(REPLACE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.disassemblyDate')),'null'),"
            + "'T',' '), 'Z', ''), 19), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),"
            + "STR_TO_DATE(submit_date, '%Y-%m-%d')"
            + "), '%Y-%m-%d')";

    /** 过磅查验业务员：combo 文本，兼容对象 .name */
    private static final String SALESPERSON_NAME_EXPR = "TRIM(BOTH FROM COALESCE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.salesperson.name')),'null'),"
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.salesperson')),'null')"
            + "))";

    /**
     * 过磅查验业务日：优先 weighDate / eighing_date（简道云原字段名），再回退 submit_date。
     */
    private static final String SALESPERSON_DATE_EXPR = "DATE_FORMAT(COALESCE("
            + "DATE_ADD(STR_TO_DATE(LEFT(REPLACE(REPLACE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.weighDate')),'null'),"
            + "'T',' '), 'Z', ''), 19), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),"
            + "DATE_ADD(STR_TO_DATE(LEFT(REPLACE(REPLACE("
            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw_data,'$.eighing_date')),'null'),"
            + "'T',' '), 'Z', ''), 19), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),"
            + "STR_TO_DATE(submit_date, '%Y-%m-%d')"
            + "), '%Y-%m-%d')";

    /**
     * 人员排行：对齐简道云「各业务人员统计」拆解口径。
     * 只读本地拆解镜像，不请求简道云。
     */
    private List<Map<String, Object>> buildStaffRanking(LocalDate start, LocalDate end) {
        String entryId = JdyBusinessForms.entryIdOf("disassembly");
        if (!StringUtils.hasText(entryId)) {
            return new ArrayList<>();
        }

        Map<String, Long> merged = new HashMap<>();
        if (includeReceiptInScope()) {
            accumulateStaffCounts(merged, "jdy_form_data", entryId, STAFF_NAME_EXPR, STAFF_DATE_EXPR, start, end);
        }
        if (includePricingInScope()) {
            accumulateStaffCounts(merged, "jdy_pricing_form_data", entryId, STAFF_NAME_EXPR, STAFF_DATE_EXPR, start, end);
        }

        return toRankingItems(merged);
    }

    /**
     * 业务员收车排行：按过磅查验「业务员」字段统计收车台数。
     * 只读本地过磅查验镜像，不请求简道云。
     */
    private List<Map<String, Object>> buildSalespersonReceiptRanking(LocalDate start, LocalDate end) {
        String entryId = JdyBusinessForms.entryIdOf("weighing-inspection");
        if (!StringUtils.hasText(entryId)) {
            return new ArrayList<>();
        }

        Map<String, Long> merged = new HashMap<>();
        if (includeReceiptInScope()) {
            accumulateStaffCounts(merged, "jdy_form_data", entryId,
                    SALESPERSON_NAME_EXPR, SALESPERSON_DATE_EXPR, start, end);
        }
        if (includePricingInScope()) {
            accumulateStaffCounts(merged, "jdy_pricing_form_data", entryId,
                    SALESPERSON_NAME_EXPR, SALESPERSON_DATE_EXPR, start, end);
        }

        return toRankingItems(merged);
    }

    private List<Map<String, Object>> toRankingItems(Map<String, Long> merged) {
        return merged.entrySet().stream()
                .filter(e -> StringUtils.hasText(e.getKey()) && !e.getKey().startsWith("{"))
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .limit(10)
                .map(e -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", e.getKey());
                    item.put("monthly", e.getValue());
                    item.put("amount", 0);
                    return item;
                })
                .collect(Collectors.toList());
    }

    /** 本地拆解镜像中最近有「拆解人员」的自然月（东八区业务日）。 */
    private YearMonth findLatestDisassemblyMonth(LocalDate beforeOrOn) {
        return findLatestRankingMonth("disassembly", STAFF_NAME_EXPR, STAFF_DATE_EXPR, beforeOrOn);
    }

    /** 本地过磅查验镜像中最近有「业务员」的自然月（东八区业务日）。 */
    private YearMonth findLatestSalespersonReceiptMonth(LocalDate beforeOrOn) {
        return findLatestRankingMonth("weighing-inspection",
                SALESPERSON_NAME_EXPR, SALESPERSON_DATE_EXPR, beforeOrOn);
    }

    private YearMonth findLatestRankingMonth(String bizKey, String nameExpr, String dateExpr,
                                             LocalDate beforeOrOn) {
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        if (!StringUtils.hasText(entryId) || beforeOrOn == null) {
            return null;
        }
        String sql = "SELECT MAX(" + dateExpr + ") AS d FROM "
                + (isPricingPrimary() ? "jdy_pricing_form_data" : "jdy_form_data")
                + " WHERE app_id = ? AND entry_id = ? "
                + "AND " + nameExpr + " IS NOT NULL AND " + nameExpr + " NOT IN ('','null') "
                + "AND " + dateExpr + " IS NOT NULL AND " + dateExpr + " <= ?";
        try {
            String d = jdbcTemplate.query(sql, rs -> rs.next() ? rs.getString("d") : null,
                    isPricingPrimary() ? JdyBusinessForms.PRICING_APP_ID : JdyBusinessForms.APP_ID,
                    entryId, DATE_FMT.format(beforeOrOn));
            if (!StringUtils.hasText(d) || d.length() < 7) {
                return null;
            }
            return YearMonth.parse(d.substring(0, 7));
        } catch (Exception e) {
            return null;
        }
    }

    private void accumulateStaffCounts(Map<String, Long> merged, String table, String entryId,
                                       String nameExpr, String dateExpr,
                                       LocalDate start, LocalDate end) {
        StringBuilder sql = new StringBuilder();
        sql.append("SELECT ").append(nameExpr).append(" AS name, COUNT(*) AS cnt FROM ").append(table)
                .append(" WHERE entry_id = ? AND ").append(nameExpr).append(" IS NOT NULL")
                .append(" AND ").append(nameExpr).append(" NOT IN ('','null')");
        List<Object> args = new ArrayList<>();
        args.add(entryId);
        if (start != null) {
            sql.append(" AND ").append(dateExpr).append(" >= ?");
            args.add(DATE_FMT.format(start));
        }
        if (end != null) {
            sql.append(" AND ").append(dateExpr).append(" < ?");
            args.add(DATE_FMT.format(end));
        }
        sql.append(" GROUP BY ").append(nameExpr);
        try {
            for (Map<String, Object> row : jdbcTemplate.queryForList(sql.toString(), args.toArray())) {
                String name = stringify(row.get("name"));
                if (!StringUtils.hasText(name) || name.startsWith("{")) {
                    continue;
                }
                long cnt = ((Number) row.getOrDefault("cnt", 0)).longValue();
                merged.put(name, merged.getOrDefault(name, 0L) + cnt);
            }
        } catch (Exception e) {
            // 表不存在或 JSON 路径异常时跳过，避免拖垮大屏
        }
    }

    private double findAmount(Map<String, Double> amounts, String name) {
        if (amounts.containsKey(name)) {
            return amounts.get(name);
        }
        for (Map.Entry<String, Double> entry : amounts.entrySet()) {
            if (entry.getKey().contains(name) || name.contains(entry.getKey())) {
                return entry.getValue();
            }
        }
        return 0;
    }

    private List<Map<String, Object>> loadAllRows(String bizKey) {
        return loadAllRowsMerged(bizKey);
    }

    /** 按 scope 合并：all=双表；receipt/pricing=单表。 */
    private List<Map<String, Object>> loadAllRowsMerged(String bizKey) {
        Map<String, List<Map<String, Object>>> cache = requestRowCache.get();
        String scope = currentDashboardScope();
        String cacheKey = bizKey + ":" + scope;
        if (cache != null && cache.containsKey(cacheKey)) {
            return cache.get(cacheKey);
        }
        List<Map<String, Object>> all = new ArrayList<>();
        if (includeReceiptInScope()) {
            all.addAll(loadAllRows(bizKey, false));
        }
        if (includePricingInScope()) {
            all.addAll(loadAllRows(bizKey, true));
        }
        if (cache != null) {
            cache.put(cacheKey, all);
        }
        return all;
    }

    private List<Map<String, Object>> loadAllRows(String bizKey, boolean pricing) {
        Map<String, List<Map<String, Object>>> cache = requestRowCache.get();
        String cacheKey = bizKey + ":" + (pricing ? "pricing" : "receipt");
        if (cache != null && cache.containsKey(cacheKey)) {
            return cache.get(cacheKey);
        }
        List<Map<String, Object>> all = new ArrayList<>();
        int pageNo = 1;
        int pageSize = 5000;
        while (true) {
            PageResult<List<Map<String, Object>>> page = pricing
                    ? jdyBusinessDataService.listPricingBusinessData(bizKey, pageNo, pageSize, null)
                    : jdyBusinessDataService.listBusinessData(bizKey, pageNo, pageSize, null);
            if (page.getRecords() == null || page.getRecords().isEmpty()) {
                break;
            }
            all.addAll(page.getRecords());
            if (all.size() >= page.getTotal()) {
                break;
            }
            pageNo++;
        }
        if (cache != null) {
            cache.put(cacheKey, all);
        }
        return all;
    }

    private boolean inDateRange(Map<String, Object> row, LocalDate start, LocalDate end) {
        if (start == null || end == null) {
            return true;
        }
        LocalDate date = parseRowDate(row);
        return date != null && !date.isBefore(start) && date.isBefore(end);
    }

    private LocalDate parseRowDate(Map<String, Object> row) {
        for (String key : new String[]{"weighDate", "disassemblyDate", "datetime", "returnDate", "submitTime"}) {
            Object val = row.get(key);
            if (val == null) {
                continue;
            }
            LocalDate parsed = parseDate(String.valueOf(val));
            if (parsed != null) {
                return parsed;
            }
        }
        return null;
    }

    private LocalDate parseDate(String text) {
        if (!StringUtils.hasText(text)) {
            return null;
        }
        String s = text.trim();
        try {
            if (s.length() >= 10) {
                return LocalDate.parse(s.substring(0, 10), DATE_FMT);
            }
        } catch (Exception ignored) {
            // ignore
        }
        return null;
    }

    private Map<String, Object> kpi(String title, Number value, String unit, String sub, String color) {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("title", title);
        card.put("value", value);
        card.put("unit", unit);
        card.put("sub", sub);
        card.put("color", color);
        return card;
    }

    private double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private long roundWan(double yuan) {
        return Math.round(yuan / 10000.0);
    }

    private String stringify(Object value) {
        return value == null ? null : String.valueOf(value).trim();
    }

    private boolean isPricingPrimary() {
        if (!StringUtils.hasText(primarySource)) {
            return false;
        }
        String s = primarySource.trim();
        return "pricing".equalsIgnoreCase(s) || "议价".equals(s);
    }

    /** 按 scope / primary-source 过滤大屏来源卡片。 */
    private List<JdyBusinessForms.AppSource> resolveDashboardSources() {
        String scope = currentDashboardScope();
        List<JdyBusinessForms.AppSource> filtered = new ArrayList<>();
        for (JdyBusinessForms.AppSource source : JdyBusinessForms.dashboardSources()) {
            boolean pricing = "pricing".equals(source.getCode())
                    || JdyBusinessForms.SOURCE_PRICING.equals(source.getLabel());
            if (pricing && !includePricingInScope()) {
                continue;
            }
            if (!pricing && !includeReceiptInScope()) {
                continue;
            }
            filtered.add(source);
        }
        if (!filtered.isEmpty()) {
            return filtered;
        }
        // 兜底：避免空来源导致前端异常
        if ("pricing".equals(scope) || isPricingPrimary()) {
            for (JdyBusinessForms.AppSource source : JdyBusinessForms.dashboardSources()) {
                if ("pricing".equals(source.getCode()) || JdyBusinessForms.SOURCE_PRICING.equals(source.getLabel())) {
                    filtered.add(source);
                }
            }
        }
        return filtered.isEmpty() ? JdyBusinessForms.dashboardSources() : filtered;
    }

    private static final class DateRange {
        private final LocalDate start;
        private final LocalDate endExclusive;
        private final int year;
        private final String label;

        private DateRange(LocalDate start, LocalDate endExclusive, int year, String label) {
            this.start = start;
            this.endExclusive = endExclusive;
            this.year = year;
            this.label = label;
        }
    }
}
