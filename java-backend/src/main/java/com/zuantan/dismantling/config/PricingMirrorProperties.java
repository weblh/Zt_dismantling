package com.zuantan.dismantling.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 收车进程只读拉取议价库 {@code jdy_pricing_form_data}，供华成攒碳合屏合并统计。
 * 议价进程不得启用（不得反连收车库；本任务也只应由收车进程执行）。
 */
@Component
@ConfigurationProperties(prefix = "dashboard.pricing-mirror")
public class PricingMirrorProperties {

    /** 默认关闭；本地 bendi / 生产按需打开 */
    private boolean enabled = false;
    /** 每天 10:00（Asia/Shanghai） */
    private String cron = "0 0 10 * * ?";
    private String url =
            "jdbc:mysql://localhost:3306/dismantling_platform_yj?useUnicode=true&characterEncoding=utf-8"
                    + "&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
    private String username = "root";
    private String password = "123456";
    private String driverClassName = "com.mysql.cj.jdbc.Driver";
    private int batchSize = 500;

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

    public String getUrl() {
        return url;
    }

    public void setUrl(String url) {
        this.url = url;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getDriverClassName() {
        return driverClassName;
    }

    public void setDriverClassName(String driverClassName) {
        this.driverClassName = driverClassName;
    }

    public int getBatchSize() {
        return batchSize;
    }

    public void setBatchSize(int batchSize) {
        this.batchSize = batchSize;
    }
}
