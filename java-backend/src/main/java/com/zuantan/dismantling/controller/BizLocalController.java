package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizLocalService;
import com.zuantan.dismantling.service.JdyBusinessDataService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/biz-local")
public class BizLocalController {

    private final BizLocalService bizLocalService;
    private final JdyBusinessDataService jdyBusinessDataService;

    public BizLocalController(BizLocalService bizLocalService,
                              JdyBusinessDataService jdyBusinessDataService) {
        this.bizLocalService = bizLocalService;
        this.jdyBusinessDataService = jdyBusinessDataService;
    }

    /**
     * 挑顶选号：服务端合并过磅/入库/查验并按入场编号去重，排除已挑顶。
     * 前端只打这一次即可（不再 batch 三个业务）。
     */
    @GetMapping("/selectable/pick-top")
    public Result<List<Map<String, Object>>> pickTopSelectable(
            @RequestParam(required = false) String keepEntryCode,
            @RequestParam(required = false) String keyword) {
        return Result.success(bizLocalService.listPickTopSelectable(keepEntryCode, keyword));
    }

    /**
     * 过磅入场编号选号：拆解 / 综合拆解 / 查验照片 / 报废入库。
     * 服务端一次合并镜像+biz_local、去重、排除已占用；关键字不扫 raw_data 全量。
     */
    @GetMapping("/selectable/weighing")
    public Result<List<Map<String, Object>>> weighingSelectable(
            @RequestParam(required = false) String keepEntryCode,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String excludeUsedBizKey) {
        try {
            return Result.success(jdyBusinessDataService.listWeighingSelectable(
                    keepEntryCode, keyword, excludeUsedBizKey));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 批量拉取多个业务本库行（通用）。选号请优先用 /selectable/pick-top。
     */
    @GetMapping("/rows/batch")
    public Result<Map<String, List<Map<String, Object>>>> getRowsBatch(
            @RequestParam String keys,
            @RequestParam(required = false, defaultValue = "true") boolean slim) {
        Map<String, List<Map<String, Object>>> out = new LinkedHashMap<>();
        if (!StringUtils.hasText(keys)) {
            return Result.success(out);
        }
        for (String raw : keys.split(",")) {
            String bizKey = raw != null ? raw.trim() : "";
            if (!StringUtils.hasText(bizKey) || out.containsKey(bizKey)) {
                continue;
            }
            List<Map<String, Object>> rows = bizLocalService.getRows(bizKey);
            if (rows == null) {
                rows = Collections.emptyList();
            }
            out.put(bizKey, slim ? bizLocalService.slimRowsForSelectable(rows) : new ArrayList<>(rows));
        }
        return Result.success(out);
    }

    @GetMapping("/{bizKey}/rows")
    public Result<List<Map<String, Object>>> getRows(
            @PathVariable String bizKey,
            @RequestParam(required = false, defaultValue = "false") boolean slim) {
        List<Map<String, Object>> rows = bizLocalService.getRows(bizKey);
        if (slim) {
            return Result.success(bizLocalService.slimRowsForSelectable(rows));
        }
        return Result.success(rows);
    }

    @PutMapping("/{bizKey}/rows")
    public Result<Void> putRows(@PathVariable String bizKey, @RequestBody List<Map<String, Object>> rows) {
        bizLocalService.saveRows(bizKey, rows);
        return Result.success("保存成功", null);
    }

    @PostMapping("/{bizKey}/rows/delete")
    public Result<Void> deleteRows(@PathVariable String bizKey, @RequestBody List<Object> ids) {
        bizLocalService.deleteRows(bizKey, ids);
        return Result.success("删除成功", null);
    }
}
