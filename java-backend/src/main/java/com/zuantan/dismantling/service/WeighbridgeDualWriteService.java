package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.entity.OpenJsonInbox;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * 地磅「上报程序」：写入本地过磅系统收件箱；
 * 后院小磅（type1）额外按报文 type 晋升「过磅同步数据」（√→收车本库，×→议价开放接口）；
 * 仓库大磅出库（ck0）晋升「成品销售审批单」（普通→收车，磅单号 MH*→议价）；
 * 开启 weighing.jdy-forward.enabled 时，将原始报文原样 POST 到原简道云 webhook。
 */
@Service
public class WeighbridgeDualWriteService {

    private static final Logger log = LoggerFactory.getLogger(WeighbridgeDualWriteService.class);
    private static final MediaType JSON_UTF8 = MediaType.parse("application/json;charset=UTF-8");

    private final OpenJsonInboxService openJsonInboxService;
    private final WeighingSyncInboundService weighingSyncInboundService;
    private final FinishedProductApprovalInboundService finishedProductApprovalInboundService;
    private final OkHttpClient httpClient;

    @Value("${weighing.jdy-forward.enabled:false}")
    private boolean jdyForwardEnabled;

    @Value("${weighing.jdy-forward.rk0:}")
    private String rk0;

    @Value("${weighing.jdy-forward.rk1:}")
    private String rk1;

    @Value("${weighing.jdy-forward.ck0:}")
    private String ck0;

    @Value("${weighing.jdy-forward.ck1:}")
    private String ck1;

    /**
     * 议价应用 hook（卖货出库 MH* → 议价成品销售审批单）。
     * 默认与大地磅原 ckurl1 一致。
     */
    @Value("${weighing.jdy-forward.pricing:}")
    private String pricingHook;

    /** 走议价 hook 的磅单号前缀，逗号分隔，默认 MH */
    @Value("${weighing.jdy-forward.pricing-prefixes:MH}")
    private String pricingPrefixes;

    /**
     * 通道 → 收件箱：type1=后院小磅，type2=仓库大磅。
     * 现场小磅走 cztype=1（rk1/ck1），故默认 rk1/ck1→type1，rk0/ck0→type2。
     */
    @Value("${weighing.inbox-map.rk0:type2}")
    private String inboxRk0;

    @Value("${weighing.inbox-map.rk1:type1}")
    private String inboxRk1;

    @Value("${weighing.inbox-map.ck0:type2}")
    private String inboxCk0;

    @Value("${weighing.inbox-map.ck1:type1}")
    private String inboxCk1;

    /**
     * 议价过磅同步开放接口（type=× 时由收车进程转发）。
     * 例：http://127.0.0.1:8085/bargain/api/open/weighing-sync
     */
    @Value("${weighing.bargain-inbound-url:}")
    private String bargainInboundUrl;

    /**
     * 议价成品销售审批开放接口（大磅出库 MH* 时由收车进程转发）。
     * 例：http://127.0.0.1:8085/bargain/api/open/finished-product-approval
     */
    @Value("${weighing.bargain-fpa-inbound-url:}")
    private String bargainFpaInboundUrl;

    @Value("${weighing.inbound-api-key:}")
    private String inboundApiKey;

    /** 仅收车进程晋升业务表（议价进程只收开放接口直写） */
    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    public WeighbridgeDualWriteService(OpenJsonInboxService openJsonInboxService,
                                      WeighingSyncInboundService weighingSyncInboundService,
                                      FinishedProductApprovalInboundService finishedProductApprovalInboundService) {
        this.openJsonInboxService = openJsonInboxService;
        this.weighingSyncInboundService = weighingSyncInboundService;
        this.finishedProductApprovalInboundService = finishedProductApprovalInboundService;
        this.httpClient = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .build();
    }

