package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.dto.OrgSyncResult;
import com.zuantan.dismantling.dto.PermissionSyncResult;
import com.zuantan.dismantling.entity.SysDept;
import com.zuantan.dismantling.entity.SysMenu;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.entity.SysUserMenu;
import com.zuantan.dismantling.mapper.SysDeptMapper;
import com.zuantan.dismantling.mapper.SysMenuMapper;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.mapper.SysUserMenuMapper;
import com.zuantan.dismantling.util.AppPermissionUtil;
import com.zuantan.dismantling.util.JdyBizMenuMapping;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 钉钉组织 + 简道云表单/角色 → 本系统用户菜单。
 * <p>
 * 规则：简道云表单 ∩ 本系统已有菜单 才可赋权；无对应菜单跳过。
 * 人员菜单按钉钉部门名 + 简道云企业角色名关键词推断，写入 sys_user_menu（覆盖角色菜单）。
 */
@Service
public class PermissionSyncService {

    private static final Logger log = LoggerFactory.getLogger(PermissionSyncService.class);

    private final AuthService authService;
    private final DingTalkOrgSyncService orgSyncService;
    private final JdyApiService jdyApiService;
    private final SysUserMapper userMapper;
    private final SysUserMenuMapper userMenuMapper;
    private final SysMenuMapper menuMapper;
    private final SysDeptMapper deptMapper;
    private final TransactionTemplate transactionTemplate;

