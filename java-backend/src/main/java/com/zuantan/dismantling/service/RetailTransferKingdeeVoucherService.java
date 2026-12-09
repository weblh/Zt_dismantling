package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zuantan.dismantling.config.KingdeeFundUsageVoucherProperties;
import com.zuantan.dismantling.entity.KingdeeAccountConfig;
import com.zuantan.dismantling.entity.RetailTransferVoucher;
import com.zuantan.dismantling.mapper.RetailTransferVoucherMapper;
import com.zuantan.dismantling.vo.KingdeeVoucherSaveResultVO;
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
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 台账转字号写入金蝶「转」字（与对照反写已命中的历史格式一致）：
 * 按过磅日一张转字（跨议价/日期 sheet 合并），贷方再按供应商分行；
 * 摘要采购日 = 过磅日；凭证 FDATE = 该月月末结账日；
 * 借 1403.03.01「M月D日采购报废车N辆，T吨，金额元。」；
 * 贷 2202.01「M月D日采购{供应商}{n}辆车，{吨}吨，{金额}元。」。
 */
@Service
public class RetailTransferKingdeeVoucherService {

    private static final Logger log = LoggerFactory.getLogger(RetailTransferKingdeeVoucherService.class);
    private static final DateTimeFormatter DATE_FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final Pattern TONNAGE = Pattern.compile("吨位\\s*([0-9]+(?:\\.[0-9]+)?)");
    private static final String CREDIT_ACCOUNT = "2202.01";
    private static final String VOUCHER_GROUP_NAME = "转";

    private final RetailTransferVoucherMapper mapper;
    private final RetailTransferVoucherService voucherService;
    private final KingdeeAccountConfigService accountConfigService;
    private final KingdeeLoginService loginService;
    private final KingdeeVoucherSaveService voucherSaveService;
    private final KingdeeVoucherQueryService voucherQueryService;
    private final KingdeeSupplierQueryService supplierQueryService;
    private final KingdeeFundUsageVoucherProperties fundUsageProperties;

    public RetailTransferKingdeeVoucherService(RetailTransferVoucherMapper mapper,
                                               RetailTransferVoucherService voucherService,
                                               KingdeeAccountConfigService accountConfigService,
                                               KingdeeLoginService loginService,
                                               KingdeeVoucherSaveService voucherSaveService,
                                               KingdeeVoucherQueryService voucherQueryService,
                                               KingdeeSupplierQueryService supplierQueryService,
                                               KingdeeFundUsageVoucherProperties fundUsageProperties) {
        this.mapper = mapper;
        this.voucherService = voucherService;
        this.accountConfigService = accountConfigService;
        this.loginService = loginService;
        this.voucherSaveService = voucherSaveService;
        this.voucherQueryService = voucherQueryService;
        this.supplierQueryService = supplierQueryService;
        this.fundUsageProperties = fundUsageProperties;
    }

    @Transactional
    public KingdeeVoucherSaveResultVO pushBatch(List<Long> ids, Long accountId) {
        return pushBatch(ids, accountId, false);
    }

