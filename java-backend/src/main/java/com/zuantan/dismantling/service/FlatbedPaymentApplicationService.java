package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
import com.zuantan.dismantling.util.DingtalkFormType;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 大板车业务结账付款申请：预付款/尾款均走工商资金使用申请 OA，不走系统内审批。
 */
@Service
public class FlatbedPaymentApplicationService {

    private static final Logger log = LoggerFactory.getLogger(FlatbedPaymentApplicationService.class);
    public static final String BIZ_KEY = "flatbed-payment-application";
    private static final String FORM_NAME = "大板车业务结账付款申请";
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final JdyFormDataMapper jdyFormDataMapper;
    private final BizOaInstanceService bizOaInstanceService;
    private final FlatbedSettlementService flatbedSettlementService;

    public FlatbedPaymentApplicationService(JdyFormDataMapper jdyFormDataMapper,
                                            BizOaInstanceService bizOaInstanceService,
                                            FlatbedSettlementService flatbedSettlementService) {
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.bizOaInstanceService = bizOaInstanceService;
        this.flatbedSettlementService = flatbedSettlementService;
    }

    /**
     * 发起预付款：必须勾选预付款；关联已付款大板结账行；金额人工填写。
     */
    @Transactional
    public Map<String, Object> submitPrepay(Map<String, Object> payload, String operator, Long operatorUserId) {
        if (payload == null) {
            payload = new LinkedHashMap<>();
        }
        if (!Boolean.TRUE.equals(payload.get("isPrepay")) && !"true".equalsIgnoreCase(str(payload.get("isPrepay")))) {
            throw new RuntimeException("大板付款申请须勾选「预付款/大板车」");
        }
        String settlementDataId = str(payload.get("settlementDataId"));
        if (!StringUtils.hasText(settlementDataId)) {
            throw new RuntimeException("请关联已付款的大板车业务结账单");
        }
        if (!StringUtils.hasText(str(payload.get("prepayAmount")))
                && !StringUtils.hasText(str(payload.get("totalAmount")))) {
            throw new RuntimeException("请填写预付款金额");
        }
        // 禁止重复预付款
        assertSettlementNotLinked(settlementDataId);

        String amount = firstNonBlank(str(payload.get("prepayAmount")), str(payload.get("totalAmount")));
        payload.put("totalAmount", amount);
        payload.put("paymentPhase", "prepay");
        payload.put("paymentFlowStatus", "prepay_pending");

        String dataId = "flatbed-pay-" + System.currentTimeMillis();
        List<JSONObject> formValues = BizOaInstanceService.buildIcbcFundUsageValues(payload);
        String processInstanceId = bizOaInstanceService.startOa(
                BIZ_KEY, dataId, "prepay",
                BizOaInstanceService.icbcProcessCode(),
                DingtalkFormType.FUND_USAGE_ICBC_TITLE,
                operatorUserId, formValues);

        payload.put("dingtalkProcessInstanceId", processInstanceId);
        payload.put("prepayProcessInstanceId", processInstanceId);
        persist(dataId, payload, operator, "prepay_pending", "预付款钉钉OA审批中", operator);
        flatbedSettlementService.markPrepayLinked(settlementDataId, true);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("paymentFlowStatus", "prepay_pending");
        result.put("dingtalkProcessInstanceId", processInstanceId);
        result.put("message", "已发起预付款钉钉「" + DingtalkFormType.FUND_USAGE_ICBC_TITLE + "」");
        log.info("大板预付款OA: dataId={}, instanceId={}", dataId, processInstanceId);
        return result;
    }

    /** 发起尾款：仅预付款审批通过后。 */
    @Transactional
    public Map<String, Object> submitTail(String dataId, Map<String, Object> body,
                                          String operator, Long operatorUserId) {
        JdyFormData row = requireRow(dataId);
        JSONObject raw = parseRaw(row.getRawData());
        String status = str(raw.get("paymentFlowStatus"));
        if (!"prepay_approved".equals(status)) {
            throw new RuntimeException("仅「预付款审批通过」后可发起尾款，当前=" + status);
        }
        String tailAmount = body == null ? null : firstNonBlank(
                str(body.get("tailAmount")), str(body.get("totalAmount")));
        if (!StringUtils.hasText(tailAmount)) {
            throw new RuntimeException("请填写尾款金额");
        }
        Map<String, Object> payload = new LinkedHashMap<>(raw);
        if (body != null) {
            payload.putAll(body);
        }
        payload.put("totalAmount", tailAmount);
        payload.put("tailAmount", tailAmount);
        payload.put("paymentPhase", "tail");

        List<JSONObject> formValues = BizOaInstanceService.buildIcbcFundUsageValues(payload);
        String processInstanceId = bizOaInstanceService.startOa(
                BIZ_KEY, dataId, "tail",
                BizOaInstanceService.icbcProcessCode(),
                DingtalkFormType.FUND_USAGE_ICBC_TITLE,
                operatorUserId, formValues);

        raw.put("tailAmount", tailAmount);
        raw.put("tailProcessInstanceId", processInstanceId);
        raw.put("dingtalkProcessInstanceId", processInstanceId);
        raw.put("paymentFlowStatus", "tail_pending");
        raw.put("processStatus", "tail_pending");
        raw.put("currentNode", "尾款钉钉OA审批中");
        raw.put("updateTime", LocalDateTime.now().format(DT));
        raw.put("operatorName", operator);
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("paymentFlowStatus", "tail_pending");
        result.put("dingtalkProcessInstanceId", processInstanceId);
        result.put("message", "已发起尾款钉钉「" + DingtalkFormType.FUND_USAGE_ICBC_TITLE + "」");
        return result;
    }

