package com.zuantan.dismantling.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zuantan.dismantling.entity.BizLocalStore;
import com.zuantan.dismantling.mapper.BizLocalStoreMapper;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class BizLocalService {

    private final BizLocalStoreMapper mapper;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<EntryChainSyncService> entryChainSync;

    public BizLocalService(BizLocalStoreMapper mapper,
                           ObjectMapper objectMapper,
                           ObjectProvider<EntryChainSyncService> entryChainSync) {
        this.mapper = mapper;
        this.objectMapper = objectMapper;
        this.entryChainSync = entryChainSync;
    }

    public List<Map<String, Object>> getRows(String bizKey) {
        BizLocalStore store = mapper.selectById(bizKey);
        if (store == null || store.getRowsJson() == null || store.getRowsJson().trim().isEmpty()) {
            return Collections.emptyList();
        }
        try {
            return objectMapper.readValue(store.getRowsJson(), new TypeReference<List<Map<String, Object>>>() {});
        } catch (Exception e) {
            throw new RuntimeException("读取业务本地数据失败: " + bizKey, e);
        }
    }

    /** 选号带图上限：与表单上传 max=9 一致，挑顶需带出全部查验照片。 */
    private static final int SELECTABLE_IMAGE_LIMIT = 9;

    /**
     * 选号用瘦身：只保留编号/时间/提交人及最多 9 张图片 URL，去掉 base64 与其它大字段，避免 H5 超时。
     */
    public List<Map<String, Object>> slimRowsForSelectable(List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) {
            return Collections.emptyList();
        }
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        for (Map<String, Object> row : rows) {
            if (row == null) {
                continue;
            }
            Map<String, Object> slim = new LinkedHashMap<>();
            copyIfPresent(slim, row, "id");
            copyIfPresent(slim, row, "dataId");
            // 过磅等业务只存 code：统一补齐 entryCode，避免前端选号对不上
            Object entryCode = firstNonBlank(row.get("entryCode"), row.get("code"));
            if (entryCode != null) {
                slim.put("entryCode", entryCode);
                slim.put("code", entryCode);
            }
            copyIfPresent(slim, row, "plateNumber");
            copyIfPresent(slim, row, "submitter");
            copyIfPresent(slim, row, "submitTime");
            copyIfPresent(slim, row, "updateTime");
            copyIfPresent(slim, row, "createTime");
            copyIfPresent(slim, row, "weighDate");
            copyIfPresent(slim, row, "vehicleType");
            copyIfPresent(slim, row, "vehicleModel");
            copyIfPresent(slim, row, "supplier");
            // 拆解/综合拆解选过磅编号后带入
            copyIfPresent(slim, row, "tonnage");
            copyIfPresent(slim, row, "netWeight");
            copyIfPresent(slim, row, "weighmaster");
            copyIfPresent(slim, row, "flatten");
            copyIfPresent(slim, row, "operation");
            copyIfPresent(slim, row, "bLevel");
            copyIfPresent(slim, row, "iron");
            copyIfPresent(slim, row, "aluminum");
            copyIfPresent(slim, row, "ternary");
            copyIfPresent(slim, row, "battery");
            copyIfPresent(slim, row, "tire");
            slim.put("images", slimImageList(firstNonNull(row.get("images"), row.get("photos"), row.get("inspectionPhotos"))));
            List<String> pickTop = slimImageList(row.get("pickTopPhotos"));
            if (!pickTop.isEmpty()) {
                slim.put("pickTopPhotos", pickTop);
            }
            List<String> inspectionPhotos = slimImageList(row.get("inspectionPhotos"));
            if (!inspectionPhotos.isEmpty()) {
                slim.put("inspectionPhotos", inspectionPhotos);
            }
            out.add(slim);
        }
        return out;
    }

    private static void copyIfPresent(Map<String, Object> target, Map<String, Object> source, String key) {
        if (source.containsKey(key) && source.get(key) != null) {
            target.put(key, source.get(key));
        }
    }

    private static Object firstNonBlank(Object a, Object b) {
        if (a != null && String.valueOf(a).trim().length() > 0) {
            return String.valueOf(a).trim();
        }
        if (b != null && String.valueOf(b).trim().length() > 0) {
            return String.valueOf(b).trim();
        }
        return null;
    }

    private static Object firstNonNull(Object... values) {
        if (values == null) {
            return null;
        }
        for (Object v : values) {
            if (v != null) {
                return v;
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static List<String> slimImageList(Object raw) {
        List<String> urls = new ArrayList<>(SELECTABLE_IMAGE_LIMIT);
        if (!(raw instanceof List)) {
            return urls;
        }
        for (Object item : (List<Object>) raw) {
            if (urls.size() >= SELECTABLE_IMAGE_LIMIT) {
                break;
            }
            String url = null;
            if (item instanceof String) {
                url = ((String) item).trim();
            } else if (item instanceof Map) {
                Map<String, Object> m = (Map<String, Object>) item;
                Object u = m.get("url");
                if (u == null) {
                    u = m.get("previewUrl");
                }
                if (u == null) {
                    u = m.get("thumbUrl");
                }
                if (u != null) {
                    url = String.valueOf(u).trim();
                }
            }
            if (url == null || url.isEmpty()) {
                continue;
            }
            // 选号不带 base64，避免响应膨胀
            if (url.regionMatches(true, 0, "data:", 0, 5)) {
                continue;
            }
            urls.add(url);
        }
        return urls;
    }

    /**
     * 挑顶选号唯一列表：合并过磅/入库/查验本库，按入场编号去重；
     * 排除已有挑顶照片的编号。前端只打本接口一次即可。
     */
    public List<Map<String, Object>> listPickTopSelectable(String keepEntryCode, String keyword) {
        Set<String> picked = new LinkedHashSet<>();
        for (Map<String, Object> row : getRows("pick-top-photo")) {
            if (row == null) {
                continue;
            }
            String code = entryCodeOf(row);
            if (!StringUtilsHasText(code)) {
                continue;
            }
            if (StringUtilsHasText(keepEntryCode) && code.equalsIgnoreCase(keepEntryCode.trim())) {
                continue;
            }
            if (!slimImageList(row.get("pickTopPhotos")).isEmpty()) {
                picked.add(code);
            }
        }

        Map<String, Map<String, Object>> byCode = new LinkedHashMap<>();
        // 合并顺序：过磅 → 入库 → 查验（后者补图/补字段，同号不重复）
        mergeSelectableSource(byCode, getRows("weighing-inspection"), picked);
        mergeSelectableSource(byCode, getRows("scrapped-vehicle"), picked);
        mergeSelectableSource(byCode, getRows("inspection-photo"), picked);

        List<Map<String, Object>> list = new ArrayList<>(byCode.values());
        if (StringUtilsHasText(keyword)) {
            String kw = keyword.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
            List<Map<String, Object>> filtered = new ArrayList<>();
            for (Map<String, Object> row : list) {
                if (selectableMatchesKeyword(row, kw)) {
                    filtered.add(row);
                }
            }
            list = filtered;
        }
        list.sort(Comparator.comparing(this::selectableSortKey, Comparator.reverseOrder()));
        return list;
    }

    private void mergeSelectableSource(Map<String, Map<String, Object>> byCode,
                                       List<Map<String, Object>> rows,
                                       Set<String> picked) {
        if (rows == null) {
            return;
        }
        for (Map<String, Object> raw : slimRowsForSelectable(rows)) {
            if (raw == null) {
                continue;
            }
            String code = entryCodeOf(raw);
            if (!StringUtilsHasText(code) || picked.contains(code)) {
                continue;
            }
            Map<String, Object> prev = byCode.get(code);
            if (prev == null) {
                Map<String, Object> copy = new LinkedHashMap<>(raw);
                copy.put("entryCode", code);
                byCode.put(code, copy);
                continue;
            }
            // 同号合并：保留更新的时间字段，图片取并集（最多 9 张，与上传上限一致）
            String prevSort = selectableSortKey(prev);
            String nextSort = selectableSortKey(raw);
            Map<String, Object> base = nextSort.compareTo(prevSort) >= 0 ? raw : prev;
            Map<String, Object> other = base == raw ? prev : raw;
            Map<String, Object> merged = new LinkedHashMap<>(other);
            merged.putAll(base);
            merged.put("entryCode", code);
            List<String> imgs = new ArrayList<>();
            imgs.addAll(slimImageList(prev.get("images")));
            imgs.addAll(slimImageList(raw.get("images")));
            LinkedHashSet<String> uniq = new LinkedHashSet<>();
            for (String u : imgs) {
                if (u != null && !u.isEmpty() && !u.regionMatches(true, 0, "data:", 0, 5)) {
                    uniq.add(u);
                    if (uniq.size() >= SELECTABLE_IMAGE_LIMIT) {
                        break;
                    }
                }
            }
            merged.put("images", new ArrayList<>(uniq));
            byCode.put(code, merged);
        }
    }

    private static String entryCodeOf(Map<String, Object> row) {
        Object entry = firstNonBlank(row.get("entryCode"), row.get("code"));
        return entry == null ? "" : String.valueOf(entry).trim();
    }

    private String selectableSortKey(Map<String, Object> row) {
        for (String key : new String[]{"updateTime", "submitTime", "weighDate", "createTime"}) {
            Object v = row.get(key);
            if (v != null && StringUtilsHasText(String.valueOf(v))) {
                return String.valueOf(v).trim();
            }
        }
        return "";
    }

    private static boolean selectableMatchesKeyword(Map<String, Object> row, String kw) {
        if (!StringUtilsHasText(kw)) {
            return true;
        }
        StringBuilder sb = new StringBuilder();
        for (String key : new String[]{
                "entryCode", "code", "submitter", "vehicleModel", "supplier", "weighDate", "submitTime", "plateNumber"
        }) {
            Object v = row.get(key);
            if (v != null) {
                sb.append(String.valueOf(v));
            }
        }
        return sb.toString().toLowerCase(Locale.ROOT).replaceAll("\\s+", "").contains(kw);
    }

    private static boolean StringUtilsHasText(String s) {
        return s != null && !s.trim().isEmpty();
    }

    /**
     * 按行合并写入：以 id（或 dataId）为键做 upsert，服务端已有但本次未提交的行保留。
     * 避免多账号/多端整表覆盖导致互相丢数据。
     */
    public void saveRows(String bizKey, List<Map<String, Object>> rows) {
        List<Map<String, Object>> existing = getRows(bizKey);
        Map<String, Map<String, Object>> merged = new LinkedHashMap<>();
        List<Map<String, Object>> withoutKey = new ArrayList<>();
        if (rows != null) {
            for (Map<String, Object> row : rows) {
                String key = rowKey(row);
                if (key == null) {
                    withoutKey.add(row);
                } else {
                    merged.put(key, row);
                }
            }
        }
        for (Map<String, Object> row : existing) {
            String key = rowKey(row);
            if (key == null) {
                withoutKey.add(row);
            } else {
                merged.putIfAbsent(key, row);
            }
        }
        List<Map<String, Object>> result = new ArrayList<>(merged.values());
        result.addAll(withoutKey);
        writeRows(bizKey, result);
        // 入场编号整线：按本次提交行回写主档并同步链上其它单据
        EntryChainSyncService sync = entryChainSync.getIfAvailable();
        if (sync != null) {
            sync.afterBizLocalSaved(bizKey, rows);
        }
    }

    /** 整线回写专用：覆盖整表且不再触发连锁，避免递归。 */
    public void replaceAllRowsSilent(String bizKey, List<Map<String, Object>> rows) {
        writeRows(bizKey, rows);
    }

    /** 按 id 删除行（供各端删除后同步到服务端使用） */
    public void deleteRows(String bizKey, List<Object> ids) {
        if (ids == null || ids.isEmpty()) {
            return;
        }
        Set<String> idSet = new LinkedHashSet<>();
        for (Object id : ids) {
            if (id != null) {
                idSet.add(String.valueOf(id));
            }
        }
        List<Map<String, Object>> kept = new ArrayList<>();
        for (Map<String, Object> row : getRows(bizKey)) {
            if (!idSet.contains(String.valueOf(row.get("id")))) {
                kept.add(row);
            }
        }
        writeRows(bizKey, kept);
    }

    private void writeRows(String bizKey, List<Map<String, Object>> rows) {
        try {
            String json = objectMapper.writeValueAsString(rows != null ? rows : Collections.emptyList());
            BizLocalStore store = mapper.selectById(bizKey);
            if (store == null) {
                store = new BizLocalStore();
                store.setBizKey(bizKey);
                store.setRowsJson(json);
                store.setUpdatedAt(LocalDateTime.now());
                mapper.insert(store);
            } else {
                store.setRowsJson(json);
                store.setUpdatedAt(LocalDateTime.now());
                mapper.updateById(store);
            }
        } catch (Exception e) {
            throw new RuntimeException("保存业务本地数据失败: " + bizKey, e);
        }
    }

    private String rowKey(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        Object id = row.get("id");
        if (id != null && !String.valueOf(id).trim().isEmpty()) {
            return "id:" + id;
        }
        Object dataId = row.get("dataId");
        if (dataId != null && !String.valueOf(dataId).trim().isEmpty()) {
            return "dataId:" + dataId;
        }
        return null;
    }
}