    /**
     * @param dryRun true 时只校验组装，不调用金蝶 Save、不反写本地
     */
    @Transactional
    public KingdeeVoucherSaveResultVO pushBatch(List<Long> ids, Long accountId, boolean dryRun) {
        List<RetailTransferVoucher> requested = voucherService.listByIds(ids);
        int blocked = 0;
        for (RetailTransferVoucher row : requested) {
            if (voucherService.alreadyInKingdee(row)) {
                blocked++;
            }
        }
        List<RetailTransferVoucher> items = voucherService.listPushableByIds(ids);
        if (items.isEmpty()) {
            if (blocked > 0) {
                throw new RuntimeException("金蝶已存在转字号（已反写/已写入 " + blocked
                        + " 条），不允许重复写入；请勾选「未找到」行后再写");
            }
            throw new RuntimeException("没有可写入的台账：请勾选「未找到/未反写」的散户行");
        }

        Map<String, List<RetailTransferVoucher>> groups = new LinkedHashMap<>();
        for (RetailTransferVoucher item : items) {
            groups.computeIfAbsent(voucherGroupKey(item), k -> new ArrayList<>()).add(item);
        }

        KingdeeAccountConfig account = resolveAccount(accountId);
        String orgCompanyCode = StringUtils.hasText(account.getOrgCompanyCode())
                ? account.getOrgCompanyCode().trim() : "106";
        String useOrgCode = account.getUseOrgCode();

        try {
            String sessionId = loginService.login(
                    account.getKingdeeUrl(), account.getDbId(), account.getUsername(), account.getPassword());
            String formId = fundUsageProperties.getFormId();
            String voucherGroupNumber = resolveTransferGroupNumber(account.getKingdeeUrl(), sessionId);
            String unitNumber = resolveUnitNumber(account.getKingdeeUrl(), sessionId);
            Map<String, String> supplierCache = new LinkedHashMap<>();

            List<KingdeeVoucherSaveResultVO> results = new ArrayList<>();
            List<String> errors = new ArrayList<>();
            int totalItems = 0;

            for (Map.Entry<String, List<RetailTransferVoucher>> entry : groups.entrySet()) {
                List<RetailTransferVoucher> group = entry.getValue();
                try {
                    KingdeeVoucherSaveResultVO one = pushOneGroup(
                            group, account, sessionId, formId, orgCompanyCode, useOrgCode,
                            voucherGroupNumber, unitNumber, supplierCache, dryRun);
                    results.add(one);
                    totalItems += group.size();
                } catch (RuntimeException e) {
                    String label = entry.getKey();
                    log.warn("台账转字{}失败 group={} count={}：{}",
                            dryRun ? "试写校验" : "写入", label, group.size(), e.getMessage());
                    errors.add(label + "：" + e.getMessage());
                }
            }

            if (results.isEmpty()) {
                throw new RuntimeException(errors.isEmpty()
                        ? "所选台账均无法写入金蝶"
                        : String.join("；", errors));
            }

            KingdeeVoucherSaveResultVO merged = new KingdeeVoucherSaveResultVO();
            merged.setItemCount(totalItems);
            merged.setVoucherGroup(VOUCHER_GROUP_NAME);
            merged.setSavedMode(dryRun ? "dryRun" : (results.size() > 1 ? "multi" : results.get(0).getSavedMode()));
            if (results.size() == 1) {
                merged.setVoucherId(results.get(0).getVoucherId());
                merged.setVoucherNumber(results.get(0).getVoucherNumber());
                merged.setExplanation(results.get(0).getExplanation());
            } else {
                LinkedHashSet<String> nos = new LinkedHashSet<>();
                for (KingdeeVoucherSaveResultVO r : results) {
                    if (StringUtils.hasText(r.getVoucherNumber())) {
                        nos.add(formatTransferNo(r.getVoucherNumber()));
                    }
                }
                merged.setVoucherNumber(String.join("、", nos));
                String head = dryRun
                        ? ("试写校验通过：按过磅日可写 " + results.size() + " 张转字（未真正保存）")
                        : ("按过磅日分 " + results.size() + " 张转字写入并反写转字号");
                merged.setExplanation(head
                        + (errors.isEmpty() ? "" : "；部分失败：" + String.join("；", errors)));
            }
            if (!errors.isEmpty() && results.size() == 1) {
                merged.setExplanation((StringUtils.hasText(merged.getExplanation())
                        ? merged.getExplanation() + "；" : "")
                        + "部分失败：" + String.join("；", errors));
            }
            if (blocked > 0) {
                String skip = "已跳过金蝶已存在 " + blocked + " 条";
                merged.setExplanation(StringUtils.hasText(merged.getExplanation())
                        ? merged.getExplanation() + "；" + skip : skip);
            }
            if (dryRun && results.size() == 1 && !StringUtils.hasText(merged.getExplanation())) {
                merged.setExplanation(results.get(0).getExplanation());
            }
            return merged;
        } catch (IOException e) {
            throw new RuntimeException("金蝶登录失败：" + e.getMessage(), e);
        }
    }

