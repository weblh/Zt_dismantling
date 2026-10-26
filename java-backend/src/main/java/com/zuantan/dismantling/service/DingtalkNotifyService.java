package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.SysDept;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.SysDeptMapper;
import com.zuantan.dismantling.mapper.SysUserMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 钉钉工作通知：按本系统用户 / 钉钉 userid 发送。
 * 业务通知仅发给配置公司（默认山西华成攒碳循环科技有限公司）及子部门下用户。
 */
@Service
public class DingtalkNotifyService {

    private static final Logger log = LoggerFactory.getLogger(DingtalkNotifyService.class);

    private final DingtalkApiService dingtalkApiService;
    private final SysUserMapper sysUserMapper;
    private final SysDeptMapper sysDeptMapper;

    @Value("${dingtalk.notify.company-name:山西华成攒碳循环科技有限公司}")
    private String companyName;

    public DingtalkNotifyService(DingtalkApiService dingtalkApiService,
                                 SysUserMapper sysUserMapper,
                                 SysDeptMapper sysDeptMapper) {
        this.dingtalkApiService = dingtalkApiService;
        this.sysUserMapper = sysUserMapper;
        this.sysDeptMapper = sysDeptMapper;
    }

    /**
     * 测试通知：可传本系统 userId、钉钉 userid、手机号（至少一种）。
     */
    public Map<String, Object> sendTestNotify(List<Long> userIds,
                                              List<String> dingtalkUserIds,
                                              List<String> phones,
                                              String title,
                                              String content) {
        Set<String> targets = new LinkedHashSet<>();
        List<String> unresolved = new ArrayList<>();

        if (dingtalkUserIds != null) {
            for (String id : dingtalkUserIds) {
                if (StringUtils.hasText(id)) {
                    targets.add(id.trim());
                }
            }
        }
        if (userIds != null) {
            for (Long uid : userIds) {
                if (uid == null) {
                    continue;
                }
                SysUser u = sysUserMapper.selectById(uid);
                if (u != null && StringUtils.hasText(u.getDingtalkUserid())) {
                    targets.add(u.getDingtalkUserid().trim());
                } else {
                    unresolved.add("userId=" + uid + "(无钉钉userid)");
                }
            }
        }
        if (phones != null) {
            for (String phone : phones) {
                if (!StringUtils.hasText(phone)) {
                    continue;
                }
                String p = phone.trim();
                List<SysUser> found = sysUserMapper.selectList(
                        new LambdaQueryWrapper<SysUser>()
                                .eq(SysUser::getPhone, p)
                                .last("LIMIT 1"));
                if (!found.isEmpty() && StringUtils.hasText(found.get(0).getDingtalkUserid())) {
                    targets.add(found.get(0).getDingtalkUserid().trim());
                } else {
                    unresolved.add("phone=" + p + "(未匹配钉钉userid)");
                }
            }
        }

        if (targets.isEmpty()) {
            throw new RuntimeException("没有可发送的钉钉 userid，请确认用户已同步钉钉且绑定 dingtalk_userid。"
                    + (unresolved.isEmpty() ? "" : " 未解析: " + String.join("; ", unresolved)));
        }

        String notifyTitle = StringUtils.hasText(title) ? title.trim() : "付款申请流程测试通知";
        String text = StringUtils.hasText(content)
                ? content.trim()
                : "### 付款申请流程测试\n\n这是一条云环境钉钉工作通知测试，用于验证「业务结账付款申请」抄送/审批提醒。\n\n请忽略本条消息。";

        try {
            DingtalkApiService.WorkNotifyDeliveryResult delivery =
                    dingtalkApiService.sendWorkNotificationVerified(new ArrayList<>(targets), notifyTitle, text);
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("taskId", delivery.getTaskId());
            result.put("dingtalkUserIds", new ArrayList<>(delivery.getDeliveredUserIds()));
            result.put("requestedUserIds", new ArrayList<>(delivery.getRequestedUserIds()));
            result.put("invalidUserIds", new ArrayList<>(delivery.getInvalidUserIds()));
            result.put("forbiddenUserIds", new ArrayList<>(delivery.getForbiddenUserIds()));
            result.put("failedUserIds", new ArrayList<>(delivery.getFailedUserIds()));
            result.put("forbiddenDetails", new ArrayList<>(delivery.getForbiddenDetails()));
            result.put("unresolved", unresolved);
            result.put("agentId", dingtalkApiService.getConfiguredAgentId());
            if (delivery.allDelivered()) {
                result.put("message", "测试通知已发送并确认投递");
            } else {
                result.put("message", "测试通知受理后投递未全部成功: " + delivery.getFailureSummary());
            }
            return result;
        } catch (Exception e) {
            log.error("测试通知发送失败", e);
            throw new RuntimeException("测试通知发送失败: " + e.getMessage(), e);
        }
    }

    /** 按本系统用户 ID 发送工作通知；过滤非华成公司用户；无钉钉 userid 跳过。 */
    public Map<String, Object> notifyUsers(List<Long> userIds, String title, String markdownText) {
        return notifyUsersInternal(userIds, title, markdownText, null, null);
    }

    /**
     * ActionCard 工作通知：按钮在钉钉 PC 侧边栏 / 手机客户端内打开页面。
     *
     * @param pageHttpsUrl 业务页 HTTPS 地址（如工资条 H5）
     */
    public Map<String, Object> notifyUsersWithAction(List<Long> userIds,
                                                     String title,
                                                     String markdownText,
                                                     String actionTitle,
                                                     String pageHttpsUrl) {
        return notifyUsersInternal(userIds, title, markdownText, actionTitle, pageHttpsUrl);
    }

