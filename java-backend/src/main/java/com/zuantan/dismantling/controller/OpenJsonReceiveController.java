package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.entity.OpenJsonInbox;
import com.zuantan.dismantling.service.OpenJsonInboxService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.util.StreamUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 开放 JSON 接收 / 查询：免登录、不校验报文结构，任意正文均可传入。
 * <ul>
 *   <li>type1 后院小磅：POST/GET /api/open/json-receive/type1[/list]</li>
 *   <li>type2 仓库大磅：POST/GET /api/open/json-receive/type2[/list]</li>
 * </ul>
 * 地磅「上报程序」成功判定依赖响应体中的 {@code msg}/{@code success}，
 * POST 入库因此返回兼容简道云 webhook 的扁平字段，不走统一 {@link Result} 外壳。
 */
@RestController
@RequestMapping("/api/open/json-receive")
public class OpenJsonReceiveController {

    private static final Logger log = LoggerFactory.getLogger(OpenJsonReceiveController.class);

    private final OpenJsonInboxService openJsonInboxService;

    public OpenJsonReceiveController(OpenJsonInboxService openJsonInboxService) {
        this.openJsonInboxService = openJsonInboxService;
    }

    @PostMapping(value = "/type1", consumes = MediaType.ALL_VALUE)
    public Map<String, Object> receiveType1(HttpServletRequest request) {
        return receive(OpenJsonInbox.TYPE_BACKYARD, request);
    }

    @PostMapping(value = "/type2", consumes = MediaType.ALL_VALUE)
    public Map<String, Object> receiveType2(HttpServletRequest request) {
        return receive(OpenJsonInbox.TYPE_WAREHOUSE, request);
    }

    @GetMapping("/type1/list")
    public Result<PageResult<List<OpenJsonInbox>>> listType1(
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String keyword) {
        return Result.success(openJsonInboxService.list(OpenJsonInbox.TYPE_BACKYARD, pageNo, pageSize, keyword));
    }

    @GetMapping("/type2/list")
    public Result<PageResult<List<OpenJsonInbox>>> listType2(
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String keyword) {
        return Result.success(openJsonInboxService.list(OpenJsonInbox.TYPE_WAREHOUSE, pageNo, pageSize, keyword));
    }

    private Map<String, Object> receive(String type, HttpServletRequest request) {
        String raw = readBody(request);
        String contentType = request.getContentType();
        String clientIp = resolveClientIp(request);
        OpenJsonInbox saved = openJsonInboxService.save(type, contentType, raw, clientIp);
        log.info("[open-json-receive] id={} type={} contentType={} length={} ip={}",
                saved.getId(),
                type,
                contentType,
                raw == null ? 0 : raw.length(),
                clientIp);

        Map<String, Object> data = new HashMap<>();
        data.put("id", saved.getId());
        data.put("type", type);
        data.put("received", true);
        data.put("contentType", contentType);
        data.put("length", raw == null ? 0 : raw.length());

        // 上报程序：读 msg / success 判定成功并置 uploadflag=1
        Map<String, Object> resp = new HashMap<>();
        resp.put("code", 0);
        resp.put("msg", "success");
        resp.put("message", "success");
        resp.put("data", data);
        return resp;
    }

    private static String readBody(HttpServletRequest request) {
        try {
            return StreamUtils.copyToString(request.getInputStream(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            log.warn("[open-json-receive] read body failed: {}", e.getMessage());
            return "";
        }
    }

    private static String resolveClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.trim().isEmpty()) {
            return forwarded.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.trim().isEmpty()) {
            return realIp.trim();
        }
        return request.getRemoteAddr();
    }
}