    public PermissionSyncService(AuthService authService,
                                 DingTalkOrgSyncService orgSyncService,
                                 JdyApiService jdyApiService,
                                 SysUserMapper userMapper,
                                 SysUserMenuMapper userMenuMapper,
                                 SysMenuMapper menuMapper,
                                 SysDeptMapper deptMapper,
                                 PlatformTransactionManager transactionManager) {
        this.authService = authService;
        this.orgSyncService = orgSyncService;
        this.jdyApiService = jdyApiService;
        this.userMapper = userMapper;
        this.userMenuMapper = userMenuMapper;
        this.menuMapper = menuMapper;
        this.deptMapper = deptMapper;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    /**
     * 钉钉 HTTP 同步不放在事务里（耗时长）；仅菜单赋权写库包事务，避免长事务占连接、失败回滚组织数据。
     */
    public PermissionSyncResult syncAll(Long operatorId, boolean syncUsers) {
        authService.requireSuperAdmin(operatorId);
        PermissionSyncResult result = new PermissionSyncResult();

        OrgSyncResult org = orgSyncService.syncAll(syncUsers);
        result.setOrgSync(org);

        Map<String, Long> pathToMenuId = loadEnabledMenuPathMap();
        Set<String> grantablePaths = resolveGrantablePaths(pathToMenuId, result);
        result.setMenusMatched(grantablePaths.size());

        Map<Long, Set<String>> userExtraGroups = new HashMap<>();
        try {
            pullJdyRoleGroups(userExtraGroups, result);
        } catch (Exception e) {
            log.warn("拉取简道云角色失败，仅按钉钉部门赋权: {}", e.getMessage());
            appendWarn(result, "简道云角色未拉取成功：" + e.getMessage());
        }

        Map<Long, String> dingDeptIdToName = deptMapper.selectList(null).stream()
                .filter(d -> d.getDingtalkDeptId() != null)
                .collect(Collectors.toMap(SysDept::getDingtalkDeptId, SysDept::getName, (a, b) -> a));

        List<SysUser> users = userMapper.selectList(new LambdaQueryWrapper<SysUser>().orderByAsc(SysUser::getId));

        int[] counters = transactionTemplate.execute(status -> {
            int assigned = 0;
            int skipped = 0;
            int cleared = 0;
            for (SysUser user : users) {
                if (AppPermissionUtil.isSuperAdmin(user.getRole())) {
                    skipped++;
                    continue;
                }
                Set<String> groups = new LinkedHashSet<>();
                for (String deptName : resolveUserDeptNames(user, dingDeptIdToName)) {
                    groups.addAll(JdyBizMenuMapping.resolveGroupsByLabel(deptName));
                }
                Set<String> fromRole = userExtraGroups.get(user.getId());
                if (fromRole != null) {
                    groups.addAll(fromRole);
                }

                if (groups.isEmpty()) {
                    // 无部门/角色线索：清掉历史用户菜单，回退到角色默认权限
                    int deleted = clearUserMenus(user.getId());
                    if (deleted > 0) {
                        cleared++;
                    } else {
                        skipped++;
                    }
                    continue;
                }

                Set<String> bizKeys = JdyBizMenuMapping.bizKeysOfGroups(groups);
                Set<Long> menuIds = buildMenuIds(pathToMenuId, grantablePaths, bizKeys);
                if (menuIds.isEmpty()) {
                    clearUserMenus(user.getId());
                    skipped++;
                    continue;
                }
                replaceUserMenus(user.getId(), menuIds);
                maybeUpdateAppPermissions(user, grantablePaths, bizKeys);
                assigned++;
            }
            return new int[]{assigned, skipped, cleared};
        });

        int assigned = counters != null ? counters[0] : 0;
        int skipped = counters != null ? counters[1] : 0;
        int cleared = counters != null ? counters[2] : 0;
        result.setUsersAssigned(assigned);
        result.setUsersSkipped(skipped);

        StringBuilder msg = new StringBuilder();
        if (org != null && StringUtils.hasText(org.getMessage())) {
            msg.append(org.getMessage()).append("；");
        }
        msg.append(String.format(
                "简道云表单 %d，可授权菜单 %d（跳过映射 %d）；角色 %d；已赋权 %d，回退角色 %d，跳过 %d",
                result.getJdyFormsSeen(), result.getMenusMatched(), result.getMenusSkippedNoLocal(),
                result.getJdyRolesSeen(), assigned, cleared, skipped));
        if (StringUtils.hasText(result.getMessage())) {
            msg.append("；").append(result.getMessage());
        }
        result.setMessage(msg.toString());
        log.info("权限同步完成: {}", result.getMessage());
        return result;
    }

    private Set<Long> buildMenuIds(Map<String, Long> pathToMenuId,
                                   Set<String> grantablePaths,
                                   Set<String> bizKeys) {
        Set<Long> menuIds = new LinkedHashSet<>();
        for (String base : JdyBizMenuMapping.BASE_MENU_PATHS) {
            Long id = pathToMenuId.get(base);
            if (id != null) {
                menuIds.add(id);
            }
        }
        for (String bizKey : bizKeys) {
            String path = JdyBizMenuMapping.menuPathOf(bizKey);
            if (path == null || !grantablePaths.contains(path)) {
                continue;
            }
            Long id = pathToMenuId.get(path);
            if (id == null) {
                continue;
            }
            menuIds.add(id);
            for (String companion : JdyBizMenuMapping.companionPathsOf(bizKey)) {
                Long cid = pathToMenuId.get(companion);
                if (cid != null) {
                    menuIds.add(cid);
                }
            }
        }
        return menuIds;
    }

    private Map<String, Long> loadEnabledMenuPathMap() {
        List<SysMenu> menus = menuMapper.selectList(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getStatus, 1));
        Map<String, Long> map = new HashMap<>();
        for (SysMenu m : menus) {
            if (StringUtils.hasText(m.getPath())) {
                map.put(m.getPath().trim(), m.getId());
            }
        }
        return map;
    }