    /**
     * 真写入后立刻从金蝶删除并清本地反写（仅联调验证用）。
     * 返回结果里 explanation 会说明已回滚。
     */
    @Transactional
    public KingdeeVoucherSaveResultVO pushOneThenDelete(List<Long> ids, Long accountId) {
        if (ids == null || ids.isEmpty()) {
            throw new RuntimeException("请指定要试写的台账 id");
        }
        List<RetailTransferVoucher> pushable = voucherService.listPushableByIds(ids);
        if (pushable.isEmpty()) {
            throw new RuntimeException("没有可试写的未找到台账");
        }
        // 只取同一过磅日的第一组，避免大批量
        String key = voucherGroupKey(pushable.get(0));
        List<Long> oneDayIds = new ArrayList<>();
        for (RetailTransferVoucher row : pushable) {
            if (key.equals(voucherGroupKey(row))) {
                oneDayIds.add(row.getId());
            }
        }
        KingdeeVoucherSaveResultVO saved = pushBatch(oneDayIds, accountId, false);
        String voucherId = saved.getVoucherId();
        String formId = fundUsageProperties.getFormId();
        KingdeeAccountConfig account = resolveAccount(accountId);
        try {
            String sessionId = loginService.login(
                    account.getKingdeeUrl(), account.getDbId(), account.getUsername(), account.getPassword());
            if (StringUtils.hasText(voucherId)) {
                voucherSaveService.deleteById(account.getKingdeeUrl(), sessionId, formId, voucherId);
            }
            clearLocalPushMarks(oneDayIds);
            saved.setSavedMode("testWriteDeleted");
            saved.setExplanation((StringUtils.hasText(saved.getExplanation())
                    ? saved.getExplanation() + "；" : "")
                    + "试写已回滚：金蝶凭证已删除，本地转字号已清除；原号 "
                    + formatTransferNo(saved.getVoucherNumber()));
            saved.setVoucherId(null);
            return saved;
        } catch (IOException e) {
            throw new RuntimeException("试写后删除失败（金蝶可能已留下凭证 "
                    + formatTransferNo(saved.getVoucherNumber()) + "/" + voucherId + "）："
                    + e.getMessage(), e);
        } catch (RuntimeException e) {
            throw new RuntimeException("试写后删除失败（金蝶可能已留下凭证 "
                    + formatTransferNo(saved.getVoucherNumber()) + "/" + voucherId + "）："
                    + e.getMessage(), e);
        }
    }

    private void clearLocalPushMarks(List<Long> ids) {
        LocalDateTime now = LocalDateTime.now();
        for (Long id : ids) {
            mapper.update(null, new LambdaUpdateWrapper<RetailTransferVoucher>()
                    .eq(RetailTransferVoucher::getId, id)
                    .set(RetailTransferVoucher::getKingdeeVoucherId, null)
                    .set(RetailTransferVoucher::getKingdeeVoucherNo, null)
                    .set(RetailTransferVoucher::getKingdeeExistStatus, 2)
                    .set(RetailTransferVoucher::getKingdeeExistVoucherWord, null)
                    .set(RetailTransferVoucher::getKingdeeExistVoucherNo, null)
                    .set(RetailTransferVoucher::getKingdeeExistCheckedAt, now)
                    .set(RetailTransferVoucher::getUpdatedAt, now));
        }
    }

