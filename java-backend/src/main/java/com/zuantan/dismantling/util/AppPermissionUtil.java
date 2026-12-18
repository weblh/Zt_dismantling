package com.zuantan.dismantling.util;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

public final class AppPermissionUtil {

    public static final String ROLE_SUPER_ADMIN = "SUPER_ADMIN";
    public static final String ROLE_USER = "USER";
    /** 查验员：查验模块数据权限默认仅本人，且可变更权限分类 */
    public static final String ROLE_INSPECTOR = "INSPECTOR";
    /** 广州华翔共成 / HCR 第二组织用户 */
    public static final String ROLE_GONGCHENG = "GONGCHENG";

    public static final String APP_RECEIPT = "receipt";
    public static final String APP_PRICING = "pricing";
    public static final String APP_INSPECTION = "inspection";

    public static final List<String> ALL_APPS = Collections.unmodifiableList(
            Arrays.asList(APP_RECEIPT, APP_PRICING, APP_INSPECTION));

    private AppPermissionUtil() {
    }

    public static boolean isSuperAdmin(String role) {
        return ROLE_SUPER_ADMIN.equals(role);
    }

    /**
     * 客服督导权限：可转接接入他人会话、关闭他人会话。
     * 仅超管与指定钉钉账号（昵称「郭文杰」）可用。
     */
    public static final String CS_SUPERVISOR_NICKNAME = "郭文杰";

    public static boolean canSuperviseCustomerService(String role, String nickname) {
        if (isSuperAdmin(role)) {
            return true;
        }
        return nickname != null && CS_SUPERVISOR_NICKNAME.equals(nickname.trim());
    }

    /**
     * 简道云业务「同步 / 重新同步所有」权限。
     * 仅超管与指定钉钉账号（昵称/用户名「刘欢」）可用。
     */
    public static final String JDY_SYNC_ALLOWED_NICKNAME = "刘欢";

    public static boolean canSyncJdyData(String role, String nickname, String username) {
        if (isSuperAdmin(role)) {
            return true;
        }
        if (nickname != null && JDY_SYNC_ALLOWED_NICKNAME.equals(nickname.trim())) {
            return true;
        }
        return username != null && JDY_SYNC_ALLOWED_NICKNAME.equals(username.trim());
    }

    public static boolean isInspector(String role) {
        return ROLE_INSPECTOR.equals(role);
    }

    public static boolean isValidRole(String role) {
        return ROLE_SUPER_ADMIN.equals(role)
                || ROLE_USER.equals(role)
                || ROLE_INSPECTOR.equals(role)
                || ROLE_GONGCHENG.equals(role);
    }

    public static List<String> parsePermissions(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return new ArrayList<>();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .filter(ALL_APPS::contains)
                .distinct()
                .collect(Collectors.toList());
    }

    public static String joinPermissions(List<String> permissions) {
        if (permissions == null || permissions.isEmpty()) {
            return "";
        }
        return permissions.stream()
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .filter(ALL_APPS::contains)
                .distinct()
                .collect(Collectors.joining(","));
    }

    public static List<String> resolveAccessibleApps(String role, String appPermissions) {
        if (isSuperAdmin(role)) {
            return new ArrayList<>(ALL_APPS);
        }
        return parsePermissions(appPermissions);
    }
}
