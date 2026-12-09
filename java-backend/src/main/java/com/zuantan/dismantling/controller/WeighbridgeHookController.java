package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.service.WeighbridgeDualWriteService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StreamUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * 地磅上报入口：写入本地「过磅系统数据管理」，并按配置原样转发简道云。
 * <p>
 * 地磅机（含大磅）把 rkurl0/1、ckurl0/1 指到本接口即可；大磅 cztype=0 → rk0/ck0 → type2。
 * 出库分流：磅单号 MH* → 议价 hook；其余按通道原样转发。
 * 响应禁止 gzip（见 nginx weighbridge-hook location），否则 .NET 上报程序认不出 success 会死循环。
 */
@RestController
@RequestMapping("/api/open/weighbridge-hook")
public class WeighbridgeHookController {

    private final WeighbridgeDualWriteService dualWriteService;

    public WeighbridgeHookController(WeighbridgeDualWriteService dualWriteService) {
        this.dualWriteService = dualWriteService;
    }

    @PostMapping(value = "/{channel}", consumes = MediaType.ALL_VALUE)
    public ResponseEntity<Map<String, Object>> receivePost(
            @PathVariable String channel,
            HttpServletRequest request) {
        return plainJson(receive(channel, request));
    }

    /** 兼容误用 GET / 浏览器探测，避免刷 Method Not Supported；有 body/query 时同样入库。 */
    @GetMapping("/{channel}")
    public ResponseEntity<Map<String, Object>> receiveGet(
            @PathVariable String channel,
            HttpServletRequest request) {
        return plainJson(receive(channel, request));
    }

    private Map<String, Object> receive(String channel, HttpServletRequest request) {
        try {
            String raw = readBody(request);
            if ((raw == null || raw.trim().isEmpty()) && request.getQueryString() != null) {
                raw = request.getQueryString();
            }
            return dualWriteService.dualWrite(
                    channel,
                    request.getContentType(),
                    raw,
                    resolveClientIp(request));
        } catch (IllegalArgumentException e) {
            Map<String, Object> err = new HashMap<>();
            err.put("code", 400);
            err.put("msg", e.getMessage());
            err.put("message", e.getMessage());
            return err;
        }
    }

    /** 显式禁止压缩，防止中间层 gzip 后上报程序读不到明文 success。 */
    private static ResponseEntity<Map<String, Object>> plainJson(Map<String, Object> body) {
        return ResponseEntity.ok()
                .header("Cache-Control", "no-transform")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body);
    }

    private static String readBody(HttpServletRequest request) {
        try {
            return StreamUtils.copyToString(request.getInputStream(), StandardCharsets.UTF_8);
        } catch (Exception e) {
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
