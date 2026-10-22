        map.put("付款事由", "_widget_1727588392527");
        // 付款回执单：图片 + 附件双控件（样例 dataId=6ad6da134c0851689c1cc5ec）
        map.put("付款回执单", "_widget_1731378617520");
        return map;
    }

    /**
     * 付款明细子表控件（entryId=66f8e827c75fa95816c2bef3，对照真实数据行）。
     * 关联控件 _widget_1727589151919 存 linkDataId；无「自送/扣小件」子列。
     */
    private Map<String, String> paymentDetailWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("_widget_1727589151919", "linkDataId");
        map.put("_widget_1731985678992", "vehicleVin");
        map.put("_widget_1731985678994", "overweightDate");
        map.put("_widget_1731985678995", "plateNo");
        map.put("_widget_1731985678996", "vehicleType");
        map.put("_widget_1731985678997", "vehicleModel");
        map.put("_widget_1731985678999", "supplier");
        map.put("_widget_1731985679000", "salesman");
        map.put("_widget_1731985679001", "returnLocation");
        map.put("_widget_1731985679002", "tonnage");
        map.put("_widget_1731985679003", "iron");
        map.put("_widget_1731985679004", "aluminum");
        map.put("_widget_1731985679005", "ternary");
        map.put("_widget_1731985679006", "battery");
        map.put("_widget_1731985679007", "kgDiff");
        map.put("_widget_1731985679008", "deductNetWeight");
        map.put("_widget_1731985679009", "deductBattery");
        map.put("_widget_1731985679010", "goodCondition");
        map.put("_widget_1731985679011", "deductTwoBox");
        map.put("_widget_1731985679012", "deductBreadBox");
        map.put("_widget_1731985679013", "deductIronRing");
        map.put("_widget_1731985679014", "deductDiesel");
        map.put("_widget_1731985679015", "unitPrice");
        map.put("_widget_1731985679016", "totalPrice");
        map.put("_widget_1731985679017", "remark");
        // 中文标签兜底（本地手填行）
        map.put("编号", "vehicleVin");
        map.put("过磅日期", "overweightDate");
        map.put("车牌号", "plateNo");
        map.put("车辆类型", "vehicleType");
        map.put("车辆型号", "vehicleModel");
        map.put("供应商", "supplier");
        map.put("业务员", "salesman");
        map.put("回车地", "returnLocation");
        map.put("吨位", "tonnage");
        map.put("铁", "iron");
        map.put("铝", "aluminum");
        map.put("三元", "ternary");
        map.put("电瓶", "battery");
        map.put("公斤差", "kgDiff");
        map.put("扣净重", "deductNetWeight");
        map.put("扣电瓶", "deductBattery");
        map.put("车况较好", "goodCondition");
        map.put("扣两厢", "deductTwoBox");
        map.put("扣面包斗斗", "deductBreadBox");
        map.put("扣铁圈", "deductIronRing");
        map.put("扣柴油", "deductDiesel");
        map.put("单价", "unitPrice");
        map.put("总价", "totalPrice");
        map.put("备注", "remark");
        return map;
    }