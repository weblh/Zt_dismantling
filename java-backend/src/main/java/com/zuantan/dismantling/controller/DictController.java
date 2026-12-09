package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.DictItemVO;
import com.zuantan.dismantling.dto.DictTypeVO;
import com.zuantan.dismantling.service.DictService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/dicts")
public class DictController {

    private final DictService dictService;

    public DictController(DictService dictService) {
        this.dictService = dictService;
    }

    @GetMapping("/types")
    public Result<List<DictTypeVO>> types() {
        try {
            return Result.success(dictService.listTypes());
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/items")
    public Result<List<DictItemVO>> items(@RequestParam String typeCode,
                                          @RequestParam(required = false) String keyword) {
        try {
            return Result.success(dictService.listItems(typeCode, keyword));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 本地新增基础资料字典项 */
    @PostMapping("/items")
    public Result<DictItemVO> createItem(@RequestBody Map<String, Object> body) {
        try {
            String typeCode = str(body.get("typeCode"));
            String itemLabel = str(body.get("itemLabel"));
            String itemValue = str(body.get("itemValue"));
            String extraJson = str(body.get("extraJson"));
            return Result.success(dictService.createLocalItem(typeCode, itemLabel, itemValue, extraJson));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 本地更新字典项 */
    @PutMapping("/items/{id}")
    public Result<DictItemVO> updateItem(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        try {
            String itemLabel = str(body.get("itemLabel"));
            String itemValue = str(body.get("itemValue"));
            String extraJson = body.containsKey("extraJson") ? str(body.get("extraJson")) : null;
            return Result.success(dictService.updateLocalItem(id, itemLabel, itemValue, extraJson));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 本系统删除（软停用）；同步不会恢复已手动删除的项 */
    @PostMapping("/items/deactivate")
    public Result<Map<String, Object>> deactivateItems(@RequestBody Map<String, Object> body) {
        try {
            @SuppressWarnings("unchecked")
            List<Object> raw = body.get("ids") instanceof List ? (List<Object>) body.get("ids") : Collections.emptyList();
            List<Long> ids = new java.util.ArrayList<>();
            for (Object o : raw) {
                if (o == null) {
                    continue;
                }
                try {
                    ids.add(Long.valueOf(String.valueOf(o)));
                } catch (NumberFormatException ignored) {
                    // skip
                }
            }
            return Result.success(dictService.deactivateItems(ids));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 从简道云收车/议价镜像数据投影到 sys_dict_* */
    @PostMapping("/sync")
    public Result<Map<String, Object>> sync() {
        try {
            return Result.success(dictService.syncFromJdy());
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private static String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }
}
