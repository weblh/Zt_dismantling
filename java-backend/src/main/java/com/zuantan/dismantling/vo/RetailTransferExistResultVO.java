package com.zuantan.dismantling.vo;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class RetailTransferExistResultVO {
    private int total;
    private int existsCount;
    private int notExistsCount;
    private int uncheckedCount;
    private List<String> periodsQueried = new ArrayList<>();
    /** 期间内全部凭证分录数（含银字等，仅作拉取量参考） */
    private int kingdeeEntryCount;
    /** 可匹配的转字贷方（2202/2241 等）条数 */
    private int kingdeeTransferPoolCount;
    /** 匹配结束后仍未用掉的贷方条数（池里有、台账对不上） */
    private int kingdeePoolUnusedCount;
    /** 转字贷方摘要中出现的采购日，如 10.19、10.21 */
    private List<String> kingdeePurchaseDays = new ArrayList<>();
    /** 未找到按过磅日汇总，如 10月20日×36 */
    private List<String> notFoundByDay = new ArrayList<>();
    /** 未找到按台账 sheet 类型汇总，如 议价×818、日期sheet×33 */
    private List<String> notFoundBySheet = new ArrayList<>();
    private List<Item> items = new ArrayList<>();

    @Data
    public static class Item {
        private Long id;
        private String tradeTime;
        private String counterpartyName;
        private String amountSide;
        private String amount;
        private Integer kingdeeExistStatus;
        private String kingdeeExistVoucherWord;
        private String kingdeeExistVoucherNo;
        private String message;
    }
}
