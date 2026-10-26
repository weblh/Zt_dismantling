package com.zuantan.dismantling.task;

import com.zuantan.dismantling.service.BizOaInstanceService;
import com.zuantan.dismantling.service.DingtalkApprovalFormService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class DingtalkApprovalScheduledTask {

    private static final Logger log = LoggerFactory.getLogger(DingtalkApprovalScheduledTask.class);

    private final DingtalkApprovalFormService approvalFormService;
    private final BizOaInstanceService bizOaInstanceService;

    @Value("${dingtalk.approval.scheduled.enabled:true}")
    private boolean scheduledEnabled;

    @Value("${dingtalk.approval.scheduled.recent-days:2}")
    private int recentDays;

    public DingtalkApprovalScheduledTask(DingtalkApprovalFormService approvalFormService,
                                         BizOaInstanceService bizOaInstanceService) {
        this.approvalFormService = approvalFormService;
        this.bizOaInstanceService = bizOaInstanceService;
    }

    @Scheduled(cron = "${dingtalk.approval.scheduled.cron:0 30 16 * * ?}", zone = "Asia/Shanghai")
    public void syncRecentMissedApprovals() {
        if (!scheduledEnabled) {
            return;
        }

        log.info("开始执行钉钉审批定时补同步：最近 {} 天", recentDays);
        int count = approvalFormService.syncRecentMissedApprovalEvents(recentDays);
        log.info("钉钉审批定时补同步完成：共同步 {} 条", count);

        int refreshed = bizOaInstanceService.refreshRunningInstances(50);
        log.info("本系统 OA 实例补拉完成：{} 条", refreshed);
    }
}
