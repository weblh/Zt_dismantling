    /**
     * 过磅查验：只读本地 jdy_form_data。打开页面不请求简道云；点「同步」才会全量写入。
     */
    private PageResult<List<Map<String, Object>>> listWeighingInspectionFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("weighing-inspection");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("weighing-inspection");
        Map<String, String> labelToWidget = weighingInspectionWidgetMap();

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    /**
     * 业务结账：只读本地 jdy_form_data。打开页面不请求简道云；点「同步」才会全量写入。
     * 映射简道云列表全部字段（结账情况～备注）。
     */
    private PageResult<List<Map<String, Object>>> listSettlementFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("settlement");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("settlement");
        Map<String, String> labelToWidget = settlementWidgetMap();

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            records.add(mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    private Map<String, String> settlementWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("结账情况", "_widget_1731137515357");
        map.put("编号", "_widget_1714275410766");
        map.put("回车日期", "_widget_1714275410768");
        map.put("过磅日期", "_widget_1716802698320");
        map.put("车牌号", "_widget_1714275410769");
        map.put("车辆类型", "_widget_1714275410771");
        map.put("车辆型号", "_widget_1714294318349");
        map.put("供应商", "_widget_1714275410772");
        map.put("业务员", "_widget_1714276096885");
        map.put("回车地", "_widget_1714276096889");
        map.put("吨位", "_widget_1714276096892");
        map.put("铁", "_widget_1715158908534");
        map.put("铝", "_widget_1715158908535");
        map.put("三元", "_widget_1715158908537");
        map.put("电瓶", "_widget_1715158908536");
        map.put("公斤差", "_widget_1716803961758");
        map.put("扣净重", "_widget_1716803961757");
        map.put("扣电瓶", "_widget_1716798305905");
        map.put("车况较好", "_widget_1716798305908");
        map.put("扣两厢", "_widget_1716798305909");
        map.put("扣面包斗斗", "_widget_1716798305910");
        map.put("扣铁圈", "_widget_1716798305911");
        map.put("扣柴油", "_widget_1716798305914");
        map.put("自送", "_widget_1777278914268");
        map.put("扣小件", "_widget_1777278914269");
        map.put("单价", "_widget_1715158908542");
        map.put("总价", "_widget_1715158908543");
        map.put("备注", "_widget_1715150400651");
        return map;
    }