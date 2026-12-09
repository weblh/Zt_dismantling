package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 大地磅出库 → 成品销售审批单本地入库（替代简道云 webhook）。
 * 按磅单号 upsert；编号用 SalesCodeService 日流水。
 */
@Service
public class FinishedProductApprovalInboundService {

    public static final String ENTRY_ID = "67b5879e92f4293f780e230c";
    public static final String FORM_NAME = "成品销售审批单";
    public static final String BIZ_KEY = "finished-product-approval";

    private static final DateTimeFormatter ISO_DISPLAY =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneId.of("UTC"));
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private final JdyMirrorRepository mirrorRepository;
    private final SalesCodeService salesCodeService;

    @Value("${weighing.inbound-api-key:}")
    private String inboundApiKey;

    public FinishedProductApprovalInboundService(JdyMirrorRepository mirrorRepository,
                                                SalesCodeService salesCodeService) {
        this.mirrorRepository = mirrorRepository;
        this.salesCodeService = salesCodeService;
    }

    public boolean isApiKeyValid(String authorizationHeader) {
        if (!StringUtils.hasText(inboundApiKey) || !StringUtils.hasText(authorizationHeader)) {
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
     * 简化/地磅报文入库。
     * 关键字段：poundNo（磅单号）；其余车号/毛皮净重等按别名抽取。
     */
    public JSONObject createFromSimple(JSONObject body) {
        if (body == null) {
            throw new IllegalArgumentException("请求体不能为空");
        }
        String poundNo = firstNonBlank(
                body.getString("poundNo"),
                body.getString("磅单号"),
                body.getString("提单号"),
                body.getString("weighbridge_no"),
                body.getString("weighbridgeNo"),
                body.getString("bdh"),
                body.getString("BDH"));
        // 地磅报文常用 number 作磅单号；业务编号另由 SalesCodeService 生成
        if (!StringUtils.hasText(poundNo)) {
            poundNo = firstNonBlank(body.getString("number"), body.getString("编号"));
        }
        if (!StringUtils.hasText(poundNo)) {
            throw new IllegalArgumentException("磅单号不能为空");
        }

        String carNo = firstNonBlank(
                body.getString("carNo"), body.getString("车号"), body.getString("车牌号"),
                body.getString("car_number"), body.getString("TruckNo"), body.getString("CH"));
        Object gross = firstRaw(body, "grossWeight", "毛重", "gross_weight", "Gross", "MZ", "mz");
        Object tare = firstRaw(body, "tareWeight", "皮重", "tare_weight", "Tare", "PZ", "pz");
        Object deduct = firstRaw(body, "deductWeight", "扣重", "deduct_weight");
        Object net = firstRaw(body, "netWeight", "净重", "net_weight", "Net", "JZ", "jz", "tonnage", "吨位");
        String productName = firstNonBlank(
                body.getString("productName"), body.getString("品名"),
                body.getString("category"), body.getString("GoodsName"), body.getString("wpmc"));
        String model = firstNonBlank(
                body.getString("model"), body.getString("型号"), body.getString("_widget_1721894434076"));
        String warehouse = firstNonBlank(
                body.getString("warehouse"), body.getString("仓库"), body.getString("_widget_1730183130200"));
        String receiver = firstNonBlank(
                body.getString("receiver"), body.getString("收货单位"), body.getString("receiving_unit"));
        String customer = firstNonBlank(
                body.getString("customer"), body.getString("客户"), body.getString("KH"), body.getString("kh"));
        String address = firstNonBlank(body.getString("address"), body.getString("地址"));
        String contact = firstNonBlank(
                body.getString("contact"), body.getString("联系方式"), body.getString("telephone"), body.getString("电话"));
        String deliveryDate = firstNonBlank(
                body.getString("deliveryDate"), body.getString("出货日期"), body.getString("出库日期"),
                body.getString("sales_date"), body.getString("ales_date"), body.getString("date"), body.getString("Date"));
        String syncDate = firstNonBlank(
                body.getString("syncDate"), body.getString("过磅同步日期"), body.getString("过磅司称日期"));
        String submitter = firstNonBlank(
                body.getString("submitter"), body.getString("提交人"), body.getString("creator"), "地磅上报");
        String remark = firstNonBlank(body.getString("remark"), body.getString("情况说明"), body.getString("mark"));

        return upsert(poundNo.trim(), carNo, gross, tare, deduct, net,
                productName, model, warehouse, receiver, customer, address, contact,
                deliveryDate, syncDate, submitter, remark);
    }

    private JSONObject upsert(String poundNo,
                              String carNo,
                              Object gross,
                              Object tare,
                              Object deduct,
                              Object net,
                              String productName,
                              String model,
                              String warehouse,
                              String receiver,
                              String customer,
                              String address,
                              String contact,
                              String deliveryDate,
                              String syncDate,
                              String submitter,
                              String remark) {
        LocalDateTime now = LocalDateTime.now(ZONE);
        String nowIso = ISO_DISPLAY.format(Instant.now());
        String day = normalizeDay(deliveryDate);
        if (!StringUtils.hasText(day)) {
            day = now.toLocalDate().format(DAY);
        }
        if (!StringUtils.hasText(syncDate)) {
            syncDate = day;
        }

        // 按磅单号去重
        JdyMirrorRepository.Row existing = mirrorRepository.findFirstByEntryAndRawLike(
                ENTRY_ID, "\"_widget_1779435072760\":\"" + poundNo + "\"");
        if (existing == null) {
            existing = mirrorRepository.findFirstByEntryAndRawLike(
                    ENTRY_ID, "\"磅单号\":\"" + poundNo + "\"");
        }

        JSONObject raw;
        String dataId;
        String code;
        if (existing != null && StringUtils.hasText(existing.getRawData())) {
            raw = JSON.parseObject(existing.getRawData());
            if (raw == null) {
                raw = new JSONObject(new LinkedHashMap<>());
            }
            dataId = firstNonBlank(existing.getDataId(), raw.getString("_id"),
                    "local_" + UUID.randomUUID().toString().replace("-", ""));
            code = firstNonBlank(raw.getString("number"), raw.getString("code"), raw.getString("编号"));
        } else {
            raw = new JSONObject(new LinkedHashMap<>());
            dataId = "local_" + UUID.randomUUID().toString().replace("-", "");
            code = null;
            existing = null;
        }

        if (!StringUtils.hasText(code)) {
            Map<String, Object> next = salesCodeService.nextCode(BIZ_KEY, day);
            code = String.valueOf(next.get("code"));
        }

        raw.put("_id", dataId);
        raw.put("appId", mirrorRepository.appId());
        raw.put("entryId", ENTRY_ID);
        raw.put("number", code);
        raw.put("code", code);
        raw.put("编号", code);
        raw.put("_widget_1779435072760", poundNo);
        raw.put("磅单号", poundNo);
        raw.put("ales_date", day);
        raw.put("sales_date", day);
        raw.put("出货日期", day);
        raw.put("_widget_1718847085783", syncDate);
        raw.put("过磅同步日期", syncDate);

        if (StringUtils.hasText(carNo)) {
            raw.put("car_number", carNo);
            raw.put("车号", carNo);
        }
        putNumber(raw, "gross_weight", "毛重", gross);
        putNumber(raw, "tare_weight", "皮重", tare);
        putNumber(raw, "deduct_weight", "扣重", deduct);
        putNumber(raw, "net_weight", "净重", net);
        if (net != null) {
            putNumber(raw, "_widget_1747794480789", "出库吨重", net);
        }
        if (StringUtils.hasText(productName)) {
            raw.put("category", productName);
            raw.put("品名", productName);
        }
        if (StringUtils.hasText(model)) {
            raw.put("_widget_1721894434076", model);
            raw.put("型号", model);
        }
        if (StringUtils.hasText(warehouse)) {
            raw.put("_widget_1730183130200", warehouse);
            raw.put("仓库", warehouse);
        }
        if (StringUtils.hasText(receiver)) {
            raw.put("receiving_unit", receiver);
            raw.put("收货单位", receiver);
        }
        if (StringUtils.hasText(customer)) {
            raw.put("customer", customer);
            raw.put("客户", customer);
        }
        if (StringUtils.hasText(address)) {
            raw.put("address", address);
            raw.put("地址", address);
        }
        if (StringUtils.hasText(contact)) {
            raw.put("telephone", contact);
            raw.put("联系方式", contact);
        }
        if (StringUtils.hasText(remark)) {
            raw.put("mark", remark);
            raw.put("情况说明", remark);
        }

        // 地磅直写默认草稿，由销售补全后提交审批
        if (!raw.containsKey("processStatus") && !raw.containsKey("流程状态")) {
            raw.put("processStatus", "草稿");
            raw.put("流程状态", "草稿");
            raw.put("currentNode", "-");
            raw.put("当前节点", "-");
        }

        raw.put("updateTime", nowIso);
        if (!raw.containsKey("createTime")) {
            raw.put("createTime", nowIso);
        }
        JSONObject creator = new JSONObject();
        creator.put("name", StringUtils.hasText(submitter) ? submitter.trim() : "地磅上报");
        raw.put("creator", creator);
        raw.put("updater", creator);

        if (existing == null) {
            JdyMirrorRepository.Row entity = new JdyMirrorRepository.Row();
            entity.setAppId(mirrorRepository.appId());
            entity.setEntryId(ENTRY_ID);
            entity.setDataId(dataId);
            entity.setFormName(FORM_NAME);
            entity.setCreatorName(creator.getString("name"));
            entity.setCreatorUsername(entity.getCreatorName());
            entity.setJdyCreateTime(nowIso);
            entity.setJdyUpdateTime(nowIso);
            entity.setSubmitDate(day);
            entity.setRawData(raw.toJSONString());
            mirrorRepository.insert(entity);
        } else {
            mirrorRepository.updateRawData(existing.getId(), raw.toJSONString(), nowIso);
        }

        JSONObject resp = new JSONObject();
        resp.put("data", raw);
        resp.put("bizKey", BIZ_KEY);
        resp.put("entryId", ENTRY_ID);
        return resp;
    }

    private static void putNumber(JSONObject raw, String enKey, String cnKey, Object val) {
        if (val == null) {
            return;
        }
        Object num = toNumber(val);
        raw.put(enKey, num);
        if (StringUtils.hasText(cnKey)) {
            raw.put(cnKey, num);
        }
    }

    private static Object toNumber(Object val) {
        if (val instanceof Number) {
            return val;
        }
        try {
            return Double.parseDouble(String.valueOf(val).trim());
        } catch (Exception e) {
            return val;
        }
    }

    private static String normalizeDay(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        String s = raw.trim();
        if (s.length() >= 10 && s.charAt(4) == '-' && s.charAt(7) == '-') {
            return s.substring(0, 10);
        }
        // yyyyMMdd
        if (s.length() >= 8 && s.substring(0, 8).matches("\\d{8}")) {
            String ymd = s.substring(0, 8);
            return ymd.substring(0, 4) + "-" + ymd.substring(4, 6) + "-" + ymd.substring(6, 8);
        }
        try {
            return LocalDate.parse(s.substring(0, Math.min(10, s.length()))).format(DAY);
        } catch (Exception e) {
            return null;
        }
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

    private static Object firstRaw(JSONObject body, String... keys) {
        if (body == null) {
            return null;
        }
        for (String key : keys) {
            if (!body.containsKey(key)) {
                continue;
            }
            Object val = body.get(key);
            if (val instanceof JSONObject) {
                JSONObject obj = (JSONObject) val;
                if (obj.containsKey("value") && obj.get("value") != null
                        && StringUtils.hasText(String.valueOf(obj.get("value")))) {
                    return obj.get("value");
                }
            }
            if (val != null && StringUtils.hasText(String.valueOf(val))) {
                return val;
            }
        }
        return null;
    }

    /** 校验 entry 是否为本表（给兼容路由用） */
    public static boolean isFinishedProductEntry(String entryId) {
        return ENTRY_ID.equals(entryId) || JdyBusinessForms.entryIdOf(BIZ_KEY).equals(entryId);
    }
}