    /**
     * 拉取简道云应用表单，与静态 bizKey 映射、本地菜单取交集。
     * 若简道云不可用或返回空列表，则退化为：静态映射 ∩ 本地菜单（避免误判成「全部无表单」）。
     */
    private Set<String> resolveGrantablePaths(Map<String, Long> pathToMenuId, PermissionSyncResult result) {
        Set<String> remoteEntryIds = new HashSet<>();
        boolean remoteOk = false;
        if (jdyApiService.isConfigured()) {
            try {
                for (String appId : JdyBusinessForms.dashboardAppIds()) {
                    List<JSONObject> forms = jdyApiService.listAllForms(appId);
                    for (JSONObject form : forms) {
                        String entryId = firstNonBlank(
                                form.getString("entry_id"),
                                form.getString("_id"),
                                form.getString("entryId"));
                        if (StringUtils.hasText(entryId)) {
                            remoteEntryIds.add(entryId);
                        }
                    }
                }
                if (remoteEntryIds.isEmpty()) {
                    appendWarn(result, "简道云表单列表为空，已按本地静态映射赋权");
                    log.warn("简道云表单列表为空，跳过远端过滤");
                } else {
                    remoteOk = true;
                    result.setJdyFormsSeen(remoteEntryIds.size());
                }
            } catch (Exception e) {
                log.warn("拉取简道云表单列表失败，使用本地静态映射: {}", e.getMessage());
                appendWarn(result, "简道云表单列表未拉取成功：" + e.getMessage());
            }
        } else {
            appendWarn(result, "简道云 API 未配置，按本地静态表单映射赋权");
        }

        Set<String> grantable = new LinkedHashSet<>();
        int skipped = 0;
        for (Map.Entry<String, String> e : JdyBizMenuMapping.allBizMenuPaths().entrySet()) {
            String bizKey = e.getKey();
            String path = e.getValue();
            String entryId = JdyBusinessForms.entryIdOf(bizKey);
            if (remoteOk && StringUtils.hasText(entryId) && !remoteEntryIds.contains(entryId)) {
                skipped++;
                continue;
            }
            if (!pathToMenuId.containsKey(path)) {
                skipped++;
                continue;
            }
            grantable.add(path);
        }
        for (String base : JdyBizMenuMapping.BASE_MENU_PATHS) {
            if (pathToMenuId.containsKey(base)) {
                grantable.add(base);
            }
        }
        result.setMenusSkippedNoLocal(skipped);
        if (!remoteOk) {
            result.setJdyFormsSeen(JdyBizMenuMapping.allBizMenuPaths().size());
        }
        return grantable;
    }

    private void pullJdyRoleGroups(Map<Long, Set<String>> userExtraGroups, PermissionSyncResult result)
            throws Exception {
        if (!jdyApiService.isConfigured()) {
            return;
        }
        List<JSONObject> roles = jdyApiService.listAllCorpRoles();
        result.setJdyRolesSeen(roles.size());

        Map<String, SysUser> byDingId = new HashMap<>();
        Map<String, List<SysUser>> byNickname = new HashMap<>();
        for (SysUser u : userMapper.selectList(null)) {
            if (StringUtils.hasText(u.getDingtalkUserid())) {
                byDingId.put(u.getDingtalkUserid().trim(), u);
            }
            if (StringUtils.hasText(u.getNickname())) {
                byNickname.computeIfAbsent(u.getNickname().trim(), k -> new ArrayList<>()).add(u);
            }
        }

        for (JSONObject role : roles) {
            Integer status = role.getInteger("status");
            if (status != null && status != 1) {
                continue;
            }
            Long roleNo = role.getLong("role_no");
            String roleName = role.getString("name");
            if (roleNo == null || !StringUtils.hasText(roleName)) {
                continue;
            }
            Set<String> groups = JdyBizMenuMapping.resolveGroupsByLabel(roleName);
            if (groups.isEmpty()) {
                continue;
            }
            List<JSONObject> members;
            try {
                members = jdyApiService.listCorpRoleUsers(roleNo);
            } catch (Exception e) {
                log.warn("列出简道云角色成员失败 roleNo={}: {}", roleNo, e.getMessage());
                continue;
            }
            for (JSONObject m : members) {
                SysUser local = matchLocalUser(m, byDingId, byNickname);
                if (local == null || AppPermissionUtil.isSuperAdmin(local.getRole())) {
                    continue;
                }
                userExtraGroups.computeIfAbsent(local.getId(), k -> new LinkedHashSet<>()).addAll(groups);
            }
        }
    }