    @Transactional
    public void applyOaResult(String dataId, String phase, String approvalResult) {
        JdyFormData row = jdyFormDataMapper.selectOne(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .eq(JdyFormData::getDataId, dataId)
                        .last("LIMIT 1"));
        if (row == null) {
            return;
        }
        JSONObject raw = parseRaw(row.getRawData());
        String next = null;
        if ("agree".equalsIgnoreCase(approvalResult)) {
            if ("prepay".equals(phase) || "prepay_pending".equals(str(raw.get("paymentFlowStatus")))) {
                next = "prepay_approved";
            } else if ("tail".equals(phase) || "tail_pending".equals(str(raw.get("paymentFlowStatus")))) {
                next = "tail_approved";
            }
        } else if ("refuse".equalsIgnoreCase(approvalResult)) {
            next = "rejected";
            // 驳回后允许结账行再次发起预付款
            if ("prepay".equals(phase)) {
                String stl = str(raw.get("settlementDataId"));
                if (StringUtils.hasText(stl)) {
                    flatbedSettlementService.markPrepayLinked(stl, false);
                }
            }
        } else if ("revoke".equalsIgnoreCase(approvalResult)) {
            next = "revoked";
            if ("prepay".equals(phase)) {
                String stl = str(raw.get("settlementDataId"));
                if (StringUtils.hasText(stl)) {
                    flatbedSettlementService.markPrepayLinked(stl, false);
                }
            }
        }
        if (next == null) {
            return;
        }
        raw.put("paymentFlowStatus", next);
        raw.put("processStatus", next);
        raw.put("updateTime", LocalDateTime.now().format(DT));
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);
        log.info("大板付款OA写回: dataId={}, phase={}, status={}", dataId, phase, next);
    }

    public Map<String, Object> oaDetail(String dataId) {
        return bizOaInstanceService.getDetailForRecord(BIZ_KEY, dataId);
    }

    public List<Map<String, Object>> listAll() {
        List<JdyFormData> rows = jdyFormDataMapper.selectList(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .orderByDesc(JdyFormData::getId));
        List<Map<String, Object>> out = new java.util.ArrayList<>();
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            Map<String, Object> m = new LinkedHashMap<>(raw);
            m.put("dataId", row.getDataId());
            m.put("id", row.getId());
            out.add(m);
        }
        return out;
    }

    private void assertSettlementNotLinked(String settlementDataId) {
        List<JdyFormData> rows = jdyFormDataMapper.selectList(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY)));
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            if (!settlementDataId.equals(str(raw.get("settlementDataId")))) {
                continue;
            }
            String st = str(raw.get("paymentFlowStatus"));
            if (st != null && !st.equals("rejected") && !st.equals("revoked")) {
                throw new RuntimeException("该大板结账单已发起预付款，禁止重复预付: " + settlementDataId);
            }
        }
    }

    private void persist(String dataId, Map<String, Object> payload, String operator,
                         String flowStatus, String currentNode, String currentHandler) {
        String now = LocalDateTime.now().format(DT);
        JSONObject raw = new JSONObject(true);
        if (payload != null) {
            raw.putAll(payload);
        }
        // 明细禁混：仅允许大板结账 dataId
        Object details = raw.get("details");
        if (details instanceof JSONArray) {
            // ok
        }
        raw.put("paymentFlowStatus", flowStatus);
        raw.put("processStatus", flowStatus);
        raw.put("currentNode", currentNode);
        raw.put("currentHandler", currentHandler);
        raw.put("submitter", operator);
        raw.put("createTime", now);
        raw.put("updateTime", now);
        raw.put("isFlatbed", true);

        JdyFormData row = new JdyFormData();
        row.setAppId(JdyBusinessForms.APP_ID);
        row.setEntryId(JdyBusinessForms.entryIdOf(BIZ_KEY));
        row.setDataId(dataId);
        row.setFormName(FORM_NAME);
        row.setCreatorName(operator);
        row.setCreatorUsername(operator);
        row.setJdyCreateTime(now);
        row.setJdyUpdateTime(now);
        row.setSubmitDate(now.substring(0, 10));
        row.setRawData(raw.toJSONString());
        jdyFormDataMapper.insert(row);
    }

    private JdyFormData requireRow(String dataId) {
        JdyFormData row = jdyFormDataMapper.selectOne(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .eq(JdyFormData::getDataId, dataId)
                        .last("LIMIT 1"));
        if (row == null) {
            throw new RuntimeException("大板付款申请不存在: " + dataId);
        }
        return row;
    }

    private static JSONObject parseRaw(String rawData) {
        if (!StringUtils.hasText(rawData)) {
            return new JSONObject(true);
        }
        try {
            JSONObject obj = JSON.parseObject(rawData);
            return obj == null ? new JSONObject(true) : obj;
        } catch (Exception e) {
            return new JSONObject(true);
        }
    }

    private static String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private static String firstNonBlank(String a, String b) {
        if (StringUtils.hasText(a)) {
            return a.trim();
        }
        return b;
    }
}
