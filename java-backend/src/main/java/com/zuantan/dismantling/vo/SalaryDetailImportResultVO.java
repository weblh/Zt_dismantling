package com.zuantan.dismantling.vo;

public class SalaryDetailImportResultVO {

    private String periodYearMonth;
    private String periodLabel;
    private int totalRows;
    private int imported;
    private int updated;
    private int skippedInvalid;
    private int matchedUsers;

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

    public int getTotalRows() {
        return totalRows;
    }

    public void setTotalRows(int totalRows) {
        this.totalRows = totalRows;
    }

    public int getImported() {
        return imported;
    }

    public void setImported(int imported) {
        this.imported = imported;
    }

    public int getUpdated() {
        return updated;
    }

    public void setUpdated(int updated) {
        this.updated = updated;
    }

    public int getSkippedInvalid() {
        return skippedInvalid;
    }

    public void setSkippedInvalid(int skippedInvalid) {
        this.skippedInvalid = skippedInvalid;
    }

    public int getMatchedUsers() {
        return matchedUsers;
    }

    public void setMatchedUsers(int matchedUsers) {
        this.matchedUsers = matchedUsers;
    }
}
