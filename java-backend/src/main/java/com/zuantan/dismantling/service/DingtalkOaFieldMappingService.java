package com.zuantan.dismantling.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.DingtalkFormConfig;
import com.zuantan.dismantling.entity.DingtalkOaFieldMapping;
import com.zuantan.dismantling.mapper.DingtalkFormConfigMapper;
import com.zuantan.dismantling.mapper.DingtalkOaFieldMappingMapper;
import com.zuantan.dismantling.util.DingtalkFormType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class DingtalkOaFieldMappingService {

    private static final String BIZ_PAYMENT = "payment-application";

    private final DingtalkOaFieldMappingMapper mappingMapper;
    private final DingtalkFormConfigMapper formConfigMapper;

    public DingtalkOaFieldMappingService(DingtalkOaFieldMappingMapper mappingMapper,
                                         DingtalkFormConfigMapper formConfigMapper) {
        this.mappingMapper = mappingMapper;
        this.formConfigMapper = formConfigMapper;
    }

    public Map<String, Object> previewByConfigId(Long configId) {
        DingtalkFormConfig config = formConfigMapper.selectById(configId);
        if (config == null) {
            throw new RuntimeException("表单配置不存在");
        }
        return previewByFormId(config.getFormId(), config.getFormName());
    }

    public Map<String, Object> previewByFormId(String formId) {
        return previewByFormId(formId, null);
    }

    private Map<String, Object> previewByFormId(String formId, String formNameHint) {
        if (!StringUtils.hasText(formId)) {
            throw new RuntimeException("表单ID不能为空");
        }
        List<DingtalkOaFieldMapping> mappings = mappingMapper.selectList(
                new LambdaQueryWrapper<DingtalkOaFieldMapping>()
                        .eq(DingtalkOaFieldMapping::getFormId, formId.trim())
                        .orderByAsc(DingtalkOaFieldMapping::getSortOrder)
                        .orderByAsc(DingtalkOaFieldMapping::getId));

        String formName = formNameHint;
        if (!StringUtils.hasText(formName)) {
            DingtalkFormConfig cfg = formConfigMapper.selectOne(
                    new LambdaQueryWrapper<DingtalkFormConfig>()
                            .eq(DingtalkFormConfig::getFormId, formId.trim())
                            .last("LIMIT 1"));
            if (cfg != null) {
                formName = cfg.getFormName();
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("formId", formId.trim());
        result.put("formName", formName);
        result.put("formKind", resolveFormKind(formId.trim()));
        result.put("bizSource", mappings.isEmpty() ? null : mappings.get(0).getBizSource());
        result.put("mappings", toRows(mappings));
        result.put("message", mappings.isEmpty()
                ? "暂无字段映射，请确认该表单已种子化映射数据"
                : "发起钉钉OA时按下列对照填写控件");
        return result;
    }

    private static String resolveFormKind(String formId) {
        if (DingtalkFormType.FUND_USAGE_PROCESS_CODE.equals(formId)) {
            return "fund-usage-icbc";
        }
        if (DingtalkFormType.RETAIL_VEHICLE_PAYMENT_PROCESS_CODE.equals(formId)) {
            return "retail-vehicle-payment";
        }
        if (DingtalkFormType.EXPENSE_REIMBURSEMENT_PROCESS_CODE.equals(formId)) {
            return "expense-reimbursement";
        }
        return "other";
    }

    private static List<Map<String, Object>> toRows(List<DingtalkOaFieldMapping> mappings) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (DingtalkOaFieldMapping m : mappings) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", m.getId());
            row.put("oaFieldName", m.getOaFieldName());
            row.put("bizFieldKey", m.getBizFieldKey());
            row.put("bizFieldLabel", m.getBizFieldLabel());
            row.put("bizSource", m.getBizSource());
            row.put("transformHint", m.getTransformHint());
            row.put("remark", m.getRemark());
            row.put("sortOrder", m.getSortOrder());
            rows.add(row);
        }
        return rows;
    }

    public static String paymentBizSource() {
        return BIZ_PAYMENT;
    }
}