    private KingdeeVoucherSaveResultVO pushOneGroup(List<RetailTransferVoucher> group,
                                                    KingdeeAccountConfig account,
                                                    String sessionId,
                                                    String formId,
                                                    String orgCompanyCode,
                                                    String useOrgCode,
                                                    String voucherGroupNumber,
                                                    String unitNumber,
                                                    Map<String, String> supplierCache,
                                                    boolean dryRun) {
        // 摘要日 = 过磅日；凭证日 = 月末（与已命中历史转字一致）
        LocalDate bizDay = resolveBizDay(group);
        LocalDate voucherDate = bizDay.withDayOfMonth(bizDay.lengthOfMonth());
        String dayLabel = bizDay.getMonthValue() + "月" + bizDay.getDayOfMonth() + "日";

        Map<String, List<RetailTransferVoucher>> bySupplier = new LinkedHashMap<>();
        BigDecimal totalAmount = BigDecimal.ZERO;
        BigDecimal totalTon = BigDecimal.ZERO;
        for (RetailTransferVoucher item : group) {
            String name = item.getCounterpartyName() != null ? item.getCounterpartyName().trim() : "";
            if (!StringUtils.hasText(name)) {
                throw new RuntimeException("存在无供应商的台账行，无法写贷方");
            }
            bySupplier.computeIfAbsent(name, k -> new ArrayList<>()).add(item);
            totalAmount = totalAmount.add(scale(item.getAmount()));
            totalTon = totalTon.add(extractTonnage(item));
        }
        totalAmount = scale(totalAmount);
        totalTon = totalTon.setScale(2, RoundingMode.HALF_UP);

        JSONArray entity = new JSONArray();
        String debitAccount = StringUtils.hasText(fundUsageProperties.getResidualFeeDebitAccount())
                ? fundUsageProperties.getResidualFeeDebitAccount().trim()
                : "1403.03.01";
        // 与金蝶已入账格式一致：…元。
        String debitExplain = dayLabel + "采购报废车" + group.size() + "辆，"
                + stripZeros(totalTon) + "吨，" + totalAmount.toPlainString() + "元。";
        entity.add(buildQtyDebitEntry(debitExplain, totalAmount.toPlainString(), debitAccount,
                unitNumber, totalTon));

        List<String> creditPreviews = new ArrayList<>();
        for (Map.Entry<String, List<RetailTransferVoucher>> se : bySupplier.entrySet()) {
            String name = se.getKey();
            List<RetailTransferVoucher> cars = se.getValue();
            BigDecimal sum = BigDecimal.ZERO;
            BigDecimal ton = BigDecimal.ZERO;
            for (RetailTransferVoucher c : cars) {
                sum = sum.add(scale(c.getAmount()));
                ton = ton.add(extractTonnage(c));
            }
            sum = scale(sum);
            ton = ton.setScale(2, RoundingMode.HALF_UP);
            String creditExplain = dayLabel + "采购" + name + cars.size() + "辆车，"
                    + stripZeros(ton) + "吨，" + sum.toPlainString() + "元。";
            String supplierNo = resolveSupplierNumber(
                    account.getKingdeeUrl(), sessionId, useOrgCode, name, supplierCache);
            creditPreviews.add(creditExplain + " /供应商编码" + supplierNo);
            entity.add(buildSupplierCreditEntry(creditExplain, sum.toPlainString(),
                    CREDIT_ACCOUNT, supplierNo));
        }

        JSONObject model = buildNewVoucherModel(voucherDate, orgCompanyCode, voucherGroupNumber, entity);
        if (dryRun) {
            KingdeeVoucherSaveResultVO preview = new KingdeeVoucherSaveResultVO();
            preview.setSavedMode("dryRun");
            preview.setVoucherGroup(VOUCHER_GROUP_NAME);
            preview.setItemCount(group.size());
            preview.setExplanation("【试写未保存】" + dayLabel + "过磅 / 凭证日"
                    + voucherDate.format(DATE_FORMATTER)
                    + " / 借「" + debitExplain + "」 / 贷方" + bySupplier.size() + "家："
                    + String.join("；", creditPreviews));
            return preview;
        }

        KingdeeVoucherSaveResultVO result = voucherSaveService.save(
                account.getKingdeeUrl(), sessionId, formId, model, debitExplain, VOUCHER_GROUP_NAME, true);
        result.setSavedMode("created");
        result.setVoucherGroup(VOUCHER_GROUP_NAME);
        result.setItemCount(group.size());
        result.setExplanation(dayLabel + "过磅 / 凭证日" + voucherDate.format(DATE_FORMATTER)
                + " / 贷方" + bySupplier.size() + "家供应商");
        markItemsPushed(group, result);
        return result;
    }

