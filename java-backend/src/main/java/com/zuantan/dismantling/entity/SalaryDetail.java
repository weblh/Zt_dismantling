package com.zuantan.dismantling.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("salary_detail")
public class SalaryDetail {

    /** 未发送 */
    public static final int NOTIFY_NONE = 0;
    /** 已发送 */
    public static final int NOTIFY_SENT = 1;
    /** 发送失败 / 未匹配钉钉 */
    public static final int NOTIFY_FAIL = 2;

    @TableId(type = IdType.AUTO)
    private Long id;
    /** yyyy-MM，如 2026-09 */
    private String periodYearMonth;
    /** 展示用期间，如 2026年09月 */
    private String periodLabel;
    private String monthLabel;
    private String department;
    private String position;
    private String employeeName;
    private BigDecimal baseSalary;
    private BigDecimal shouldAttend;
    private BigDecimal publicHolidayDays;
    private BigDecimal actualAttend;
    private BigDecimal fullAttendanceBonus;
    private BigDecimal overtimePerformance;
    private BigDecimal dismantlingPiecework;
    private BigDecimal adjustment;
    private BigDecimal seniority;
    private BigDecimal oilMealSubsidy;
    private BigDecimal reward;
    private BigDecimal performanceSalary;
    private BigDecimal grossSalary;
    private BigDecimal companyInjury;
    private BigDecimal companyPension;
    private BigDecimal companyMedical;
    private BigDecimal companyHousingFund;
    private BigDecimal companyUnemployment;
    private BigDecimal companyInsuranceSubtotal;
    private BigDecimal personalPension;
    private BigDecimal personalMedical;
    private BigDecimal personalHousingFund;
    private BigDecimal personalUnemployment;
    private BigDecimal personalInsuranceSubtotal;
    private BigDecimal insuranceTotal;
    private BigDecimal lateEarlyDeduction;
    private BigDecimal assessmentDeduction;
    private BigDecimal loan;
    private BigDecimal taxSocialMakeup;
    private BigDecimal netSalary;
    private String fingerprint;
    private String sourceFile;
    private Long matchedUserId;
    private String dingtalkUserid;
    private Integer notifyStatus;
    private LocalDateTime notifyAt;
    private String notifyError;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getPeriodYearMonth() {
        return periodYearMonth;
    }

    public void setPeriodYearMonth(String periodYearMonth) {
        this.periodYearMonth = periodYearMonth;
    }

    public String getPeriodLabel() {
        return periodLabel;
    }

    public void setPeriodLabel(String periodLabel) {
        this.periodLabel = periodLabel;
    }

    public String getMonthLabel() {
        return monthLabel;
    }

    public void setMonthLabel(String monthLabel) {
        this.monthLabel = monthLabel;
    }

    public String getDepartment() {
        return department;
    }

    public void setDepartment(String department) {
        this.department = department;
    }

    public String getPosition() {
        return position;
    }

    public void setPosition(String position) {
        this.position = position;
    }

    public String getEmployeeName() {
        return employeeName;
    }

    public void setEmployeeName(String employeeName) {
        this.employeeName = employeeName;
    }

    public BigDecimal getBaseSalary() {
        return baseSalary;
    }

    public void setBaseSalary(BigDecimal baseSalary) {
        this.baseSalary = baseSalary;
    }

    public BigDecimal getShouldAttend() {
        return shouldAttend;
    }

    public void setShouldAttend(BigDecimal shouldAttend) {
        this.shouldAttend = shouldAttend;
    }

    public BigDecimal getPublicHolidayDays() {
        return publicHolidayDays;
    }

    public void setPublicHolidayDays(BigDecimal publicHolidayDays) {
        this.publicHolidayDays = publicHolidayDays;
    }

    public BigDecimal getActualAttend() {
        return actualAttend;
    }

    public void setActualAttend(BigDecimal actualAttend) {
        this.actualAttend = actualAttend;
    }

    public BigDecimal getFullAttendanceBonus() {
        return fullAttendanceBonus;
    }

    public void setFullAttendanceBonus(BigDecimal fullAttendanceBonus) {
        this.fullAttendanceBonus = fullAttendanceBonus;
    }

    public BigDecimal getOvertimePerformance() {
        return overtimePerformance;
    }

    public void setOvertimePerformance(BigDecimal overtimePerformance) {
        this.overtimePerformance = overtimePerformance;
    }

    public BigDecimal getDismantlingPiecework() {
        return dismantlingPiecework;
    }

    public void setDismantlingPiecework(BigDecimal dismantlingPiecework) {
        this.dismantlingPiecework = dismantlingPiecework;
    }

    public BigDecimal getAdjustment() {
        return adjustment;
    }

    public void setAdjustment(BigDecimal adjustment) {
        this.adjustment = adjustment;
    }

    public BigDecimal getSeniority() {
        return seniority;
    }

    public void setSeniority(BigDecimal seniority) {
        this.seniority = seniority;
    }

    public BigDecimal getOilMealSubsidy() {
        return oilMealSubsidy;
    }

    public void setOilMealSubsidy(BigDecimal oilMealSubsidy) {
        this.oilMealSubsidy = oilMealSubsidy;
    }

    public BigDecimal getReward() {
        return reward;
    }

    public void setReward(BigDecimal reward) {
        this.reward = reward;
    }

