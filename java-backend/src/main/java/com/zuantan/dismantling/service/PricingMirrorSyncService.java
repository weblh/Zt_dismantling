package com.zuantan.dismantling.service;

import com.zuantan.dismantling.config.PricingMirrorProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 单向：{@code dismantling_platform_yj.jdy_pricing_form_data}
 * → {@code dismantling_platform.jdy_pricing_form_data}。
 * 仅收车进程启用；议价进程不连收车库。
 */
@Service
@ConditionalOnProperty(prefix = "dashboard.pricing-mirror", name = "enabled", havingValue = "true")
public class PricingMirrorSyncService {

    private static final Logger log = LoggerFactory.getLogger(PricingMirrorSyncService.class);
    private static final String EXPECTED_LOCAL_DB = "dismantling_platform";
    private static final String EXPECTED_MIRROR_DB = "dismantling_platform_yj";

    private static final String SELECT_PAGE_SQL =
            "SELECT id, app_id, entry_id, data_id, form_name, creator_name, creator_username, "
                    + "jdy_create_time, jdy_update_time, submit_date, raw_data, synced_at, updated_at "
                    + "FROM jdy_pricing_form_data WHERE id > ? ORDER BY id ASC LIMIT ?";

    private static final String UPSERT_SQL =
            "INSERT INTO jdy_pricing_form_data ("
                    + "app_id, entry_id, data_id, form_name, creator_name, creator_username, "
                    + "jdy_create_time, jdy_update_time, submit_date, raw_data, synced_at, updated_at"
                    + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                    + "ON DUPLICATE KEY UPDATE "
                    + "form_name = VALUES(form_name), "
                    + "creator_name = VALUES(creator_name), "
                    + "creator_username = VALUES(creator_username), "
                    + "jdy_create_time = VALUES(jdy_create_time), "
                    + "jdy_update_time = VALUES(jdy_update_time), "
                    + "submit_date = VALUES(submit_date), "
                    + "raw_data = VALUES(raw_data), "
                    + "synced_at = VALUES(synced_at), "
                    + "updated_at = VALUES(updated_at)";

    private final JdbcTemplate localJdbcTemplate;
    private final JdbcTemplate pricingMirrorJdbcTemplate;
    private final PricingMirrorProperties properties;
    private final JdyDashboardService jdyDashboardService;

    public PricingMirrorSyncService(JdbcTemplate localJdbcTemplate,
                                    @Qualifier("pricingMirrorJdbcTemplate") JdbcTemplate pricingMirrorJdbcTemplate,
                                    PricingMirrorProperties properties,
                                    @Autowired(required = false) JdyDashboardService jdyDashboardService) {
        this.localJdbcTemplate = localJdbcTemplate;
        this.pricingMirrorJdbcTemplate = pricingMirrorJdbcTemplate;
        this.properties = properties;
        this.jdyDashboardService = jdyDashboardService;
    }

    public synchronized Map<String, Object> syncNow() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("startedAt", LocalDateTime.now().toString());
        if (!properties.isEnabled()) {
            result.put("ok", false);
            result.put("message", "dashboard.pricing-mirror.enabled=false");
            return result;
        }

        try {
            assertDatabaseRoles();
        } catch (RuntimeException e) {
            throw wrapMirrorConnectError(e);
        }

        int batchSize = Math.max(50, properties.getBatchSize());
        long lastId = 0L;
        int upserted = 0;
        Set<String> remoteKeys = new HashSet<>();

        while (true) {
            List<Map<String, Object>> rows;
            try {
                rows = pricingMirrorJdbcTemplate.query(
                    SELECT_PAGE_SQL,
                    (rs, rowNum) -> {
                        Map<String, Object> row = new LinkedHashMap<>();
                        row.put("id", rs.getLong("id"));
                        row.put("app_id", rs.getString("app_id"));
                        row.put("entry_id", rs.getString("entry_id"));
                        row.put("data_id", rs.getString("data_id"));
                        row.put("form_name", rs.getString("form_name"));
                        row.put("creator_name", rs.getString("creator_name"));
                        row.put("creator_username", rs.getString("creator_username"));
                        row.put("jdy_create_time", rs.getString("jdy_create_time"));
                        row.put("jdy_update_time", rs.getString("jdy_update_time"));
                        row.put("submit_date", rs.getString("submit_date"));
                        row.put("raw_data", rs.getString("raw_data"));
                        row.put("synced_at", rs.getTimestamp("synced_at"));
                        row.put("updated_at", rs.getTimestamp("updated_at"));
                        return row;
                    },
                    lastId,
                    batchSize);
            } catch (RuntimeException e) {
                throw wrapMirrorConnectError(e);
            }
            if (rows.isEmpty()) {
                break;
            }

            List<Object[]> batchArgs = new ArrayList<>(rows.size());
            Timestamp now = Timestamp.valueOf(LocalDateTime.now());
            for (Map<String, Object> row : rows) {
                String appId = str(row.get("app_id"));
                String entryId = str(row.get("entry_id"));
                String dataId = str(row.get("data_id"));
                if (!StringUtils.hasText(appId) || !StringUtils.hasText(entryId) || !StringUtils.hasText(dataId)) {
                    continue;
                }
                remoteKeys.add(keyOf(appId, entryId, dataId));
                Timestamp syncedAt = (Timestamp) row.get("synced_at");
                Timestamp updatedAt = (Timestamp) row.get("updated_at");
                batchArgs.add(new Object[]{
                        appId,
                        entryId,
                        dataId,
                        row.get("form_name"),
                        row.get("creator_name"),
                        row.get("creator_username"),
                        row.get("jdy_create_time"),
                        row.get("jdy_update_time"),
                        row.get("submit_date"),
                        row.get("raw_data"),
                        syncedAt != null ? syncedAt : now,
                        updatedAt != null ? updatedAt : now
                });
                lastId = ((Number) row.get("id")).longValue();
            }
            if (!batchArgs.isEmpty()) {
                localJdbcTemplate.batchUpdate(UPSERT_SQL, batchArgs);
                upserted += batchArgs.size();
            }
            if (rows.size() < batchSize) {
                break;
            }
        }

