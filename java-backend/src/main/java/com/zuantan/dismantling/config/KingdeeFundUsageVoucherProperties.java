package com.zuantan.dismantling.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
@ConfigurationProperties(prefix = "kingdee.voucher.fund-usage")
public class KingdeeFundUsageVoucherProperties {

    private String formId = "GL_VOUCHER";
    private String voucherGroup = "\u94f6";
    private String voucherGroupNumber = "PZZ2";
    private String creditAccount = "1002.09";
    private String bankDimensionNumber = "YH01";
    private String bankDimensionKey = "FDETAILID__FFLEX14";
    private String supplierDimensionKey = "FDETAILID__FFLEX4";
    private String currencyId = "PRE001";
    private String exchangeRateType = "HLTX01_SYS";
    private String exchangeRate = "1";

    /** 其他支付/供应商往来（含修理费备品备件） */
    private String repairDebitAccount = "2241.01";
    /** 应付账款-明细应付款（货款等） */
    private String materialDebitAccount = "2202.02";
    private String taxDebitAccount = "2221.16";
    /** 财务费用-手续费 */
    private String bankFeeDebitAccount = "6603.04";
    private String transferDebitAccount = "1002.14";
    /** 配件收入贷方科目（收单归集） */
    private String partIncomeCreditAccount = "6001.02";
    /** 收到应收（货款/废钢/定金等收入） */
    private String receivableCreditAccount = "1122.01";
    /** 车辆残值费借方科目（数量金额核算须带单位；银行流水凭证字仍为银） */
    private String residualFeeDebitAccount = "1403.03.01";
    /** 已废弃：银行流水残值费也写银字；转字仅用于台账转字号。保留配置兼容旧 yml。 */
    private String residualFeeVoucherGroup = "银";
    /**
     * 残值费借方计量单位编码。
     * 金蝶历史转字借 1403.03.01 均用 T（名称「吨」）；同名还有 ton/001，勿按名称盲查。
     */
    private String residualFeeUnitNumber = "T";
    /** 残值费借方计量单位名称；仅在 unitNumber 为空时用于 BD_UNIT 查询 */
    private String residualFeeUnitName = "吨";
    /** 残值费数量；空或≤0 时按数量=1、单价=金额写入（流水无吨位） */
    private String residualFeeQty = "";

    private Map<String, String> transferBankDebitAccountMap = new LinkedHashMap<>();

    public String getFormId() {
        return formId;
    }

    public void setFormId(String formId) {
        this.formId = formId;
    }

    public String getVoucherGroup() {
        return voucherGroup;
    }

    public void setVoucherGroup(String voucherGroup) {
        this.voucherGroup = voucherGroup;
    }

    public String getVoucherGroupNumber() {
        return voucherGroupNumber;
    }

    public void setVoucherGroupNumber(String voucherGroupNumber) {
        this.voucherGroupNumber = voucherGroupNumber;
    }

    public String resolveVoucherGroupNumber(String resolvedNumber) {
        if (StringUtils.hasText(resolvedNumber)) {
            return resolvedNumber.trim();
        }
        if (StringUtils.hasText(voucherGroupNumber)) {
            return voucherGroupNumber.trim();
        }
        return voucherGroup;
    }

    public String getCreditAccount() {
        return creditAccount;
    }

    public void setCreditAccount(String creditAccount) {
        this.creditAccount = creditAccount;
    }

    public String getBankDimensionNumber() {
        return bankDimensionNumber;
    }

    public void setBankDimensionNumber(String bankDimensionNumber) {
        this.bankDimensionNumber = bankDimensionNumber;
    }

    public String resolveBankDimensionNumber() {
        if (StringUtils.hasText(bankDimensionNumber)) {
            return bankDimensionNumber.trim();
        }
        return null;
    }

    public String getBankDimensionKey() {
        return bankDimensionKey;
    }

    public void setBankDimensionKey(String bankDimensionKey) {
        this.bankDimensionKey = bankDimensionKey;
    }

    public String getSupplierDimensionKey() {
        return supplierDimensionKey;
    }

