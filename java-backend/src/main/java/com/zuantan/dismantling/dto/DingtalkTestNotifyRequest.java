package com.zuantan.dismantling.dto;

import java.util.List;

/** 钉钉工作通知测试请求。 */
public class DingtalkTestNotifyRequest {

    /** 本系统用户 ID */
    private List<Long> userIds;
    /** 钉钉 userid（企业内部） */
    private List<String> dingtalkUserIds;
    /** 手机号（匹配已同步用户） */
    private List<String> phones;
    private String title;
    private String content;

    public List<Long> getUserIds() {
        return userIds;
    }

    public void setUserIds(List<Long> userIds) {
        this.userIds = userIds;
    }

    public List<String> getDingtalkUserIds() {
        return dingtalkUserIds;
    }

    public void setDingtalkUserIds(List<String> dingtalkUserIds) {
        this.dingtalkUserIds = dingtalkUserIds;
    }

    public List<String> getPhones() {
        return phones;
    }

    public void setPhones(List<String> phones) {
        this.phones = phones;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }
}
