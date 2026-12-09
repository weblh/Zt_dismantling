package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zuantan.dismantling.config.KingdeeExpenseReimbursementVoucherProperties;
import com.zuantan.dismantling.config.KingdeeFundUsageVoucherProperties;
import com.zuantan.dismantling.entity.BankStatement;
import com.zuantan.dismantling.entity.KingdeeAccountConfig;
import com.zuantan.dismantling.mapper.BankStatementMapper;
import com.zuantan.dismantling.vo.KingdeeVoucherEntryBuildResult;
import com.zuantan.dismantling.vo.KingdeeVoucherHeaderVO;
import com.zuantan.dismantling.vo.KingdeeVoucherSaveResultVO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class BankStatementKingdeeVoucherService {

    private static final Logger log = LoggerFactory.getLogger(BankStatementKingdeeVoucherService.class);
    private static final DateTimeFormatter DATE_FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private final BankStatementMapper bankStatementMapper;
    private final BankStatementService bankStatementService;
    private final KingdeeAccountConfigService kingdeeAccountConfigService;
    private final KingdeeLoginService kingdeeLoginService;
    private final KingdeeVoucherSaveService kingdeeVoucherSaveService;
    private final KingdeeVoucherQueryService kingdeeVoucherQueryService;
    private final KingdeeSupplierQueryService kingdeeSupplierQueryService;
    private final KingdeeExpenseReimbursementVoucherProperties expenseProperties;
    private final KingdeeFundUsageVoucherProperties fundUsageProperties;

    public BankStatementKingdeeVoucherService(BankStatementMapper bankStatementMapper,
                                              BankStatementService bankStatementService,
                                              KingdeeAccountConfigService kingdeeAccountConfigService,
                                              KingdeeLoginService kingdeeLoginService,
                                              KingdeeVoucherSaveService kingdeeVoucherSaveService,
                                              KingdeeVoucherQueryService kingdeeVoucherQueryService,
                                              KingdeeSupplierQueryService kingdeeSupplierQueryService,
                                              KingdeeExpenseReimbursementVoucherProperties expenseProperties,
                                              KingdeeFundUsageVoucherProperties fundUsageProperties) {
        this.bankStatementMapper = bankStatementMapper;
        this.bankStatementService = bankStatementService;
        this.kingdeeAccountConfigService = kingdeeAccountConfigService;
        this.kingdeeLoginService = kingdeeLoginService;
        this.kingdeeVoucherSaveService = kingdeeVoucherSaveService;
        this.kingdeeVoucherQueryService = kingdeeVoucherQueryService;
        this.kingdeeSupplierQueryService = kingdeeSupplierQueryService;
        this.expenseProperties = expenseProperties;
        this.fundUsageProperties = fundUsageProperties;
    }

    public void pushAllPendingUpTo(LocalDate endDateInclusive, Long accountId) {
        List<PendingGroup> groups = listPendingGroups(endDateInclusive);
        if (groups.isEmpty()) {
            log.info("银行流水金蝶推送：截至 {} 无待写入明细", endDateInclusive);
            return;
        }
        log.info("银行流水金蝶推送：截至 {} 发现 {} 组待写入", endDateInclusive, groups.size());
        for (PendingGroup group : groups) {
            try {
                pushBatchToKingdee(group.itemIds, accountId);
            } catch (Exception e) {
                log.error("银行流水金蝶推送失败：date={}, bankSource={}", group.voucherDate, group.bankSource, e);
            }
        }
    }

    public KingdeeVoucherSaveResultVO pushToKingdee(Long itemId, Long accountId) {
        return pushBatchToKingdee(Collections.singletonList(itemId), accountId);
    }

    public KingdeeVoucherSaveResultVO pushBatchToKingdee(List<Long> itemIds, Long accountId) {
        if (itemIds == null || itemIds.isEmpty()) {
            throw new RuntimeException("请选择要写入的流水");
        }
        List<BankStatement> items = bankStatementService.listByIds(itemIds);
        for (BankStatement item : items) {
            validatePushable(item);
        }

        // 工商/晋商银行流水一律银字；按「交易日+银行」分组（残值费也写银字，与台账转字号无关）
        Map<String, List<BankStatement>> groups = new LinkedHashMap<>();
        for (BankStatement item : items) {
            LocalDate date = resolveVoucherDate(item);
            String key = date + "|" + item.getBankSource();
            groups.computeIfAbsent(key, k -> new ArrayList<>()).add(item);
        }
        if (groups.size() == 1) {
            Map.Entry<String, List<BankStatement>> only = groups.entrySet().iterator().next();
            return pushSameGroupBatch(only.getValue(), accountId);
        }

        List<KingdeeVoucherSaveResultVO> results = new ArrayList<>();
        List<String> errors = new ArrayList<>();
        for (Map.Entry<String, List<BankStatement>> entry : groups.entrySet()) {
            try {
                results.add(pushSameGroupBatch(entry.getValue(), accountId));
            } catch (RuntimeException e) {
                log.warn("银行流水分组写入金蝶失败：group={}, count={}", entry.getKey(), entry.getValue().size(), e);
                errors.add(entry.getKey() + "：" + e.getMessage());
            }
        }
        return mergeMultiGroupResults(results, errors);
    }

    private KingdeeVoucherSaveResultVO pushSameGroupBatch(List<BankStatement> items, Long accountId) {
        LocalDate voucherDate = resolveVoucherDate(items.get(0));
        String bankSource = items.get(0).getBankSource();
        for (BankStatement item : items) {
            if (!voucherDate.equals(resolveVoucherDate(item))) {
                throw new RuntimeException("批量写入要求所选流水的交易日期相同");
            }
            if (!bankSource.equals(item.getBankSource())) {
                throw new RuntimeException("批量写入要求所选流水属于同一银行（工商/晋商分两个银字号）");
            }
        }

        KingdeeAccountConfig account = resolveAccount(accountId);
        String orgCompanyCode = defaultIfBlank(account.getOrgCompanyCode(), "106");
        String useOrgCode = account.getUseOrgCode();

        try {
            String sessionId = kingdeeLoginService.login(
                    account.getKingdeeUrl(), account.getDbId(), account.getUsername(), account.getPassword());
            String formId = fundUsageProperties.getFormId();
            String voucherGroupName = fundUsageProperties.getVoucherGroup();
            String voucherGroupNumber = resolveVoucherGroupNumber(account.getKingdeeUrl(), sessionId);

            KingdeeVoucherEntryBuildResult buildResult = buildVoucherEntries(
                    items, account.getKingdeeUrl(), sessionId, useOrgCode);
            List<Long> succeededItemIds = buildResult.getSucceededItemIds();
            if (succeededItemIds.isEmpty()) {
                String message = buildResult.getLastErrorMessage();
                throw new RuntimeException(StringUtils.hasText(message) ? message : "所选流水均无法写入金蝶");
            }

            JSONArray entity = buildResult.getEntity();
            String firstExplanation = buildResult.getFirstExplanation();
            KingdeeVoucherHeaderVO existingHeader = resolveExistingVoucher(
                    succeededItemIds, voucherDate, bankSource,
                    account.getKingdeeUrl(), sessionId, formId);

            KingdeeVoucherSaveResultVO result;
            try {
                if (existingHeader != null && StringUtils.hasText(existingHeader.getVoucherId())) {
                    JSONObject appendModel = new JSONObject();
                    appendModel.put("FVOUCHERID", existingHeader.getVoucherId());
                    appendModel.put("FEntity", entity);
                    result = kingdeeVoucherSaveService.save(
                            account.getKingdeeUrl(), sessionId, formId, appendModel, firstExplanation,
                            voucherGroupName, false);
                    result.setSavedMode("appended");
                    if (!StringUtils.hasText(result.getVoucherNumber())
                            && StringUtils.hasText(existingHeader.getVoucherNumber())) {
                        result.setVoucherNumber(existingHeader.getVoucherNumber());
                    }
                    if (!StringUtils.hasText(result.getVoucherId())) {
                        result.setVoucherId(existingHeader.getVoucherId());
                    }
                } else {
                    JSONObject model = buildNewVoucherModel(voucherDate, orgCompanyCode, voucherGroupNumber, entity);
                    result = kingdeeVoucherSaveService.save(
                            account.getKingdeeUrl(), sessionId, formId, model, firstExplanation,
                            voucherGroupName, true);
                    result.setSavedMode("created");
                }
            } catch (RuntimeException e) {
                KingdeeVoucherSaveResultVO recovered = recoverIfVoucherAlreadyExists(
                        e, account.getKingdeeUrl(), sessionId, formId, voucherDate, bankSource,
                        orgCompanyCode, succeededItemIds);
                if (recovered != null) {
                    return recovered;
                }
                markItemsPushError(succeededItemIds, e.getMessage());
                throw e;
            }

            if (!StringUtils.hasText(result.getVoucherGroup())) {
                result.setVoucherGroup(voucherGroupName);
            }
            assertSavedAsYinVoucher(account.getKingdeeUrl(), sessionId, formId, result, voucherGroupName);
            markItemsPushed(succeededItemIds, result);
            result.setItemCount(succeededItemIds.size());
            return result;
        } catch (IOException e) {
            throw new RuntimeException("金蝶登录失败：" + e.getMessage(), e);
        }
    }

    /**
     * 保存后核对金蝶实际凭证字；若仍是转字则报错，避免本地误标为已写入银字。
     */
    private void assertSavedAsYinVoucher(String kingdeeUrl, String sessionId, String formId,
                                         KingdeeVoucherSaveResultVO result, String expectedGroupName) {
        if (result == null || !StringUtils.hasText(result.getVoucherId())
                || result.getVoucherId().startsWith("EXIST-")) {
            return;
        }
        String actual = resolveVoucherGroupNameFromKingdee(
                kingdeeUrl, sessionId, formId, result.getVoucherId());
        if (isTransferVoucherWord(actual)) {
            throw new RuntimeException("金蝶实际保存为转字（" + actual + result.getVoucherNumber()
                    + "），银行流水禁止写转字。请在金蝶核对凭证字「银」的编码配置后重试");
        }
        String expected = defaultIfBlank(expectedGroupName, "银");
        if (StringUtils.hasText(actual)) {
            result.setVoucherGroup(actual.contains(expected) ? expected : actual);
        } else {
            result.setVoucherGroup(expected);
        }
    }

    private KingdeeVoucherSaveResultVO mergeMultiGroupResults(List<KingdeeVoucherSaveResultVO> results,
                                                              List<String> errors) {
        if (results.isEmpty()) {
            throw new RuntimeException(errors.isEmpty() ? "所选流水均无法写入金蝶" : String.join("；", errors));
        }
        int totalCount = 0;
        List<String> voucherNos = new ArrayList<>();
        for (KingdeeVoucherSaveResultVO result : results) {
            if (result.getItemCount() != null) {
                totalCount += result.getItemCount();
            }
            String word = StringUtils.hasText(result.getVoucherGroup()) ? result.getVoucherGroup() : "";
            if (StringUtils.hasText(result.getVoucherNumber())) {
                voucherNos.add(word + result.getVoucherNumber());
            } else if (StringUtils.hasText(result.getVoucherId())) {
                voucherNos.add(word + result.getVoucherId());
            }
        }
        KingdeeVoucherSaveResultVO merged = new KingdeeVoucherSaveResultVO();
        merged.setSavedMode(results.size() > 1 || !errors.isEmpty() ? "multi" : results.get(0).getSavedMode());
        merged.setItemCount(totalCount);
        merged.setVoucherNumber(voucherNos.isEmpty() ? "-" : String.join("、", voucherNos));
        merged.setVoucherGroup(results.get(0).getVoucherGroup());
        merged.setVoucherId(results.get(0).getVoucherId());
        if (!errors.isEmpty()) {
            merged.setExplanation("部分分组写入失败：" + String.join("；", errors));
        } else {
            merged.setExplanation("按日期/银行分 " + results.size() + " 组写入");
        }
        return merged;
    }

    private KingdeeVoucherEntryBuildResult buildVoucherEntries(List<BankStatement> items,
                                                               String kingdeeUrl,
                                                               String sessionId,
                                                               String useOrgCode) {
        Map<String, String> employeeCache = new HashMap<>();
        Map<String, String> supplierCache = new HashMap<>();
        Map<String, String> bankCache = new HashMap<>();
        Map<String, CreditBank> creditBankCache = new HashMap<>();
        JSONArray entity = new JSONArray();
        String firstExplanation = null;
        List<Long> succeededItemIds = new ArrayList<>();
        String lastErrorMessage = null;

        for (BankStatement item : items) {
            try {
                String explanation = buildExplanation(item);
                String amountText = formatAmount(item.getAmount());
                CreditBank creditBank = creditBankCache.computeIfAbsent(item.getBankSource(),
                        source -> resolveCreditBank(kingdeeUrl, sessionId, source, bankCache));
                entity.addAll(buildEntriesForItem(
                        kingdeeUrl, sessionId, useOrgCode, item, explanation, amountText,
                        creditBank, employeeCache, supplierCache, bankCache));
                clearItemPushError(item.getId());
                succeededItemIds.add(item.getId());
                if (firstExplanation == null) {
                    firstExplanation = explanation;
                }
            } catch (RuntimeException e) {
                markItemPushError(item.getId(), e.getMessage());
                lastErrorMessage = e.getMessage();
                log.warn("银行流水写入金蝶跳过：itemId={}, reason={}", item.getId(), e.getMessage());
            }
        }

        KingdeeVoucherEntryBuildResult result = new KingdeeVoucherEntryBuildResult();
        result.setEntity(entity);
        result.setFirstExplanation(firstExplanation);
        result.setItemCount(succeededItemIds.size());
        result.setSucceededItemIds(succeededItemIds);
        result.setLastErrorMessage(lastErrorMessage);
        return result;
    }

    private JSONArray buildEntriesForItem(String kingdeeUrl, String sessionId, String useOrgCode,
                                          BankStatement item, String explanation, String amountText,
                                          CreditBank creditBank,
                                          Map<String, String> employeeCache,
                                          Map<String, String> supplierCache,
                                          Map<String, String> bankCache) {
        JSONArray entries = new JSONArray();
        String type = item.getVoucherType();
        if (BankStatement.TYPE_EXPENSE.equals(type)) {
            String employeeName = resolveEmployeeName(item);
            String employeeNumber = employeeCache.computeIfAbsent(employeeName,
                    name -> resolveEmployeeNumber(kingdeeUrl, sessionId, name));
            entries.add(buildEmployeeDebitEntry(explanation, amountText, employeeNumber));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        if (BankStatement.TYPE_REPAIR.equals(type)) {
            String payee = resolvePayeeName(item);
            entries.add(buildSupplierDebitEntry(explanation, amountText,
                    fundUsageProperties.getRepairDebitAccount(),
                    resolveSupplierNumber(kingdeeUrl, sessionId, useOrgCode, payee, supplierCache)));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        // 残值费与货款均走应付账款 2202.02（兼容旧类型 RESIDUAL_FEE）
        if (BankStatement.TYPE_MATERIAL.equals(type) || BankStatement.TYPE_RESIDUAL_FEE.equals(type)) {
            String payee = resolvePayeeName(item);
            entries.add(buildSupplierDebitEntry(explanation, amountText,
                    fundUsageProperties.getMaterialDebitAccount(),
                    resolveSupplierNumber(kingdeeUrl, sessionId, useOrgCode, payee, supplierCache)));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        if (BankStatement.TYPE_TAX.equals(type)) {
            entries.add(buildPlainDebitEntry(explanation, amountText, fundUsageProperties.getTaxDebitAccount()));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        if (BankStatement.TYPE_BANK_FEE.equals(type)) {
            String feeAccount = fundUsageProperties.getBankFeeDebitAccount();
            if (!StringUtils.hasText(feeAccount)) {
                throw new RuntimeException("未配置银行手续费科目");
            }
            entries.add(buildPlainDebitEntry(explanation, amountText, feeAccount.trim()));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        if (BankStatement.TYPE_TRANSFER.equals(type)) {
            String targetBankName = resolveTargetBankName(item);
            String transferBankNumber = bankCache.computeIfAbsent(targetBankName,
                    key -> resolveBankNumber(kingdeeUrl, sessionId, key));
            String debitAccount = fundUsageProperties.resolveTransferDebitAccount(targetBankName);
            entries.add(buildBankDebitEntry(explanation, amountText, debitAccount, transferBankNumber));
            entries.add(buildBankCreditEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            return entries;
        }
        if (BankStatement.TYPE_PART_INCOME.equals(type)) {
            String creditAccount = fundUsageProperties.getPartIncomeCreditAccount();
            if (!StringUtils.hasText(creditAccount)) {
                throw new RuntimeException("未配置配件收入科目");
            }
            entries.add(buildBankDebitEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            entries.add(buildPlainCreditEntry(explanation, amountText, creditAccount.trim()));
            return entries;
        }
        if (BankStatement.TYPE_RECEIVABLE.equals(type)) {
            String creditAccount = fundUsageProperties.getReceivableCreditAccount();
            if (!StringUtils.hasText(creditAccount)) {
                throw new RuntimeException("未配置收到应收科目");
            }
            entries.add(buildBankDebitEntry(explanation, amountText,
                    creditBank.accountCode, creditBank.bankNumber));
            entries.add(buildPlainCreditEntry(explanation, amountText, creditAccount.trim()));
            return entries;
        }
        throw new RuntimeException("不支持的业务类型：" + type);
    }

    private String buildExplanation(BankStatement item) {
        String amountText = formatAmount(item.getAmount());
        String type = item.getVoucherType();
        if (BankStatement.TYPE_EXPENSE.equals(type)) {
            return "支付" + resolveEmployeeName(item) + amountText + "元。";
        }
        if (BankStatement.TYPE_TAX.equals(type) || BankStatement.TYPE_BANK_FEE.equals(type)) {
            String reason = firstNonBlank(item.getPurpose(), item.getSummary(), item.getRemark());
            if (StringUtils.hasText(reason)) {
                String trimmed = reason.trim();
                if (trimmed.endsWith("。") || trimmed.endsWith(".")) {
                    return trimmed;
                }
                return trimmed + "。";
            }
            return BankStatement.TYPE_BANK_FEE.equals(type)
                    ? ("支付手续费" + amountText + "元。")
                    : ("缴纳税款" + amountText + "元。");
        }
        if (BankStatement.TYPE_TRANSFER.equals(type)) {
            return "转入" + extractBankShortName(resolveTargetBankName(item)) + amountText + "元。";
        }
        if (BankStatement.TYPE_PART_INCOME.equals(type)) {
            return "收配件款" + amountText + "元。";
        }
        if (BankStatement.TYPE_RECEIVABLE.equals(type)) {
            String reason = firstNonBlank(item.getPurpose(), item.getSummary(), item.getRemark());
            String payee = resolvePayeeName(item);
            if (StringUtils.hasText(reason) && !"收款方".equals(payee)) {
                return "收" + payee + reason.trim() + amountText + "元。";
            }
            if (StringUtils.hasText(reason)) {
                String trimmed = reason.trim();
                if (trimmed.endsWith("。") || trimmed.endsWith(".")) {
                    return trimmed;
                }
                return "收" + trimmed + amountText + "元。";
            }
            return "收" + payee + amountText + "元。";
        }
        String reason = firstNonBlank(item.getPurpose(), item.getSummary(), item.getRemark());
        String payee = resolvePayeeName(item);
        // 残值费（含旧类型 RESIDUAL_FEE）：摘要「支付姓名金额元。」——给谁付款
        if (BankStatement.TYPE_RESIDUAL_FEE.equals(type)
                || (BankStatement.TYPE_MATERIAL.equals(type)
                && BankStatementService.isResidualFeeRow(item))) {
            return "支付" + payee + amountText + "元。";
        }
        // 晋商支出：摘要统一「支付姓名金额元。」
        if (BankStatement.SOURCE_JINSHANG.equals(item.getBankSource())
                && (BankStatement.TYPE_MATERIAL.equals(type) || BankStatement.TYPE_REPAIR.equals(type))) {
            return "支付" + payee + amountText + "元。";
        }
        // 货款类：摘要「支付张微林货款…元。」
        if (BankStatement.TYPE_MATERIAL.equals(type) && StringUtils.hasText(reason) && reason.contains("货款")) {
            return "支付" + payee + "货款" + amountText + "元。";
        }
        if (StringUtils.hasText(reason) && !"收款方".equals(payee)) {
            return "支付" + payee + reason.trim() + amountText + "元。";
        }
        if (StringUtils.hasText(reason)) {
            String trimmed = reason.trim();
            if (trimmed.endsWith("。") || trimmed.endsWith(".")) {
                return trimmed;
            }
            return trimmed + amountText + "元。";
        }
        return "支付" + payee + amountText + "元。";
    }

    private String resolveEmployeeName(BankStatement item) {
        if (StringUtils.hasText(item.getEmployeeName())) {
            return item.getEmployeeName().trim();
        }
        if (StringUtils.hasText(item.getSuggestedEmployeeName())) {
            return item.getSuggestedEmployeeName().trim();
        }
        if (StringUtils.hasText(item.getCounterpartyName())) {
            return item.getCounterpartyName().trim();
        }
        throw new RuntimeException("费用报销类型需要员工姓名");
    }

    private String resolvePayeeName(BankStatement item) {
        if (StringUtils.hasText(item.getPayeeOverride())) {
            return item.getPayeeOverride().trim();
        }
        if (StringUtils.hasText(item.getCounterpartyName())) {
            return item.getCounterpartyName().trim();
        }
        return "收款方";
    }

    private String resolveTargetBankName(BankStatement item) {
        if (StringUtils.hasText(item.getTargetBankName())) {
            return item.getTargetBankName().trim();
        }
        if (StringUtils.hasText(item.getCounterpartyBankName())) {
            return item.getCounterpartyBankName().trim();
        }
        String text = firstNonBlank(item.getRemark(), item.getSummary(), item.getPurpose(), item.getReceiptInfo());
        if (StringUtils.hasText(text)) {
            if (text.contains("晋商")) {
                return "晋商银行";
            }
            if (text.contains("工商")) {
                return "工商银行";
            }
        }
        return BankStatement.SOURCE_ICBC.equals(item.getBankSource()) ? "晋商银行" : "工商银行";
    }

    private CreditBank resolveCreditBank(String kingdeeUrl, String sessionId, String bankSource,
                                         Map<String, String> bankCache) {
        CreditBank creditBank = new CreditBank();
        if (BankStatement.SOURCE_JINSHANG.equals(bankSource)) {
            creditBank.accountCode = fundUsageProperties.resolveTransferDebitAccount("晋商银行");
            creditBank.bankNumber = bankCache.computeIfAbsent("晋商银行",
                    key -> resolveBankNumber(kingdeeUrl, sessionId, key));
            return creditBank;
        }
        creditBank.accountCode = fundUsageProperties.getCreditAccount();
        String resolved = fundUsageProperties.resolveBankDimensionNumber();
        if (!StringUtils.hasText(resolved)) {
            resolved = expenseProperties.resolveBankDimensionNumber(null);
        }
        if (!StringUtils.hasText(resolved)) {
            throw new RuntimeException("未配置工商银行核算维度编码");
        }
        creditBank.bankNumber = resolved.trim();
        return creditBank;
    }

    private String resolveEmployeeNumber(String kingdeeUrl, String sessionId, String employeeName) {
        String queried = kingdeeVoucherQueryService.findEmployeeNumberByName(kingdeeUrl, sessionId, employeeName);
        if (!StringUtils.hasText(queried)) {
            throw new RuntimeException("未在金蝶员工档案中找到「" + employeeName + "」对应的员工编码");
        }
        return queried.trim();
    }

    private String resolveSupplierNumber(String kingdeeUrl, String sessionId, String useOrgCode,
                                         String payeeName, Map<String, String> supplierCache) {
        if (!StringUtils.hasText(payeeName)) {
            throw new RuntimeException("收款单位不能为空，无法匹配供应商核算维度");
        }
        String trimmed = payeeName.trim();
        return supplierCache.computeIfAbsent(trimmed, name -> {
            String queried = kingdeeSupplierQueryService.findSupplierNumberByName(
                    kingdeeUrl, sessionId, name, useOrgCode);
            if (!StringUtils.hasText(queried)) {
                throw new RuntimeException("未在金蝶供应商档案中找到与「" + name + "」匹配的供应商编码");
            }
            return queried.trim();
        });
    }

    private String resolveBankNumber(String kingdeeUrl, String sessionId, String bankName) {
        String queried = kingdeeVoucherQueryService.findBankNumberByName(kingdeeUrl, sessionId, bankName);
        if (!StringUtils.hasText(queried)) {
            throw new RuntimeException("未在金蝶银行档案中找到与「" + bankName + "」匹配的核算维度编码");
        }
        return queried.trim();
    }

    private void validatePushable(BankStatement item) {
        boolean incomeType = BankStatement.TYPE_PART_INCOME.equals(item.getVoucherType())
                || BankStatement.TYPE_RECEIVABLE.equals(item.getVoucherType());
        if (incomeType) {
            if (!BankStatement.DIRECTION_IN.equals(item.getDirection())) {
                throw new RuntimeException("配件收入/收到应收须为收入流水");
            }
        } else if (!BankStatement.DIRECTION_OUT.equals(item.getDirection())) {
            throw new RuntimeException("仅支出流水或收入类流水可写入金蝶");
        }
        if (item.getAmount() == null || item.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new RuntimeException("金额必须大于0");
        }
        if (!StringUtils.hasText(item.getVoucherType())) {
            throw new RuntimeException("请先选择业务类型后再写入金蝶");
        }
        if (item.getKingdeeExistStatus() != null && item.getKingdeeExistStatus() == 1) {
            String word = StringUtils.hasText(item.getKingdeeExistVoucherWord())
                    ? item.getKingdeeExistVoucherWord() : "银";
            String no = StringUtils.hasText(item.getKingdeeExistVoucherNo())
                    ? item.getKingdeeExistVoucherNo() : "";
            throw new RuntimeException("金蝶已存在该流水，凭证：" + word + no + "，无需重复写入");
        }
        if (StringUtils.hasText(item.getKingdeeVoucherId())) {
            String voucherNo = StringUtils.hasText(item.getKingdeeVoucherNo())
                    ? item.getKingdeeVoucherNo() : item.getKingdeeVoucherId();
            throw new RuntimeException("该流水已写入金蝶，凭证号：" + voucherNo);
        }
    }

    private LocalDate resolveVoucherDate(BankStatement item) {
        if (item.getTradeTime() != null) {
            return item.getTradeTime().toLocalDate();
        }
        return LocalDate.now();
    }

    private KingdeeVoucherHeaderVO resolveExistingVoucher(List<Long> excludeItemIds,
                                                          LocalDate importDate,
                                                          String bankSource,
                                                          String kingdeeUrl,
                                                          String sessionId,
                                                          String formId) {
        // 仅追加到同日同银行的「银」字凭证；旧残值费误写入的转字一律跳过，避免继续往转字追加
        return findPushedYinVoucherForDateAndBank(
                excludeItemIds, importDate, bankSource, kingdeeUrl, sessionId, formId);
    }

    public KingdeeVoucherHeaderVO findPushedYinVoucherForDateAndBank(List<Long> excludeItemIds,
                                                                    LocalDate importDate,
                                                                    String bankSource,
                                                                    String kingdeeUrl,
                                                                    String sessionId,
                                                                    String formId) {
        LambdaQueryWrapper<BankStatement> wrapper = new LambdaQueryWrapper<BankStatement>()
                .eq(BankStatement::getBankSource, bankSource)
                .isNotNull(BankStatement::getKingdeeVoucherId)
                .ne(BankStatement::getKingdeeVoucherId, "")
                .notLike(BankStatement::getKingdeeVoucherId, "EXIST-%")
                .apply("DATE(trade_time) = {0}", importDate)
                .orderByAsc(BankStatement::getId)
                .last("LIMIT 30");
        if (excludeItemIds != null && !excludeItemIds.isEmpty()) {
            wrapper.notIn(BankStatement::getId, excludeItemIds);
        }
        List<BankStatement> existings = bankStatementMapper.selectList(wrapper);
        if (existings == null || existings.isEmpty()) {
            return null;
        }
        String expected = defaultIfBlank(fundUsageProperties.getVoucherGroup(), "银");
        for (BankStatement existing : existings) {
            if (!StringUtils.hasText(existing.getKingdeeVoucherId())) {
                continue;
            }
            String groupName = resolveVoucherGroupNameFromKingdee(
                    kingdeeUrl, sessionId, formId, existing.getKingdeeVoucherId());
            if (isTransferVoucherWord(groupName)) {
                log.warn("同日银行流水曾写入转字，清除本地写入标记并跳过追加：date={}, bank={}, voucherId={}, word={}",
                        importDate, bankSource, existing.getKingdeeVoucherId(), groupName);
                clearWrongTransferPushMark(existing.getKingdeeVoucherId(), bankSource);
                continue;
            }
            if (StringUtils.hasText(groupName) && !groupName.contains(expected) && !"银".equals(groupName)) {
                log.warn("同日已有非银字凭证，跳过追加：date={}, bank={}, voucherId={}, word={}",
                        importDate, bankSource, existing.getKingdeeVoucherId(), groupName);
                continue;
            }
            KingdeeVoucherHeaderVO header = new KingdeeVoucherHeaderVO();
            header.setVoucherId(existing.getKingdeeVoucherId());
            header.setVoucherNumber(existing.getKingdeeVoucherNo());
            header.setVoucherGroupName(StringUtils.hasText(groupName) ? groupName : expected);
            return header;
        }
        return null;
    }

    private String resolveVoucherGroupNameFromKingdee(String kingdeeUrl, String sessionId,
                                                      String formId, String voucherId) {
        try {
            JSONObject model = kingdeeVoucherSaveService.view(kingdeeUrl, sessionId, formId, voucherId);
            if (model == null) {
                return null;
            }
            String name = model.getString("FVOUCHERGROUPID_FName");
            if (!StringUtils.hasText(name)) {
                name = model.getString("FVOUCHERGROUPID.FName");
            }
            if (!StringUtils.hasText(name)) {
                JSONObject group = model.getJSONObject("FVOUCHERGROUPID");
                if (group != null) {
                    name = group.getString("FName");
                    if (!StringUtils.hasText(name)) {
                        name = group.getString("Name");
                    }
                }
            }
            return StringUtils.hasText(name) ? name.trim() : null;
        } catch (Exception e) {
            log.warn("查看金蝶凭证字失败 voucherId={}：{}", voucherId, e.getMessage());
            return null;
        }
    }

    private static boolean isTransferVoucherWord(String groupName) {
        if (!StringUtils.hasText(groupName)) {
            return false;
        }
        String word = groupName.trim();
        return "转".equals(word) || word.contains("转");
    }

    /** 银行流水误挂在转字上时，清本地写入状态，便于重写银字（金蝶侧转字需财务自行处理）。 */
    private void clearWrongTransferPushMark(String voucherId, String bankSource) {
        if (!StringUtils.hasText(voucherId)) {
            return;
        }
        bankStatementMapper.update(null, new LambdaUpdateWrapper<BankStatement>()
                .eq(BankStatement::getKingdeeVoucherId, voucherId)
                .eq(StringUtils.hasText(bankSource), BankStatement::getBankSource, bankSource)
                .set(BankStatement::getKingdeeVoucherId, null)
                .set(BankStatement::getKingdeeVoucherNo, null)
                .set(BankStatement::getKingdeeExistVoucherWord, "转")
                .set(BankStatement::getKingdeePushError,
                        "曾误写入转字凭证，已清除本地写入状态；请重新「写入金蝶」（银字）。金蝶中的转字请财务核对后处理"));
    }

    private KingdeeVoucherSaveResultVO recoverIfVoucherAlreadyExists(RuntimeException error,
                                                                     String kingdeeUrl,
                                                                     String sessionId,
                                                                     String formId,
                                                                     LocalDate voucherDate,
                                                                     String bankSource,
                                                                     String orgCompanyCode,
                                                                     List<Long> itemIds) {
        if (!kingdeeVoucherQueryService.isDataConflictError(error.getMessage())) {
            return null;
        }
        KingdeeVoucherHeaderVO localHeader = findPushedYinVoucherForDateAndBank(
                itemIds, voucherDate, bankSource, kingdeeUrl, sessionId, formId);
        if (localHeader != null && StringUtils.hasText(localHeader.getVoucherId())) {
            KingdeeVoucherSaveResultVO result = new KingdeeVoucherSaveResultVO();
            result.setVoucherId(localHeader.getVoucherId());
            result.setVoucherNumber(localHeader.getVoucherNumber());
            result.setVoucherGroup(defaultIfBlank(fundUsageProperties.getVoucherGroup(), "银"));
            result.setSavedMode("synced");
            markItemsPushed(itemIds, result);
            result.setItemCount(itemIds.size());
            return result;
        }
        KingdeeVoucherHeaderVO header = kingdeeVoucherQueryService.findVoucherHeaderForRecovery(
                kingdeeUrl, sessionId, formId,
                voucherDate.format(DATE_FORMATTER),
                fundUsageProperties.getVoucherGroup(),
                orgCompanyCode,
                error.getMessage());
        if (header == null || !StringUtils.hasText(header.getVoucherId())) {
            return null;
        }
        if (isTransferVoucherWord(header.getVoucherGroupName())) {
            log.warn("冲突恢复命中转字凭证，银行流水不采用：voucherId={}", header.getVoucherId());
            return null;
        }
        KingdeeVoucherSaveResultVO result = new KingdeeVoucherSaveResultVO();
        result.setVoucherId(header.getVoucherId());
        result.setVoucherNumber(header.getVoucherNumber());
        result.setVoucherGroup(defaultIfBlank(fundUsageProperties.getVoucherGroup(), "银"));
        result.setSavedMode("synced");
        markItemsPushed(itemIds, result);
        result.setItemCount(itemIds.size());
        log.info("金蝶凭证已存在，已同步本地写入状态：date={}, bank={}, voucherNo={}, count={}",
                voucherDate, bankSource, header.getVoucherNumber(), itemIds.size());
        return result;
    }

    public void markItemsPushed(List<Long> itemIds, KingdeeVoucherSaveResultVO result) {
        String yin = defaultIfBlank(fundUsageProperties.getVoucherGroup(), "银");
        if (result != null && !StringUtils.hasText(result.getVoucherGroup())) {
            result.setVoucherGroup(yin);
        }
        for (Long itemId : itemIds) {
            bankStatementMapper.update(null, new LambdaUpdateWrapper<BankStatement>()
                    .eq(BankStatement::getId, itemId)
                    .set(BankStatement::getKingdeeVoucherId, result.getVoucherId())
                    .set(BankStatement::getKingdeeVoucherNo, result.getVoucherNumber())
                    .set(BankStatement::getKingdeeExistVoucherWord, yin)
                    .set(BankStatement::getKingdeePushError, null));
        }
    }

    public void markItemPushError(Long itemId, String errorMessage) {
        if (itemId == null || !StringUtils.hasText(errorMessage)) {
            return;
        }
        BankStatement update = new BankStatement();
        update.setId(itemId);
        update.setKingdeePushError(truncateError(errorMessage));
        bankStatementMapper.updateById(update);
    }

    public void markItemsPushError(List<Long> itemIds, String errorMessage) {
        if (itemIds == null || itemIds.isEmpty() || !StringUtils.hasText(errorMessage)) {
            return;
        }
        String truncated = truncateError(errorMessage);
        for (Long itemId : itemIds) {
            markItemPushError(itemId, truncated);
        }
    }

    private void clearItemPushError(Long itemId) {
        BankStatement existing = bankStatementMapper.selectById(itemId);
        if (existing != null && StringUtils.hasText(existing.getKingdeePushError())) {
            bankStatementMapper.update(null, new LambdaUpdateWrapper<BankStatement>()
                    .eq(BankStatement::getId, itemId)
                    .set(BankStatement::getKingdeePushError, null));
        }
    }

    private List<PendingGroup> listPendingGroups(LocalDate endDateInclusive) {
        List<BankStatement> items = bankStatementMapper.selectList(
                new LambdaQueryWrapper<BankStatement>()
                        .and(w -> w.eq(BankStatement::getDirection, BankStatement.DIRECTION_OUT)
                                .or()
                                .in(BankStatement::getVoucherType,
                                        BankStatement.TYPE_PART_INCOME, BankStatement.TYPE_RECEIVABLE))
                        .isNotNull(BankStatement::getVoucherType)
                        .ne(BankStatement::getVoucherType, "")
                        .and(w -> w.isNull(BankStatement::getKingdeeVoucherId)
                                .or().eq(BankStatement::getKingdeeVoucherId, ""))
                        .and(w -> w.isNull(BankStatement::getKingdeeExistStatus)
                                .or().ne(BankStatement::getKingdeeExistStatus, 1))
                        .apply("DATE(trade_time) <= {0}", endDateInclusive)
                        .orderByAsc(BankStatement::getTradeTime)
                        .orderByAsc(BankStatement::getId));

        Map<String, PendingGroup> groupMap = new HashMap<>();
        Set<String> order = new LinkedHashSet<>();
        for (BankStatement item : items) {
            if (item.getAmount() == null || item.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            LocalDate date = resolveVoucherDate(item);
            String key = date + "|" + item.getBankSource();
            order.add(key);
            PendingGroup group = groupMap.computeIfAbsent(key, k -> {
                PendingGroup g = new PendingGroup();
                g.voucherDate = date;
                g.bankSource = item.getBankSource();
                g.itemIds = new ArrayList<>();
                return g;
            });
            group.itemIds.add(item.getId());
        }
        List<PendingGroup> result = new ArrayList<>();
        for (String key : order) {
            result.add(groupMap.get(key));
        }
        return result;
    }

    /**
     * 银行流水固定用「银」字：必须按名称查到编码；配置里的 PZZ* 仅在名称校验通过后才可用。
     */
    private String resolveVoucherGroupNumber(String kingdeeUrl, String sessionId) {
        String groupName = defaultIfBlank(fundUsageProperties.getVoucherGroup(), "银");
        String queried = kingdeeVoucherQueryService.findVoucherGroupNumberByName(
                kingdeeUrl, sessionId, groupName);
        if (StringUtils.hasText(queried)) {
            return queried.trim();
        }
        String configured = fundUsageProperties.getVoucherGroupNumber();
        if (StringUtils.hasText(configured)) {
            String configuredName = kingdeeVoucherQueryService.findVoucherGroupNameByNumber(
                    kingdeeUrl, sessionId, configured.trim());
            if (StringUtils.hasText(configuredName)
                    && (configuredName.contains(groupName) || "银".equals(configuredName.trim()))) {
                log.warn("未按名称查到凭证字「{}」，已用配置编码 {}（名称={}）",
                        groupName, configured, configuredName);
                return configured.trim();
            }
            throw new RuntimeException("配置的凭证字编码 " + configured
                    + " 对应名称是「" + defaultIfBlank(configuredName, "未知")
                    + "」，不是「" + groupName + "」。银行流水只能写银字，请修正 kingdee.fund-usage.voucher-group-number");
        }
        throw new RuntimeException("未在金蝶凭证字中找到「" + groupName + "」，银行流水只能写银字");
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

    private JSONObject buildEmployeeDebitEntry(String explanation, String amountText, String employeeNumber) {
        JSONObject entry = new JSONObject();
        entry.put("FEntryID", 0);
        entry.put("FEXPLANATION", explanation);
        entry.put("FACCOUNTID", buildNumberObject(expenseProperties.getDebitAccount()));
        applyCurrencyFields(entry);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        JSONObject detailId = new JSONObject();
        detailId.put(expenseProperties.getEmployeeDimensionKey(), buildNumberObject(employeeNumber));
        entry.put("FDetailID", detailId);
        return entry;
    }

    private JSONObject buildSupplierDebitEntry(String explanation, String amountText,
                                               String accountCode, String supplierNumber) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        JSONObject detailId = new JSONObject();
        detailId.put(fundUsageProperties.getSupplierDimensionKey(), buildNumberObject(supplierNumber));
        entry.put("FDetailID", detailId);
        return entry;
    }

    private JSONObject buildPlainDebitEntry(String explanation, String amountText, String accountCode) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        return entry;
    }

    private JSONObject buildResidualFeeDebitEntry(String explanation, String amountText,
                                                  String accountCode, String unitNumber) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        entry.put("FAMOUNTFOR", amountText);
        entry.put("FUnitId", buildNumberObject(unitNumber));
        // 1403.03.01 数量金额核算：金蝶校验 数量×单价≈金额；流水无吨位时勿传 0
        String qtyCfg = fundUsageProperties.getResidualFeeQty();
        BigDecimal qty = parsePositiveDecimal(qtyCfg);
        BigDecimal amount = parsePositiveDecimal(amountText);
        if (qty == null || amount == null) {
            entry.put("FQty", "1");
            entry.put("FPrice", amountText);
        } else {
            entry.put("FQty", qty.stripTrailingZeros().toPlainString());
            entry.put("FPrice", amount.divide(qty, 6, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString());
        }
        return entry;
    }

    private BigDecimal parsePositiveDecimal(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        try {
            BigDecimal value = new BigDecimal(raw.trim());
            return value.compareTo(BigDecimal.ZERO) > 0 ? value : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String resolveResidualFeeUnitNumber(String kingdeeUrl, String sessionId) {
        if (StringUtils.hasText(fundUsageProperties.getResidualFeeUnitNumber())) {
            return fundUsageProperties.getResidualFeeUnitNumber().trim();
        }
        String unitName = defaultIfBlank(fundUsageProperties.getResidualFeeUnitName(), "吨");
        String queried = kingdeeVoucherQueryService.findUnitNumberByName(kingdeeUrl, sessionId, unitName);
        if (!StringUtils.hasText(queried)) {
            throw new RuntimeException("未在金蝶计量单位中找到「" + unitName
                    + "」，请配置 kingdee.voucher.fund-usage.residual-fee-unit-number");
        }
        return queried.trim();
    }

    private JSONObject buildPlainCreditEntry(String explanation, String amountText, String accountCode) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", 0);
        entry.put("FCREDIT", amountText);
        return entry;
    }

    private JSONObject buildBankDebitEntry(String explanation, String amountText,
                                           String accountCode, String bankNumber) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", amountText);
        entry.put("FCREDIT", 0);
        JSONObject detailId = new JSONObject();
        detailId.put(fundUsageProperties.getBankDimensionKey(), buildNumberObject(bankNumber));
        entry.put("FDetailID", detailId);
        return entry;
    }

    private JSONObject buildBankCreditEntry(String explanation, String amountText,
                                            String accountCode, String bankNumber) {
        JSONObject entry = buildBaseEntry(explanation, accountCode);
        entry.put("FDEBIT", 0);
        entry.put("FCREDIT", amountText);
        JSONObject detailId = new JSONObject();
        detailId.put(fundUsageProperties.getBankDimensionKey(), buildNumberObject(bankNumber));
        entry.put("FDetailID", detailId);
        return entry;
    }

    private JSONObject buildBaseEntry(String explanation, String accountCode) {
        JSONObject entry = new JSONObject();
        entry.put("FEntryID", 0);
        entry.put("FEXPLANATION", explanation);
        entry.put("FACCOUNTID", buildNumberObject(accountCode));
        applyCurrencyFields(entry);
        return entry;
    }

    private void applyCurrencyFields(JSONObject entry) {
        entry.put("FCURRENCYID", buildNumberObject(fundUsageProperties.getCurrencyId()));
        entry.put("FEXCHANGERATETYPE", buildNumberObject(fundUsageProperties.getExchangeRateType()));
        entry.put("FEXCHANGERATE", fundUsageProperties.getExchangeRate());
    }

    private JSONObject buildNumberObject(String number) {
        JSONObject obj = new JSONObject();
        obj.put("FNumber", number);
        return obj;
    }

    private String extractBankShortName(String bankName) {
        if (!StringUtils.hasText(bankName)) {
            return "目标银行";
        }
        String trimmed = bankName.trim();
        if (trimmed.contains("晋商")) {
            return "晋商银行";
        }
        if (trimmed.contains("工商")) {
            return "工商银行";
        }
        if (trimmed.length() > 8) {
            return trimmed.substring(0, 8);
        }
        return trimmed;
    }

    private String formatAmount(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private String truncateError(String errorMessage) {
        String trimmed = errorMessage.trim();
        return trimmed.length() > 500 ? trimmed.substring(0, 500) : trimmed;
    }

    private KingdeeAccountConfig resolveAccount(Long accountId) {
        if (accountId != null) {
            return kingdeeAccountConfigService.resolveForLogin(accountId);
        }
        KingdeeAccountConfig defaultAccount = kingdeeAccountConfigService.getDefaultAccount();
        if (defaultAccount == null) {
            throw new RuntimeException("未配置默认金蝶账号，请先设置默认账号或指定 accountId");
        }
        return defaultAccount;
    }

    private String defaultIfBlank(String value, String fallback) {
        return StringUtils.hasText(value) ? value : fallback;
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String value : values) {
            if (StringUtils.hasText(value)) {
                return value.trim();
            }
        }
        return null;
    }

    private static class CreditBank {
        private String accountCode;
        private String bankNumber;
    }

    private static class PendingGroup {
        private LocalDate voucherDate;
        private String bankSource;
        private List<Long> itemIds;
    }
}
