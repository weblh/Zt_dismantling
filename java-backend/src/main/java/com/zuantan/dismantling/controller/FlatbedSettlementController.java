package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.FlatbedSettlementService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/business/flatbed-settlement")
public class FlatbedSettlementController {

    private final FlatbedSettlementService flatbedSettlementService;

    public FlatbedSettlementController(FlatbedSettlementService flatbedSettlementService) {
        this.flatbedSettlementService = flatbedSettlementService;
    }

    @PostMapping("/submit")
    public Result<Map<String, Object>> submit(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        try {
            return Result.success(flatbedSettlementService.submit(
                    body, resolveOperator(body, request), resolveUserId(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/{dataId}/mark-paid")
    public Result<Map<String, Object>> markPaid(@PathVariable String dataId,
                                                @RequestBody(required = false) Map<String, Object> body,
                                                HttpServletRequest request) {
        try {
            return Result.success(flatbedSettlementService.markPaid(dataId, resolveOperator(body, request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/list")
    public Result<List<Map<String, Object>>> list() {
        return Result.success(flatbedSettlementService.listAll());
    }

    @GetMapping("/paid-options")
    public Result<List<Map<String, Object>>> paidOptions() {
        return Result.success(flatbedSettlementService.listPaidForPayment());
    }

    @GetMapping("/{dataId}/oa-detail")
    public Result<Map<String, Object>> oaDetail(@PathVariable String dataId) {
        return Result.success(flatbedSettlementService.oaDetail(dataId));
    }

    private Long resolveUserId(HttpServletRequest request) {
        Object attr = request.getAttribute("userId");
        if (attr instanceof Number) {
            return ((Number) attr).longValue();
        }
        if (attr != null) {
            try {
                return Long.parseLong(String.valueOf(attr));
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String resolveOperator(Map<?, ?> body, HttpServletRequest request) {
        if (body != null) {
            Object name = body.get("operatorName");
            if (name == null) {
                name = body.get("submitter");
            }
            if (name != null && StringUtils.hasText(String.valueOf(name))) {
                return String.valueOf(name).trim();
            }
        }
        Object attr = request.getAttribute("username");
        if (attr != null && StringUtils.hasText(String.valueOf(attr))) {
            return String.valueOf(attr);
        }
        return "系统";
    }
}