    public BigDecimal getPerformanceSalary() {
        return performanceSalary;
    }

    public void setPerformanceSalary(BigDecimal performanceSalary) {
        this.performanceSalary = performanceSalary;
    }

    public BigDecimal getGrossSalary() {
        return grossSalary;
    }

    public void setGrossSalary(BigDecimal grossSalary) {
        this.grossSalary = grossSalary;
    }

    public BigDecimal getCompanyInjury() {
        return companyInjury;
    }

    public void setCompanyInjury(BigDecimal companyInjury) {
        this.companyInjury = companyInjury;
    }

    public BigDecimal getCompanyPension() {
        return companyPension;
    }

    public void setCompanyPension(BigDecimal companyPension) {
        this.companyPension = companyPension;
    }

    public BigDecimal getCompanyMedical() {
        return companyMedical;
    }

    public void setCompanyMedical(BigDecimal companyMedical) {
        this.companyMedical = companyMedical;
    }

    public BigDecimal getCompanyHousingFund() {
        return companyHousingFund;
    }

    public void setCompanyHousingFund(BigDecimal companyHousingFund) {
        this.companyHousingFund = companyHousingFund;
    }

    public BigDecimal getCompanyUnemployment() {
        return companyUnemployment;
    }

    public void setCompanyUnemployment(BigDecimal companyUnemployment) {
        this.companyUnemployment = companyUnemployment;
    }

    public BigDecimal getCompanyInsuranceSubtotal() {
        return companyInsuranceSubtotal;
    }

    public void setCompanyInsuranceSubtotal(BigDecimal companyInsuranceSubtotal) {
        this.companyInsuranceSubtotal = companyInsuranceSubtotal;
    }

    public BigDecimal getPersonalPension() {
        return personalPension;
    }

    public void setPersonalPension(BigDecimal personalPension) {
        this.personalPension = personalPension;
    }

    public BigDecimal getPersonalMedical() {
        return personalMedical;
    }

    public void setPersonalMedical(BigDecimal personalMedical) {
        this.personalMedical = personalMedical;
    }

    public BigDecimal getPersonalHousingFund() {
        return personalHousingFund;
    }

    public void setPersonalHousingFund(BigDecimal personalHousingFund) {
        this.personalHousingFund = personalHousingFund;
    }

    public BigDecimal getPersonalUnemployment() {
        return personalUnemployment;
    }

    public void setPersonalUnemployment(BigDecimal personalUnemployment) {
        this.personalUnemployment = personalUnemployment;
    }

    public BigDecimal getPersonalInsuranceSubtotal() {
        return personalInsuranceSubtotal;
    }

    public void setPersonalInsuranceSubtotal(BigDecimal personalInsuranceSubtotal) {
        this.personalInsuranceSubtotal = personalInsuranceSubtotal;
    }

    public BigDecimal getInsuranceTotal() {
        return insuranceTotal;
    }

    public void setInsuranceTotal(BigDecimal insuranceTotal) {
        this.insuranceTotal = insuranceTotal;
    }

    public BigDecimal getLateEarlyDeduction() {
        return lateEarlyDeduction;
    }

    public void setLateEarlyDeduction(BigDecimal lateEarlyDeduction) {
        this.lateEarlyDeduction = lateEarlyDeduction;
    }

    public BigDecimal getAssessmentDeduction() {
        return assessmentDeduction;
    }

    public void setAssessmentDeduction(BigDecimal assessmentDeduction) {
        this.assessmentDeduction = assessmentDeduction;
    }

    public BigDecimal getLoan() {
        return loan;
    }

    public void setLoan(BigDecimal loan) {
        this.loan = loan;
    }

    public BigDecimal getTaxSocialMakeup() {
        return taxSocialMakeup;
    }

    public void setTaxSocialMakeup(BigDecimal taxSocialMakeup) {
        this.taxSocialMakeup = taxSocialMakeup;
    }

    public BigDecimal getNetSalary() {
        return netSalary;
    }

    public void setNetSalary(BigDecimal netSalary) {
        this.netSalary = netSalary;
    }

    public String getFingerprint() {
        return fingerprint;
    }

    public void setFingerprint(String fingerprint) {
        this.fingerprint = fingerprint;
    }

    public String getSourceFile() {
        return sourceFile;
    }

    public void setSourceFile(String sourceFile) {
        this.sourceFile = sourceFile;
    }

    public Long getMatchedUserId() {
        return matchedUserId;
    }

    public void setMatchedUserId(Long matchedUserId) {
        this.matchedUserId = matchedUserId;
    }

    public String getDingtalkUserid() {
        return dingtalkUserid;
    }

    public void setDingtalkUserid(String dingtalkUserid) {
        this.dingtalkUserid = dingtalkUserid;
    }

    public Integer getNotifyStatus() {
        return notifyStatus;
    }

    public void setNotifyStatus(Integer notifyStatus) {
        this.notifyStatus = notifyStatus;
    }

    public LocalDateTime getNotifyAt() {
        return notifyAt;
    }

    public void setNotifyAt(LocalDateTime notifyAt) {
        this.notifyAt = notifyAt;
    }

    public String getNotifyError() {
        return notifyError;
    }

    public void setNotifyError(String notifyError) {
        this.notifyError = notifyError;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }
}
