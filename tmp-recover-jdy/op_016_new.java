    /**
     * 挑顶照片：只读本地 jdy_form_data。打开页面不再请求简道云；点「同步」才会全量拉取写入。
     */
    private PageResult<List<Map<String, Object>>> listPickTopPhotoFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("pick-top-photo");
        String entryWidget = "_widget_1714276637630";
        String pickTopWidget = "_widget_1714455413994";
        String inspectionWidget = "_widget_1715160005953";

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            JSONObject raw = parseRaw(row.getRawData());
            Map<String, Object> item = slimPickTopPhoto(row.getId() == null ? 0L : row.getId(),
                    raw, entryWidget, pickTopWidget, inspectionWidget);
            if (StringUtils.hasText(row.getCreatorName())) {
                item.put("submitter", row.getCreatorName());
            }
            if (!StringUtils.hasText((String) item.get("submitTime"))) {
                item.put("submitTime", formatDateTime(row.getJdyCreateTime()));
            }
            if (!StringUtils.hasText((String) item.get("updateTime"))) {
                item.put("updateTime", formatDateTime(row.getJdyUpdateTime()));
            }
            records.add(item);
        }
        return new PageResult<>(page.getTotal(), records);
    }

    private Map<String, Object> slimPickTopPhoto(long id, JSONObject raw,
                                                 String entryWidget, String pickTopWidget, String inspectionWidget) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("dataId", firstNonBlank(raw.getString("_id"), raw.getString("data_id")));
        item.put("entryCode", textOrEmpty(raw.get(entryWidget)));
        item.put("pickTopPhotos", imageUrls(raw.get(pickTopWidget)));
        item.put("inspectionPhotos", imageUrls(raw.get(inspectionWidget)));
        item.put("submitter", resolvePersonName(raw));
        item.put("submitTime", formatDateTime(raw.getString("createTime")));
        item.put("updateTime", formatDateTime(raw.getString("updateTime")));
        return item;
    }

    /**
     * 报废车入库：只读本地 jdy_form_data。打开页面不再请求简道云；点「同步」才会全量拉取写入。
     */
    private PageResult<List<Map<String, Object>>> listScrappedVehicleFromDb(int pageNo, int pageSize, String keyword) {