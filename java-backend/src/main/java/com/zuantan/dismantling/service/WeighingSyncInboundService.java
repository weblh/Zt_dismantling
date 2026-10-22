package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.UUID;

/**
 * 地磅「上报程序」入库：兼容简道云开放接口 data/create 报文，写入本地 jdy_form_data，
 * 供「过磅同步数据」页直接展示，不再依赖转发到简道云。
 */
@Service
public class WeighingSyncInboundService {

    public static final String ENTRY_ID = "66a20b980183b692cab589c9";
    public static final String FORM_NAME = "1、过磅同步数据";
    public static final String WIDGET_CODE = "_widget_1721895833885";
    public static final String WIDGET_NEGOTIATION = "_widget_1721895833886";
    public static final String WIDGET_TONNAGE = "_widget_1721895833887";
    public static final String WIDGET_STATUS = "_widget_1721986619625";

    private static final DateTimeFormatter ISO_DISPLAY =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneId.of("UTC"));
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private final JdyFormDataMapper jdyFormDataMapper;

    @Value("${weighing.inbound-api-key:}")
    private String inboundApiKey;

    public WeighingSyncInboundService(JdyFormDataMapper jdyFormDataMapper) {
        this.jdyFormDataMapper = jdyFormDataMapper;
    }

    public boolean isApiKeyValid(String authorizationHeader) {
        if (!StringUtils.hasText(inboundApiKey)) {
            return false;
        }
        if (!StringUtils.hasText(authorizationHeader)) {
            return false;
        }
        String token = authorizationHeader.trim();
        if (token.regionMatches(true, 0, "Bearer ", 0, 7)) {
            token = token.substring(7).trim();
        }
        return inboundApiKey.equals(token);
    }

    public boolean isConfigured() {
        return StringUtils.hasText(inboundApiKey);
    }

    /**
     * 兼容简道云 POST /app/entry/data/create 请求体。
     */
    public JSONObject createFromJdyPayload(JSONObject body) {
        if (body == null) {
            throw new IllegalArgumentException("请求体不能为空");
        }
        String appId = firstNonBlank(body.getString("app_id"), JdyBusinessForms.APP_ID);
        String entryId = firstNonBlank(body.getString("entry_id"), ENTRY_ID);
        if (!ENTRY_ID.equals(entryId)) {
            throw new IllegalArgumentException("仅支持过磅同步表单 entry_id=" + ENTRY_ID);
        }
        JSONObject data = body.getJSONObject("data");
        if (data == null) {
            data = new JSONObject();
        }
        String code = extractValue(data, WIDGET_CODE, "code", "编号");
        String negotiation = extractValue(data, WIDGET_NEGOTIATION, "negotiation", "议价/销户", "销户/议价");
        Object tonnage = extractRaw(data, WIDGET_TONNAGE, "tonnage", "吨位");
        String status = extractValue(data, WIDGET_STATUS, "status", "状态");
        if (!StringUtils.hasText(status)) {
            status = "1";
        }
        String submitter = extractValue(data, "submitter", "creator", "提交人");
        return upsert(appId, code, negotiation, tonnage, status, submitter);
    }

    /**
     * 简化报文：{ code, negotiation, tonnage, status, submitter }
     */
    public JSONObject createFromSimple(JSONObject body) {
        if (body == null) {
            throw new IllegalArgumentException("请求体不能为空");
        }
        String code = firstNonBlank(body.getString("code"), body.getString("编号"));
        String negotiation = firstNonBlank(
                body.getString("negotiation"),
                body.getString("议价/销户"),
                body.getString("销户/议价"));
        Object tonnage = body.get("tonnage");
        if (tonnage == null) {
            tonnage = body.get("吨位");
        }
        String status = firstNonBlank(body.getString("status"), body.getString("状态"), "1");
        String submitter = firstNonBlank(body.getString("submitter"), body.getString("提交人"));
        return upsert(JdyBusinessForms.APP_ID, code, negotiation, tonnage, status, submitter);
    }

    private JSONObject upsert(String appId,
                              String code,
                              String negotiation,
                              Object tonnage,
                              String status,
                              String submitter) {
        if (!StringUtils.hasText(code)) {
            throw new IllegalArgumentException("编号不能为空");
        }
        String normalizedStatus = normalizeStatus(status);
        LocalDateTime now = LocalDateTime.now(ZONE);
        String nowIso = ISO_DISPLAY.format(Instant.now());

        JdyFormData existing = findByCode(appId, code.trim());
        JSONObject raw;
        if (existing != null && StringUtils.hasText(existing.getRawData())) {
            raw = JSON.parseObject(existing.getRawData());
            if (raw == null) {
                raw = new JSONObject(new LinkedHashMap<>());
            }
        } else {
            raw = new JSONObject(new LinkedHashMap<>());
            raw.put("_id", "local_" + UUID.randomUUID().toString().replace("-", ""));
            raw.put("createTime", nowIso);
            raw.put("appId", appId);
            raw.put("entryId", ENTRY_ID);
        }

        raw.put(WIDGET_CODE, code.trim());
        if (negotiation != null) {
            raw.put(WIDGET_NEGOTIATION, negotiation);
        }
        if (tonnage != null) {
            raw.put(WIDGET_TONNAGE, toNumber(tonnage));
        }
        raw.put(WIDGET_STATUS, normalizedStatus);
        raw.put("updateTime", nowIso);
        if (StringUtils.hasText(submitter)) {
            JSONObject creator = new JSONObject();
            creator.put("name", submitter.trim());
            raw.put("creator", creator);
            raw.put("updater", creator);
        }

        String dataId = firstNonBlank(raw.getString("_id"), "local_" + System.currentTimeMillis());
        raw.put("_id", dataId);

        if (existing == null) {
            JdyFormData entity = new JdyFormData();
            entity.setAppId(appId);
            entity.setEntryId(ENTRY_ID);
            entity.setDataId(dataId);
            entity.setFormName(FORM_NAME);
            entity.setCreatorName(StringUtils.hasText(submitter) ? submitter.trim() : "地磅上报");
            entity.setJdyCreateTime(nowIso);
            entity.setJdyUpdateTime(nowIso);
            entity.setSubmitDate(now.toLocalDate().toString());
            entity.setRawData(raw.toJSONString());
            entity.setSyncedAt(now);
            entity.setUpdatedAt(now);
            jdyFormDataMapper.insert(entity);
        } else {
            existing.setCreatorName(StringUtils.hasText(submitter) ? submitter.trim() : existing.getCreatorName());
            existing.setJdyUpdateTime(nowIso);
            existing.setRawData(raw.toJSONString());
            existing.setSyncedAt(now);
            existing.setUpdatedAt(now);
            jdyFormDataMapper.updateById(existing);
        }

        JSONObject resp = new JSONObject();
        resp.put("data", raw);
        return resp;
    }

    private JdyFormData findByCode(String appId, String code) {
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getAppId, appId)
                .eq(JdyFormData::getEntryId, ENTRY_ID)
                .like(JdyFormData::getRawData, "\"" + WIDGET_CODE + "\":\"" + code + "\"")
                .orderByDesc(JdyFormData::getId)
                .last("LIMIT 1");
        return jdyFormDataMapper.selectOne(wrapper);
    }

    private static String extractValue(JSONObject data, String... keys) {
        Object raw = extractRaw(data, keys);
        return raw == null ? null : String.valueOf(raw).trim();
    }

    private static Object extractRaw(JSONObject data, String... keys) {
        if (data == null) {
            return null;
        }
        for (String key : keys) {
            if (!data.containsKey(key)) {
                continue;
            }
            Object val = data.get(key);
            if (val instanceof JSONObject) {
                JSONObject obj = (JSONObject) val;
                if (obj.containsKey("value")) {
                    return obj.get("value");
                }
            }
            return val;
        }
        return null;
    }

    private static Object toNumber(Object tonnage) {
        if (tonnage instanceof Number) {
            return tonnage;
        }
        try {
            return Double.parseDouble(String.valueOf(tonnage).trim());
        } catch (Exception e) {
            return tonnage;
        }
    }

    private static String normalizeStatus(String status) {
        if (!StringUtils.hasText(status)) {
            return "1";
        }
        String s = status.trim();
        if ("0".equals(s) || "已同步".equals(s)) {
            return "0";
        }
        if ("1".equals(s) || "待同步".equals(s)) {
            return "1";
        }
        return s;
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String v : values) {
            if (StringUtils.hasText(v)) {
                return v.trim();
            }
        }
        return null;
    }
}
