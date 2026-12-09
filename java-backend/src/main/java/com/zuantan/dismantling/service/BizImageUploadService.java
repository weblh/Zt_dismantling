package com.zuantan.dismantling.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * 业务图片上传：直接落到服务器 images 目录，经 /images/** 对外访问。不使用 COS。
 */
@Service
public class BizImageUploadService {

    private static final int MAX_FILES = 9;
    private static final long MAX_BYTES = 8L * 1024 * 1024;

    private final String imageDir;

    public BizImageUploadService(
            @Value("${jiandaoyun.image-dir:../admin-app/public/images}") String imageDir) {
        this.imageDir = imageDir;
    }

    public List<String> uploadImages(MultipartFile[] files) throws IOException {
        if (files == null || files.length == 0) {
            throw new IllegalArgumentException("请选择图片");
        }
        List<String> urls = new ArrayList<>();
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty()) {
                continue;
            }
            if (urls.size() >= MAX_FILES) {
                break;
            }
            if (file.getSize() > MAX_BYTES) {
                throw new IllegalArgumentException("单张图片不能超过 8MB");
            }
            String contentType = file.getContentType();
            if (contentType != null && !contentType.toLowerCase(Locale.ROOT).startsWith("image/")) {
                throw new IllegalArgumentException("仅支持上传图片文件");
            }
            String ext = extensionOf(file.getOriginalFilename(), contentType);
            String month = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMM"));
            String name = UUID.randomUUID().toString().replace("-", "") + ext;
            String relativeKey = "biz/" + month + "/" + name;
            urls.add(uploadToLocal(relativeKey, file));
        }
        if (urls.isEmpty()) {
            throw new IllegalArgumentException("未上传到有效图片");
        }
        return urls;
    }

    private String uploadToLocal(String relativeKey, MultipartFile file) throws IOException {
        Path root = Paths.get(imageDir).toAbsolutePath().normalize();
        Path target = root.resolve(relativeKey).normalize();
        if (!target.startsWith(root)) {
            throw new IllegalArgumentException("非法文件路径");
        }
        Files.createDirectories(target.getParent());
        file.transferTo(target.toFile());
        // 与付款申请等一致：相对 /images/**，由 nginx / 后端静态资源对外可读
        return "/images/" + relativeKey.replace('\\', '/');
    }

    private static String extensionOf(String originalName, String contentType) {
        if (StringUtils.hasText(originalName)) {
            int dot = originalName.lastIndexOf('.');
            if (dot >= 0 && dot < originalName.length() - 1) {
                String ext = originalName.substring(dot).toLowerCase(Locale.ROOT);
                if (ext.matches("\\.(jpg|jpeg|png|gif|webp|bmp)")) {
                    return ext.equals(".jpeg") ? ".jpg" : ext;
                }
            }
        }
        if (contentType != null) {
            String ct = contentType.toLowerCase(Locale.ROOT);
            if (ct.contains("png")) return ".png";
            if (ct.contains("webp")) return ".webp";
            if (ct.contains("gif")) return ".gif";
        }
        return ".jpg";
    }
}
