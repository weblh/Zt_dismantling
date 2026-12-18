package com.zuantan.dismantling.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 额外钉钉组织应用（与主组织并存，不覆盖 dingtalk.stream / corp-id / agent-id）。
 */
@Component
@ConfigurationProperties(prefix = "dingtalk.secondary")
public class DingtalkSecondaryOrgProperties {

    /** 是否启用第二组织 */
    private boolean enabled = false;
    private String key = "hcr";
    private String name = "华翔共成HCR";
    private String appId = "";
    private String clientId = "";
    private String clientSecret = "";
    private String corpId = "";
    private String agentId = "";
    /** 是否为第二组织启动独立 Stream 通道 */
    private boolean streamEnabled = true;

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getKey() {
        return key;
    }

    public void setKey(String key) {
        this.key = key;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getAppId() {
        return appId;
    }

    public void setAppId(String appId) {
        this.appId = appId;
    }

    public String getClientId() {
        return clientId;
    }

    public void setClientId(String clientId) {
        this.clientId = clientId;
    }

    public String getClientSecret() {
        return clientSecret;
    }

    public void setClientSecret(String clientSecret) {
        this.clientSecret = clientSecret;
    }

    public String getCorpId() {
        return corpId;
    }

    public void setCorpId(String corpId) {
        this.corpId = corpId;
    }

    public String getAgentId() {
        return agentId;
    }

    public void setAgentId(String agentId) {
        this.agentId = agentId;
    }

    public boolean isStreamEnabled() {
        return streamEnabled;
    }

    public void setStreamEnabled(boolean streamEnabled) {
        this.streamEnabled = streamEnabled;
    }
}
