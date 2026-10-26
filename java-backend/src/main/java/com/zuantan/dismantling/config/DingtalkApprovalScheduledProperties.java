package com.zuantan.dismantling.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 钉钉审批定时补同步配置（dingtalk.approval.scheduled.*）。
 */
@Component
@ConfigurationProperties(prefix = "dingtalk.approval.scheduled")
public class DingtalkApprovalScheduledProperties {

    private boolean enabled = true;
    private String cron = "0 30 16 * * ?";
    private int recentDays = 2;

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getCron() {
        return cron;
    }

    public void setCron(String cron) {
        this.cron = cron;
    }

    public int getRecentDays() {
        return recentDays;
    }

    public void setRecentDays(int recentDays) {
        this.recentDays = recentDays;
    }
}
