package com.zuantan.dismantling.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.KingdeeAccountConfig;
import com.zuantan.dismantling.entity.RetailTransferVoucher;
import com.zuantan.dismantling.mapper.RetailTransferVoucherMapper;
import com.zuantan.dismantling.vo.RetailTransferExistResultVO;
import com.zuantan.dismantling.vo.VoucherDetailVO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher; 
import java.util.regex.Pattern;

/**
 * 散户对照金蝶「转」字凭证反写。写入格式与历史凭证一致：
 * 摘要采购日 = 过磅日；凭证日期多为月末结账日。 
 * 借 1403.03.01「M月D日采购报废车N辆，T吨，金额元」；
 * 贷 2202.01 按供应商各一行「M月D日采购{供应商}{n}辆车，{吨}吨，{金额}元」。
 * <p>
 * 对照规则（历史多为手工录入）：不卡摘要日/过磅日，也不卡供应商名，
 * 只认金额（精确或≤5%）+ 采购贷方；辆数/日期仅作排序加分，不作硬条件。
 * 新写入见 {@link RetailTransferKingdeeVoucherService}：按过磅日一张、摘要写过磅日、凭证日落月末。
 */
@Service
public class RetailTransferKingdeeExistService {

    private static final Logger log = LoggerFactory.getLogger(RetailTransferKingdeeExistService.class);
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    /** remark 中的 sheet 标记，如 [10.20]、[议价] */
    private static final Pattern SHEET_TAG = Pattern.compile("\\[([^\\]]+)]");
    /** 摘要采购日：10月20日 */
    private static final Pattern EXPLAIN_DAY_CN = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
    /** 摘要采购日简写：10.20采购 / 10-20采购（避免误匹配 1.05吨） */
    private static final Pattern EXPLAIN_DAY_DOT = Pattern.compile("(\\d{1,2})[./\\-](\\d{1,2})\\s*日?\\s*采购");
    private static final Pattern VEHICLE_COUNT = Pattern.compile("(\\d+)\\s*辆");
    private static final Pattern DATE_SHEET = Pattern.compile("^\\d{1,2}\\.\\d{1,2}$");

    private final RetailTransferVoucherMapper mapper;
    private final RetailTransferVoucherService voucherService;
    private final KingdeeAccountConfigService accountConfigService;
    private final KingdeeLoginService loginService;
    private final KingdeeVoucherQueryService voucherQueryService;

    public RetailTransferKingdeeExistService(RetailTransferVoucherMapper mapper,
                                             RetailTransferVoucherService voucherService,
                                             KingdeeAccountConfigService accountConfigService,
                                             KingdeeLoginService loginService,
                                             KingdeeVoucherQueryService voucherQueryService) {
        this.mapper = mapper;
        this.voucherService = voucherService;
        this.accountConfigService = accountConfigService;
        this.loginService = loginService;
        this.voucherQueryService = voucherQueryService;
    }

    @Transactional
    public RetailTransferExistResultVO checkExists(List<Long> ids, Long accountId, Boolean retailOnly) {
        List<RetailTransferVoucher> details = voucherService.listByIds(ids);
        if (retailOnly == null || retailOnly) {
            List<RetailTransferVoucher> filtered = new ArrayList<>();
            for (RetailTransferVoucher d : details) {
                if (d.getRetailFlag() != null && d.getRetailFlag() == 1) {
                    filtered.add(d);
                }
            }
            details = filtered;
        }
        if (details.isEmpty()) {
            throw new RuntimeException("没有可检查的散户流水（请先导入散户业务结账台账）");
        }
        details.sort(Comparator
                .comparing(RetailTransferVoucher::getTradeTime, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(RetailTransferVoucher::getId, Comparator.nullsLast(Comparator.naturalOrder())));

        KingdeeAccountConfig account = resolveAccount(accountId);
        String orgCompanyCode = StringUtils.hasText(account.getOrgCompanyCode())
                ? account.getOrgCompanyCode().trim() : "106";
        Set<String> periods = collectPeriods(details);
        String sessionId;
        try {
            sessionId = loginService.login(
                    account.getKingdeeUrl(), account.getDbId(), account.getUsername(), account.getPassword());
        } catch (IOException e) {
            throw new RuntimeException("登录金蝶失败：" + e.getMessage(), e);
        }

        List<VoucherDetailVO> allEntries = queryEntries(account, sessionId, orgCompanyCode, periods);
        List<IndexedEntry> pool = buildTransferPool(allEntries);
        List<IndexedEntry> catalog = new ArrayList<>(pool);
        log.info("散户转字反写：期间={} 金蝶分录={} 可匹配转字贷方={}", periods, allEntries.size(), pool.size());
        if (allEntries.isEmpty()) {
            throw new RuntimeException("期间 " + periods + " 未查到金蝶凭证分录，请核对账套组织 " + orgCompanyCode);
        }

        Map<Long, HitResult> hits = new LinkedHashMap<>();
        Set<Long> matchedIds = new HashSet<>();
        // 金蝶按「过磅日+供应商」写贷方：同过磅日跨 sheet（含议价）一并合计
        List<RetailTransferVoucher> universe = expandWeighDaySiblings(details);

        // 分组仅用于台账内部合计（日期 sheet 优先、议价并入）；与金蝶对照不卡摘要日
        Map<String, List<RetailTransferVoucher>> groups = new LinkedHashMap<>();
        for (RetailTransferVoucher detail : universe) {
            if (!StringUtils.hasText(detail.getCounterpartyName()) || detail.getAmount() == null) {
                continue;
            }
            groups.computeIfAbsent(weighDayGroupKey(detail), k -> new ArrayList<>()).add(detail);
        }
        applyGroupHits(groups, pool, hits, matchedIds, details, false);

        // 1b) 仍未命中时再按结账 sheet+供应商试一次
        Map<String, List<RetailTransferVoucher>> sheetGroups = new LinkedHashMap<>();
        for (RetailTransferVoucher detail : universe) {
            if (matchedIds.contains(detail.getId())) {
                continue;
            }
            if (!StringUtils.hasText(detail.getCounterpartyName()) || detail.getAmount() == null) {
                continue;
            }
            String batch = extractSheetBatch(detail);
            if (!StringUtils.hasText(batch)) {
                continue;
            }
            sheetGroups.computeIfAbsent(sheetGroupKey(detail), k -> new ArrayList<>()).add(detail);
        }
        applyGroupHits(sheetGroups, pool, hits, matchedIds, details, true);

        // 2) 单笔：只认金额（不卡人名/日期）；单行金额等于金蝶「N辆」合计时也可命中
        for (RetailTransferVoucher detail : details) {
            if (matchedIds.contains(detail.getId())) {
                continue;
            }
            BigDecimal amount = scale(detail.getAmount());
            if (amount == null) {
                continue;
            }
            IndexedEntry hit = findSingleHit(pool, detail, amount, null);
            if (hit != null) {
                hits.put(detail.getId(), new HitResult(hit, "单笔(金额)"));
                matchedIds.add(detail.getId());
                pool.remove(hit);
            }
        }

        // 3) 宽松：金额+辆数（不卡人名/日期）
        applyLooseGroupHits(groups, pool, hits, matchedIds, details);
        applyLooseGroupHits(sheetGroups, pool, hits, matchedIds, details);
        for (RetailTransferVoucher detail : details) {
            if (matchedIds.contains(detail.getId())) {
                continue;
            }
            BigDecimal amount = scale(detail.getAmount());
            if (amount == null) {
                continue;
            }
            IndexedEntry hit = findLooseSingleHit(pool, detail, amount, null);
            if (hit != null) {
                hits.put(detail.getId(), new HitResult(hit, "金额"));
                matchedIds.add(detail.getId());
                pool.remove(hit);
            }
        }

        // 4) 金额对齐的采购贷方整组挂上（不卡人名/日）
        applyUniqueSupplierDayHits(groups, pool, hits, matchedIds, details);

        // 5) 金额唯一即可挂（不卡日）
        applySameDayAmountHits(groups, pool, hits, matchedIds, details);

        // 6) 按金额唯一兜底（不卡日）
        applyOrphanDayAmountHits(details, pool, hits, matchedIds);

        // 7) 同过磅日已有命中时，把残留议价/加价行并入同一转字
        applySiblingExistHits(groups, hits, matchedIds, details);

        // 8) 金额对齐（精确或≤5%）则并入，不卡人名/日，可复用已占用贷方
        applySameNameAmountForceHits(groups, catalog, hits, matchedIds, details);

        // 9) 近似：辆数±1 + 金额差≤5%，一对一占用剩余贷方（不卡人名/日）
        applyFuzzyAmountHits(groups, pool, hits, matchedIds, details);

        logMissDiagnostics(groups, matchedIds, catalog);

        RetailTransferExistResultVO result = new RetailTransferExistResultVO();
        result.setTotal(details.size());
        result.setPeriodsQueried(new ArrayList<>(periods));
        result.setKingdeeEntryCount(allEntries.size());
        result.setKingdeeTransferPoolCount(catalog.size());
        result.setKingdeePurchaseDays(collectPurchaseDays(catalog));
        result.setKingdeePoolUnusedCount(pool.size());

        Map<String, Integer> missByDay = new LinkedHashMap<>();
        Map<String, Integer> missBySheet = new LinkedHashMap<>();
        List<RetailTransferExistResultVO.Item> items = new ArrayList<>();
        for (RetailTransferVoucher detail : details) {
            RetailTransferExistResultVO.Item item = new RetailTransferExistResultVO.Item();
            item.setId(detail.getId());
            item.setTradeTime(detail.getTradeTime() != null ? detail.getTradeTime().format(DT) : null);
            item.setCounterpartyName(detail.getCounterpartyName());
            BigDecimal amount = scale(detail.getAmount());
            boolean outflow = RetailTransferVoucher.DIRECTION_OUT.equals(detail.getDirection());
            item.setAmountSide(outflow ? "付款(应付贷方)" : "收款(应收借方)");
            item.setAmount(amount != null ? amount.toPlainString() : null);

            if (amount == null || detail.getTradeTime() == null) {
                item.setKingdeeExistStatus(0);
                item.setMessage("缺少交易日期或金额，无法检查");
                result.setUncheckedCount(result.getUncheckedCount() + 1);
                items.add(item);
                continue;
            }

            HitResult hit = hits.get(detail.getId());
            if (hit != null) {
                VoucherDetailVO entry = hit.entry.entry;
                String word = defaultText(entry.getFbillTypeID(), "转");
                String no = defaultText(entry.getFvoucherNo(), "");
                String hitDate = defaultText(normalizeDateDigits(entry.getFdate()), "");
                item.setKingdeeExistStatus(1);
                item.setKingdeeExistVoucherWord(word);
                item.setKingdeeExistVoucherNo(no);
                String learned = StringUtils.hasText(hit.entry.explanation)
                        ? hit.entry.explanation.trim()
                        : hit.entry.role;
                item.setMessage("金蝶已按原格式入账 " + word + no + "：" + learned
                        + "（" + hit.mode + "，凭证日" + hitDate + "）");
                markExist(detail, word, no);
                result.setExistsCount(result.getExistsCount() + 1);
            } else {
                List<RetailTransferVoucher> group = groups.get(weighDayGroupKey(detail));
                if (group == null || group.isEmpty()) {
                    group = sheetGroups.get(sheetGroupKey(detail));
                }
                String near = findNearMiss(catalog, detail, group);
                item.setKingdeeExistStatus(2);
                item.setMessage(near);
                clearExist(detail);
                result.setNotExistsCount(result.getNotExistsCount() + 1);
                String dayLabel = formatZhDay(primaryDate(detail));
                String key = StringUtils.hasText(dayLabel) ? dayLabel : "无日期";
                missByDay.merge(key, 1, Integer::sum);
                missBySheet.merge(sheetTypeLabel(detail), 1, Integer::sum);
            }
            items.add(item);
        }
        // 未找到优先展示，便于核对
        items.sort((a, b) -> {
            int sa = a.getKingdeeExistStatus() == null ? 0 : a.getKingdeeExistStatus();
            int sb = b.getKingdeeExistStatus() == null ? 0 : b.getKingdeeExistStatus();
            if (sa == 2 && sb != 2) {
                return -1;
            }
            if (sb == 2 && sa != 2) {
                return 1;
            }
            String ta = a.getTradeTime() != null ? a.getTradeTime() : "";
            String tb = b.getTradeTime() != null ? b.getTradeTime() : "";
            return ta.compareTo(tb);
        });
        result.setItems(items);
        result.setNotFoundByDay(formatMissByDay(missByDay));
        result.setNotFoundBySheet(formatMissByDay(missBySheet));
        return result;
    }

    /** 台账来源：议价 / 日期sheet(10.1) / 其他 */
    private String sheetTypeLabel(RetailTransferVoucher detail) {
        String batch = extractSheetBatch(detail);
        if (!StringUtils.hasText(batch)) {
            return "无sheet";
        }
        if ("议价".equals(batch)) {
            return "议价";
        }
        if (DATE_SHEET.matcher(batch).matches()) {
            return "日期sheet";
        }
        return batch;
    }

    private void applyGroupHits(Map<String, List<RetailTransferVoucher>> groups,
                                List<IndexedEntry> pool,
                                Map<Long, HitResult> hits,
                                Set<Long> matchedIds,
                                List<RetailTransferVoucher> details,
                                boolean sheetMode) {
        List<Map.Entry<String, List<RetailTransferVoucher>>> groupList = new ArrayList<>(groups.entrySet());
        groupList.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groupList) {
            List<RetailTransferVoucher> group = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    group.add(d);
                }
            }
            if (group.size() < 2) {
                continue;
            }
            // 去掉「合计」列误导入的汇总行（金额=其余行总价之和），避免合计翻倍
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(group);
            String name = group.get(0).getCounterpartyName().trim();

