package com.zuantan.dismantling.dto.customer;

public class SessionCreateRequest {
    private String source;
    private String deviceType;

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public String getDeviceType() {
        return deviceType;
    }

    public void setDeviceType(String deviceType) {
        this.deviceType = deviceType;
    }
}
