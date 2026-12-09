package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizRecordMetaService;
import com.zuantan.dismantling.service.SalesApprovalService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 通用业务记录侧栏 API：数据日志 / 评论。
 */
@RestController
@RequestMapping("/api/business/record/{bizKey}/{recordKey}")
public class BizRecordMetaController {

    private final BizRecordMetaService bizRecordMetaService;
    private final SalesApprovalService salesApprovalService;

    public BizRecordMetaController(BizRecordMetaService bizRecordMetaService,
                                   SalesApprovalService salesApprovalService) {
        this.bizRecordMetaService = bizRecordMetaService;
        this.salesApprovalService = salesApprovalService;
    }

    @GetMapping("/timeline")
    public Result<List<Map<String, Object>>> timeline(@PathVariable String bizKey,
                                                      @PathVariable String recordKey) {
        return Result.success(bizRecordMetaService.listTimeline(bizKey, recordKey));
    }

    /** 导入/新建/驳回后重新提交：写入流程动态并进入首个人工审批节点（销售审批为库管） */
    @PostMapping("/timeline/start")
    public Result<Map<String, Object>> startTimeline(@PathVariable String bizKey,
                                                     @PathVariable String recordKey,
                                                     @RequestBody(required = false) Map<String, String> body,
                                                     HttpServletRequest request) {
        String operator = body == null ? null : body.get("operatorName");
        if (!StringUtils.hasText(operator)) {
            operator = resolveOperator(body, request);
        }
        String currentNode = body == null ? null : body.get("currentNode");
        String processStatus = body == null ? null : body.get("processStatus");
        if (SalesApprovalService.isSalesApproval(bizKey)) {
            return Result.success(
                    salesApprovalService.start(bizKey, recordKey, operator, currentNode, processStatus));
        }
        bizRecordMetaService.startProcess(bizKey, recordKey, operator, currentNode, processStatus);
        Map<String, Object> ok = new java.util.LinkedHashMap<>();
        ok.put("dataId", recordKey);
        ok.put("processStatus", StringUtils.hasText(processStatus) ? processStatus : "审批中");
        ok.put("currentNode", StringUtils.hasText(currentNode) ? currentNode : "审批");
        ok.put("message", "已发起");
        return Result.success(ok);
    }

    @GetMapping("/logs")
    public Result<List<Map<String, Object>>> logs(@PathVariable String bizKey,
                                                  @PathVariable String recordKey) {
        if (SalesApprovalService.isSalesApproval(bizKey)) {
            salesApprovalService.cleanupDuplicateStartLogs(bizKey, recordKey);
        }
        return Result.success(bizRecordMetaService.listDataLogs(bizKey, recordKey));
    }

    @PostMapping("/logs")
    public Result<Void> appendLog(@PathVariable String bizKey,
                                  @PathVariable String recordKey,
                                  @RequestBody Map<String, String> body,
                                  HttpServletRequest request) {
        String action = body == null ? null : body.get("action");
        String summary = body == null ? null : body.get("summary");
        String operator = body == null ? null : body.get("operatorName");
        if (!StringUtils.hasText(operator)) {
            operator = resolveOperator(body, request);
        }
        bizRecordMetaService.appendDataLog(bizKey, recordKey, action, operator, summary);
        return Result.success();
    }

    @GetMapping("/comments")
    public Result<List<Map<String, Object>>> comments(@PathVariable String bizKey,
                                                      @PathVariable String recordKey) {
        return Result.success(bizRecordMetaService.listComments(bizKey, recordKey));
    }

    @PostMapping("/comments")
    public Result<Map<String, Object>> addComment(@PathVariable String bizKey,
                                                  @PathVariable String recordKey,
                                                  @RequestBody Map<String, String> body,
                                                  HttpServletRequest request) {
        try {
            String content = body == null ? null : body.get("content");
            String author = body == null ? null : body.get("authorName");
            if (!StringUtils.hasText(author)) {
                author = resolveOperator(body, request);
            }
            return Result.success(bizRecordMetaService.addComment(bizKey, recordKey, content, author));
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