    private Map<String, Object> notifyUsersInternal(List<Long> userIds,
                                                    String title,
                                                    String markdownText,
                                                    String actionTitle,
                                                    String pageHttpsUrl) {
        if (userIds == null || userIds.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("sent", 0);
            empty.put("skipped", 0);
            empty.put("message", "无接收人");
            return empty;
        }
        Set<Long> allowedDeptDingIds = loadCompanyDeptDingIds();
        Set<String> targets = new LinkedHashSet<>();
        int skipped = 0;
        for (Long uid : userIds) {
            if (uid == null) {
                skipped++;
                continue;
            }
            SysUser u = sysUserMapper.selectById(uid);
            if (u == null || !StringUtils.hasText(u.getDingtalkUserid())) {
                skipped++;
                continue;
            }
            if (!allowedDeptDingIds.isEmpty() && !userInCompany(u, allowedDeptDingIds)) {
                log.debug("跳过非公司用户通知: userId={}, company={}", uid, companyName);
                skipped++;
                continue;
            }
            targets.add(u.getDingtalkUserid().trim());
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("skipped", skipped);
        if (targets.isEmpty()) {
            result.put("sent", 0);
            result.put("message", "接收人无可用钉钉 userid（或非公司范围），未发送");
            return result;
        }
        try {
            DingtalkApiService.WorkNotifyDeliveryResult delivery;
            if (StringUtils.hasText(pageHttpsUrl)) {
                delivery = dingtalkApiService.sendWorkNotificationActionCardVerified(
                        new ArrayList<>(targets),
                        title,
                        markdownText,
                        StringUtils.hasText(actionTitle) ? actionTitle : "查看详情",
                        pageHttpsUrl.trim());
            } else {
                delivery = dingtalkApiService.sendWorkNotificationVerified(
                        new ArrayList<>(targets), title, markdownText);
            }
            List<String> delivered = delivery.getDeliveredUserIds();
            result.put("sent", delivered.size());
            result.put("taskId", delivery.getTaskId());
            result.put("dingtalkUserIds", new ArrayList<>(delivered));
            result.put("requestedUserIds", new ArrayList<>(delivery.getRequestedUserIds()));
            result.put("invalidUserIds", new ArrayList<>(delivery.getInvalidUserIds()));
            result.put("forbiddenUserIds", new ArrayList<>(delivery.getForbiddenUserIds()));
            result.put("failedUserIds", new ArrayList<>(delivery.getFailedUserIds()));
            result.put("forbiddenDetails", new ArrayList<>(delivery.getForbiddenDetails()));
            if (delivery.allDelivered()) {
                result.put("message", "已发送钉钉工作通知并确认投递");
            } else if (delivered.isEmpty()) {
                String err = delivery.getFailureSummary() != null
                        ? delivery.getFailureSummary()
                        : "钉钉已受理但无人投递成功";
                result.put("error", err);
                result.put("message", err);
            } else {
                String err = "部分投递成功；" + delivery.getFailureSummary();
                result.put("error", err);
                result.put("message", err);
            }
            return result;
        } catch (Exception e) {
            log.warn("钉钉工作通知失败: {}", e.getMessage());
            result.put("sent", 0);
            result.put("error", e.getMessage());
            result.put("message", "钉钉通知失败: " + e.getMessage());
            return result;
        }
    }

    private Set<Long> loadCompanyDeptDingIds() {
        Set<Long> ids = new HashSet<>();
        if (!StringUtils.hasText(companyName)) {
            return ids;
        }
        try {
            List<SysDept> all = sysDeptMapper.selectList(
                    new LambdaQueryWrapper<SysDept>().eq(SysDept::getStatus, 1));
            if (all == null || all.isEmpty()) {
                return ids;
            }
            Long rootLocalId = null;
            for (SysDept d : all) {
                if (d.getName() != null && d.getName().contains(companyName.trim())) {
                    rootLocalId = d.getId();
                    if (d.getDingtalkDeptId() != null) {
                        ids.add(d.getDingtalkDeptId());
                    }
                    break;
                }
            }
            if (rootLocalId == null) {
                log.warn("未找到公司部门「{}」，工作通知不按公司过滤", companyName);
                return ids;
            }
            // 收集子部门
            boolean changed = true;
            Set<Long> localIds = new HashSet<>();
            localIds.add(rootLocalId);
            while (changed) {
                changed = false;
                for (SysDept d : all) {
                    if (d.getParentId() != null && localIds.contains(d.getParentId()) && !localIds.contains(d.getId())) {
                        localIds.add(d.getId());
                        if (d.getDingtalkDeptId() != null) {
                            ids.add(d.getDingtalkDeptId());
                        }
                        changed = true;
                    }
                }
            }
        } catch (Exception e) {
            log.warn("加载公司部门失败，跳过公司过滤: {}", e.getMessage());
            ids.clear();
        }
        return ids;
    }

    private boolean userInCompany(SysUser u, Set<Long> allowedDeptDingIds) {
        if (allowedDeptDingIds == null || allowedDeptDingIds.isEmpty()) {
            return true;
        }
        String deptIds = u.getDeptIds();
        if (!StringUtils.hasText(deptIds)) {
            return false;
        }
        try {
            Object parsed = JSON.parse(deptIds.trim());
            if (parsed instanceof List) {
                for (Object o : (List<?>) parsed) {
                    if (o == null) {
                        continue;
                    }
                    Long id = Long.parseLong(String.valueOf(o).trim());
                    if (allowedDeptDingIds.contains(id)) {
                        return true;
                    }
                }
            } else {
                Long id = Long.parseLong(deptIds.trim());
                return allowedDeptDingIds.contains(id);
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }
}
