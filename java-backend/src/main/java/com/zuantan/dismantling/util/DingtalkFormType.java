package com.zuantan.dismantling.util;

import com.zuantan.dismantling.entity.DingtalkApprovalForm;
import org.springframework.util.StringUtils;

public final class DingtalkFormType {

    public static final String EXPENSE_REIMBURSEMENT_PROCESS_CODE = "PROC-0489BF13-C81F-475C-A9AD-5DA75723C2BD";
    /** 资金使用申请（工商银行） */
    public static final String FUND_USAGE_PROCESS_CODE = "PROC-7CE13F4F-CCE0-4D21-9288-907C82977140";
    /** 散户收车付款申请（晋商银行） */
    public static final String RETAIL_VEHICLE_PAYMENT_PROCESS_CODE = "PROC-161C48B1-8511-4A5C-BE6D-C0A27A0AAF10";

    public static final String FUND_USAGE_ICBC_TITLE = "资金使用申请（工商银行）";
    public static final String RETAIL_VEHICLE_PAYMENT_TITLE = "散户收车付款申请（晋商银行）";

    private DingtalkFormType() {
    }

    public static boolean isFundUsageApplication(DingtalkApprovalForm form) {
        if (form == null) {
            return false;
        }
        if (FUND_USAGE_PROCESS_CODE.equals(form.getProcessCode())) {
            return true;
        }
        String title = form.getTitle();
        return StringUtils.hasText(title)
                && (title.contains("资金使用申请") || title.contains("资金付款申请"));
    }

    public static boolean isRetailVehiclePayment(DingtalkApprovalForm form) {
        if (form == null) {
            return false;
        }
        if (RETAIL_VEHICLE_PAYMENT_PROCESS_CODE.equals(form.getProcessCode())) {
            return true;
        }
        String title = form.getTitle();
        return StringUtils.hasText(title) && title.contains("散户收车付款");
    }

    public static boolean isExpenseReimbursement(DingtalkApprovalForm form) {
        if (form == null) {
            return false;
        }
        if (EXPENSE_REIMBURSEMENT_PROCESS_CODE.equals(form.getProcessCode())) {
            return true;
        }
        String title = form.getTitle();
        return StringUtils.hasText(title) && title.contains("费用报销");
    }
}
