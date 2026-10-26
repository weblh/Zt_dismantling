package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.FlatbedPaymentApplicationService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.Map;

@RestController
@RequestMapping("/api/business/flatbed-payment-application")
public class FlatbedPaymentApplicationController {

    private final FlatbedPaymentApplicationService service;

    public FlatbedPaymentApplicationController(FlatbedPaymentApplicationService service) {
        this.service = service;
    }

    @GetMapping("/list")
    public Result<java.util.List<Map<String, Object>>> list() {
        return Result.success(service.listAll());
    }

    @PostMapping("/submit-prepay")
    public Result<Map<String, Object>> submitPrepay(@RequestBody Map<String, Object> body,
                                                    HttpServletRequest request) {
        try {
            return Result.success(service.submitPrepay(
                    body, resolveOperator(body, request), resolveUserId(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/{dataId}/submit-tail")
    public Result<Map<String, Object>> submitTail(@PathVariable String dataId,
                                                  @RequestBody(required = false) Map<String, Object> body,
                                                  HttpServletRequest request) {
        try {
            return Result.success(service.submitTail(
                    dataId, body, resolveOperator(body, request), resolveUserId(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/{dataId}/oa-detail")
    public Result<Map<String, Object>> oaDetail(@PathVariable String dataId) {
        return Result.success(service.oaDetail(dataId));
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
