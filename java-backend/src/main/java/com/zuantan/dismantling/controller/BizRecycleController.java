package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.BizSoftDeleteRequest;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.service.AuthService;
import com.zuantan.dismantling.service.BizRecycleService;
import com.zuantan.dismantling.service.MenuService;
import javax.servlet.http.HttpServletRequest;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/biz-recycle")
public class BizRecycleController {

    private final BizRecycleService bizRecycleService;
    private final AuthService authService;
    private final MenuService menuService;

    public BizRecycleController(BizRecycleService bizRecycleService,
                                AuthService authService,
                                MenuService menuService) {
        this.bizRecycleService = bizRecycleService;
        this.authService = authService;
        this.menuService = menuService;
    }

    @GetMapping("/biz-keys")
    public Result<Map<String, String>> bizKeys() {
        return Result.success(BizRecycleService.allBizLabels());
    }

    @GetMapping("/list")
    public Result<List<Map<String, Object>>> list(
            @RequestParam(required = false) String bizKey,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false, defaultValue = "200") int limit,
            HttpServletRequest request) {
        requireRecycleAccess(request);
        return Result.success(bizRecycleService.listDeleted(bizKey, keyword, limit));
    }

    @PostMapping("/{bizKey}/soft-delete")
    public Result<Map<String, Object>> softDelete(
            @PathVariable String bizKey,
            @RequestBody BizSoftDeleteRequest body,
            HttpServletRequest request) {
        SysUser user = requireUser(request);
        menuService.requireAction(user.getId(), "action:" + bizKey + ":delete");
        int count = bizRecycleService.softDelete(bizKey, body, user);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("count", count);
        return Result.success("已移入回收站 " + count + " 条", data);
    }

    @PostMapping("/restore")
    public Result<Map<String, Object>> restore(@RequestBody List<Long> ids, HttpServletRequest request) {
        requireRecycleAccess(request);
        int count = bizRecycleService.restore(ids != null ? ids : Collections.emptyList());
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("count", count);
        return Result.success("已恢复 " + count + " 条", data);
    }

    @PostMapping("/purge")
    public Result<Map<String, Object>> purge(@RequestBody List<Long> ids, HttpServletRequest request) {
        requireRecycleAccess(request);
        Long userId = (Long) request.getAttribute("userId");
        // 彻底删除仅超管或具备回收站菜单权限的用户（回收站页本身受 system 树限制）
        authService.requireUser(userId);
        int count = bizRecycleService.purge(ids != null ? ids : Collections.emptyList());
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("count", count);
        return Result.success("已彻底删除 " + count + " 条", data);
    }

    private void requireRecycleAccess(HttpServletRequest request) {
        SysUser user = requireUser(request);
        menuService.requireAction(user.getId(), "/system/recycle-bin");
    }

    private SysUser requireUser(HttpServletRequest request) {
        Long userId = (Long) request.getAttribute("userId");
        return authService.requireUser(userId);
    }
}
