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
            Long userId = resolveUserId(request);
            return Result.success(paymentApplicationService.submitToJdy(body, operator, userId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 审批通过并推进下一节点；可附带 images / paymentReceipt。 */
    @PostMapping("/{recordKey}/approve")
    public Result<Map<String, Object>> approve(@PathVariable String recordKey,
                                               @RequestBody(required = false) Map<String, Object> body,
                                               HttpServletRequest request) {
        try {
            Long userId = requireUserId(request);
            String operator = resolveOperator(body, request);
            String remark = body == null || body.get("remark") == null ? null : String.valueOf(body.get("remark"));
            return Result.success(paymentApplicationService.approve(
                    recordKey, userId, operator, remark, extractAttachments(body)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 财务待办中保存图片 / 付款回执单（不推进节点）。 */
    @PostMapping("/{recordKey}/attachments")
    public Result<Map<String, Object>> saveAttachments(@PathVariable String recordKey,
                                                       @RequestBody(required = false) Map<String, Object> body,
                                                       HttpServletRequest request) {
        try {
            Long userId = requireUserId(request);
            String operator = resolveOperator(body, request);
            return Result.success(paymentApplicationService.saveAttachments(
                    recordKey, userId, operator, extractAttachments(body)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 已上传付款回执时完结流程（纠偏：财务付完却卡在财务总监等节点）。 */
    @PostMapping("/{recordKey}/complete-paid")
    public Result<Map<String, Object>> completePaid(@PathVariable String recordKey,
                                                    @RequestBody(required = false) Map<String, Object> body,
                                                    HttpServletRequest request) {
        try {
            requireUserId(request);
            String operator = resolveOperator(body, request);
            return Result.success(paymentApplicationService.completeAfterPaid(recordKey, operator));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 审批驳回。 */
    @PostMapping("/{recordKey}/reject")
    public Result<Map<String, Object>> reject(@PathVariable String recordKey,
                                              @RequestBody(required = false) Map<String, String> body,
                                              HttpServletRequest request) {
        try {
            Long userId = requireUserId(request);
            String operator = resolveOperator(body, request);
            String remark = body == null ? null : body.get("remark");
            return Result.success(paymentApplicationService.reject(recordKey, userId, operator, remark));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private static Map<String, Object> extractAttachments(Map<String, Object> body) {
        if (body == null || body.isEmpty()) {
            return null;
        }
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        if (body.containsKey("images")) {
            out.put("images", body.get("images"));
        }
        if (body.containsKey("paymentReceipt")) {
            out.put("paymentReceipt", body.get("paymentReceipt"));
        }
        if (body.containsKey("图片")) {
            out.put("图片", body.get("图片"));
        }
        if (body.containsKey("付款回执单")) {
            out.put("付款回执单", body.get("付款回执单"));
        }
        return out.isEmpty() ? null : out;
    }

    /** 当前登录用户的付款申请待办。 */
    @GetMapping("/my-todos")
    public Result<List<Map<String, Object>>> myTodos(HttpServletRequest request) {
        try {
            Long userId = requireUserId(request);
            return Result.success(paymentApplicationService.listMyTodos(userId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 当前登录用户已办理（同意/驳回）的付款申请。 */
    @GetMapping("/my-processed")
    public Result<List<Map<String, Object>>> myProcessed(HttpServletRequest request) {
        try {
            Long userId = requireUserId(request);
            return Result.success(paymentApplicationService.listMyProcessed(userId));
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

    /** 钉钉 OA 审批详情快照（散户 ≥1 万 OA 路径）。 */
    @GetMapping("/{recordKey}/oa-detail")
    public Result<Map<String, Object>> oaDetail(@PathVariable String recordKey) {
        return Result.success(paymentApplicationService.oaDetail(recordKey));
    }

    /** 单条付款申请详情（H5 / 钉钉「查看详情」深链）。 */
    @GetMapping("/{recordKey}/detail")
    public Result<Map<String, Object>> detail(@PathVariable String recordKey) {
        try {
            Map<String, Object> row = paymentApplicationService.getDetail(recordKey);
            if (row == null) {
                return Result.error("未找到付款申请: " + recordKey);
            }
            return Result.success(row);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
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

    private Long requireUserId(HttpServletRequest request) {
        Long userId = resolveUserId(request);
        if (userId == null) {
            throw new RuntimeException("未登录或无法识别用户");
        }
        return userId;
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
