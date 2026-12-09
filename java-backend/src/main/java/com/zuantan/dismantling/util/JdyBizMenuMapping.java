package com.zuantan.dismantling.util;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 简道云表单(bizKey) ↔ 本系统菜单 path，以及部门/角色名称关键词 → 业务菜单组。
 * 无本地菜单的表单不参与赋权。
 */
public final class JdyBizMenuMapping {

    /** 始终尝试赋予的基础菜单（存在才赋） */
    public static final List<String> BASE_MENU_PATHS = Collections.unmodifiableList(Arrays.asList(
            "/home",
            "/workbench"
    ));

    /**
     * 业务菜单的本地衍生页（无独立简道云表单，随主业务菜单一并赋予，本地有才赋）。
     */
    private static final Map<String, List<String>> COMPANION_MENU_PATHS;

    private static final Map<String, String> BIZ_KEY_TO_MENU_PATH;
    private static final Map<String, List<String>> GROUP_BIZ_KEYS;

    static {
        Map<String, String> paths = new LinkedHashMap<>();
        paths.put("receipt", "/business/receipt");
        paths.put("vehicle-photo", "/business/vehicle-photo");
        paths.put("settlement", "/business/settlement");
        paths.put("payment-application", "/business/payment-application");
        paths.put("weighing-inspection", "/production/weighing-inspection");
        paths.put("inspection-photo", "/production/inspection-photo");
        paths.put("scrapped-vehicle", "/production/scrapped-vehicle");
        paths.put("pick-top-photo", "/production/pick-top-photo");
        paths.put("disassembly", "/production/disassembly");
        paths.put("comprehensive-disassembly", "/production/comprehensive-disassembly");
        paths.put("weighing-sync", "/kingdee/voucher");
        paths.put("finished-product-approval", "/sales/finished-product-approval");
        paths.put("finished-product-ledger", "/sales/finished-product-ledger");
        paths.put("part-approval", "/sales/part-approval");
        paths.put("part-ledger", "/sales/part-ledger");
        paths.put("salesman", "/basic/salesman");
        paths.put("supplier", "/basic/supplier");
        paths.put("vehicle-model", "/basic/vehicle-model");
        paths.put("product-name", "/basic/product-name");
        paths.put("payee-info", "/basic/payee-info");
        paths.put("staff", "/basic/staff");
        paths.put("recycle-certificate", "recycle-certificate");
        paths.put("recycle-certificate-daily", "/agriculture/recycle-certificate-daily");
        paths.put("salary-details", "/finance/salary-details");
        BIZ_KEY_TO_MENU_PATH = Collections.unmodifiableMap(paths);

        Map<String, List<String>> companions = new LinkedHashMap<>();
        companions.put("receipt", Collections.singletonList("/business/vehicle-photo"));
        companions.put("finished-product-ledger", Collections.singletonList("/sales/finished-product-statistics"));
        companions.put("part-ledger", Collections.singletonList("/sales/part-statistics"));
        COMPANION_MENU_PATHS = Collections.unmodifiableMap(companions);

        Map<String, List<String>> groups = new LinkedHashMap<>();
        groups.put("business", Arrays.asList(
                "receipt", "vehicle-photo", "settlement", "payment-application",
                "salesman", "supplier", "vehicle-model", "payee-info"));
        groups.put("production", Arrays.asList(
                "weighing-inspection", "inspection-photo", "scrapped-vehicle",
                "pick-top-photo", "disassembly", "comprehensive-disassembly",
                "weighing-sync", "staff"));
        groups.put("sales", Arrays.asList(
                "finished-product-approval", "finished-product-ledger",
                "part-approval", "part-ledger", "product-name"));
        groups.put("finance", Arrays.asList(
                "payment-application", "settlement", "payee-info", "weighing-sync", "salary-details"));
        groups.put("procedures", Arrays.asList(
                "recycle-certificate", "recycle-certificate-daily"));
        groups.put("basic", Arrays.asList(
                "salesman", "supplier", "vehicle-model", "product-name", "payee-info", "staff"));
        groups.put("all_biz", new ArrayList<>(paths.keySet()));
        GROUP_BIZ_KEYS = Collections.unmodifiableMap(groups);
    }

    private JdyBizMenuMapping() {
    }

    public static String menuPathOf(String bizKey) {
        return BIZ_KEY_TO_MENU_PATH.get(bizKey);
    }

    public static Map<String, String> allBizMenuPaths() {
        return BIZ_KEY_TO_MENU_PATH;
    }

    /** 主业务已授权时，可一并尝试赋予的本地衍生菜单 path。 */
    public static List<String> companionPathsOf(String bizKey) {
        List<String> list = COMPANION_MENU_PATHS.get(bizKey);
        return list == null ? Collections.emptyList() : list;
    }

    /** 根据部门或角色名称解析应赋业务组（可多个）。 */
    public static Set<String> resolveGroupsByLabel(String label) {
        Set<String> groups = new LinkedHashSet<>();
        if (label == null || label.trim().isEmpty()) {
            return groups;
        }
        String s = label.trim();
        // 仅匹配明确的管理岗称谓，避免「业务副组长」等误命中「副总」
        if (containsAny(s, "超管", "管理员", "总经理", "总裁", "副总经理", "副总裁")) {
            groups.add("all_biz");
            return groups;
        }
        if (containsAny(s, "业务")) {
            groups.add("business");
        }
        if (containsAny(s, "生产", "安环", "拆解", "查验", "过磅")) {
            groups.add("production");
        }
        if (containsAny(s, "销售", "配件", "成品")) {
            groups.add("sales");
        }
        if (containsAny(s, "财经", "财务", "出纳", "会计")) {
            groups.add("finance");
        }
        if (containsAny(s, "手续", "回收证明", "农机")) {
            groups.add("procedures");
        }
        if (containsAny(s, "基础", "资料")) {
            groups.add("basic");
        }
        if (containsAny(s, "IT", "AI", "信息")) {
            groups.add("all_biz");
        }
        return groups;
    }

    public static Set<String> bizKeysOfGroups(Set<String> groups) {
        Set<String> keys = new LinkedHashSet<>();
        if (groups == null) {
            return keys;
        }
        for (String g : groups) {
            List<String> list = GROUP_BIZ_KEYS.get(g);
            if (list != null) {
                keys.addAll(list);
            }
        }
        return keys;
    }

    private static boolean containsAny(String text, String... words) {
        for (String w : words) {
            if (text.contains(w)) {
                return true;
            }
        }
        return false;
    }
}
