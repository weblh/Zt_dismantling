package com.zuantan.dismantling.vo.customer;

import java.time.LocalDateTime;

public class CsAgentVO {
    private Long id;
    private Long userId;
    private String nickname;
    private String status;
    private Integer maxSessions;
    private Integer enabled;
    private Long activeSessionCount;
    private LocalDateTime lastHeartbeatAt;
    /** 是否可转接接入/关闭他人会话（超管或郭文杰） */
    private Boolean canManageOthers;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getUserId() {
        return userId;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
    }

    public String getNickname() {
        return nickname;
    }

    public void setNickname(String nickname) {
        this.nickname = nickname;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Integer getMaxSessions() {
        return maxSessions;
    }

    public void setMaxSessions(Integer maxSessions) {
        this.maxSessions = maxSessions;
    }

    public Integer getEnabled() {
        return enabled;
    }

    public void setEnabled(Integer enabled) {
        this.enabled = enabled;
    }

    public Long getActiveSessionCount() {
        return activeSessionCount;
    }

    public void setActiveSessionCount(Long activeSessionCount) {
        this.activeSessionCount = activeSessionCount;
    }

    public LocalDateTime getLastHeartbeatAt() {
        return lastHeartbeatAt;
    }

    public void setLastHeartbeatAt(LocalDateTime lastHeartbeatAt) {
        this.lastHeartbeatAt = lastHeartbeatAt;
    }

    public Boolean getCanManageOthers() {
        return canManageOthers;
    }

    public void setCanManageOthers(Boolean canManageOthers) {
        this.canManageOthers = canManageOthers;
    }
}
