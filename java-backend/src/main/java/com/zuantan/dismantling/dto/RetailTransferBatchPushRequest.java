package com.zuantan.dismantling.dto;

import lombok.Data;

import java.util.List;

@Data
public class RetailTransferBatchPushRequest {
    /** 为空则写入全部可推送的已导入散户台账 */
    private List<Long> ids;
    private Long accountId;
    /**
     * true：只校验（登录金蝶、解析供应商、组装分录），不真正 Save，也不反写本地。
     */
    private Boolean dryRun;
}
