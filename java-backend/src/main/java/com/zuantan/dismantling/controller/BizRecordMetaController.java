package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizRecordMetaService;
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

    public BizRecordMetaController(BizRecordMetaService bizRecordMetaService) {
        this.bizRecordMetaService = bizRecordMetaService;
    }

    @GetMapping("/timeline")
    public Result<List<Map<String, Object>>> timeline(@PathVariable String bizKey,
                                                      @PathVariable String recordKey) {
        return Result.success(bizRecordMetaService.listTimeline(bizKey, recordKey));
    }

    @GetMapping("/logs")
    public Result<List<Map<String, Object>>> logs(@PathVariable String bizKey,
                                                  @PathVariable String recordKey) {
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
