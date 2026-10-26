package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSONObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Map;

/**
 * 钉钉 OA 详情写回本系统业务单据状态（大板结账/大板付款/散户付款）。
 */
@Service
public class BizOaCallbackService {

    private static final Logger log = LoggerFactory.getLogger(BizOaCallbackService.class);

    private final BizOaInstanceService bizOaInstanceService;
    private final FlatbedSettlementService flatbedSettlementService;
    private final FlatbedPaymentApplicationService flatbedPaymentApplicationService;
    private final PaymentApplicationService paymentApplicationService;

    public BizOaCallbackService(BizOaInstanceService bizOaInstanceService,
                                @Lazy FlatbedSettlementService flatbedSettlementService,
                                @Lazy FlatbedPaymentApplicationService flatbedPaymentApplicationService,
                                @Lazy PaymentApplicationService paymentApplicationService) {
        this.bizOaInstanceService = bizOaInstanceService;
        this.flatbedSettlementService = flatbedSettlementService;
        this.flatbedPaymentApplicationService = flatbedPaymentApplicationService;
        this.paymentApplicationService = paymentApplicationService;
    }

    public void onApprovalDetail(String processInstanceId, JSONObject detail) {
        if (!StringUtils.hasText(processInstanceId)) {
            return;
        }
        Map<String, Object> resolved = bizOaInstanceService.syncDetailAndResolve(processInstanceId, detail);
        if (resolved == null) {
            return;
        }
        String bizKey = String.valueOf(resolved.get("bizKey"));
        String recordKey = String.valueOf(resolved.get("recordKey"));
        String phase = resolved.get("phase") == null ? null : String.valueOf(resolved.get("phase"));
        String result = resolved.get("approvalResult") == null ? null : String.valueOf(resolved.get("approvalResult"));
        if (!StringUtils.hasText(result) || "RUNNING".equalsIgnoreCase(result)) {
            return;
        }
        try {
            if (FlatbedSettlementService.BIZ_KEY.equals(bizKey)) {
                flatbedSettlementService.applyOaResult(recordKey, result);
            } else if (FlatbedPaymentApplicationService.BIZ_KEY.equals(bizKey)) {
                flatbedPaymentApplicationService.applyOaResult(recordKey, phase, result);
            } else if ("payment-application".equals(bizKey)) {
                paymentApplicationService.applyOaResult(recordKey, result);
            }
        } catch (Exception e) {
            log.warn("OA写回业务单据失败: bizKey={}, recordKey={}, err={}", bizKey, recordKey, e.getMessage());
        }
    }
}