        int deleted = deleteOrphans(remoteKeys);
        if (jdyDashboardService != null) {
            jdyDashboardService.clearDashboardCache();
        }

        result.put("ok", true);
        result.put("upserted", upserted);
        result.put("deletedOrphans", deleted);
        result.put("remoteRows", remoteKeys.size());
        result.put("finishedAt", LocalDateTime.now().toString());
        result.put("message", "议价镜像同步完成：写入/更新 " + upserted + "，清理孤儿 " + deleted);
        log.info("议价库→收车库 jdy_pricing_form_data 同步完成: upserted={}, deleted={}, remoteKeys={}",
                upserted, deleted, remoteKeys.size());
        return result;
    }

    private int deleteOrphans(Set<String> remoteKeys) {
        List<Map<String, Object>> localRows = localJdbcTemplate.query(
                "SELECT id, app_id, entry_id, data_id FROM jdy_pricing_form_data",
                (rs, rowNum) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", rs.getLong("id"));
                    row.put("app_id", rs.getString("app_id"));
                    row.put("entry_id", rs.getString("entry_id"));
                    row.put("data_id", rs.getString("data_id"));
                    return row;
                });
        List<Long> orphanIds = new ArrayList<>();
        for (Map<String, Object> row : localRows) {
            String key = keyOf(str(row.get("app_id")), str(row.get("entry_id")), str(row.get("data_id")));
            if (!remoteKeys.contains(key)) {
                orphanIds.add(((Number) row.get("id")).longValue());
            }
        }
        if (orphanIds.isEmpty()) {
            return 0;
        }
        int deleted = 0;
        int chunk = 200;
        for (int i = 0; i < orphanIds.size(); i += chunk) {
            List<Long> part = orphanIds.subList(i, Math.min(i + chunk, orphanIds.size()));
            String placeholders = String.join(",", java.util.Collections.nCopies(part.size(), "?"));
            deleted += localJdbcTemplate.update(
                    "DELETE FROM jdy_pricing_form_data WHERE id IN (" + placeholders + ")",
                    part.toArray());
        }
        return deleted;
    }

    private void assertDatabaseRoles() {
        String localDb = queryDatabaseName(localJdbcTemplate);
        String mirrorDb = queryDatabaseName(pricingMirrorJdbcTemplate);
        if (!EXPECTED_LOCAL_DB.equalsIgnoreCase(localDb)) {
            throw new IllegalStateException(
                    "定价镜像同步拒绝执行：本地库应为 " + EXPECTED_LOCAL_DB + "，实际=" + localDb);
        }
        if (!EXPECTED_MIRROR_DB.equalsIgnoreCase(mirrorDb)) {
            throw new IllegalStateException(
                    "定价镜像同步拒绝执行：镜像库应为 " + EXPECTED_MIRROR_DB + "，实际=" + mirrorDb);
        }
    }

    private static String queryDatabaseName(JdbcTemplate jdbc) {
        String name = jdbc.queryForObject("SELECT DATABASE()", String.class);
        return name == null ? "" : name.trim();
    }

    private RuntimeException wrapMirrorConnectError(RuntimeException e) {
        String msg = e.getMessage() == null ? "" : e.getMessage();
        if (msg.contains("Connection is not available")
                || msg.contains("Communications link failure")
                || msg.contains("Access denied")
                || msg.contains("Unknown database")) {
            String hint = "无法连接议价库 dismantling_platform_yj（user="
                    + properties.getUsername()
                    + ", url=" + properties.getUrl()
                    + "）。请确认：1) 库已创建；2) 账号对该库有 SELECT；"
                    + "3) 生产 env 中 PRICING_MIRROR_DB_* 或 DB_USERNAME/DB_PASSWORD 正确。"
                    + " 原始错误: " + msg;
            log.warn("议价镜像库连接失败: user={}, url={}, err={}",
                    properties.getUsername(), properties.getUrl(), msg);
            return new IllegalStateException(hint, e);
        }
        return e;
    }

    private static String keyOf(String appId, String entryId, String dataId) {
        return appId + "|" + entryId + "|" + dataId;
    }

    private static String str(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }
}
