package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizRecordMetaService;
import com.zuantan.dismantling.service.SalesApprovalService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 通用业务流程：节点定义 / 批量发起。
 */
@RestController
@RequestMapping("/api/business/process/{bizKey}")
public class BizProcessController {

    private final BizRecordMetaService bizRecordMetaService;
    private final SalesApprovalService salesApprovalService;

    public BizProcessController(BizRecordMetaService bizRecordMetaService,
                                SalesApprovalService salesApprovalService) {
        this.bizRecordMetaService = bizRecordMetaService;
        this.salesApprovalService = salesApprovalService;
    }

    @GetMapping("/nodes")
    public Result<List<Map<String, Object>>> nodes(@PathVariable String bizKey) {
        return Result.success(bizRecordMetaService.listProcessNodes(bizKey));
    }

    /**
     * 导入后批量发起审批流程。
     * body: { recordKeys: string[], operatorName?, currentNode?, processStatus? }
     */
    @PostMapping("/batch-start")
    public Result<Map<String, Object>> batchStart(@PathVariable String bizKey,
                                                  @RequestBody Map<String, Object> body,
                                                  HttpServletRequest request) {
        List<String> recordKeys = new ArrayList<>();
        if (body != null && body.get("recordKeys") instanceof List) {
            for (Object o : (List<?>) body.get("recordKeys")) {
                if (o != null && StringUtils.hasText(String.valueOf(o))) {
                    recordKeys.add(String.valueOf(o).trim());
                }
            }
        }
        String operator = body == null ? null : stringify(body.get("operatorName"));
        if (!StringUtils.hasText(operator)) {
            Object attr = request.getAttribute("username");
            operator = attr == null ? "系统" : String.valueOf(attr);
        }
        String currentNode = body == null ? null : stringify(body.get("currentNode"));
        String processStatus = body == null ? null : stringify(body.get("processStatus"));
        boolean forceRestart = body != null && Boolean.TRUE.equals(body.get("forceRestart"));
        if (!forceRestart && body != null) {
            Object fr = body.get("forceRestart");
            forceRestart = fr != null && ("true".equalsIgnoreCase(String.valueOf(fr)) || "1".equals(String.valueOf(fr)));
        }
        Map<String, Object> result;
        if (SalesApprovalService.isSalesApproval(bizKey)) {
            result = salesApprovalService.batchStart(
                    bizKey, recordKeys, operator, currentNode, processStatus, forceRestart);
        } else {
            result = bizRecordMetaService.batchStartProcess(
                    bizKey, recordKeys, operator, currentNode, processStatus);
        }
        return Result.success(result);
    }

    private static String stringify(Object v) {
        return v == null ? null : String.valueOf(v).trim();
    }
}