    private void markItemsPushed(List<RetailTransferVoucher> group, KingdeeVoucherSaveResultVO result) {
        LocalDateTime now = LocalDateTime.now();
        String word = VOUCHER_GROUP_NAME;
        // 与对照反写展示一致：字「转」+ 号「19」→ 列表显示「转19」
        String no = normalizeVoucherNo(result.getVoucherNumber());
        String voucherId = result.getVoucherId();
        for (RetailTransferVoucher item : group) {
            mapper.update(null, new LambdaUpdateWrapper<RetailTransferVoucher>()
                    .eq(RetailTransferVoucher::getId, item.getId())
                    .set(RetailTransferVoucher::getKingdeeVoucherId, voucherId)
                    .set(RetailTransferVoucher::getKingdeeVoucherNo, no)
                    .set(RetailTransferVoucher::getKingdeeExistStatus, 1)
                    .set(RetailTransferVoucher::getKingdeeExistVoucherWord, word)
                    .set(RetailTransferVoucher::getKingdeeExistVoucherNo, no)
                    .set(RetailTransferVoucher::getKingdeeExistCheckedAt, now)
                    .set(RetailTransferVoucher::getUpdatedAt, now));
        }
        // 回写结果展示用完整转字号
        result.setVoucherGroup(word);
        result.setVoucherNumber(no);
    }

    /** 去掉可能自带的「转」前缀，只留号码 */
    private String normalizeVoucherNo(String raw) {
        if (!StringUtils.hasText(raw)) {
            return raw;
        }
        String t = raw.trim();
        if (t.startsWith(VOUCHER_GROUP_NAME) && t.length() > 1) {
            String rest = t.substring(VOUCHER_GROUP_NAME.length()).trim();
            if (rest.matches("\\d+.*")) {
                return rest;
            }
        }
        return t;
    }

    private String formatTransferNo(String raw) {
        String no = normalizeVoucherNo(raw);
        return StringUtils.hasText(no) ? VOUCHER_GROUP_NAME + no : VOUCHER_GROUP_NAME;
    }

    /**
     * 与对照反写一致：按过磅自然日一张转字（议价/日期 sheet 同日合并）。
     */
    private String voucherGroupKey(RetailTransferVoucher item) {
        if (item.getTradeTime() != null) {
            return "W|" + item.getTradeTime().toLocalDate();
        }
        return "W|NA";
    }

    /** 摘要采购日 = 过磅日（tradeTime） */
    private LocalDate resolveBizDay(List<RetailTransferVoucher> group) {
        LocalDate day = null;
        for (RetailTransferVoucher item : group) {
            if (item.getTradeTime() == null) {
                continue;
            }
            LocalDate d = item.getTradeTime().toLocalDate();
            if (day == null) {
                day = d;
            } else if (!day.equals(d)) {
                throw new RuntimeException("同一写入组内过磅日不一致：" + day + " vs " + d);
            }
        }
        return day != null ? day : LocalDate.now();
    }

    private BigDecimal extractTonnage(RetailTransferVoucher item) {
        if (!StringUtils.hasText(item.getRemark())) {
            return BigDecimal.ZERO;
        }
        Matcher m = TONNAGE.matcher(item.getRemark());
        if (!m.find()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(m.group(1));
        } catch (Exception e) {
            return BigDecimal.ZERO;
        }
    }

    private String resolveTransferGroupNumber(String kingdeeUrl, String sessionId) {
        String queried = voucherQueryService.findVoucherGroupNumberByName(
                kingdeeUrl, sessionId, VOUCHER_GROUP_NAME);
        if (StringUtils.hasText(queried)) {
            return queried.trim();
        }
        throw new RuntimeException("未在金蝶凭证字中找到「转」，台账转字号只能写转字");
    }

