        map.put("付款事由", "_widget_1727588392527");
        map.put("付款回执单", "_widget_1731378617520");
        return map;
    }

    /** 付款明细子表字段：与业务结账列对齐；未知 widget 时按 label/英文名兜底。 */
    private Map<String, String> paymentDetailWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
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
        map.put("自送", "selfDelivery");
        map.put("扣小件", "deductSmallParts");
        map.put("单价", "unitPrice");
        map.put("总价", "totalPrice");
        map.put("备注", "remark");
        // 与业务结账同名控件（联动带入时常复用）
        map.put("_widget_1714275410766", "vehicleVin");
        map.put("_widget_1716802698320", "overweightDate");
        map.put("_widget_1714275410769", "plateNo");
        map.put("_widget_1714275410771", "vehicleType");
        map.put("_widget_1714294318349", "vehicleModel");
        map.put("_widget_1714275410772", "supplier");
        map.put("_widget_1714276096885", "salesman");
        map.put("_widget_1714276096889", "returnLocation");
        map.put("_widget_1714276096892", "tonnage");
        map.put("_widget_1715158908534", "iron");
        map.put("_widget_1715158908535", "aluminum");
        map.put("_widget_1715158908537", "ternary");
        map.put("_widget_1715158908536", "battery");
        map.put("_widget_1716803961758", "kgDiff");
        map.put("_widget_1716803961757", "deductNetWeight");
        map.put("_widget_1716798305905", "deductBattery");
        map.put("_widget_1716798305908", "goodCondition");
        map.put("_widget_1716798305909", "deductTwoBox");
        map.put("_widget_1716798305910", "deductBreadBox");
        map.put("_widget_1716798305911", "deductIronRing");
        map.put("_widget_1716798305914", "deductDiesel");
        map.put("_widget_1777278914268", "selfDelivery");
        map.put("_widget_1777278914269", "deductSmallParts");
        map.put("_widget_1715158908542", "unitPrice");
        map.put("_widget_1715158908543", "totalPrice");
        map.put("_widget_1715150400651", "remark");
        return map;
    }