    private SysUser matchLocalUser(JSONObject jdyUser,
                                   Map<String, SysUser> byDingId,
                                   Map<String, List<SysUser>> byNickname) {
        String integrateId = jdyUser.getString("integrate_id");
        if (StringUtils.hasText(integrateId) && byDingId.containsKey(integrateId.trim())) {
            return byDingId.get(integrateId.trim());
        }
        String username = jdyUser.getString("username");
        if (StringUtils.hasText(username) && byDingId.containsKey(username.trim())) {
            return byDingId.get(username.trim());
        }
        String name = jdyUser.getString("name");
        if (StringUtils.hasText(name)) {
            List<SysUser> list = byNickname.get(name.trim());
            // 重名时宁可不匹配，避免串权
            if (list != null && list.size() == 1) {
                return list.get(0);
            }
        }
        return null;
    }

    private Set<String> resolveUserDeptNames(SysUser user, Map<Long, String> dingDeptIdToName) {
        Set<String> names = new LinkedHashSet<>();
        String raw = user.getDeptIds();
        if (!StringUtils.hasText(raw)) {
            return names;
        }
        String trimmed = raw.trim();
        if (trimmed.startsWith("[")) {
            try {
                JSONArray arr = JSON.parseArray(trimmed);
                for (int i = 0; i < arr.size(); i++) {
                    Long dingId = arr.getLong(i);
                    if (dingId != null && dingDeptIdToName.containsKey(dingId)) {
                        names.add(dingDeptIdToName.get(dingId));
                    }
                }
            } catch (Exception ignored) {
                names.add(trimmed);
            }
        } else {
            names.add(trimmed);
        }
        return names;
    }

    private void replaceUserMenus(Long userId, Set<Long> menuIds) {
        clearUserMenus(userId);
        for (Long menuId : menuIds) {
            SysUserMenu row = new SysUserMenu();
            row.setUserId(userId);
            row.setMenuId(menuId);
            userMenuMapper.insert(row);
        }
    }

    /** @return 删除条数 */
    private int clearUserMenus(Long userId) {
        return userMenuMapper.delete(new LambdaQueryWrapper<SysUserMenu>().eq(SysUserMenu::getUserId, userId));
    }

    private void maybeUpdateAppPermissions(SysUser user, Set<String> grantablePaths, Set<String> bizKeys) {
        Set<String> apps = new LinkedHashSet<>();
        if (bizKeys.contains("receipt") && grantablePaths.contains("/business/receipt")) {
            apps.add("receipt");
        }
        if (bizKeys.contains("settlement") || bizKeys.contains("payment-application")
                || bizKeys.contains("finished-product-approval") || bizKeys.contains("part-approval")) {
            apps.add("pricing");
        }
        if (bizKeys.contains("weighing-inspection") || bizKeys.contains("inspection-photo")) {
            apps.add("inspection");
        }
        if (apps.isEmpty()) {
            return;
        }
        String joined = AppPermissionUtil.joinPermissions(new ArrayList<>(apps));
        if (!joined.equals(user.getAppPermissions() == null ? "" : user.getAppPermissions())) {
            user.setAppPermissions(joined);
            userMapper.updateById(user);
        }
    }

    private static void appendWarn(PermissionSyncResult result, String warn) {
        if (!StringUtils.hasText(warn)) {
            return;
        }
        if (StringUtils.hasText(result.getMessage())) {
            result.setMessage(result.getMessage() + "；" + warn);
        } else {
            result.setMessage(warn);
        }
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String v : values) {
            if (StringUtils.hasText(v)) {
                return v.trim();
            }
        }
        return null;
    }
}