    public void setSupplierDimensionKey(String supplierDimensionKey) {
        this.supplierDimensionKey = supplierDimensionKey;
    }

    public String getCurrencyId() {
        return currencyId;
    }

    public void setCurrencyId(String currencyId) {
        this.currencyId = currencyId;
    }

    public String getExchangeRateType() {
        return exchangeRateType;
    }

    public void setExchangeRateType(String exchangeRateType) {
        this.exchangeRateType = exchangeRateType;
    }

    public String getExchangeRate() {
        return exchangeRate;
    }

    public void setExchangeRate(String exchangeRate) {
        this.exchangeRate = exchangeRate;
    }

    public String getRepairDebitAccount() {
        return repairDebitAccount;
    }

    public void setRepairDebitAccount(String repairDebitAccount) {
        this.repairDebitAccount = repairDebitAccount;
    }

    public String getMaterialDebitAccount() {
        return materialDebitAccount;
    }

    public void setMaterialDebitAccount(String materialDebitAccount) {
        this.materialDebitAccount = materialDebitAccount;
    }

    public String getTaxDebitAccount() {
        return taxDebitAccount;
    }

    public void setTaxDebitAccount(String taxDebitAccount) {
        this.taxDebitAccount = taxDebitAccount;
    }

    public String getBankFeeDebitAccount() {
        return bankFeeDebitAccount;
    }

    public void setBankFeeDebitAccount(String bankFeeDebitAccount) {
        this.bankFeeDebitAccount = bankFeeDebitAccount;
    }

    public String getTransferDebitAccount() {
        return transferDebitAccount;
    }

    public void setTransferDebitAccount(String transferDebitAccount) {
        this.transferDebitAccount = transferDebitAccount;
    }

    public String getPartIncomeCreditAccount() {
        return partIncomeCreditAccount;
    }

    public void setPartIncomeCreditAccount(String partIncomeCreditAccount) {
        this.partIncomeCreditAccount = partIncomeCreditAccount;
    }

    public String getReceivableCreditAccount() {
        return receivableCreditAccount;
    }

    public void setReceivableCreditAccount(String receivableCreditAccount) {
        this.receivableCreditAccount = receivableCreditAccount;
    }

    public String getResidualFeeDebitAccount() {
        return residualFeeDebitAccount;
    }

    public void setResidualFeeDebitAccount(String residualFeeDebitAccount) {
        this.residualFeeDebitAccount = residualFeeDebitAccount;
    }

    public String getResidualFeeVoucherGroup() {
        return residualFeeVoucherGroup;
    }

    public void setResidualFeeVoucherGroup(String residualFeeVoucherGroup) {
        this.residualFeeVoucherGroup = residualFeeVoucherGroup;
    }

    public String getResidualFeeUnitNumber() {
        return residualFeeUnitNumber;
    }

    public void setResidualFeeUnitNumber(String residualFeeUnitNumber) {
        this.residualFeeUnitNumber = residualFeeUnitNumber;
    }

    public String getResidualFeeUnitName() {
        return residualFeeUnitName;
    }

    public void setResidualFeeUnitName(String residualFeeUnitName) {
        this.residualFeeUnitName = residualFeeUnitName;
    }

    public String getResidualFeeQty() {
        return residualFeeQty;
    }

    public void setResidualFeeQty(String residualFeeQty) {
        this.residualFeeQty = residualFeeQty;
    }

    public Map<String, String> getTransferBankDebitAccountMap() {
        return transferBankDebitAccountMap;
    }

    public void setTransferBankDebitAccountMap(Map<String, String> transferBankDebitAccountMap) {
        this.transferBankDebitAccountMap = transferBankDebitAccountMap;
    }

    public String resolveTransferDebitAccount(String bankName) {
        if (StringUtils.hasText(bankName) && transferBankDebitAccountMap != null) {
            for (Map.Entry<String, String> entry : transferBankDebitAccountMap.entrySet()) {
                if (bankName.contains(entry.getKey()) && StringUtils.hasText(entry.getValue())) {
                    return entry.getValue().trim();
                }
            }
        }
        return transferDebitAccount;
    }
}