    /**
     * @param channel rk0 / rk1 / ck0 / ck1
     */
    public Map<String, Object> dualWrite(String channel, String contentType, String rawBody, String clientIp) {
        String key = normalizeChannel(channel);
        String inboxType = inboxTypeOf(key);

        OpenJsonInbox saved = openJsonInboxService.save(
                inboxType,
                contentType,
                rawBody == null ? "" : rawBody,
                clientIp);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", saved.getId());
        data.put("type", inboxType);
        data.put("channel", key);
        data.put("localSaved", true);

        if (isReceiptPrimary()) {
            if (OpenJsonInbox.TYPE_BACKYARD.equals(inboxType)) {
                promoteBackyardToWeighingSync(rawBody, saved.getId(), data);
            }
            // 大磅出库 ck0 → 成品销售审批（MH* → 议价）
            if ("ck0".equals(key) && OpenJsonInbox.TYPE_WAREHOUSE.equals(inboxType)) {
                promoteWarehouseOutboundToFinishedProduct(rawBody, saved.getId(), data);
            }
        }

        if (jdyForwardEnabled) {
            boolean pricing = isPricingOutbound(rawBody);
            String target = pricing ? "pricing" : key;
            String url = pricing ? resolvePricingUrl() : forwardUrlOf(key);
            data.put("jdyTarget", target);

            ForwardResult forward = forwardHttp(target, url, contentType, rawBody, null);
            data.put("jdyForwarded", forward.ok);
            data.put("jdyStatus", forward.httpStatus);
            if (StringUtils.hasText(forward.error)) {
                data.put("jdyError", forward.error);
            }
            if (!forward.ok) {
                log.warn("[weighbridge-hook] channel={} target={} localId={} jdy forward failed: status={} err={}",
                        key, target, saved.getId(), forward.httpStatus, forward.error);
            } else {
                log.info("[weighbridge-hook] channel={} target={} localId={} local+jdy ok",
                        key, target, saved.getId());
            }
        } else {
            data.put("jdyForwarded", false);
            data.put("jdySkipped", true);
            log.info("[weighbridge-hook] channel={} localId={} local only (jdy forward off)",
                    key, saved.getId());
        }

        // 上报程序认 msg=success
        Map<String, Object> resp = new HashMap<>();
        resp.put("code", 0);
        resp.put("msg", "success");
        resp.put("message", "success");
        resp.put("data", data);
        return resp;
    }

    /**
     * 后院小磅 → 过磅同步：type=√ 写收车本库；type=× HTTP 写议价。
     * 失败只记日志，不影响收件箱与钩子 success。
     */
    private void promoteBackyardToWeighingSync(String rawBody, Long localId, Map<String, Object> data) {
        try {
            JSONObject parsed = parsePayload(rawBody);
            if (parsed == null) {
                data.put("weighingSyncPromoted", false);
                data.put("weighingSyncSkip", "非 JSON 或空报文");
                log.warn("[weighbridge-hook] localId={} backyard promote skip: empty/non-json body", localId);
                return;
            }

            String mark = extractRouteMark(parsed);
            String code = extractCode(parsed);
            Object tonnage = extractTonnage(parsed);

            if (!StringUtils.hasText(mark)) {
                data.put("weighingSyncPromoted", false);
                data.put("weighingSyncSkip", "缺少 type(√/×)");
                log.warn("[weighbridge-hook] localId={} backyard promote skip: missing type mark", localId);
                return;
            }
            if (!StringUtils.hasText(code)) {
                data.put("weighingSyncPromoted", false);
                data.put("weighingSyncSkip", "缺少编号");
                log.warn("[weighbridge-hook] localId={} backyard promote skip: missing code", localId);
                return;
            }

            data.put("weighingSyncType", mark);
            data.put("weighingSyncCode", code);

            JSONObject simple = new JSONObject(new LinkedHashMap<>());
            simple.put("code", code.trim());
            simple.put("negotiation", mark);
            if (tonnage != null) {
                simple.put("tonnage", tonnage);
            }
            simple.put("status", "1");
            simple.put("submitter", "地磅上报");

            if ("√".equals(mark)) {
                JSONObject created = weighingSyncInboundService.createFromSimple(simple);
                data.put("weighingSyncPromoted", true);
                data.put("weighingSyncTarget", "receipt");
                if (created != null && created.getJSONObject("data") != null) {
                    data.put("weighingSyncDataId", created.getJSONObject("data").getString("_id"));
                }
                log.info("[weighbridge-hook] localId={} promote weighing-sync receipt code={} mark=√",
                        localId, code);
                return;
            }

            // × → 议价
            if (!StringUtils.hasText(bargainInboundUrl)) {
                data.put("weighingSyncPromoted", false);
                data.put("weighingSyncSkip", "未配置 weighing.bargain-inbound-url");
                log.warn("[weighbridge-hook] localId={} code={} type=× but bargain-inbound-url empty",
                        localId, code);
                return;
            }
            if (!StringUtils.hasText(inboundApiKey)) {
                data.put("weighingSyncPromoted", false);
                data.put("weighingSyncSkip", "未配置 weighing.inbound-api-key");
                log.warn("[weighbridge-hook] localId={} code={} type=× but inbound-api-key empty",
                        localId, code);
                return;
            }

            ForwardResult forward = forwardHttp(
                    "bargain-weighing-sync",
                    bargainInboundUrl.trim(),
                    "application/json;charset=UTF-8",
                    simple.toJSONString(),
                    "Bearer " + inboundApiKey.trim());
            data.put("weighingSyncPromoted", forward.ok);
            data.put("weighingSyncTarget", "bargain");
            data.put("weighingSyncHttpStatus", forward.httpStatus);
            if (StringUtils.hasText(forward.error)) {
                data.put("weighingSyncError", forward.error);
            }
            if (!forward.ok) {
                log.warn("[weighbridge-hook] localId={} promote bargain weighing-sync failed code={} status={} err={}",
                        localId, code, forward.httpStatus, forward.error);
            } else {
                log.info("[weighbridge-hook] localId={} promote weighing-sync bargain code={} mark=×",
                        localId, code);
            }
        } catch (Exception e) {
            data.put("weighingSyncPromoted", false);
            data.put("weighingSyncError", e.getMessage());
            log.warn("[weighbridge-hook] localId={} backyard promote error: {}", localId, e.getMessage());
        }
    }

