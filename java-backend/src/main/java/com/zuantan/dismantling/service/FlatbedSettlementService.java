package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 大板车业务结账：本系统录入 → 钉钉资金使用申请（工商银行）→ 审批通过 → 手动已付款。
 */
@Service
public class FlatbedSettlementService {

    private static final Logger log = LoggerFactory.getLogger(FlatbedSettlementService.class);
    public static final String BIZ_KEY = "flatbed-settlement";
    private static final String FORM_NAME = "大板车业务结账";
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final JdyFormDataMapper jdyFormDataMapper;
    private final BizOaInstanceService bizOaInstanceService;

    public FlatbedSettlementService(JdyFormDataMapper jdyFormDataMapper,
                                    BizOaInstanceService bizOaInstanceService) {
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.bizOaInstanceService = bizOaInstanceService;
    }

    @Transactional
    public Map<String, Object> submit(Map<String, Object> payload, String operator, Long operatorUserId) {
        if (payload == null) {
            payload = new LinkedHashMap<>();
        }
        String dataId = "flatbed-stl-" + System.currentTimeMillis();
        List<JSONObject> formValues = BizOaInstanceService.buildIcbcFundUsageValues(payload);
        String processInstanceId = bizOaInstanceService.startOa(
                BIZ_KEY, dataId, "settle",
                BizOaInstanceService.icbcProcessCode(),
                DingtalkFormType.FUND_USAGE_ICBC_TITLE,
                operatorUserId, formValues);

        payload.put("dingtalkProcessInstanceId", processInstanceId);
        payload.put("dingtalkProcessCode", BizOaInstanceService.icbcProcessCode());
        payload.put("settlementFlowStatus", "oa_pending");
        payload.put("processStatus", "oa_pending");
        persist(dataId, payload, operator, "oa_pending", "钉钉OA审批中", operator);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("settlementFlowStatus", "oa_pending");
        result.put("dingtalkProcessInstanceId", processInstanceId);
        result.put("message", "已发起钉钉「" + DingtalkFormType.FUND_USAGE_ICBC_TITLE + "」");
        log.info("大板结账已提交OA: dataId={}, instanceId={}", dataId, processInstanceId);
        return result;
    }

    @Transactional
    public Map<String, Object> markPaid(String dataId, String operator) {
        JdyFormData row = requireRow(dataId);
        JSONObject raw = parseRaw(row.getRawData());
        String status = str(raw.get("settlementFlowStatus"));
        if (!"oa_approved".equals(status)) {
            throw new RuntimeException("仅「审批通过」的大板结账可标记已付款，当前状态=" + status);
        }
        raw.put("settlementFlowStatus", "paid");
        raw.put("processStatus", "paid");
        raw.put("paidAt", LocalDateTime.now().format(DT));
        raw.put("paidBy", operator);
        raw.put("updateTime", LocalDateTime.now().format(DT));
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataId", dataId);
        result.put("settlementFlowStatus", "paid");
        result.put("message", "已标记为已付款，可流入大板车业务结账付款申请");
        return result;
    }

    public List<Map<String, Object>> listPaidForPayment() {
        List<JdyFormData> rows = jdyFormDataMapper.selectList(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .orderByDesc(JdyFormData::getId));
        List<Map<String, Object>> out = new ArrayList<>();
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            if (!"paid".equals(str(raw.get("settlementFlowStatus")))) {
                continue;
            }
            if (raw.getBooleanValue("prepayLinked")) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>(raw);
            m.put("dataId", row.getDataId());
            out.add(m);
        }
        return out;
    }

    public void markPrepayLinked(String settlementDataId, boolean linked) {
        JdyFormData row = requireRow(settlementDataId);
        JSONObject raw = parseRaw(row.getRawData());
        raw.put("prepayLinked", linked);
        raw.put("updateTime", LocalDateTime.now().format(DT));
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);
    }

    /** OA 写回：agree → oa_approved；refuse → oa_rejected；revoke → oa_revoked */
    @Transactional
    public void applyOaResult(String dataId, String approvalResult) {
        JdyFormData row = jdyFormDataMapper.selectOne(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .eq(JdyFormData::getDataId, dataId)
                        .last("LIMIT 1"));
        if (row == null) {
            return;
        }
        JSONObject raw = parseRaw(row.getRawData());
        String next;
        if ("agree".equalsIgnoreCase(approvalResult)) {
            next = "oa_approved";
        } else if ("refuse".equalsIgnoreCase(approvalResult)) {
            next = "oa_rejected";
        } else if ("revoke".equalsIgnoreCase(approvalResult)) {
            next = "oa_revoked";
        } else {
            return;
        }
        raw.put("settlementFlowStatus", next);
        raw.put("processStatus", next);
        raw.put("updateTime", LocalDateTime.now().format(DT));
        row.setRawData(raw.toJSONString());
        row.setJdyUpdateTime(LocalDateTime.now().format(DT));
        jdyFormDataMapper.updateById(row);
        log.info("大板结账OA写回: dataId={}, status={}", dataId, next);
    }

    public Map<String, Object> oaDetail(String dataId) {
        return bizOaInstanceService.getDetailForRecord(BIZ_KEY, dataId);
    }

    public List<Map<String, Object>> listAll() {
        List<JdyFormData> rows = jdyFormDataMapper.selectList(
                new LambdaQueryWrapper<JdyFormData>()
                        .eq(JdyFormData::getEntryId, JdyBusinessForms.entryIdOf(BIZ_KEY))
                        .orderByDesc(JdyFormData::getId));
        List<Map<String, Object>> out = new ArrayList<>();
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            Map<String, Object> m = new LinkedHashMap<>(raw);
            m.put("dataId", row.getDataId());
            m.put("id", row.getId());
            out.add(m);
        }
        return out;
    }

    private void persist(String dataId, Map<String, Object> payload, String operator,
                         String processStatus, String currentNode, String currentHandler) {
        String now = LocalDateTime.now().format(DT);
        JSONObject raw = new JSONObject(true);
        if (payload != null) {
            raw.putAll(payload);
        }
        raw.put("processStatus", processStatus);
        raw.put("settlementFlowStatus", processStatus);
        raw.put("currentNode", currentNode);
        raw.put("currentHandler", currentHandler);
        raw.put("submitter", operator);
        raw.put("createTime", now);
        raw.put("updateTime", now);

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
            throw new RuntimeException("大板结账单不存在: " + dataId);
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
}