    private String resolveUnitNumber(String kingdeeUrl, String sessionId) {
        if (StringUtils.hasText(fundUsageProperties.getResidualFeeUnitNumber())) {
            return fundUsageProperties.getResidualFeeUnitNumber().trim();
        }
        String unitName = StringUtils.hasText(fundUsageProperties.getResidualFeeUnitName())
                ? fundUsageProperties.getResidualFeeUnitName().trim() : "吨";
        String queried = voucherQueryService.findUnitNumberByName(kingdeeUrl, sessionId, unitName);
        if (!StringUtils.hasText(queried)) {
            throw new RuntimeException("未在金蝶计量单位中找到「" + unitName + "」");
        }
        return queried.trim();
    }

    private String resolveSupplierNumber(String kingdeeUrl, String sessionId, String useOrgCode,
                                         String name, Map<String, String> cache) {
        return cache.computeIfAbsent(name, n -> {
            String queried = supplierQueryService.findSupplierNumberByName(
                    kingdeeUrl, sessionId, n, useOrgCode);
            if (!StringUtils.hasText(queried)) {
                throw new RuntimeException("未在金蝶供应商档案中找到「" + n + "」，请先维护供应商后再写入");
            }
            return queried.trim();
        });
    }

    private JSONObject buildNewVoucherModel(LocalDate voucherDate, String orgCompanyCode,
                                            String voucherGroupNumber, JSONArray entity) {
        JSONObject model = new JSONObject();
        model.put("FVOUCHERID", 0);
        model.put("FAccountBookID", buildNumberObject(orgCompanyCode));
        model.put("FDate", voucherDate.format(DATE_FORMATTER));
        model.put("FYEAR", String.valueOf(voucherDate.getYear()));
        model.put("FPERIOD", String.valueOf(voucherDate.getMonthValue()));
        model.put("FVOUCHERGROUPID", buildNumberObject(voucherGroupNumber));
        model.put("FEntity", entity);
        return model;
    }

    private JSONObject buildQtyDebitEntry(String explanation, String amountText, String accountCode,
                                          String unitNumber, BigDecimal tonnage) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        entry.put("FAMOUNTFOR", amountText);
        entry.put("FUnitId", buildNumberObject(unitNumber));
        BigDecimal amount = new BigDecimal(amountText);
        if (tonnage != null && tonnage.compareTo(BigDecimal.ZERO) > 0) {
            entry.put("FQty", stripZeros(tonnage));
            entry.put("FPrice", amount.divide(tonnage, 6, RoundingMode.HALF_UP)
                    .stripTrailingZeros().toPlainString());
        } else {
            entry.put("FQty", "1");
            entry.put("FPrice", amountText);
        }
        return entry;
    }

    private JSONObject buildSupplierCreditEntry(String explanation, String amountText,
                                                String accountCode, String supplierNumber) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", 0);
        entry.put("FCREDIT", amountText);
        JSONObject detailId = new JSONObject();
        detailId.put(fundUsageProperties.getSupplierDimensionKey(), buildNumberObject(supplierNumber));
        entry.put("FDetailID", detailId);
        return entry;
    }

    private JSONObject buildBaseEntry(String explanation, String accountCode) {
        JSONObject entry = new JSONObject();
        entry.put("FEntryID", 0);
        entry.put("FEXPLANATION", explanation);
        entry.put("FACCOUNTID", buildNumberObject(accountCode));
        entry.put("FCURRENCYID", buildNumberObject(fundUsageProperties.getCurrencyId()));
        entry.put("FEXCHANGERATETYPE", buildNumberObject(fundUsageProperties.getExchangeRateType()));
        entry.put("FEXCHANGERATE", fundUsageProperties.getExchangeRate());
        return entry;
    }

    private JSONObject buildNumberObject(String number) {
        JSONObject obj = new JSONObject();
        obj.put("FNumber", number);
        return obj;
    }

    private BigDecimal scale(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value.setScale(2, RoundingMode.HALF_UP);
    }

    private String stripZeros(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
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
}
