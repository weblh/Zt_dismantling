package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.service.BizImageUploadService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 业务图片上传：落到服务器 images 目录，前端只保存返回的 /images/... URL。不使用 COS。
 */
@RestController
@RequestMapping("/api/files")
public class BizFileUploadController {

    private final BizImageUploadService uploadService;

    public BizFileUploadController(BizImageUploadService uploadService) {
        this.uploadService = uploadService;
    }

    /**
     * multipart 字段名 files，最多 9 张。
     * 返回 { urls: string[] }，形如 /images/biz/yyyyMM/xxx.jpg
     */
    @PostMapping("/images")
    public Result<Map<String, Object>> uploadImages(@RequestParam("files") MultipartFile[] files) {
        try {
            List<String> urls = uploadService.uploadImages(files);
            Map<String, Object> data = new HashMap<>();
            data.put("urls", urls);
            return Result.success("上传成功", data);
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("图片上传失败：" + e.getMessage());
        }
    }
}
