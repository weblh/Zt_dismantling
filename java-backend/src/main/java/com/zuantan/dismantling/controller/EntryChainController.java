package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.EntryChainSyncService;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 入场编号整线主档 / 关联查询。
 */
@RestController
@RequestMapping("/api/entry-chain")
public class EntryChainController {

    private final EntryChainSyncService entryChainSyncService;

    public EntryChainController(EntryChainSyncService entryChainSyncService) {
        this.entryChainSyncService = entryChainSyncService;
    }

    @GetMapping("/{entryCode}")
    public Result<Map<String, Object>> getEntryChain(@PathVariable String entryCode) {
        if (!StringUtils.hasText(entryCode)) {
            return Result.error("缺少入场编号");
        }
        Map<String, Object> master = entryChainSyncService.getMaster(entryCode);
        List<Map<String, Object>> links = entryChainSyncService.listLinks(entryCode);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("entryCode", entryCode.trim());
        out.put("master", master);
        out.put("links", links);
        return Result.success(out);
    }
}
