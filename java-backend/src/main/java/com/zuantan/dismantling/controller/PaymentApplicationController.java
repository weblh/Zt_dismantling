package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.PaymentApplicationService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/business/payment-application")
public class PaymentApplicationController {

    private final PaymentApplicationService paymentApplicationService;

    public PaymentApplicationController(PaymentApplicationService paymentApplicationService) {
        this.paymentApplicationService = paymentApplicationService;
    }

    /** 本系统本地提交并启动流程（不向简道云发送）。 */
    @PostMapping("/submit")
    public Result<Map<String, Object>> submit(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        try {
            String operator = resolveOperator(body, request);
            return Result.success(paymentApplicationService.submitToJdy(body, operator));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 流程节点定义（流程分析）。 */
    @GetMapping("/process-nodes")
    public Result<List<Map<String, Object>>> processNodes() {
        return Result.success(paymentApplicationService.listProcessNodes());
    }

    /** 单条记录的流程动态。 */
    @GetMapping("/{recordKey}/timeline")
    public Result<List<Map<String, Object>>> timeline(@PathVariable String recordKey) {
        return Result.success(paymentApplicationService.listTimeline(recordKey));
    }

    /** 数据日志。 */
    @GetMapping("/{recordKey}/logs")
    public Result<List<Map<String, Object>>> logs(@PathVariable String recordKey) {
        return Result.success(paymentApplicationService.listDataLogs(recordKey));
    }

    /** 评论列表。 */
    @GetMapping("/{recordKey}/comments")
    public Result<List<Map<String, Object>>> comments(@PathVariable String recordKey) {
        return Result.success(paymentApplicationService.listComments(recordKey));
    }

    /** 发表评论。 */
    @PostMapping("/{recordKey}/comments")
    public Result<Map<String, Object>> addComment(@PathVariable String recordKey,
                                                  @RequestBody Map<String, String> body,
                                                  HttpServletRequest request) {
        try {
            String content = body == null ? null : body.get("content");
            String author = body == null ? null : body.get("authorName");
            if (!StringUtils.hasText(author)) {
                author = resolveOperator(body, request);
            }
            return Result.success(paymentApplicationService.addComment(recordKey, content, author));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private String resolveOperator(Map<?, ?> body, HttpServletRequest request) {
        if (body != null) {
            Object name = body.get("operatorName");
            if (name == null) {
                name = body.get("authorName");
            }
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