    /**
     * 仓库大磅出库 ck0 → 成品销售审批：普通写收车；磅单号 MH* 写议价开放接口。
     * 失败只记日志，不影响收件箱与钩子 success。
     */
    private void promoteWarehouseOutboundToFinishedProduct(String rawBody, Long localId, Map<String, Object> data) {
        try {
            JSONObject parsed = parsePayload(rawBody);
            if (parsed == null) {
                data.put("fpaPromoted", false);
                data.put("fpaSkip", "非 JSON 或空报文");
                log.warn("[weighbridge-hook] localId={} fpa promote skip: empty/non-json body", localId);
                return;
            }

            String poundNo = firstString(parsed,
                    "weighbridge_no", "weighbridgeNo", "bdh", "BDH", "磅单号", "提单号",
                    "ticket_no", "ticketNo", "poundNo");
            if (!StringUtils.hasText(poundNo)) {
                // 部分地磅用 number 作磅单号
                poundNo = firstString(parsed, "number", "Number", "编号");
            }
            if (!StringUtils.hasText(poundNo)) {
                data.put("fpaPromoted", false);
                data.put("fpaSkip", "缺少磅单号");
                log.warn("[weighbridge-hook] localId={} fpa promote skip: missing poundNo", localId);
                return;
            }

            JSONObject simple = buildFinishedProductPayload(parsed, poundNo.trim());
            boolean toBargain = isPricingTicket(poundNo);
            data.put("fpaPoundNo", poundNo.trim());
            data.put("fpaTarget", toBargain ? "bargain" : "receipt");

            if (!toBargain) {
                JSONObject created = finishedProductApprovalInboundService.createFromSimple(simple);
                data.put("fpaPromoted", true);
                if (created != null && created.getJSONObject("data") != null) {
                    data.put("fpaDataId", created.getJSONObject("data").getString("_id"));
                    data.put("fpaCode", created.getJSONObject("data").getString("number"));
                }
                log.info("[weighbridge-hook] localId={} promote finished-product-approval receipt poundNo={}",
                        localId, poundNo);
                return;
            }

            String url = StringUtils.hasText(bargainFpaInboundUrl)
                    ? bargainFpaInboundUrl.trim()
                    : null;
            if (!StringUtils.hasText(url)) {
                data.put("fpaPromoted", false);
                data.put("fpaSkip", "未配置 weighing.bargain-fpa-inbound-url");
                log.warn("[weighbridge-hook] localId={} poundNo={} MH* but bargain-fpa-inbound-url empty",
                        localId, poundNo);
                return;
            }
            if (!StringUtils.hasText(inboundApiKey)) {
                data.put("fpaPromoted", false);
                data.put("fpaSkip", "未配置 weighing.inbound-api-key");
                log.warn("[weighbridge-hook] localId={} poundNo={} MH* but inbound-api-key empty",
                        localId, poundNo);
                return;
            }

            ForwardResult forward = forwardHttp(
                    "bargain-finished-product-approval",
                    url,
                    "application/json;charset=UTF-8",
                    simple.toJSONString(),
                    "Bearer " + inboundApiKey.trim());
            data.put("fpaPromoted", forward.ok);
            data.put("fpaHttpStatus", forward.httpStatus);
            if (StringUtils.hasText(forward.error)) {
                data.put("fpaError", forward.error);
            }
            if (!forward.ok) {
                log.warn("[weighbridge-hook] localId={} promote bargain fpa failed poundNo={} status={} err={}",
                        localId, poundNo, forward.httpStatus, forward.error);
            } else {
                log.info("[weighbridge-hook] localId={} promote finished-product-approval bargain poundNo={}",
                        localId, poundNo);
            }
        } catch (Exception e) {
            data.put("fpaPromoted", false);
            data.put("fpaError", e.getMessage());
            log.warn("[weighbridge-hook] localId={} fpa promote error: {}", localId, e.getMessage());
        }
    }

