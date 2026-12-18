package com.zuantan.dismantling.dto;

import java.util.List;
import java.util.Map;

public class DingtalkStatusResponse {

    private boolean connected;
    private String clientId;
    private boolean configured;
    private String message;
    /** 各组织 Stream 状态（主组织 + secondary） */
    private List<Map<String, Object>> orgs;

    public boolean isConnected() {
        return connected;
    }

    public void setConnected(boolean connected) {
        this.connected = connected;
    }

    public String getClientId() {
        return clientId;
    }

    public void setClientId(String clientId) {
        this.clientId = clientId;
    }

    public boolean isConfigured() {
        return configured;
    }

    public void setConfigured(boolean configured) {
        this.configured = configured;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public List<Map<String, Object>> getOrgs() {
        return orgs;
    }

    public void setOrgs(List<Map<String, Object>> orgs) {
        this.orgs = orgs;
    }
}
