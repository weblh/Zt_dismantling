package com.zuantan.dismantling.service;

import com.zuantan.dismantling.config.JdySourceResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;

/**
 * 镜像表统一读写入口：按当前实例数据源选择 jdy_form_data / jdy_pricing_form_data，
 * 避免收车、议价数据写串表。
 */
@Service
public class JdyMirrorRepository {

    public static class Row {
        private Long id;
        private String appId;
        private String entryId;
        private String dataId;
        private String formName;
        private String creatorName;
        private String creatorUsername;
        private String jdyCreateTime;
        private String jdyUpdateTime;
        private String submitDate;
        private String rawData;

        public Long getId() { return id; }
        public void setId(Long id) { this.id = id; }
        public String getAppId() { return appId; }
        public void setAppId(String appId) { this.appId = appId; }
        public String getEntryId() { return entryId; }
        public void setEntryId(String entryId) { this.entryId = entryId; }
        public String getDataId() { return dataId; }
        public void setDataId(String dataId) { this.dataId = dataId; }
        public String getFormName() { return formName; }
        public void setFormName(String formName) { this.formName = formName; }
        public String getCreatorName() { return creatorName; }
        public void setCreatorName(String creatorName) { this.creatorName = creatorName; }
        public String getCreatorUsername() { return creatorUsername; }
        public void setCreatorUsername(String creatorUsername) { this.creatorUsername = creatorUsername; }
        public String getJdyCreateTime() { return jdyCreateTime; }
        public void setJdyCreateTime(String jdyCreateTime) { this.jdyCreateTime = jdyCreateTime; }
        public String getJdyUpdateTime() { return jdyUpdateTime; }
        public void setJdyUpdateTime(String jdyUpdateTime) { this.jdyUpdateTime = jdyUpdateTime; }
        public String getSubmitDate() { return submitDate; }
        public void setSubmitDate(String submitDate) { this.submitDate = submitDate; }
        public String getRawData() { return rawData; }
        public void setRawData(String rawData) { this.rawData = rawData; }
    }

    private static final String COLUMNS = "id, app_id, entry_id, data_id, form_name, creator_name, "
            + "creator_username, jdy_create_time, jdy_update_time, submit_date, raw_data";

    private static final RowMapper<Row> ROW_MAPPER = (rs, index) -> {
        Row row = new Row();
        row.setId(rs.getLong("id"));
        row.setAppId(rs.getString("app_id"));
        row.setEntryId(rs.getString("entry_id"));
        row.setDataId(rs.getString("data_id"));
        row.setFormName(rs.getString("form_name"));
        row.setCreatorName(rs.getString("creator_name"));
        row.setCreatorUsername(rs.getString("creator_username"));
        row.setJdyCreateTime(rs.getString("jdy_create_time"));
        row.setJdyUpdateTime(rs.getString("jdy_update_time"));
        row.setSubmitDate(rs.getString("submit_date"));
        row.setRawData(rs.getString("raw_data"));
        return row;
    };

    private final JdbcTemplate jdbcTemplate;
    private final JdySourceResolver sourceResolver;

    public JdyMirrorRepository(JdbcTemplate jdbcTemplate, JdySourceResolver sourceResolver) {
        this.jdbcTemplate = jdbcTemplate;
        this.sourceResolver = sourceResolver;
    }

    /** 当前实例的镜像表名。 */
    public String table() {
        return sourceResolver.mirrorTable();
    }

    /** 当前实例的简道云应用 ID。 */
    public String appId() {
        return sourceResolver.currentAppId();
    }

    public List<Row> listByEntry(String entryId) {
        String sql = "SELECT " + COLUMNS + " FROM " + table()
                + " WHERE app_id = ? AND entry_id = ? ORDER BY id DESC";
        return jdbcTemplate.query(sql, ROW_MAPPER, appId(), entryId);
    }

    public List<Row> listByEntry(String entryId, int limit) {
        if (limit <= 0) {
            return Collections.emptyList();
        }
        String sql = "SELECT " + COLUMNS + " FROM " + table()
                + " WHERE app_id = ? AND entry_id = ? ORDER BY id DESC LIMIT ?";
        return jdbcTemplate.query(sql, ROW_MAPPER, appId(), entryId, limit);
    }

    public Row findByDataId(String entryId, String dataId) {
        String sql = "SELECT " + COLUMNS + " FROM " + table()
                + " WHERE app_id = ? AND entry_id = ? AND data_id = ? ORDER BY id DESC LIMIT 1";
        List<Row> rows = jdbcTemplate.query(sql, ROW_MAPPER, appId(), entryId, dataId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** 按 raw_data 片段查找（如地磅编号）。 */
    public Row findFirstByEntryAndRawLike(String entryId, String rawFragment) {
        String sql = "SELECT " + COLUMNS + " FROM " + table()
                + " WHERE app_id = ? AND entry_id = ? AND raw_data LIKE ? ORDER BY id DESC LIMIT 1";
        List<Row> rows = jdbcTemplate.query(sql, ROW_MAPPER, appId(), entryId, "%" + rawFragment + "%");
        return rows.isEmpty() ? null : rows.get(0);
    }

    public long countByEntry(String entryId) {
        Long count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM " + table() + " WHERE app_id = ? AND entry_id = ?",
                Long.class, appId(), entryId);
        return count == null ? 0L : count;
    }

    public void insert(Row row) {
        jdbcTemplate.update(
                "INSERT INTO " + table() + " (app_id, entry_id, data_id, form_name, creator_name, "
                        + "creator_username, jdy_create_time, jdy_update_time, submit_date, raw_data, "
                        + "synced_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())",
                appId(),
                row.getEntryId(),
                row.getDataId(),
                row.getFormName(),
                row.getCreatorName(),
                row.getCreatorUsername(),
                row.getJdyCreateTime(),
                row.getJdyUpdateTime(),
                row.getSubmitDate(),
                row.getRawData());
    }

    public void updateRawData(Long id, String rawData, String jdyUpdateTime) {
        jdbcTemplate.update(
                "UPDATE " + table() + " SET raw_data = ?, jdy_update_time = ?, updated_at = NOW() WHERE id = ?",
                rawData, jdyUpdateTime, id);
    }

    public void deleteByDataId(String entryId, String dataId) {
        jdbcTemplate.update(
                "DELETE FROM " + table() + " WHERE app_id = ? AND entry_id = ? AND data_id = ?",
                appId(), entryId, dataId);
    }
}
