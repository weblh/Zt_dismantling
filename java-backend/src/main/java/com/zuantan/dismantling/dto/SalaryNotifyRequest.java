package com.zuantan.dismantling.dto;

import java.util.List;

public class SalaryNotifyRequest {

    /** 指定记录 ID；为空则按 periodYearMonth 批量 */
    private List<Long> ids;
    /** yyyy-MM */
    private String periodYearMonth;
    /** 仅发送未通知的 */
    private Boolean onlyUnsent;

    public List<Long> getIds() {
        return ids;
    }

    public void setIds(List<Long> ids) {
        this.ids = ids;
    }

    public String getPeriodYearMonth() {
        return periodYearMonth;
    }

    public void setPeriodYearMonth(String periodYearMonth) {
        this.periodYearMonth = periodYearMonth;
    }

    public Boolean getOnlyUnsent() {
        return onlyUnsent;
    }

    public void setOnlyUnsent(Boolean onlyUnsent) {
        this.onlyUnsent = onlyUnsent;
    }
}
