package com.zuantan.dismantling.config;

/**
 * 单个钉钉组织应用凭证（主组织或额外组织）。
 */
public class DingtalkOrgCredential {

    private String key;
    private String name;
    private String appId;
    private String clientId;
    private String clientSecret;
    private String corpId;
    private String agentId;
    private boolean primary;
    private boolean streamEnabled = true;

    public boolean isConfigured() {
        return hasText(clientId) && hasText(clientSecret);
    }

    public boolean matchesCorpId(String corpIdHint) {
        return hasText(corpIdHint) && hasText(corpId) && corpIdHint.trim().equalsIgnoreCase(corpId.trim());
    }

    public boolean matchesClientId(String clientIdHint) {
        return hasText(clientIdHint) && hasText(clientId) && clientIdHint.trim().equals(clientId.trim());
    }

    private static boolean hasText(String s) {
        return s != null && !s.trim().isEmpty();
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

    public boolean isPrimary() {
        return primary;
    }

    public void setPrimary(boolean primary) {
        this.primary = primary;
    }

    public boolean isStreamEnabled() {
        return streamEnabled;
    }

    public void setStreamEnabled(boolean streamEnabled) {
        this.streamEnabled = streamEnabled;
    }
}
