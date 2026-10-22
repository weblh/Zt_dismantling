package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.QrPhotoSessionService;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 扫码上传开放接口（无需登录）：手机端选相册上传，电脑端轮询。
 */
@RestController
@RequestMapping("/api/open/qr-photo")
public class QrPhotoSessionController {

    private final QrPhotoSessionService sessionService;

    public QrPhotoSessionController(QrPhotoSessionService sessionService) {
        this.sessionService = sessionService;
    }

    /** 电脑端打开弹窗时创建/刷新会话元信息 */
    @PostMapping("/{sessionId}")
    public Result<Map<String, Object>> create(
            @PathVariable String sessionId,
            @RequestBody(required = false) Map<String, String> body) {
        try {
            String title = body != null ? body.get("title") : null;
            String bizKey = body != null ? body.get("bizKey") : null;
            QrPhotoSessionService.Session session = sessionService.createOrTouch(sessionId, title, bizKey);
            return Result.success(toView(session));
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 电脑端轮询 / 手机端查看已上传 */
    @GetMapping("/{sessionId}")
    public Result<Map<String, Object>> get(@PathVariable String sessionId) {
        try {
            QrPhotoSessionService.Session session = sessionService.get(sessionId);
            if (session == null) {
                return Result.error(404, "上传会话不存在或已过期，请重新扫码");
            }
            return Result.success(toView(session));
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 手机端选择相册上传（仅缓存到会话，业务提交时再落库） */
    @PostMapping("/{sessionId}/upload")
    public Result<Map<String, Object>> upload(
            @PathVariable String sessionId,
            @RequestParam("files") MultipartFile[] files) {
        try {
            List<String> added = sessionService.upload(sessionId, files);
            QrPhotoSessionService.Session session = sessionService.get(sessionId);
            Map<String, Object> data = toView(session);
            data.put("added", added);
            return Result.success("上传成功", data);
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("上传失败: " + e.getMessage());
        }
    }

    /** 电脑端关闭弹窗时清理 */
    @DeleteMapping("/{sessionId}")
    public Result<Void> clear(@PathVariable String sessionId) {
        try {
            sessionService.clear(sessionId);
            return Result.success();
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    private static Map<String, Object> toView(QrPhotoSessionService.Session session) {
        Map<String, Object> data = new HashMap<>();
        if (session == null) {
            return data;
        }
        data.put("sessionId", session.id);
        data.put("title", session.title);
        data.put("bizKey", session.bizKey);
        data.put("urls", session.urls);
        data.put("count", session.urls.size());
        return data;
    }
}
