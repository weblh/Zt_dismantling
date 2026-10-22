    /**
     * 拆解：只读本地 jdy_form_data。打开页面不再请求简道云；点「同步」才会全量拉取写入。
     */
    private PageResult<List<Map<String, Object>>> listDisassemblyFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("disassembly");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("disassembly");
        Map<String, String> labelToWidget = disassemblyWidgetMap();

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

    private Map<String, String> disassemblyWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("司磅员", "_widget_1714281773371");
        map.put("营运", "_widget_1715153290944");
        map.put("B 级", "_widget_1715153290945");
        map.put("B级", "_widget_1715153290945");
        map.put("压扁", "_widget_1715153290946");
        map.put("铁", "_widget_1715153290947");
        map.put("铝", "_widget_1715153290948");
        map.put("三元", "_widget_1715153290949");
        map.put("电瓶", "_widget_1715153290950");
        map.put("轮胎", "_widget_1753845567453");
        map.put("拆解日期", "_widget_1714288940790");
        map.put("车辆类型", "_widget_1715759541286");
        map.put("车辆型号", "_widget_1714294637883");
        map.put("照片", "_widget_1715826542866");
        map.put("拆解人员", "_widget_1714289134310");
        return map;
    }

    /**
     * 综合拆解：只读本地 jdy_form_data。打开页面不再请求简道云；点「同步」才会全量拉取写入。
     */
    private PageResult<List<Map<String, Object>>> listComprehensiveDisassemblyFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("comprehensive-disassembly");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("comprehensive-disassembly");
        Map<String, String> labelToWidget = comprehensiveDisassemblyWidgetMap();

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

    private Map<String, String> comprehensiveDisassemblyWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("入场编号", "_widget_1714276637630");
        map.put("过磅日期", "_widget_1714276637629");
        map.put("净重", "_widget_1714281773373");
        map.put("司磅员", "_widget_1714281773371");
        map.put("综合拆解日期", "_widget_1714289157285");
        map.put("综合拆解人员", "_widget_1714289157287");
        map.put("车辆型号", "_widget_1714294670653");
        map.put("车辆照片", "_widget_1714440706743");
        map.put("撕碎料", "_widget_1718855405330");
        map.put("废钢", "_widget_1718855405332");
        map.put("底盘料", "_widget_1718855405333");
        map.put("铜线", "_widget_1718855405334");
        map.put("铝件", "_widget_1718855405335");
        map.put("塑料", "_widget_1718855405336");
        map.put("小件", "_widget_1718855405337");
        map.put("橡胶", "_widget_1718855405338");
        map.put("其他", "_widget_1718855405340");
        map.put("价格", "_widget_1777279293056");
        return map;
    }

    /**
     * 报废车入库：只读本地 jdy_form_data。打开页面不再请求简道云；点「同步」才会全量拉取写入。
     */
    private PageResult<List<Map<String, Object>>> listScrappedVehicleFromDb(int pageNo, int pageSize, String keyword) {