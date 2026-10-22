package com.zuantan.dismantling.controller;

import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.WeighingSyncInboundService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 地磅上报开放接口：把原简道云 data/create 目标换成平台自身。
 * <ul>
 *   <li>兼容路径：POST /api/open/v5/app/entry/data/create</li>
 *   <li>简化路径：POST /api/open/weighing-sync</li>
 * </ul>
 * 鉴权：Authorization: Bearer {weighing.inbound-api-key}
 */
@RestController
@RequestMapping("/api/open")
public class WeighingSyncOpenController {

    private final WeighingSyncInboundService inboundService;

    public WeighingSyncOpenController(WeighingSyncInboundService inboundService) {
        this.inboundService = inboundService;
    }

    /** 兼容简道云开放接口路径与报文，地磅软件可把 Base URL 指到本服务。 */
    @PostMapping("/v5/app/entry/data/create")
    public ResponseEntity<?> createCompatible(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody(required = false) JSONObject body) {
        ResponseEntity<?> denied = denyIfInvalid(authorization);
        if (denied != null) {
            return denied;
        }
        try {
            JSONObject created = inboundService.createFromJdyPayload(body);
            return ResponseEntity.ok(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(errorBody(400, e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(errorBody(500, e.getMessage()));
        }
    }

    /** 简化入库：业务字段直接传 code / negotiation / tonnage / status。 */
    @PostMapping("/weighing-sync")
    public Result<JSONObject> createSimple(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody(required = false) JSONObject body) {
        if (!inboundService.isConfigured()) {
            return Result.error("未配置 weighing.inbound-api-key");
        }
        if (!inboundService.isApiKeyValid(authorization)) {
            return Result.error(401, "API Key 无效");
        }
        try {
            return Result.success("入库成功", inboundService.createFromSimple(body));
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("入库失败: " + e.getMessage());
        }
    }

    private ResponseEntity<?> denyIfInvalid(String authorization) {
        if (!inboundService.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(errorBody(503, "未配置 weighing.inbound-api-key"));
        }
        if (!inboundService.isApiKeyValid(authorization)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(errorBody(401, "API Key 无效"));
        }
        return null;
    }

    private static JSONObject errorBody(int code, String msg) {
        JSONObject err = new JSONObject();
        err.put("code", code);
        err.put("msg", msg);
        return err;
    }
}