    private static JSONObject buildFinishedProductPayload(JSONObject parsed, String poundNo) {
        JSONObject simple = new JSONObject(new LinkedHashMap<>());
        simple.put("poundNo", poundNo);
        copyIfPresent(simple, parsed, "carNo",
                "car_number", "车号", "车牌号", "TruckNo", "CH", "ch");
        copyIfPresent(simple, parsed, "grossWeight",
                "gross_weight", "毛重", "Gross", "MZ", "mz");
        copyIfPresent(simple, parsed, "tareWeight",
                "tare_weight", "皮重", "Tare", "PZ", "pz");
        copyIfPresent(simple, parsed, "deductWeight",
                "deduct_weight", "扣重");
        copyIfPresent(simple, parsed, "netWeight",
                "net_weight", "净重", "Net", "JZ", "jz", "tonnage", "吨位");
        copyIfPresent(simple, parsed, "productName",
                "category", "品名", "GoodsName", "goodsName", "wpmc");
        copyIfPresent(simple, parsed, "model",
                "型号", "_widget_1721894434076");
        copyIfPresent(simple, parsed, "warehouse",
                "仓库", "_widget_1730183130200");
        copyIfPresent(simple, parsed, "receiver",
                "receiving_unit", "收货单位");
        copyIfPresent(simple, parsed, "customer",
                "客户", "KH", "kh");
        copyIfPresent(simple, parsed, "address", "地址", "address");
        copyIfPresent(simple, parsed, "contact",
                "telephone", "联系方式", "电话");
        copyIfPresent(simple, parsed, "deliveryDate",
                "出货日期", "出库日期", "sales_date", "ales_date", "date", "Date");
        copyIfPresent(simple, parsed, "syncDate",
                "过磅同步日期", "过磅司称日期");
        simple.put("submitter", "地磅上报");
        return simple;
    }

    private static void copyIfPresent(JSONObject target, JSONObject source, String targetKey, String... sourceKeys) {
        Object val = firstRaw(source, sourceKeys);
        if (val != null) {
            target.put(targetKey, val);
        }
    }