            // 过磅日合并时：优先用「非议价」小计对金蝶（金蝶贷方通常不含议价加车/加价）
            IndexedEntry hit = null;
            String mode = null;
            List<RetailTransferVoucher> dateOnly = filterNonYijia(cleaned);
            if (!sheetMode && dateOnly.size() >= 1 && dateOnly.size() < cleaned.size()) {
                BigDecimal dateSum = sumAmounts(dateOnly);
                hit = findGroupHit(pool, dateOnly, dateSum, name);
                if (hit == null) {
                    hit = findSubtotalRowHit(pool, dateOnly, name);
                }
                if (hit != null) {
                    mode = "日期sheet合计" + dateSum.toPlainString()
                            + "（" + dateOnly.size() + "笔，议价并入）";
                }
            }
            if (hit == null) {
                BigDecimal sum = sumAmounts(cleaned);
                hit = findGroupHit(pool, cleaned, sum, name);
                mode = (sheetMode ? "sheet合计" : "过磅日合计") + sum.toPlainString()
                        + "（" + cleaned.size() + "笔）";
            }
            if (hit == null) {
                hit = findSubtotalRowHit(pool, group, name);
                mode = "已入日合计（台账合计列含SUM，单车并入同一转字）";
            }
            if (hit == null) {
                continue;
            }
            pool.remove(hit);
            // 汇总行/议价行也一并挂上，避免残留「未找到」
            for (RetailTransferVoucher d : group) {
                hits.put(d.getId(), new HitResult(hit, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, hit, mode);
                }
            }
        }
    }

    /**
     * 同供应商+同过磅日已有转字命中时，把仍未命中的议价/加价行挂到同一凭证。
     * 金蝶贷方金额通常只含日期 sheet，议价行金额对不上也会留在「未找到」。
     */
    private void applySiblingExistHits(Map<String, List<RetailTransferVoucher>> groups,
                                       Map<Long, HitResult> hits,
                                       Set<Long> matchedIds,
                                       List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty()) {
            return;
        }
        for (List<RetailTransferVoucher> group : groups.values()) {
            HitResult siblingHit = null;
            for (RetailTransferVoucher d : group) {
                if (matchedIds.contains(d.getId())) {
                    HitResult h = hits.get(d.getId());
                    if (h != null) {
                        siblingHit = h;
                        break;
                    }
                }
            }
            if (siblingHit == null) {
                continue;
            }
            String mode = "同日已入账并入（议价/加价）";
            for (RetailTransferVoucher d : group) {
                if (matchedIds.contains(d.getId())) {
                    continue;
                }
                hits.put(d.getId(), new HitResult(siblingHit.entry, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, siblingHit.entry, mode);
                }
            }
        }
    }

    /**
     * 金蝶已有采购贷方且金额对齐时，台账整组挂上（含议价）。不卡人名。
     * 历史手工录入不卡摘要日；金额精确或相对差≤5%（辆数已知时 ±1）即可。
     * 可复用已被其它组占用的贷方（查 catalog，不从 pool 移除）。
     */
    private void applySameNameAmountForceHits(Map<String, List<RetailTransferVoucher>> groups,
                                              List<IndexedEntry> catalog,
                                              Map<Long, HitResult> hits,
                                              Set<Long> matchedIds,
                                              List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty() || catalog == null) {
            return;
        }
        List<Map.Entry<String, List<RetailTransferVoucher>>> groupList = new ArrayList<>(groups.entrySet());
        groupList.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groupList) {
            List<RetailTransferVoucher> unmatched = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    unmatched.add(d);
                }
            }
            if (unmatched.isEmpty()) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(unmatched);
            if (cleaned.isEmpty()) {
                cleaned = unmatched;
            }
            List<RetailTransferVoucher> matchRows = filterNonYijia(cleaned);
            if (matchRows.isEmpty()) {
                matchRows = cleaned;
            }
            BigDecimal sum = sumAmounts(matchRows);
            int cars = matchRows.size();
            IndexedEntry best = null;
            int bestScore = Integer.MIN_VALUE;
            for (IndexedEntry e : catalog) {
                if (!isPurchaseCredit(e)) {
                    continue;
                }
                int score = scoreAmountFormat(sum, cars, e);
                if (score < 0) {
                    continue;
                }
                // 日期仅加分，不作为门槛
                String weighDay = primaryDate(unmatched.get(0));
                if (bizDayMatches(weighDay, e.bizDay)) {
                    score += 30;
                } else if (isAdjacentBizDay(weighDay, e.bizDay, 3)) {
                    score += 10;
                }
                if (score > bestScore) {
                    bestScore = score;
                    best = e;
                }
            }
            if (best == null) {
                continue;
            }
            String mode = "金额并入" + best.amount.toPlainString()
                    + "（台账合计" + sum.toPlainString() + "，不卡人名/日期）";
            for (RetailTransferVoucher d : unmatched) {
                hits.put(d.getId(), new HitResult(best, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, best, mode);
                }
            }
        }
    }

    /**
     * 金额/格式近似：辆数±1、金额相对差≤5%，一对一挂剩余贷方。不卡人名/日期。
     */
    private void applyFuzzyAmountHits(Map<String, List<RetailTransferVoucher>> groups,
                                      List<IndexedEntry> pool,
                                      Map<Long, HitResult> hits,
                                      Set<Long> matchedIds,
                                      List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty() || pool == null || pool.isEmpty()) {
            return;
        }
        class Cand {
            final List<RetailTransferVoucher> unmatched;
            final BigDecimal sum;
            final int cars;
            final String weighDay;
            Cand(List<RetailTransferVoucher> unmatched, BigDecimal sum, int cars, String weighDay) {
                this.unmatched = unmatched;
                this.sum = sum;
                this.cars = cars;
                this.weighDay = weighDay;
            }
        }
        List<Cand> cands = new ArrayList<>();
        for (List<RetailTransferVoucher> group : groups.values()) {
            List<RetailTransferVoucher> unmatched = new ArrayList<>();
            for (RetailTransferVoucher d : group) {
                if (!matchedIds.contains(d.getId())) {
                    unmatched.add(d);
                }
            }
            if (unmatched.isEmpty()) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(unmatched);
            if (cleaned.isEmpty()) {
                cleaned = unmatched;
            }
            List<RetailTransferVoucher> matchRows = filterNonYijia(cleaned);
            if (matchRows.isEmpty()) {
                matchRows = cleaned;
            }
            cands.add(new Cand(unmatched, sumAmounts(matchRows), matchRows.size(),
                    primaryDate(unmatched.get(0))));
        }
        cands.sort((a, b) -> Integer.compare(b.cars, a.cars));
        for (Cand cand : cands) {
            boolean stillOpen = false;
            for (RetailTransferVoucher d : cand.unmatched) {
                if (!matchedIds.contains(d.getId())) {
                    stillOpen = true;
                    break;
                }
            }
            if (!stillOpen) {
                continue;
            }
            IndexedEntry best = null;
            int bestScore = Integer.MIN_VALUE;
            for (IndexedEntry e : pool) {
                if (!isPurchaseCredit(e)) {
                    continue;
                }
                int score = scoreAmountFormat(cand.sum, cand.cars, e);
                if (score < 0) {
                    continue;
                }
                if (bizDayMatches(cand.weighDay, e.bizDay)) {
                    score += 30;
                } else if (isAdjacentBizDay(cand.weighDay, e.bizDay, 3)) {
                    score += 10;
                }
                if (score > bestScore) {
                    bestScore = score;
                    best = e;
                }
            }
            if (best == null) {
                continue;
            }
            String mode = "金额近似" + best.amount.toPlainString()
                    + "（台账" + cand.cars + "笔合计" + cand.sum.toPlainString()
                    + "，不卡人名/日期）";
            pool.remove(best);
            for (RetailTransferVoucher d : cand.unmatched) {
                if (matchedIds.contains(d.getId())) {
                    continue;
                }
                hits.put(d.getId(), new HitResult(best, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, best, mode);
                }
            }
        }
    }

    /** 采购贷方摘要格式：含「采购」 */
    private boolean isPurchaseCredit(IndexedEntry e) {
        return e != null && e.explanation != null && e.explanation.contains("采购");
    }

    /**
     * 金额+格式评分：精确金额最高；否则相对差≤5% 且辆数±1（或摘要无辆数）。
     * 不满足返回 -1。
     */
    private int scoreAmountFormat(BigDecimal ledgerSum, int ledgerCars, IndexedEntry e) {
        if (e == null || ledgerSum == null || e.amount == null) {
            return -1;
        }
        if (e.amount.compareTo(ledgerSum) == 0) {
            int score = 200;
            if (e.vehicleCount > 0 && e.vehicleCount == ledgerCars) {
                score += 20;
            }
            return score;
        }
        int veh = e.vehicleCount;
        if (veh > 0 && Math.abs(veh - ledgerCars) > 1) {
            return -1;
        }
        BigDecimal base = ledgerSum.max(e.amount);
        if (base.compareTo(BigDecimal.ZERO) <= 0) {
            return -1;
        }
        BigDecimal rel = ledgerSum.subtract(e.amount).abs().divide(base, 4, RoundingMode.HALF_UP);
        if (rel.compareTo(new BigDecimal("0.05")) > 0) {
            return -1;
        }
        int score = 100 - rel.movePointRight(2).intValue();
        if (veh == ledgerCars) {
            score += 20;
        }
        return score;
    }

    private boolean isYijiaSheet(RetailTransferVoucher detail) {
        return "议价".equals(extractSheetBatch(detail));
    }

    private List<RetailTransferVoucher> filterNonYijia(List<RetailTransferVoucher> group) {
        List<RetailTransferVoucher> out = new ArrayList<>();
        for (RetailTransferVoucher d : group) {
            if (!isYijiaSheet(d)) {
                out.add(d);
            }
        }
        return out;
    }

    private BigDecimal sumAmounts(List<RetailTransferVoucher> rows) {
        BigDecimal sum = BigDecimal.ZERO;
        for (RetailTransferVoucher d : rows) {
            sum = sum.add(scale(d.getAmount()));
        }
        return scale(sum);
    }

    /**
     * 采购贷方：优先金额对齐；多条时取金额最接近且格式合格者。不卡人名/日期。
     */
    private void applyUniqueSupplierDayHits(Map<String, List<RetailTransferVoucher>> groups,
                                            List<IndexedEntry> pool,
                                            Map<Long, HitResult> hits,
                                            Set<Long> matchedIds,
                                            List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty()) {
            return;
        }
        List<Map.Entry<String, List<RetailTransferVoucher>>> groupList = new ArrayList<>(groups.entrySet());
        groupList.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groupList) {
            List<RetailTransferVoucher> group = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    group.add(d);
                }
            }
            if (group.isEmpty()) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(group);
            if (cleaned.isEmpty()) {
                cleaned = group;
            }
            String weighDay = primaryDate(group.get(0));
            List<RetailTransferVoucher> matchRows = filterNonYijia(cleaned);
            if (matchRows.isEmpty()) {
                matchRows = cleaned;
            }
            BigDecimal sum = sumAmounts(matchRows);

            IndexedEntry hit = pickBestNamedAmountHit(pool, null, weighDay, matchRows, group, sum);
            if (hit == null) {
                continue;
            }
            String mode = "金额" + hit.amount.toPlainString()
                    + "（台账" + matchRows.size() + "笔合计" + sum.toPlainString()
                    + (matchRows.size() < cleaned.size() ? "，议价并入" : "") + "，不卡人名/日期）";
            pool.remove(hit);
            for (RetailTransferVoucher d : group) {
                hits.put(d.getId(), new HitResult(hit, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, hit, mode);
                }
            }
        }
    }

    /** 采购贷方中按金额/格式选最优；不卡人名，日期只加分。 */
    private IndexedEntry pickBestNamedAmountHit(List<IndexedEntry> pool, String name, String weighDay,
                                                List<RetailTransferVoucher> cleaned,
                                                List<RetailTransferVoucher> group,
                                                BigDecimal sum) {
        IndexedEntry best = null;
        int bestScore = Integer.MIN_VALUE;
        for (IndexedEntry e : pool) {
            if (!isPurchaseCredit(e)) {
                continue;
            }
            int score = scoreAmountFormat(sum, cleaned.size(), e);
            if (score < 0) {
                if (!acceptUniqueSupplierHit(e, cleaned, group, sum)) {
                    continue;
                }
                score = 50;
            }
            if (bizDayMatches(weighDay, e.bizDay)) {
                score += 30;
            } else if (isAdjacentBizDay(weighDay, e.bizDay, 3)) {
                score += 10;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        return best;
    }

    private boolean acceptUniqueSupplierHit(IndexedEntry hit, List<RetailTransferVoucher> cleaned,
                                            List<RetailTransferVoucher> group, BigDecimal sum) {
        if (hit == null || sum == null || hit.amount == null) {
            return false;
        }
        // 价格必须对上（精确或 ≤5%）；辆数只作辅助
        if (scoreAmountFormat(sum, cleaned.size(), hit) >= 0) {
            return true;
        }
        return scoreAmountFormat(sum, group.size(), hit) >= 0;
    }

    /** 若某行金额=同组其余行之和，视为 Excel「合计」列误导入，不参与求和 */
    private List<RetailTransferVoucher> excludeSubtotalDuplicates(List<RetailTransferVoucher> group) {
        if (group == null || group.size() < 2) {
            return group;
        }
        List<RetailTransferVoucher> kept = new ArrayList<>();
        for (RetailTransferVoucher d : group) {
            BigDecimal amt = scale(d.getAmount());
            BigDecimal others = BigDecimal.ZERO;
            int otherCount = 0;
            for (RetailTransferVoucher o : group) {
                if (d.getId() != null && d.getId().equals(o.getId())) {
                    continue;
                }
                others = others.add(scale(o.getAmount()));
                otherCount++;
            }
            if (otherCount >= 1 && amt.compareTo(scale(others)) == 0) {
                continue;
            }
            kept.add(d);
        }
        return kept.isEmpty() ? group : kept;
    }

    /**
     * 金蝶贷方摘要有时不写供应商名。金额唯一命中时挂上整组（不看人名、不卡日）。
     */
    private void applySameDayAmountHits(Map<String, List<RetailTransferVoucher>> groups,
                                        List<IndexedEntry> pool,
                                        Map<Long, HitResult> hits,
                                        Set<Long> matchedIds,
                                        List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty()) {
            return;
        }
        List<Map.Entry<String, List<RetailTransferVoucher>>> groupList = new ArrayList<>(groups.entrySet());
        groupList.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groupList) {
            List<RetailTransferVoucher> group = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    group.add(d);
                }
            }
            if (group.isEmpty()) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(group);
            if (cleaned.isEmpty()) {
                cleaned = group;
            }
            List<RetailTransferVoucher> matchRows = filterNonYijia(cleaned);
            if (matchRows.isEmpty()) {
                matchRows = cleaned;
            }
            BigDecimal sum = sumAmounts(matchRows);
            String weighDay = primaryDate(group.get(0));
            IndexedEntry hit = findUniqueAmountPreferDay(pool, sum, weighDay);
            if (hit == null && !matchRows.isEmpty()) {
                boolean allSingles = true;
                List<IndexedEntry> used = new ArrayList<>();
                for (RetailTransferVoucher d : matchRows) {
                    BigDecimal amt = scale(d.getAmount());
                    IndexedEntry found = findUniqueAmountPreferDay(pool, amt, weighDay);
                    if (found == null || used.contains(found)) {
                        found = null;
                        for (IndexedEntry e : pool) {
                            if (used.contains(e) || e.amount.compareTo(amt) != 0) {
                                continue;
                            }
                            found = e;
                            break;
                        }
                    }
                    if (found == null) {
                        allSingles = false;
                        break;
                    }
                    used.add(found);
                }
                if (allSingles && used.size() == matchRows.size()) {
                    for (int i = 0; i < matchRows.size(); i++) {
                        IndexedEntry lineHit = used.get(i);
                        RetailTransferVoucher d = matchRows.get(i);
                        String mode = "同金额单笔" + lineHit.amount.toPlainString()
                                + "（只认金额，不卡人名/日期）";
                        pool.remove(lineHit);
                        hits.put(d.getId(), new HitResult(lineHit, mode));
                        matchedIds.add(d.getId());
                        if (!containsId(details, d.getId())) {
                            applyHit(d, lineHit, mode);
                        }
                    }
                    IndexedEntry firstHit = used.get(0);
                    for (RetailTransferVoucher d : group) {
                        if (matchedIds.contains(d.getId())) {
                            continue;
                        }
                        hits.put(d.getId(), new HitResult(firstHit, "同金额并入"));
                        matchedIds.add(d.getId());
                        if (!containsId(details, d.getId())) {
                            applyHit(d, firstHit, "同金额并入");
                        }
                    }
                    continue;
                }
            }
            if (hit == null) {
                continue;
            }
            String mode = "同金额" + hit.amount.toPlainString()
                    + "（台账" + matchRows.size() + "笔，不卡日期"
                    + (matchRows.size() < cleaned.size() ? "，议价并入" : "") + "）";
            pool.remove(hit);
            for (RetailTransferVoucher d : group) {
                hits.put(d.getId(), new HitResult(hit, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, hit, mode);
                }
            }
        }
    }

    /**
     * 人名对不上时的最终兜底：金额在池中唯一则挂上（不卡日）。
     */
    private void applyOrphanDayAmountHits(List<RetailTransferVoucher> details,
                                          List<IndexedEntry> pool,
                                          Map<Long, HitResult> hits,
                                          Set<Long> matchedIds) {
        if (details == null || details.isEmpty()) {
            return;
        }
        for (RetailTransferVoucher detail : details) {
            if (matchedIds.contains(detail.getId())) {
                continue;
            }
            BigDecimal amount = scale(detail.getAmount());
            if (amount == null) {
                continue;
            }
            IndexedEntry hit = findUniqueAmountPreferDay(pool, amount, primaryDate(detail));
            if (hit == null) {
                continue;
            }
            String mode = "同金额" + amount.toPlainString() + "（只认金额，不卡人名/日期）";
            pool.remove(hit);
            hits.put(detail.getId(), new HitResult(hit, mode));
            matchedIds.add(detail.getId());
        }
    }

    /**
     * 池中同金额贷方：优先精确日唯一，其次邻日唯一，再全局唯一。
     */
    private IndexedEntry findUniqueAmountPreferDay(List<IndexedEntry> pool, BigDecimal amount,
                                                   String weighDay) {
        if (amount == null || pool == null) {
            return null;
        }
        List<IndexedEntry> exact = new ArrayList<>();
        List<IndexedEntry> adjacent = new ArrayList<>();
        List<IndexedEntry> all = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(amount) != 0) {
                continue;
            }
            all.add(e);
            if (StringUtils.hasText(weighDay) && bizDayMatches(weighDay, e.bizDay)) {
                exact.add(e);
            } else if (StringUtils.hasText(weighDay) && isAdjacentBizDay(weighDay, e.bizDay, 3)) {
                adjacent.add(e);
            }
        }
        if (exact.size() == 1) {
            return exact.get(0);
        }
        if (adjacent.size() == 1) {
            return adjacent.get(0);
        }
        return all.size() == 1 ? all.get(0) : null;
    }

    /** 兼容旧调用：日期对不上时退回全局唯一金额 */
    private IndexedEntry findUniqueAmountOnDay(List<IndexedEntry> pool, BigDecimal amount,
                                               String weighDay, boolean allowAdjacent) {
        if (amount == null || pool == null) {
            return null;
        }
        if (!StringUtils.hasText(weighDay)) {
            return findUniqueAmountPreferDay(pool, amount, null);
        }
        List<IndexedEntry> hits = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(amount) != 0) {
                continue;
            }
            boolean dayOk = bizDayMatches(weighDay, e.bizDay)
                    || (allowAdjacent && isAdjacentBizDay(weighDay, e.bizDay, 3));
            if (dayOk) {
                hits.add(e);
            }
        }
        if (hits.size() == 1) {
            return hits.get(0);
        }
        return findUniqueAmountPreferDay(pool, amount, weighDay);
    }
    /** 对仍未匹配的大组打诊断日志，便于对照金蝶摘要 */
    private void logMissDiagnostics(Map<String, List<RetailTransferVoucher>> groups,
                                    Set<Long> matchedIds,
                                    List<IndexedEntry> catalog) {
        int logged = 0;
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groups.entrySet()) {
            List<RetailTransferVoucher> unmatched = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    unmatched.add(d);
                }
            }
            if (unmatched.isEmpty()) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(unmatched);
            BigDecimal sum = BigDecimal.ZERO;
            for (RetailTransferVoucher d : cleaned) {
                sum = sum.add(scale(d.getAmount()));
            }
            sum = scale(sum);
            String name = unmatched.get(0).getCounterpartyName();
            String weighDay = primaryDate(unmatched.get(0));
            String dayLabel = formatZhDay(weighDay);
            List<String> sameDay = new ArrayList<>();
            List<String> sameName = new ArrayList<>();
            for (IndexedEntry e : catalog) {
                if (e.explanation != null && e.explanation.contains("采购")
                        && bizDayMatches(weighDay, e.bizDay)) {
                    if (sameDay.size() < 8) {
                        sameDay.add(e.amount.toPlainString() + "「" + truncate(e.explanation, 36) + "」");
                    }
                }
                if (explanationHasName(e.explanation, name) && sameName.size() < 5) {
                    sameName.add(e.amount.toPlainString() + "/" + defaultText(e.bizDay, "?")
                            + "「" + truncate(e.explanation, 36) + "」");
                }
            }
            log.info("转字未匹配诊断：供应商={} 过磅日={} 台账{}笔合计={}；同日金蝶采购贷方={}；同名贷方={}",
                    name, dayLabel, cleaned.size(), sum.toPlainString(),
                    sameDay.isEmpty() ? "无" : String.join(" | ", sameDay),
                    sameName.isEmpty() ? "无" : String.join(" | ", sameName));
            if (++logged >= 15) {
                break;
            }
        }
    }

    private void applyLooseGroupHits(Map<String, List<RetailTransferVoucher>> groups,
                                     List<IndexedEntry> pool,
                                     Map<Long, HitResult> hits,
                                     Set<Long> matchedIds,
                                     List<RetailTransferVoucher> details) {
        if (groups == null || groups.isEmpty()) {
            return;
        }
        List<Map.Entry<String, List<RetailTransferVoucher>>> groupList = new ArrayList<>(groups.entrySet());
        groupList.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
        for (Map.Entry<String, List<RetailTransferVoucher>> ge : groupList) {
            List<RetailTransferVoucher> group = new ArrayList<>();
            for (RetailTransferVoucher d : ge.getValue()) {
                if (!matchedIds.contains(d.getId())) {
                    group.add(d);
                }
            }
            if (group.size() < 2) {
                continue;
            }
            List<RetailTransferVoucher> cleaned = excludeSubtotalDuplicates(group);
            BigDecimal sum = BigDecimal.ZERO;
            for (RetailTransferVoucher d : cleaned) {
                sum = sum.add(scale(d.getAmount()));
            }
            sum = scale(sum);
            String name = group.get(0).getCounterpartyName().trim();
            IndexedEntry hit = findLooseGroupHit(pool, cleaned, sum, name);
            if (hit == null) {
                continue;
            }
            String mode = "跨日合计" + sum.toPlainString() + "（" + cleaned.size() + "笔）";
            pool.remove(hit);
            for (RetailTransferVoucher d : group) {
                hits.put(d.getId(), new HitResult(hit, mode));
                matchedIds.add(d.getId());
                if (!containsId(details, d.getId())) {
                    applyHit(d, hit, mode);
                }
            }
        }
    }

    private List<String> formatMissByDay(Map<String, Integer> missByDay) {
        List<Map.Entry<String, Integer>> list = new ArrayList<>(missByDay.entrySet());
        list.sort((a, b) -> Integer.compare(b.getValue(), a.getValue()));
        List<String> out = new ArrayList<>();
        int n = 0;
        for (Map.Entry<String, Integer> e : list) {
            if (n++ >= 12) {
                break;
            }
            out.add(e.getKey() + "×" + e.getValue());
        }
        return out;
    }

    private IndexedEntry findSingleHit(List<IndexedEntry> pool, RetailTransferVoucher detail,
                                       BigDecimal amount, String name) {
        String weighDay = primaryDate(detail);
        String sheetDay = extractDateSheetDay(detail);
        IndexedEntry best = null;
        int bestScore = -1;
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(amount) != 0) {
                continue;
            }
            // 只认金额；日期只加分（name 参数忽略）
            int score = 50;
            if (e.vehicleCount > 1) {
                score += 15;
            }
            if (bizDayMatches(weighDay, e.bizDay) || sheetDayMatches(sheetDay, e.bizDay)) {
                score += 40;
            } else if (sameMonthBizDay(weighDay, e.bizDay)) {
                score += 10;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        return bestScore >= 0 ? best : null;
    }

    private IndexedEntry findGroupHit(List<IndexedEntry> pool, List<RetailTransferVoucher> group,
                                      BigDecimal sum, String name) {
        IndexedEntry best = null;
        int bestScore = -1;
        String weighDay = primaryDate(group.get(0));
        String sheetDay = extractDateSheetDay(group.get(0));
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(sum) != 0) {
                continue;
            }
            // 只认金额；日期/辆数只加分（name 参数忽略）
            int score = 50;
            if (bizDayMatches(weighDay, e.bizDay) || sheetDayMatches(sheetDay, e.bizDay)) {
                score += 40;
            } else if (sameMonthBizDay(weighDay, e.bizDay)) {
                score += 10;
            }
            if (e.vehicleCount > 0 && e.vehicleCount == group.size()) {
                score += 20;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        return bestScore >= 0 ? best : null;
    }

    /**
     * 台账第一行「合计」是 SUM，金额等于金蝶「N辆车」凭证，其余行才是单车总价。
     * 整组挂到这张转字上，而不是只认汇总行。
     */
    private IndexedEntry findSubtotalRowHit(List<IndexedEntry> pool, List<RetailTransferVoucher> group, String name) {
        String weighDay = primaryDate(group.get(0));
        String sheetDay = extractDateSheetDay(group.get(0));
        IndexedEntry best = null;
        int bestScore = -1;
        for (IndexedEntry e : pool) {
            if (e.vehicleCount <= 1 || e.vehicleCount != group.size()) {
                continue;
            }
            boolean hasSubtotalRow = false;
            for (RetailTransferVoucher d : group) {
                if (scale(d.getAmount()).compareTo(e.amount) == 0) {
                    hasSubtotalRow = true;
                    break;
                }
            }
            if (!hasSubtotalRow) {
                continue;
            }
            // 只认金额+辆数；日期只加分（name 参数忽略）
            int score = 50;
            if (bizDayMatches(weighDay, e.bizDay) || sheetDayMatches(sheetDay, e.bizDay)) {
                score += 40;
            } else if (sameMonthBizDay(weighDay, e.bizDay)) {
                score += 10;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        return bestScore >= 0 ? best : null;
    }

    /** 忽略人名/摘要日：只认金额；辆数接近加分 */
    private IndexedEntry findLooseGroupHit(List<IndexedEntry> pool, List<RetailTransferVoucher> group,
                                           BigDecimal sum, String name) {
        IndexedEntry best = null;
        int bestScore = -1;
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(sum) != 0) {
                continue;
            }
            int score = 50;
            if (e.vehicleCount > 0 && Math.abs(e.vehicleCount - group.size()) > 1) {
                continue;
            }
            if (e.vehicleCount == group.size()) {
                score += 20;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        // 辆数未知（摘要无「N辆」）但金额唯一时也接受
        if (best == null) {
            List<IndexedEntry> cands = new ArrayList<>();
            for (IndexedEntry e : pool) {
                if (e.amount.compareTo(sum) == 0 && e.vehicleCount <= 1) {
                    cands.add(e);
                }
            }
            if (cands.size() == 1) {
                return cands.get(0);
            }
        }
        return bestScore >= 0 ? best : null;
    }

    private IndexedEntry findLooseSingleHit(List<IndexedEntry> pool, RetailTransferVoucher detail,
                                            BigDecimal amount, String name) {
        List<IndexedEntry> cands = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (e.amount.compareTo(amount) != 0) {
                continue;
            }
            cands.add(e);
        }
        if (cands.isEmpty()) {
            return null;
        }
        if (cands.size() == 1) {
            return cands.get(0);
        }
        // 多条同金额时靠日期分优先级
        IndexedEntry best = null;
        int bestScore = -1;
        for (IndexedEntry e : cands) {
            int score = scoreDate(detail, e, expandMatchDates(detail));
            if (score < 0 && sameMonthBizDay(primaryDate(detail), e.bizDay)) {
                score = 10;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e;
            }
        }
        // 无日期可分时仍取第一条同金额（用户要求不卡人名）
        return bestScore >= 0 ? best : cands.get(0);
    }

    /**
     * 按过磅自然日补齐同供应商全部车辆（含议价与各日期 sheet）。
     * 金蝶贷方按「过磅日+供应商」汇总，对照必须跨 sheet 合并。
     */
    private List<RetailTransferVoucher> expandWeighDaySiblings(List<RetailTransferVoucher> details) {
        Map<Long, RetailTransferVoucher> byId = new LinkedHashMap<>();
        for (RetailTransferVoucher d : details) {
            if (d.getId() != null) {
                byId.put(d.getId(), d);
            }
        }
        Set<String> seenDay = new HashSet<>();
        for (RetailTransferVoucher d : details) {
            if (!StringUtils.hasText(d.getCounterpartyName()) || d.getTradeTime() == null) {
                continue;
            }
            String day = d.getTradeTime().toLocalDate().toString();
            String key = d.getCounterpartyName().trim() + "|W|" + day;
            if (!seenDay.add(key)) {
                continue;
            }
            LocalDate localDay = d.getTradeTime().toLocalDate();
            List<RetailTransferVoucher> daySiblings = mapper.selectList(new LambdaQueryWrapper<RetailTransferVoucher>()
                    .eq(RetailTransferVoucher::getCounterpartyName, d.getCounterpartyName().trim())
                    .eq(RetailTransferVoucher::getRetailFlag, 1)
                    .ge(RetailTransferVoucher::getTradeTime, localDay.atStartOfDay())
                    .lt(RetailTransferVoucher::getTradeTime, localDay.plusDays(1).atStartOfDay()));
            if (daySiblings == null) {
                continue;
            }
            for (RetailTransferVoucher s : daySiblings) {
                if (s.getId() != null) {
                    byId.putIfAbsent(s.getId(), s);
                }
            }
        }
        return new ArrayList<>(byId.values());
    }

    private boolean containsId(List<RetailTransferVoucher> details, Long id) {
        for (RetailTransferVoucher d : details) {
            if (id != null && id.equals(d.getId())) {
                return true;
            }
        }
        return false;
    }

    private void applyHit(RetailTransferVoucher detail, IndexedEntry hit, String mode) {
        VoucherDetailVO entry = hit.entry;
        String word = defaultText(entry.getFbillTypeID(), "转");
        String no = defaultText(entry.getFvoucherNo(), "");
        log.info("散户转字并入同组 id={} {} {} {}", detail.getId(), detail.getCounterpartyName(), mode, word + no);
        markExist(detail, word, no);
    }

    /**
     * 日期打分：优先摘要采购日（=过磅日或结账 sheet 日），凭证 FDATE 多为月末结账日仅作辅证。
     */
    private int scoreDate(RetailTransferVoucher detail, IndexedEntry e, List<String> adjacent) {
        String primary = primaryDate(detail);
        String sheetDay = extractDateSheetDay(detail);
        int score = -1;
        if (StringUtils.hasText(e.bizDay) && StringUtils.hasText(primary) && primary.length() >= 8) {
            if (bizDayMatches(primary, e.bizDay) || sheetDayMatches(sheetDay, e.bizDay)) {
                return 100;
            }
            String biz = resolveBizYmd(primary, e.bizDay);
            if (biz != null && adjacent.contains(biz)) {
                score = Math.max(score, 45);
            }
            if (sameMonthBizDay(primary, e.bizDay)) {
                score = Math.max(score, 18);
            }
        }
        String hitDate = normalizeDateDigits(e.entry.getFdate());
        if (StringUtils.hasText(hitDate)) {
            if (adjacent.contains(hitDate)) {
                score = Math.max(score, 25 - Math.min(5, Math.abs(dayDiff(primary, hitDate))));
            } else if (StringUtils.hasText(primary) && primary.length() >= 6
                    && hitDate.length() >= 6 && primary.substring(0, 6).equals(hitDate.substring(0, 6))) {
                score = Math.max(score, 8);
            }
        }
        return score;
    }

    /** 过磅日 ±7 天 + 结账 sheet 日，扩大邻日命中面 */
    private List<String> expandMatchDates(RetailTransferVoucher detail) {
        LinkedHashSet<String> dates = new LinkedHashSet<>(expandAdjacentDates(primaryDate(detail), 7));
        String sheetYmd = sheetDayToYmd(primaryDate(detail), extractDateSheetDay(detail));
        if (StringUtils.hasText(sheetYmd)) {
            dates.add(sheetYmd);
            dates.addAll(expandAdjacentDates(sheetYmd, 3));
        }
        dates.remove(null);
        return new ArrayList<>(dates);
    }

    /** 摘要「M月D日」是否等于过磅日 yyyymmdd */
    private boolean bizDayMatches(String weighYmd, String bizDay) {
        if (!StringUtils.hasText(weighYmd) || weighYmd.length() < 8 || !StringUtils.hasText(bizDay)) {
            return false;
        }
        String biz = resolveBizYmd(weighYmd, bizDay);
        return weighYmd.substring(0, 8).equals(biz);
    }

    private boolean sheetDayMatches(String sheetDay, String bizDay) {
        return StringUtils.hasText(sheetDay) && StringUtils.hasText(bizDay) && sheetDay.equals(bizDay);
    }

    private boolean sameMonthBizDay(String weighYmd, String bizDay) {
        if (!StringUtils.hasText(weighYmd) || weighYmd.length() < 8 || !StringUtils.hasText(bizDay)) {
            return false;
        }
        String biz = resolveBizYmd(weighYmd, bizDay);
        return biz != null && biz.length() >= 6 && weighYmd.substring(0, 6).equals(biz.substring(0, 6));
    }

    private boolean isAdjacentBizDay(String weighYmd, String bizDay, int days) {
        if (!StringUtils.hasText(weighYmd) || weighYmd.length() < 8 || !StringUtils.hasText(bizDay)) {
            return false;
        }
        String biz = resolveBizYmd(weighYmd, bizDay);
        return biz != null && dayDiff(weighYmd.substring(0, 8), biz) <= days;
    }

    private String sheetDayToYmd(String weighYmd, String sheetDay) {
        if (!StringUtils.hasText(sheetDay)) {
            return null;
        }
        String year = StringUtils.hasText(weighYmd) && weighYmd.length() >= 4
                ? weighYmd.substring(0, 4) : String.valueOf(LocalDate.now().getYear());
        return toYmd(year, sheetDay);
    }

    private String resolveBizYmd(String weighYmd, String bizDay) {
        if (!StringUtils.hasText(weighYmd) || weighYmd.length() < 4 || !StringUtils.hasText(bizDay)) {
            return null;
        }
        int year = Integer.parseInt(weighYmd.substring(0, 4));
        String exact = toYmd(String.valueOf(year), bizDay);
        if (exact != null && weighYmd.substring(0, 8).equals(exact)) {
            return exact;
        }
        // 跨年：过磅 1 月、摘要可能落在上年 12 月附近
        String prev = toYmd(String.valueOf(year - 1), bizDay);
        String next = toYmd(String.valueOf(year + 1), bizDay);
        if (prev != null && weighYmd.substring(0, 8).equals(prev)) {
            return prev;
        }
        if (next != null && weighYmd.substring(0, 8).equals(next)) {
            return next;
        }
        return exact;
    }

    private String findNearMiss(List<IndexedEntry> pool, RetailTransferVoucher detail,
                                List<RetailTransferVoucher> group) {
        BigDecimal lineAmount = scale(detail.getAmount());
        if (lineAmount == null) {
            return "缺少金额";
        }
        String weighDay = primaryDate(detail);
        String dayLabel = formatZhDay(weighDay);
        String batch = extractSheetBatch(detail);
        final BigDecimal daySum;
        if (group != null && group.size() > 1) {
            BigDecimal sum = BigDecimal.ZERO;
            for (RetailTransferVoucher d : group) {
                sum = sum.add(scale(d.getAmount()));
            }
            daySum = scale(sum);
        } else {
            daySum = lineAmount;
        }

        String sheetDay = extractDateSheetDay(detail);
        boolean dayExistsInKingdee = false;
        for (IndexedEntry e : pool) {
            if (e.explanation == null || !e.explanation.contains("采购")) {
                continue;
            }
            if (bizDayMatches(weighDay, e.bizDay) || sheetDayMatches(sheetDay, e.bizDay)) {
                dayExistsInKingdee = true;
                break;
            }
        }

        // 对照不卡人名：按金额差找最近采购贷方提示
        List<IndexedEntry> byAmount = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (e.explanation != null && e.explanation.contains("采购") && e.amount != null) {
                byAmount.add(e);
            }
        }
        StringBuilder sb = new StringBuilder();
        boolean fromYijia = "议价".equals(batch);
        if (fromYijia) {
            sb.append("【议价sheet】");
            boolean dateSheetMatchedSameDay = false;
            if (group != null) {
                for (RetailTransferVoucher g : group) {
                    if (g.getId() != null && g.getId().equals(detail.getId())) {
                        continue;
                    }
                    String gb = extractSheetBatch(g);
                    if (StringUtils.hasText(gb) && DATE_SHEET.matcher(gb).matches()
                            && g.getKingdeeExistStatus() != null && g.getKingdeeExistStatus() == 1) {
                        dateSheetMatchedSameDay = true;
                        break;
                    }
                }
            }
            if (dateSheetMatchedSameDay) {
                sb.append("同日日期sheet已对上金蝶；本行是议价加车/加价，金蝶该日贷方不含此金额。");
            }
        }
        if (!dayExistsInKingdee) {
            sb.append("金蝶无「").append(StringUtils.hasText(dayLabel) ? dayLabel : "该过磅日")
                    .append("」采购转字（贷2202.01）；期望金额约「").append(daySum.toPlainString()).append("元」");
            List<String> booked = collectPurchaseDays(pool);
            if (!booked.isEmpty()) {
                sb.append("；金蝶已有采购日 ").append(String.join("、", booked));
            }
        } else {
            sb.append("金蝶有该过磅日转字，但金额未对上「").append(daySum.toPlainString()).append("元」");
        }
        if (byAmount.isEmpty()) {
            List<String> sameDay = new ArrayList<>();
            for (IndexedEntry e : pool) {
                if (e.explanation == null || !e.explanation.contains("采购")) {
                    continue;
                }
                if (!bizDayMatches(weighDay, e.bizDay) && !sheetDayMatches(sheetDay, e.bizDay)) {
                    continue;
                }
                sameDay.add(e.amount.toPlainString() + "元/" + defaultText(e.explanation, ""));
                if (sameDay.size() >= 8) {
                    break;
                }
            }
            if (!sameDay.isEmpty()) {
                sb.append("；该过磅日金蝶贷方：").append(String.join("；", sameDay));
            }
            return sb.toString();
        }
        byAmount.sort(Comparator.comparing((IndexedEntry e) -> {
            if (bizDayMatches(weighDay, e.bizDay)) {
                return e.amount.subtract(daySum).abs();
            }
            return e.amount.subtract(daySum).abs().add(new BigDecimal("1000000"));
        }));
        IndexedEntry closest = byAmount.get(0);
        sb.append("；金额最接近贷方 ").append(closest.amount.toPlainString())
                .append("元/")
                .append(defaultText(closest.entry.getFbillTypeID(), "转"))
                .append(defaultText(closest.entry.getFvoucherNo(), ""))
                .append("/")
                .append(defaultText(closest.bizDay, "?"))
                .append("「").append(defaultText(closest.explanation, "")).append("」")
                .append("（台账合计 ").append(daySum.toPlainString()).append("元）");
        // 同过磅日贷方全文列出，便于人工核对
        List<String> sameDayFull = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (e.explanation == null || !e.explanation.contains("采购")) {
                continue;
            }
            if (!bizDayMatches(weighDay, e.bizDay) && !sheetDayMatches(sheetDay, e.bizDay)) {
                continue;
            }
            sameDayFull.add(defaultText(e.entry.getFbillTypeID(), "转")
                    + defaultText(e.entry.getFvoucherNo(), "")
                    + " " + e.amount.toPlainString() + "元「"
                    + defaultText(e.explanation, "") + "」");
            if (sameDayFull.size() >= 10) {
                break;
            }
        }
        if (!sameDayFull.isEmpty()) {
            sb.append("；同过磅日金蝶贷方：").append(String.join("；", sameDayFull));
        } else {
            int shown = 0;
            for (IndexedEntry n : byAmount) {
                if (n == closest) {
                    continue;
                }
                if (shown >= 3) {
                    break;
                }
                sb.append("；")
                        .append(defaultText(n.entry.getFbillTypeID(), "转"))
                        .append(defaultText(n.entry.getFvoucherNo(), ""))
                        .append(" ")
                        .append(n.amount.toPlainString()).append("元「")
                        .append(defaultText(n.explanation, "")).append("」");
                shown++;
            }
        }
        return sb.toString();
    }

    private List<String> collectPurchaseDays(List<IndexedEntry> pool) {
        LinkedHashSet<String> days = new LinkedHashSet<>();
        List<String> sorted = new ArrayList<>();
        for (IndexedEntry e : pool) {
            if (!StringUtils.hasText(e.bizDay) || e.explanation == null || !e.explanation.contains("采购")) {
                continue;
            }
            if (days.add(e.bizDay)) {
                sorted.add(e.bizDay);
            }
        }
        sorted.sort((a, b) -> {
            try {
                String[] pa = a.split("\\.");
                String[] pb = b.split("\\.");
                int cmp = Integer.compare(Integer.parseInt(pa[0]), Integer.parseInt(pb[0]));
                return cmp != 0 ? cmp : Integer.compare(Integer.parseInt(pa[1]), Integer.parseInt(pb[1]));
            } catch (Exception ex) {
                return a.compareTo(b);
            }
        });
        return sorted;
    }

    /** yyyymmdd → M月D日 */
    private String formatZhDay(String ymd) {
        if (!StringUtils.hasText(ymd) || ymd.length() < 8) {
            return null;
        }
        try {
            int m = Integer.parseInt(ymd.substring(4, 6));
            int d = Integer.parseInt(ymd.substring(6, 8));
            return m + "月" + d + "日";
        } catch (Exception e) {
            return null;
        }
    }

    private List<IndexedEntry> buildTransferPool(List<VoucherDetailVO> entries) {
        List<IndexedEntry> pool = new ArrayList<>();
        for (VoucherDetailVO e : entries) {
            if (!StringUtils.hasText(e.getFaccountID())) {
                continue;
            }
            String account = e.getFaccountID().trim();
            boolean transferWord = isTransferWord(e.getFbillTypeID());
            // 台账转字：贷 2202/2241；摘要含「采购…辆」的其它贷方也入池（避免科目微调漏匹配）
            boolean payableLike = account.startsWith("2202") || account.startsWith("2241");
            BigDecimal credit = scale(e.getFcredit());
            BigDecimal debit = scale(e.getFdebit());
            String explanation = defaultText(e.getFexplanation(), "");
            boolean purchaseCredit = explanation.contains("采购") && explanation.contains("辆");

            // 只对照「转」字，避免银字付款金额误命中
            if (!transferWord) {
                continue;
            }
            if (credit != null && credit.compareTo(BigDecimal.ZERO) != 0
                    && (payableLike || purchaseCredit)
                    && !account.startsWith("1002")
                    && !account.startsWith("1403")) {
                String role = purchaseCredit ? "应付贷方(采购)" : "应付贷方";
                pool.add(new IndexedEntry(e, role, credit.abs(), explanation,
                        extractBizDay(explanation), extractVehicleCount(explanation), true));
            }
            if (debit != null && debit.compareTo(BigDecimal.ZERO) != 0 && account.startsWith("1122")) {
                pool.add(new IndexedEntry(e, "应收借方", debit.abs(), explanation,
                        extractBizDay(explanation), extractVehicleCount(explanation), true));
            }
        }
        return pool;
    }

    private boolean explanationHasName(String explanation, String name) {
        if (!StringUtils.hasText(explanation) || !StringUtils.hasText(name)) {
            return false;
        }
        String exp = explanation.replace(" ", "").replace("　", "");
        String n = name.trim().replace(" ", "").replace("　", "");
        if (exp.contains(n)) {
            return true;
        }
        // 摘要「李小平（李福盛）」：括号内别名也可命中台账对方名
        Matcher alias = Pattern.compile("（([^）]+)）|\\(([^)]+)\\)").matcher(exp);
        while (alias.find()) {
            String a = alias.group(1) != null ? alias.group(1) : alias.group(2);
            if (a != null && a.replace(" ", "").replace("　", "").contains(n)) {
                return true;
            }
        }
        return false;
    }

    /** 金蝶主匹配键：过磅日 + 供应商 */
    private String weighDayGroupKey(RetailTransferVoucher detail) {
        String name = detail.getCounterpartyName().trim();
        String day = primaryDate(detail);
        return name + "|W|" + (day != null ? day : "NA");
    }

    /** 结账 sheet + 供应商（金蝶若按 sheet 拆批时的兜底） */
    private String sheetGroupKey(RetailTransferVoucher detail) {
        String name = detail.getCounterpartyName().trim();
        String batch = extractSheetBatch(detail);
        if (StringUtils.hasText(batch)) {
            return name + "|S|" + batch;
        }
        return weighDayGroupKey(detail);
    }

    /** remark 中的结账批次：优先日期 sheet（10.20），否则议价等命名 sheet */
    private String extractSheetBatch(RetailTransferVoucher detail) {
        String remark = detail.getRemark();
        if (!StringUtils.hasText(remark)) {
            return null;
        }
        Matcher m = SHEET_TAG.matcher(remark);
        String named = null;
        while (m.find()) {
            String tag = m.group(1).trim();
            if (!StringUtils.hasText(tag) || "1".equals(tag)
                    || tag.toLowerCase().startsWith("sheet")) {
                continue;
            }
            if (DATE_SHEET.matcher(tag).matches()) {
                return tag;
            }
            if (named == null) {
                named = tag;
            }
        }
        return named;
    }

    /** 仅日期型 sheet 名，用于与摘要「M月D日」比对 */
    private String extractDateSheetDay(RetailTransferVoucher detail) {
        String batch = extractSheetBatch(detail);
        if (!StringUtils.hasText(batch) || !DATE_SHEET.matcher(batch).matches()) {
            return null;
        }
        try {
            String[] p = batch.split("\\.");
            return Integer.parseInt(p[0]) + "." + Integer.parseInt(p[1]);
        } catch (Exception e) {
            return batch;
        }
    }

    private String extractBizDay(String explanation) {
        if (!StringUtils.hasText(explanation)) {
            return null;
        }
        String text = explanation.trim();
        Matcher cn = EXPLAIN_DAY_CN.matcher(text);
        if (cn.find()) {
            return Integer.parseInt(cn.group(1)) + "." + Integer.parseInt(cn.group(2));
        }
        Matcher dot = EXPLAIN_DAY_DOT.matcher(text);
        if (dot.find()) {
            return Integer.parseInt(dot.group(1)) + "." + Integer.parseInt(dot.group(2));
        }
        return null;
    }

    private int extractVehicleCount(String explanation) {
        if (!StringUtils.hasText(explanation)) {
            return 0;
        }
        Matcher m = VEHICLE_COUNT.matcher(explanation);
        if (!m.find()) {
            return 0;
        }
        try {
            return Integer.parseInt(m.group(1));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private String toYmd(String year, String mDotD) {
        try {
            String[] p = mDotD.split("\\.");
            int m = Integer.parseInt(p[0]);
            int d = Integer.parseInt(p[1]);
            return String.format("%s%02d%02d", year, m, d);
        } catch (Exception e) {
            return null;
        }
    }

    private int dayDiff(String a, String b) {
        try {
            LocalDate da = LocalDate.parse(a, DateTimeFormatter.BASIC_ISO_DATE);
            LocalDate db = LocalDate.parse(b, DateTimeFormatter.BASIC_ISO_DATE);
            return (int) Math.abs(java.time.temporal.ChronoUnit.DAYS.between(da, db));
        } catch (Exception e) {
            return 99;
        }
    }

    private void markExist(RetailTransferVoucher detail, String word, String no) {
        detail.setKingdeeExistStatus(1);
        detail.setKingdeeExistVoucherWord(word);
        detail.setKingdeeExistVoucherNo(no);
        detail.setKingdeeExistCheckedAt(LocalDateTime.now());
        if (!StringUtils.hasText(detail.getKingdeeVoucherId())
                || detail.getKingdeeVoucherId().startsWith("EXIST-")) {
            detail.setKingdeeVoucherId("EXIST-" + word + "-" + no);
            detail.setKingdeeVoucherNo(no);
        }
        detail.setUpdatedAt(LocalDateTime.now());
        mapper.updateById(detail);
    }

    private void clearExist(RetailTransferVoucher detail) {
        detail.setKingdeeExistStatus(2);
        detail.setKingdeeExistVoucherWord(null);
        detail.setKingdeeExistVoucherNo(null);
        detail.setKingdeeExistCheckedAt(LocalDateTime.now());
        if (StringUtils.hasText(detail.getKingdeeVoucherId())
                && detail.getKingdeeVoucherId().startsWith("EXIST-")) {
            detail.setKingdeeVoucherId(null);
            detail.setKingdeeVoucherNo(null);
        }
        detail.setUpdatedAt(LocalDateTime.now());
        mapper.updateById(detail);
    }

    private List<VoucherDetailVO> queryEntries(KingdeeAccountConfig account, String sessionId,
                                               String orgCompanyCode, Set<String> periods) {
        List<VoucherDetailVO> all = new ArrayList<>();
        for (String period : periods) {
            try {
                List<VoucherDetailVO> rows = voucherQueryService.queryVoucherDetails(
                        account.getKingdeeUrl(), sessionId, "GL_VOUCHER", period,
                        null, null, orgCompanyCode, KingdeeVoucherQueryService.ORG_FIELD_KEY, true);
                if (rows != null) {
                    all.addAll(rows);
                }
            } catch (Exception e) {
                log.warn("查询金蝶转字失败 period={}：{}", period, e.getMessage());
            }
        }
        return all;
    }

    private Set<String> collectPeriods(List<RetailTransferVoucher> details) {
        Set<String> periods = new LinkedHashSet<>();
        for (RetailTransferVoucher d : details) {
            String date = primaryDate(d);
            if (StringUtils.hasText(date) && date.length() >= 6) {
                String period = date.substring(0, 6);
                periods.add(period);
                periods.add(shiftPeriod(period, -1));
                periods.add(shiftPeriod(period, 1));
                periods.add(shiftPeriod(period, -2));
            }
            // remark 中 [6.16]/[10.20] 也纳入期间，避免过磅日缺失时漏拉金蝶
            String batch = extractSheetBatch(d);
            if (StringUtils.hasText(batch) && DATE_SHEET.matcher(batch).matches()) {
                try {
                    String[] p = batch.split("\\.");
                    int month = Integer.parseInt(p[0]);
                    int year = d.getTradeTime() != null
                            ? d.getTradeTime().getYear()
                            : LocalDate.now().getYear();
                    // sheet 月若大于过磅月很多，可能是上年跨年；简单按同年处理
                    String period = String.format("%04d%02d", year, month);
                    periods.add(period);
                    periods.add(shiftPeriod(period, -1));
                    periods.add(shiftPeriod(period, 1));
                } catch (Exception ignored) {
                    // ignore bad sheet tag
                }
            }
        }
        if (periods.isEmpty()) {
            throw new RuntimeException("明细缺少交易日期，无法确定会计期间");
        }
        return periods;
    }

    private String primaryDate(RetailTransferVoucher detail) {
        if (detail.getTradeTime() == null) {
            return null;
        }
        return detail.getTradeTime().format(DateTimeFormatter.BASIC_ISO_DATE);
    }

    private List<String> expandAdjacentDates(String primary) {
        return expandAdjacentDates(primary, 3);
    }

    private List<String> expandAdjacentDates(String primary, int radius) {
        LinkedHashSet<String> dates = new LinkedHashSet<>();
        if (!StringUtils.hasText(primary) || primary.length() < 8) {
            return new ArrayList<>();
        }
        String day = primary.substring(0, 8);
        dates.add(day);
        int r = Math.max(0, radius);
        for (int delta = 1; delta <= r; delta++) {
            dates.add(shiftDate(day, -delta));
            dates.add(shiftDate(day, delta));
        }
        dates.remove(null);
        return new ArrayList<>(dates);
    }

    private String shiftDate(String yyyymmdd, int dayDelta) {
        try {
            int y = Integer.parseInt(yyyymmdd.substring(0, 4));
            int m = Integer.parseInt(yyyymmdd.substring(4, 6));
            int d = Integer.parseInt(yyyymmdd.substring(6, 8));
            LocalDate date = LocalDate.of(y, m, d).plusDays(dayDelta);
            return String.format("%04d%02d%02d", date.getYear(), date.getMonthValue(), date.getDayOfMonth());
        } catch (Exception e) {
            return null;
        }
    }

    private String shiftPeriod(String yyyymm, int deltaMonths) {
        int year = Integer.parseInt(yyyymm.substring(0, 4));
        int month = Integer.parseInt(yyyymm.substring(4, 6));
        month += deltaMonths;
        while (month <= 0) {
            month += 12;
            year--;
        }
        while (month > 12) {
            month -= 12;
            year++;
        }
        return year + String.format("%02d", month);
    }

    private boolean isTransferWord(String word) {
        if (!StringUtils.hasText(word)) {
            return false;
        }
        String w = word.trim();
        return "转".equals(w) || w.contains("转");
    }

    private String normalizeDateDigits(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        String digits = raw.replaceAll("\\D", "");
        return digits.length() >= 8 ? digits.substring(0, 8) : (digits.isEmpty() ? null : digits);
    }

    private BigDecimal scale(BigDecimal value) {
        return value == null ? null : value.setScale(2, RoundingMode.HALF_UP);
    }

    private KingdeeAccountConfig resolveAccount(Long accountId) {
        if (accountId != null) {
            return accountConfigService.resolveForLogin(accountId);
        }
        KingdeeAccountConfig defaultAccount = accountConfigService.getDefaultAccount();
        if (defaultAccount == null) {
            throw new RuntimeException("未配置默认金蝶账号");
        }
        return defaultAccount;
    }

    private String defaultText(String value, String fallback) {
        return StringUtils.hasText(value) ? value : fallback;
    }

    private String truncate(String value, int max) {
        if (value == null) {
            return "";
        }
        return value.length() <= max ? value : value.substring(0, max) + "…";
    }

    private static final class IndexedEntry {
        final VoucherDetailVO entry;
        final String role;
        final BigDecimal amount;
        final String explanation;
        final String bizDay;
        final int vehicleCount;
        final boolean transferWord;

        IndexedEntry(VoucherDetailVO entry, String role, BigDecimal amount,
                     String explanation, String bizDay, int vehicleCount, boolean transferWord) {
            this.entry = entry;
            this.role = role;
            this.amount = amount;
            this.explanation = explanation;
            this.bizDay = bizDay;
            this.vehicleCount = vehicleCount;
            this.transferWord = transferWord;
        }
    }

    private static final class HitResult {
        final IndexedEntry entry;
        final String mode;

        HitResult(IndexedEntry entry, String mode) {
            this.entry = entry;
            this.mode = mode;
        }
    }
}
