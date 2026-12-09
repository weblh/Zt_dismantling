package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.SalesApprovalService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 成品/配件销售审批：同意 / 驳回 / 我的待办。
 */
@RestController
@RequestMapping("/api/business/sales-approval/{bizKey}")
public class SalesApprovalController {

    private final SalesApprovalService salesApprovalService;

    public SalesApprovalController(SalesApprovalService salesApprovalService) {
        this.salesApprovalService = salesApprovalService;
    }

    @PostMapping("/{recordKey}/approve")
    public Result<Map<String, Object>> approve(@PathVariable String bizKey,
                                               @PathVariable String recordKey,
                                               @RequestBody(required = false) Map<String, String> body,
                                               HttpServletRequest request) {
        try {
            ensureSalesBiz(bizKey);
            Long userId = requireUserId(request);
            String operator = resolveOperator(body, request);
            String remark = body == null ? null : body.get("remark");
            return Result.success(salesApprovalService.approve(bizKey, recordKey, userId, operator, remark));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/{recordKey}/reject")
    public Result<Map<String, Object>> reject(@PathVariable String bizKey,
                                              @PathVariable String recordKey,
                                              @RequestBody(required = false) Map<String, String> body,
                                              HttpServletRequest request) {
        try {
            ensureSalesBiz(bizKey);
            Long userId = requireUserId(request);
            String operator = resolveOperator(body, request);
            String remark = body == null ? null : body.get("remark");
            return Result.success(salesApprovalService.reject(bizKey, recordKey, userId, operator, remark));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/my-todos")
    public Result<List<Map<String, Object>>> myTodos(@PathVariable String bizKey,
                                                     HttpServletRequest request) {
        try {
            ensureSalesBiz(bizKey);
            Long userId = requireUserId(request);
            return Result.success(salesApprovalService.listMyTodos(bizKey, userId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/my-processed")
    public Result<List<Map<String, Object>>> myProcessed(@PathVariable String bizKey,
                                                         HttpServletRequest request) {
        try {
            ensureSalesBiz(bizKey);
            Long userId = requireUserId(request);
            return Result.success(salesApprovalService.listMyProcessed(bizKey, userId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/{recordKey}/can-act")
    public Result<Map<String, Object>> canAct(@PathVariable String bizKey,
                                              @PathVariable String recordKey,
                                              @RequestParam(required = false) String altKeys,
                                              HttpServletRequest request) {
        try {
            ensureSalesBiz(bizKey);
            Long userId = requireUserId(request);
            return Result.success(salesApprovalService.resolveCanAct(bizKey, recordKey, altKeys, userId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private void ensureSalesBiz(String bizKey) {
        if (!SalesApprovalService.isSalesApproval(bizKey)) {
            throw new RuntimeException("不支持的业务类型");
        }
    }

    private Long requireUserId(HttpServletRequest request) {
        Long userId = resolveUserId(request);
        if (userId == null) {
            throw new RuntimeException("请先登录");
        }
        return userId;
    }

    private Long resolveUserId(HttpServletRequest request) {
        Object attr = request.getAttribute("userId");
        if (attr instanceof Number) {
            return ((Number) attr).longValue();
        }
        if (attr != null && StringUtils.hasText(String.valueOf(attr))) {
            try {
                return Long.parseLong(String.valueOf(attr).trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String resolveOperator(Map<?, ?> body, HttpServletRequest request) {
        if (body != null) {
            Object name = body.get("operatorName");
            if (name == null) name = body.get("authorName");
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