    private boolean isPricingTicket(String poundNo) {
        if (!StringUtils.hasText(poundNo)) {
            return false;
        }
        List<String> prefixes = parsePrefixes(pricingPrefixes);
        if (prefixes.isEmpty()) {
            return false;
        }
        String upper = poundNo.trim().toUpperCase(Locale.ROOT);
        for (String prefix : prefixes) {
            if (upper.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private boolean isReceiptPrimary() {
        if (!StringUtils.hasText(primarySource)) {
            return true;
        }
        String s = primarySource.trim();
        return !"pricing".equalsIgnoreCase(s) && !"议价".equals(s);
    }

    private static JSONObject parsePayload(String rawBody) {
        if (!StringUtils.hasText(rawBody)) {
            return null;
        }
        try {
            JSONObject obj = JSON.parseObject(rawBody);
            if (obj == null) {
                return null;
            }
            // 兼容外层包 data
            JSONObject nested = obj.getJSONObject("data");
            if (nested != null && !nested.isEmpty()) {
                // 若外层也有 type/编号，优先外层；否则用 data
                if (!hasAnyKey(obj, "type", "Type", "议价/销户", "销户/议价", "code", "编号")
                        && hasAnyKey(nested, "type", "Type", "议价/销户", "销户/议价", "code", "编号")) {
                    return nested;
                }
            }
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean hasAnyKey(JSONObject obj, String... keys) {
        if (obj == null) {
            return false;
        }
        for (String k : keys) {
            if (obj.containsKey(k) && obj.get(k) != null
                    && StringUtils.hasText(String.valueOf(obj.get(k)))) {
                return true;
            }
        }
        return false;
    }

    /** 仅认 √ / × */
    private static String extractRouteMark(JSONObject obj) {
        String raw = firstString(obj,
                "type", "Type", "TYPE",
                "议价/销户", "销户/议价", "negotiation");
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        String s = raw.trim();
        if ("√".equals(s) || "✓".equals(s)) {
            return "√";
        }
        if ("×".equals(s) || "x".equalsIgnoreCase(s) || "✕".equals(s) || "✗".equals(s)) {
            return "×";
        }
        // 兼容全角
        if (s.contains("√") || s.contains("✓")) {
            return "√";
        }
        if (s.contains("×") || s.contains("✕") || s.contains("✗")) {
            return "×";
        }
        return null;
    }

    private static String extractCode(JSONObject obj) {
        return firstString(obj,
                "code", "编号", "number", "Number",
                "weighbridge_no", "weighbridgeNo", "bdh", "BDH",
                "磅单号", "ticket_no", "ticketNo", "GoodsName", "goodsName");
    }

    private static Object extractTonnage(JSONObject obj) {
        Object raw = firstRaw(obj,
                "tonnage", "吨位", "净重", "Net", "net", "jz", "JZ",
                "NetWeight", "netWeight", "net_weight");
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number) {
            return raw;
        }
        try {
            return Double.parseDouble(String.valueOf(raw).trim());
        } catch (Exception e) {
            return raw;
        }
    }

    private static String firstString(JSONObject obj, String... keys) {
        Object v = firstRaw(obj, keys);
        return v == null ? null : String.valueOf(v).trim();
    }

    private static Object firstRaw(JSONObject obj, String... keys) {
        if (obj == null) {
            return null;
        }
        for (String key : keys) {
            if (!obj.containsKey(key)) {
                continue;
            }
            Object val = obj.get(key);
            if (val instanceof JSONObject) {
                JSONObject nested = (JSONObject) val;
                if (nested.containsKey("value")) {
                    Object inner = nested.get("value");
                    if (inner != null && StringUtils.hasText(String.valueOf(inner))) {
                        return inner;
                    }
                }
            }
            if (val != null && StringUtils.hasText(String.valueOf(val))) {
                return val;
            }
        }
        return null;
    }

    private ForwardResult forwardHttp(String target, String url, String contentType, String rawBody, String authorization) {
        if (!StringUtils.hasText(url)) {
            return ForwardResult.fail(0, "未配置 URL for " + target);
        }
        try {
            MediaType mediaType = StringUtils.hasText(contentType)
                    ? MediaType.parse(contentType)
                    : JSON_UTF8;
            if (mediaType == null) {
                mediaType = JSON_UTF8;
            }
            RequestBody body = RequestBody.create(rawBody == null ? "" : rawBody, mediaType);
            Request.Builder builder = new Request.Builder()
                    .url(url.trim())
                    .post(body)
                    .header("Content-Type", mediaType.toString());
            if (StringUtils.hasText(authorization)) {
                builder.header("Authorization", authorization.trim());
            }
            try (Response response = httpClient.newCall(builder.build()).execute()) {
                int code = response.code();
                String respBody = response.body() != null ? response.body().string() : "";
                if (code >= 200 && code < 300) {
                    return ForwardResult.ok(code, respBody);
                }
                return ForwardResult.fail(code, truncate(respBody, 500));
            }
        } catch (Exception e) {
            return ForwardResult.fail(0, e.getMessage());
        }
    }

    /** 议价 hook：优先 pricing；未配则回退 ck1（大地磅原 ckurl1）。 */
    private String resolvePricingUrl() {
        if (StringUtils.hasText(pricingHook)) {
            return pricingHook;
        }
        return ck1;
    }

    /**
     * 卖货出库走议价：磅单号 weighbridge_no / bdh / number 命中前缀（默认 MH）。
     */
    private boolean isPricingOutbound(String rawBody) {
        if (!StringUtils.hasText(rawBody)) {
            return false;
        }
        List<String> prefixes = parsePrefixes(pricingPrefixes);
        if (prefixes.isEmpty()) {
            return false;
        }
        String ticket = extractTicketNo(rawBody);
        if (!StringUtils.hasText(ticket)) {
            return false;
        }
        String upper = ticket.trim().toUpperCase(Locale.ROOT);
        for (String prefix : prefixes) {
            if (upper.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private static String extractTicketNo(String rawBody) {
        try {
            JSONObject obj = JSON.parseObject(rawBody);
            if (obj == null) {
                return null;
            }
            String[] keys = {
                    "weighbridge_no", "weighbridgeNo", "bdh", "BDH",
                    "number", "磅单号", "ticket_no", "ticketNo"
            };
            for (String k : keys) {
                Object v = obj.get(k);
                if (v != null && StringUtils.hasText(String.valueOf(v))) {
                    return String.valueOf(v).trim();
                }
            }
        } catch (Exception ignored) {
            // 非 JSON 时不走议价分流
        }
        return null;
    }

    private static List<String> parsePrefixes(String raw) {
        List<String> out = new ArrayList<>();
        if (!StringUtils.hasText(raw)) {
            return out;
        }
        for (String part : raw.split("[,;\\s]+")) {
            if (StringUtils.hasText(part)) {
                out.add(part.trim().toUpperCase(Locale.ROOT));
            }
        }
        return out;
    }

    private String forwardUrlOf(String channel) {
        switch (channel) {
            case "rk0":
                return rk0;
            case "rk1":
                return rk1;
            case "ck0":
                return ck0;
            case "ck1":
                return ck1;
            default:
                return null;
        }
    }

    private String inboxTypeOf(String channel) {
        String mapped;
        switch (channel) {
            case "rk0":
                mapped = inboxRk0;
                break;
            case "rk1":
                mapped = inboxRk1;
                break;
            case "ck0":
                mapped = inboxCk0;
                break;
            case "ck1":
                mapped = inboxCk1;
                break;
            default:
                mapped = OpenJsonInbox.TYPE_BACKYARD;
        }
        if (OpenJsonInbox.TYPE_WAREHOUSE.equalsIgnoreCase(mapped)
                || "type2".equalsIgnoreCase(mapped)
                || "warehouse".equalsIgnoreCase(mapped)
                || "大磅".equals(mapped)) {
            return OpenJsonInbox.TYPE_WAREHOUSE;
        }
        return OpenJsonInbox.TYPE_BACKYARD;
    }

    private static String normalizeChannel(String channel) {
        if (!StringUtils.hasText(channel)) {
            throw new IllegalArgumentException("channel 不能为空");
        }
        String key = channel.trim().toLowerCase(Locale.ROOT);
        if (!key.equals("rk0") && !key.equals("rk1") && !key.equals("ck0") && !key.equals("ck1")) {
            throw new IllegalArgumentException("不支持的 channel: " + channel + "，仅 rk0/rk1/ck0/ck1");
        }
        return key;
    }

    private static String truncate(String s, int max) {
        if (s == null) {
            return "";
        }
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private static final class ForwardResult {
        final boolean ok;
        final int httpStatus;
        final String error;

        private ForwardResult(boolean ok, int httpStatus, String error) {
            this.ok = ok;
            this.httpStatus = httpStatus;
            this.error = error;
        }

        static ForwardResult ok(int status, String body) {
            return new ForwardResult(true, status, null);
        }

        static ForwardResult fail(int status, String error) {
            return new ForwardResult(false, status, error);
        }
    }
}
