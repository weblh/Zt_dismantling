package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizRecordMetaService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 通用业务流程：节点定义。
 */
@RestController
@RequestMapping("/api/business/process/{bizKey}")
public class BizProcessController {

    private final BizRecordMetaService bizRecordMetaService;

    public BizProcessController(BizRecordMetaService bizRecordMetaService) {
        this.bizRecordMetaService = bizRecordMetaService;
    }

    @GetMapping("/nodes")
    public Result<List<Map<String, Object>>> nodes(@PathVariable String bizKey) {
        return Result.success(bizRecordMetaService.listProcessNodes(bizKey));
    }
}
