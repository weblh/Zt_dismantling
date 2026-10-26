package com.zuantan.dismantling.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

import java.time.LocalDateTime;

/**
 * 钉钉 OA 表单控件 ↔ 本系统业务字段映射（仅用于预览与出站填表，不改业务列表字段）。
 */
@TableName("dingtalk_oa_field_mapping")
public class DingtalkOaFieldMapping {

    @TableId(type = IdType.AUTO)
    private Long id;
    /** 钉钉 processCode / 表单ID */
    private String formId;
    /** 钉钉控件名称（发起审批时 name） */
    private String oaFieldName;
    /** 本系统字段 key，如 totalAmount */
    private String bizFieldKey;
    /** 本系统字段中文名 */
    private String bizFieldLabel;
    /** 业务来源，如 payment-application */
    private String bizSource;
    /** 转换说明，如 cash→现金 */
    private String transformHint;
    private Integer sortOrder;
    private String remark;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getFormId() {
        return formId;
    }

    public void setFormId(String formId) {
        this.formId = formId;
    }

    public String getOaFieldName() {
        return oaFieldName;
    }

    public void setOaFieldName(String oaFieldName) {
        this.oaFieldName = oaFieldName;
    }

    public String getBizFieldKey() {
        return bizFieldKey;
    }

    public void setBizFieldKey(String bizFieldKey) {
        this.bizFieldKey = bizFieldKey;
    }

    public String getBizFieldLabel() {
        return bizFieldLabel;
    }

    public void setBizFieldLabel(String bizFieldLabel) {
        this.bizFieldLabel = bizFieldLabel;
    }

    public String getBizSource() {
        return bizSource;
    }

    public void setBizSource(String bizSource) {
        this.bizSource = bizSource;
    }

    public String getTransformHint() {
        return transformHint;
    }

    public void setTransformHint(String transformHint) {
        this.transformHint = transformHint;
    }

    public Integer getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(Integer sortOrder) {
        this.sortOrder = sortOrder;
    }

    public String getRemark() {
        return remark;
    }

    public void setRemark(String remark) {
        this.remark = remark;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }
}
