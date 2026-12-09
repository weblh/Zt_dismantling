package com.zuantan.dismantling.controller;

import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.FinishedProductApprovalInboundService;
import org.springframework.web.bind.annotation.*;

/**
 * 大地磅出库 → 成品销售审批单开放接口。
 * <p>
 * POST /api/open/finished-product-approval
 * Authorization: Bearer {weighing.inbound-api-key}
 */
@RestController
@RequestMapping("/api/open")
public class FinishedProductApprovalOpenController {

    private final FinishedProductApprovalInboundService inboundService;

    public FinishedProductApprovalOpenController(FinishedProductApprovalInboundService inboundService) {
        this.inboundService = inboundService;
    }

    @PostMapping("/finished-product-approval")
    public Result<JSONObject> create(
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
}
