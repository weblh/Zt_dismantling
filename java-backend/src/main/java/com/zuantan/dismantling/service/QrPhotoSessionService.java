package com.zuantan.dismantling.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;

/**
 * 扫码上传临时会话：手机端上传图片，电脑端轮询拉取（提交业务表单前仅缓存）。
 */
@Service
public class QrPhotoSessionService {

    private static final long TTL_MS = 2 * 60 * 60 * 1000L;
    private static final int MAX_FILES = 30;

    @Value("${jiandaoyun.image-dir:../admin-app/public/images}")
    private String imageDir;

    private final ConcurrentHashMap<String, Session> sessions = new ConcurrentHashMap<>();

    public Session createOrTouch(String sessionId, String title, String bizKey) {
        purgeExpired();
        String id = normalizeId(sessionId);
        Session existing = sessions.get(id);
        if (existing != null) {
            existing.touch();
            if (StringUtils.hasText(title)) {
                existing.title = title.trim();
            }
            if (StringUtils.hasText(bizKey)) {
                existing.bizKey = bizKey.trim();
            }
            return existing;
        }
        Session created = new Session(id, blankToDefault(title, "手机相册上传"), blankToDefault(bizKey, ""));
        sessions.put(id, created);
        return created;
    }

    public Session get(String sessionId) {
        purgeExpired();
        Session session = sessions.get(normalizeId(sessionId));
        if (session == null) {
            return null;
        }
        session.touch();
        return session;
    }

    public List<String> upload(String sessionId, MultipartFile[] files) throws IOException {
        Session session = createOrTouch(sessionId, null, null);
        if (files == null || files.length == 0) {
            throw new IllegalArgumentException("请选择图片");
        }
        Path dir = sessionDir(session.id);
        Files.createDirectories(dir);
        List<String> added = new ArrayList<>();
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty()) {
                continue;
            }
            if (session.urls.size() >= MAX_FILES) {
                break;
            }
            String contentType = file.getContentType();
            if (contentType != null && !contentType.startsWith("image/")) {
                continue;
            }
            String ext = extensionOf(file.getOriginalFilename(), contentType);
            String name = UUID.randomUUID().toString().replace("-", "").substring(0, 16) + ext;
            Path target = dir.resolve(name);
            file.transferTo(target.toFile());
            String url = "/images/qr-photo/" + session.id + "/" + name;
            session.urls.add(url);
            added.add(url);
        }
        session.touch();
        if (added.isEmpty()) {
            throw new IllegalArgumentException("未上传到有效图片");
        }
        return added;
    }

    public void clear(String sessionId) {
        String id = normalizeId(sessionId);
        sessions.remove(id);
        try {
            Path dir = sessionDir(id);
            if (Files.isDirectory(dir)) {
                try (Stream<Path> stream = Files.list(dir)) {
                    stream.forEach(p -> {
                        try {
                            Files.deleteIfExists(p);
                        } catch (IOException ignored) {
                            // ignore
                        }
                    });
                }
                Files.deleteIfExists(dir);
            }
        } catch (IOException ignored) {
            // ignore
        }
    }

    private Path sessionDir(String sessionId) {
        return Paths.get(imageDir).toAbsolutePath().normalize().resolve("qr-photo").resolve(sessionId);
    }

    private void purgeExpired() {
        long now = System.currentTimeMillis();
        List<String> expired = new ArrayList<>();
        for (Map.Entry<String, Session> entry : sessions.entrySet()) {
            if (now - entry.getValue().updatedAt > TTL_MS) {
                expired.add(entry.getKey());
            }
        }
        for (String id : expired) {
            clear(id);
        }
    }

    private static String normalizeId(String sessionId) {
        String id = sessionId == null ? "" : sessionId.trim();
        if (!id.matches("^[a-zA-Z0-9_-]{6,64}$")) {
            throw new IllegalArgumentException("无效的上传会话");
        }
        return id;
    }

    private static String blankToDefault(String value, String def) {
        return StringUtils.hasText(value) ? value.trim() : def;
    }

    private static String extensionOf(String filename, String contentType) {
        if (StringUtils.hasText(filename) && filename.contains(".")) {
            String ext = filename.substring(filename.lastIndexOf('.')).toLowerCase();
            if (ext.matches("\\.(jpg|jpeg|png|gif|webp|bmp)")) {
                return ext;
            }
        }
        if (contentType != null) {
            if (contentType.contains("png")) return ".png";
            if (contentType.contains("webp")) return ".webp";
            if (contentType.contains("gif")) return ".gif";
        }
        return ".jpg";
    }

    public static class Session {
        public final String id;
        public String title;
        public String bizKey;
        public final List<String> urls = new ArrayList<>();
        public long updatedAt = System.currentTimeMillis();

        Session(String id, String title, String bizKey) {
            this.id = id;
            this.title = title;
            this.bizKey = bizKey;
        }

        void touch() {
            this.updatedAt = System.currentTimeMillis();
        }
    }
}
