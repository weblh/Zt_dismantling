package com.zuantan.dismantling.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zuantan.dismantling.dto.BizSoftDeleteRequest;
import com.zuantan.dismantling.entity.BizRecycleBin;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.BizRecycleBinMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class BizRecycleService {

    private static final Logger log = LoggerFactory.getLogger(BizRecycleService.class);

    public static final String STATUS_DELETED = "deleted";
    public static final String STATUS_PURGED = "purged";

    private static final Map<String, String> BIZ_LABELS;

    static {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("receipt", "业务收货");
        m.put("weighing-sync", "过磅同步数据");
        m.put("weighing-inspection", "过磅查验");
        m.put("inspection-photo", "查验照片");
        m.put("vehicle-photo", "异地车辆照片");
        m.put("scrapped-vehicle", "报废车入库");
        m.put("pick-top-photo", "挑顶照片");
        m.put("disassembly", "拆解");
        m.put("comprehensive-disassembly", "综合拆解");
        m.put("settlement", "散户业务结账");
        m.put("payment-application", "业务结账付款申请");
        m.put("flatbed-settlement", "大板车业务结账");
        m.put("flatbed-payment-application", "大板车付款申请");
        BIZ_LABELS = Collections.unmodifiableMap(m);
    }

    private final BizRecycleBinMapper recycleMapper;
    private final BizLocalService bizLocalService;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<JdyBusinessDataService> jdyBusinessDataService;
    private final ConcurrentHashMap<String, Set<String>> deletedIdCache = new ConcurrentHashMap<>();

    public BizRecycleService(BizRecycleBinMapper recycleMapper,
                             BizLocalService bizLocalService,
                             ObjectMapper objectMapper,
                             ObjectProvider<JdyBusinessDataService> jdyBusinessDataService) {
        this.recycleMapper = recycleMapper;
        this.bizLocalService = bizLocalService;
        this.objectMapper = objectMapper;
        this.jdyBusinessDataService = jdyBusinessDataService;
    }

    public static String bizLabel(String bizKey) {
        if (!StringUtils.hasText(bizKey)) {
            return "";
        }
        return BIZ_LABELS.getOrDefault(bizKey, bizKey);
    }

    public static Map<String, String> allBizLabels() {
        return BIZ_LABELS;
    }

    /** 列表合并时排除：deleted + purged 均拦截镜像回显 */
    public Set<String> listExcludedRecordIds(String bizKey) {
        if (!StringUtils.hasText(bizKey)) {
            return Collections.emptySet();
        }
        return deletedIdCache.computeIfAbsent(bizKey, this::loadExcludedIds);
    }

    public boolean isExcluded(String bizKey, Map<String, Object> row) {
        if (row == null) {
            return false;
        }
        Set<String> excluded = listExcludedRecordIds(bizKey);
        if (excluded.isEmpty()) {
            return false;
        }
        String id = normalizeId(row.get("id"));
        if (id != null && excluded.contains(id)) {
            return true;
        }
        String dataId = normalizeId(row.get("dataId"));
        return dataId != null && excluded.contains("dataId:" + dataId);
    }

    public int softDelete(String bizKey, BizSoftDeleteRequest request, SysUser operator) {
        if (!StringUtils.hasText(bizKey) || request == null || request.getItems() == null || request.getItems().isEmpty()) {
            return 0;
        }
        Map<String, Map<String, Object>> localById = indexLocalRows(bizKey);
        List<Object> removeIds = new ArrayList<>();
        int count = 0;
        LocalDateTime now = LocalDateTime.now();
        String operatorName = operatorName(operator);

        for (BizSoftDeleteRequest.Item item : request.getItems()) {
            String recordId = normalizeId(item.getId());
            if (recordId == null && item.getPayload() != null) {
                recordId = normalizeId(item.getPayload().get("id"));
            }
            // 镜像行偶发缺数字 id：用 dataId 作为墓碑键，列表仍按 dataId: 前缀排除
            if (recordId == null) {
                String fallbackDataId = firstText(
                        item.getDataId(),
                        item.getPayload() != null ? item.getPayload().get("dataId") : null);
                if (fallbackDataId != null) {
                    recordId = fallbackDataId;
                }
            }
            if (recordId == null) {
                continue;
            }
            Map<String, Object> payload = item.getPayload();
            if (payload == null || payload.isEmpty()) {
                payload = localById.get(recordId);
            }
            if (payload == null) {
                payload = new LinkedHashMap<>();
                payload.put("id", item.getId() != null ? item.getId() : recordId);
            } else {
                payload = new LinkedHashMap<>(payload);
                if (!payload.containsKey("id")) {
                    payload.put("id", item.getId() != null ? item.getId() : recordId);
                }
            }

            String dataId = firstText(item.getDataId(), payload.get("dataId"));
            String entryCode = firstText(item.getEntryCode(), payload.get("entryCode"), payload.get("code"));
            String title = buildTitle(bizKey, payload, entryCode);

            BizRecycleBin existing = recycleMapper.selectOne(new LambdaQueryWrapper<BizRecycleBin>()
                    .eq(BizRecycleBin::getBizKey, bizKey)
                    .eq(BizRecycleBin::getRecordId, recordId)
                    .last("LIMIT 1"));
            if (existing != null) {
                existing.setStatus(STATUS_DELETED);
                existing.setDataId(dataId);
                existing.setEntryCode(entryCode);
                existing.setTitle(title);
                existing.setPayloadJson(toJson(payload));
                existing.setDeletedBy(operator != null ? operator.getId() : null);
                existing.setDeletedByName(operatorName);
                existing.setDeletedAt(now);
                existing.setPurgedAt(null);
                recycleMapper.updateById(existing);
            } else {
                BizRecycleBin row = new BizRecycleBin();
                row.setBizKey(bizKey);
                row.setRecordId(recordId);
                row.setDataId(dataId);
                row.setEntryCode(entryCode);
                row.setTitle(title);
                row.setStatus(STATUS_DELETED);
                row.setPayloadJson(toJson(payload));
                row.setDeletedBy(operator != null ? operator.getId() : null);
                row.setDeletedByName(operatorName);
                row.setDeletedAt(now);
                recycleMapper.insert(row);
            }
            removeIds.add(recordId);
            count++;
        }

        if (!removeIds.isEmpty()) {
            bizLocalService.deleteRows(bizKey, removeIds);
        }
        invalidateCache(bizKey);
        clearJdyCache(bizKey);
        return count;
    }

    public List<Map<String, Object>> listDeleted(String bizKey, String keyword, int limit) {
        LambdaQueryWrapper<BizRecycleBin> q = new LambdaQueryWrapper<BizRecycleBin>()
                .eq(BizRecycleBin::getStatus, STATUS_DELETED)
                .orderByDesc(BizRecycleBin::getDeletedAt)
                .last("LIMIT " + Math.max(1, Math.min(limit, 500)));
        if (StringUtils.hasText(bizKey)) {
            q.eq(BizRecycleBin::getBizKey, bizKey.trim());
        }
        List<BizRecycleBin> rows = recycleMapper.selectList(q);
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        String kw = StringUtils.hasText(keyword) ? keyword.trim().toLowerCase() : null;
        for (BizRecycleBin row : rows) {
            Map<String, Object> item = toListItem(row);
            if (kw != null) {
                String hay = String.valueOf(item.get("title")) + item.get("entryCode") + item.get("recordId")
                        + item.get("bizKey") + item.get("deletedByName");
                if (!hay.toLowerCase().contains(kw)) {
                    continue;
                }
            }
            out.add(item);
        }
        return out;
    }

    public int restore(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return 0;
        }
        int count = 0;
        Set<String> touchedBiz = new HashSet<>();
        for (Long id : ids) {
            if (id == null) {
                continue;
            }
            BizRecycleBin row = recycleMapper.selectById(id);
            if (row == null || !STATUS_DELETED.equals(row.getStatus())) {
                continue;
            }
            Map<String, Object> payload = parsePayload(row.getPayloadJson());
            if (payload == null) {
                payload = new LinkedHashMap<>();
            }
            if (!payload.containsKey("id") && StringUtils.hasText(row.getRecordId())) {
                payload.put("id", coerceId(row.getRecordId()));
            }
            if (StringUtils.hasText(row.getDataId()) && !payload.containsKey("dataId")) {
                payload.put("dataId", row.getDataId());
            }
            if (StringUtils.hasText(row.getEntryCode())) {
                if (!payload.containsKey("entryCode")) {
                    payload.put("entryCode", row.getEntryCode());
                }
                if (!payload.containsKey("code")) {
                    payload.put("code", row.getEntryCode());
                }
            }
            // 本端新建或本端覆盖行写回 biz_local；纯镜像行去掉墓碑即可重新出现
            boolean appLocal = !StringUtils.hasText(row.getDataId())
                    || "app-local".equals(String.valueOf(payload.get("_source")));
            boolean hasLocalOverlay = localHasId(row.getBizKey(), row.getRecordId()) || appLocal
                    || payloadContainsLocalEdit(payload);
            if (appLocal || hasLocalOverlay || !StringUtils.hasText(row.getDataId())) {
                bizLocalService.saveRows(row.getBizKey(), Collections.singletonList(payload));
            }
            recycleMapper.deleteById(id);
            touchedBiz.add(row.getBizKey());
            count++;
        }
        for (String bizKey : touchedBiz) {
            invalidateCache(bizKey);
            clearJdyCache(bizKey);
        }
        return count;
    }

    /**
     * 彻底删除：清空快照并标记 purged，列表不再显示，但继续拦截镜像回显。
     */
    public int purge(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return 0;
        }
        int count = 0;
        Set<String> touchedBiz = new HashSet<>();
        LocalDateTime now = LocalDateTime.now();
        for (Long id : ids) {
            if (id == null) {
                continue;
            }
            BizRecycleBin row = recycleMapper.selectById(id);
            if (row == null || !STATUS_DELETED.equals(row.getStatus())) {
                continue;
            }
            row.setStatus(STATUS_PURGED);
            row.setPayloadJson(null);
            row.setPurgedAt(now);
            recycleMapper.updateById(row);
            if (StringUtils.hasText(row.getRecordId())) {
                bizLocalService.deleteRows(row.getBizKey(), Collections.singletonList(row.getRecordId()));
            }
            touchedBiz.add(row.getBizKey());
            count++;
        }
        for (String bizKey : touchedBiz) {
            invalidateCache(bizKey);
            clearJdyCache(bizKey);
        }
        return count;
    }

    private boolean payloadContainsLocalEdit(Map<String, Object> payload) {
        if (payload == null || payload.isEmpty()) {
            return false;
        }
        // 有本端业务编辑痕迹时恢复写入 local，避免只剩空壳
        for (String key : new String[]{"unitPrice", "totalPrice", "settlementStatus", "processStatus", "_source"}) {
            if (payload.get(key) != null && StringUtils.hasText(String.valueOf(payload.get(key)))) {
                return true;
            }
        }
        return false;
    }

    private boolean localHasId(String bizKey, String recordId) {
        if (!StringUtils.hasText(recordId)) {
            return false;
        }
        for (Map<String, Object> row : bizLocalService.getRows(bizKey)) {
            if (recordId.equals(normalizeId(row.get("id")))) {
                return true;
            }
        }
        return false;
    }

    private Map<String, Object> toListItem(BizRecycleBin row) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", row.getId());
        item.put("bizKey", row.getBizKey());
        item.put("bizLabel", bizLabel(row.getBizKey()));
        item.put("recordId", row.getRecordId());
        item.put("dataId", row.getDataId());
        item.put("entryCode", row.getEntryCode());
        item.put("title", row.getTitle());
        item.put("status", row.getStatus());
        item.put("deletedBy", row.getDeletedBy());
        item.put("deletedByName", row.getDeletedByName());
        item.put("deletedAt", row.getDeletedAt());
        return item;
    }

    private Map<String, Map<String, Object>> indexLocalRows(String bizKey) {
        Map<String, Map<String, Object>> map = new LinkedHashMap<>();
        for (Map<String, Object> row : bizLocalService.getRows(bizKey)) {
            String id = normalizeId(row.get("id"));
            if (id != null) {
                map.put(id, row);
            }
        }
        return map;
    }

    private Set<String> loadExcludedIds(String bizKey) {
        Set<String> ids = new HashSet<>();
        try {
            List<BizRecycleBin> rows = recycleMapper.selectList(new LambdaQueryWrapper<BizRecycleBin>()
                    .eq(BizRecycleBin::getBizKey, bizKey)
                    .in(BizRecycleBin::getStatus, STATUS_DELETED, STATUS_PURGED)
                    .select(BizRecycleBin::getRecordId, BizRecycleBin::getDataId));
            for (BizRecycleBin row : rows) {
                if (StringUtils.hasText(row.getRecordId())) {
                    ids.add(row.getRecordId().trim());
                }
                if (StringUtils.hasText(row.getDataId())) {
                    ids.add("dataId:" + row.getDataId().trim());
                }
            }
        } catch (Exception e) {
            log.warn("加载回收站排除集失败 bizKey={}: {}", bizKey, e.getMessage());
        }
        return ids;
    }

    private void invalidateCache(String bizKey) {
        if (StringUtils.hasText(bizKey)) {
            deletedIdCache.remove(bizKey);
        } else {
            deletedIdCache.clear();
        }
    }

    private void clearJdyCache(String bizKey) {
        JdyBusinessDataService svc = jdyBusinessDataService.getIfAvailable();
        if (svc != null && StringUtils.hasText(bizKey)) {
            try {
                svc.clearMappedListCache(bizKey);
            } catch (Exception e) {
                log.debug("清理 JDY 列表缓存失败 {}: {}", bizKey, e.getMessage());
            }
        }
    }

    private String buildTitle(String bizKey, Map<String, Object> payload, String entryCode) {
        String plate = firstText(payload.get("plateNumber"), payload.get("车牌号"));
        String supplier = firstText(payload.get("supplier"), payload.get("供应商"));
        String tonnage = "weighing-sync".equals(bizKey)
                ? firstText(payload.get("tonnage"), payload.get("吨位"))
                : null;
        StringBuilder sb = new StringBuilder(bizLabel(bizKey));
        if (StringUtils.hasText(entryCode)) {
            sb.append(' ').append(entryCode);
        }
        if (StringUtils.hasText(tonnage)) {
            sb.append(' ').append(tonnage).append('吨');
        }
        if (StringUtils.hasText(plate)) {
            sb.append(' ').append(plate);
        }
        if (StringUtils.hasText(supplier)) {
            sb.append(' ').append(supplier);
        }
        return sb.toString().trim();
    }

    private String toJson(Map<String, Object> payload) {
        try {
            return objectMapper.writeValueAsString(payload != null ? payload : Collections.emptyMap());
        } catch (Exception e) {
            throw new RuntimeException("序列化回收站快照失败", e);
        }
    }

    private Map<String, Object> parsePayload(String json) {
        if (!StringUtils.hasText(json)) {
            return null;
        }
        try {
            return objectMapper.readValue(json, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            log.warn("解析回收站快照失败: {}", e.getMessage());
            return null;
        }
    }

    private static String operatorName(SysUser operator) {
        if (operator == null) {
            return "系统";
        }
        if (StringUtils.hasText(operator.getNickname())) {
            return operator.getNickname().trim();
        }
        if (StringUtils.hasText(operator.getUsername())) {
            return operator.getUsername().trim();
        }
        return "系统";
    }

    private static String normalizeId(Object raw) {
        if (raw == null) {
            return null;
        }
        String s = String.valueOf(raw).trim();
        return s.isEmpty() || "null".equalsIgnoreCase(s) ? null : s;
    }

    private static Object coerceId(String recordId) {
        if (!StringUtils.hasText(recordId)) {
            return recordId;
        }
        try {
            if (recordId.matches("^-?\\d+$")) {
                long v = Long.parseLong(recordId);
                if (v >= Integer.MIN_VALUE && v <= Integer.MAX_VALUE) {
                    return (int) v;
                }
                return v;
            }
        } catch (Exception ignored) {
            // keep string
        }
        return recordId;
    }

    private static String firstText(Object... values) {
        if (values == null) {
            return null;
        }
        for (Object v : values) {
            if (v == null) {
                continue;
            }
            String s = String.valueOf(v).trim();
            if (!s.isEmpty() && !"null".equalsIgnoreCase(s)) {
                return s;
            }
        }
        return null;
    }
}
