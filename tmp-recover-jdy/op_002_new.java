        if ("settlement".equals(bizKey)) {
            return listSettlementFromDb(pageNo, pageSize, keyword);
        }
        if ("payment-application".equals(bizKey)) {
            return listPaymentApplicationFromDb(pageNo, pageSize, keyword);
        }
        // 简道云镜像表已下线
        return new PageResult<>(0L, new ArrayList<>());
    }

    /**
     * 业务结账付款申请：只读本地 jdy_form_data。打开页面不请求简道云；点「同步」才会全量写入。
     */
    private PageResult<List<Map<String, Object>>> listPaymentApplicationFromDb(int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        String entryId = requireEntryId("payment-application");
        Map<String, String> fieldMap = JdyBusinessForms.fieldMapOf("payment-application");
        Map<String, String> labelToWidget = paymentApplicationWidgetMap();
        Map<String, String> detailWidgets = paymentDetailWidgetMap();

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        if (StringUtils.hasText(keyword)) {
            wrapper.like(JdyFormData::getRawData, keyword.trim());
        }
        wrapper.orderByDesc(JdyFormData::getJdyCreateTime).orderByDesc(JdyFormData::getId);
        Page<JdyFormData> page = jdyFormDataMapper.selectPage(new Page<>(safePage, safeSize), wrapper);

        List<Map<String, Object>> records = new ArrayList<>();
        for (JdyFormData row : page.getRecords()) {
            Map<String, Object> item = mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget);
            item.put("details", mapPaymentDetails(item.get("details"), detailWidgets));
            localizeImageFields(item, row.getDataId());
            enrichPaymentProcessFields(item);
            records.add(item);
        }
        return new PageResult<>(page.getTotal(), records);
    }

    private Map<String, String> paymentApplicationWidgetMap() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("日期", "_widget_1727588392520");
        map.put("申请人", "_widget_1727588392521");
        map.put("部门单选", "_widget_1727588392522");
        map.put("付款明细", "_widget_1727589151914");
        map.put("合计金额(小写)", "_widget_1727589151956");
        map.put("合计金额(大写)", "_widget_1727589151960");
        map.put("车辆数量", "_widget_1731138285087");
        map.put("总吨位", "_widget_1731138285088");
        map.put("付款账户", "_widget_1731138285077");
        map.put("付款方式", "_widget_1731141601437");
        map.put("收款单位1", "_widget_1731141601434");
        map.put("收款账号1", "_widget_1731141601435");
        map.put("开户行1", "_widget_1731141601436");
        map.put("银行账号1", "_widget_1731141601439");
        map.put("图片", "_widget_1732011124281");
        map.put("收款单位2", "_widget_1776481117764");
        map.put("收款账号2", "_widget_1776481117766");
        map.put("开户行2", "_widget_1776481117767");
        map.put("银行账号2", "_widget_1776481117768");
        map.put("附件", "_widget_1732011124282");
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

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> mapPaymentDetails(Object rawDetails, Map<String, String> detailWidgets) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (!(rawDetails instanceof JSONArray) && !(rawDetails instanceof List)) {
            return out;
        }
        List<?> rows = rawDetails instanceof JSONArray
                ? (JSONArray) rawDetails
                : (List<?>) rawDetails;
        int idx = 0;
        for (Object rowObj : rows) {
            idx++;
            JSONObject row;
            if (rowObj instanceof JSONObject) {
                row = (JSONObject) rowObj;
            } else if (rowObj instanceof Map) {
                row = new JSONObject((Map<String, Object>) rowObj);
            } else {
                continue;
            }
            Map<String, Object> mapped = new LinkedHashMap<>();
            mapped.put("key", idx);
            mapped.put("serialNo", idx);
            for (String field : new String[]{
                    "vehicleVin", "overweightDate", "plateNo", "vehicleType", "vehicleModel",
                    "supplier", "salesman", "returnLocation", "tonnage", "iron", "aluminum",
                    "ternary", "battery", "kgDiff", "deductNetWeight", "deductBattery",
                    "goodCondition", "deductTwoBox", "deductBreadBox", "deductIronRing",
                    "deductDiesel", "selfDelivery", "deductSmallParts", "unitPrice", "totalPrice", "remark"
            }) {
                mapped.put(field, "");
            }
            for (Map.Entry<String, Object> e : row.entrySet()) {
                String key = e.getKey();
                if (key == null || key.startsWith("_") && !key.startsWith("_widget_")) {
                    continue;
                }
                String field = detailWidgets.get(key);
                if (field == null) {
                    field = detailWidgets.get(normalizeLabel(key));
                }
                if (field == null && detailWidgets.containsValue(key)) {
                    field = key;
                }
                if (field == null) {
                    continue;
                }
                Object val = e.getValue();
                if (val instanceof JSONObject && ((JSONObject) val).containsKey("name")) {
                    val = ((JSONObject) val).getString("name");
                }
                if (field.toLowerCase(Locale.ROOT).contains("date") && val != null) {
                    mapped.put(field, formatDate(String.valueOf(val)));
                } else {
                    mapped.put(field, val == null ? "" : String.valueOf(val));
                }
            }
            // 兼容已是前端字段名的本地行
            for (String field : mapped.keySet()) {
                if ("".equals(mapped.get(field)) && row.containsKey(field)) {
                    Object v = row.get(field);
                    mapped.put(field, v == null ? "" : String.valueOf(v));
                }
            }
            out.add(mapped);
        }
        return out;
    }

    private void enrichPaymentProcessFields(Map<String, Object> item) {
        Object status = item.get("processStatus");
        String mapped = mapFlowState(status);
        item.put("processStatus", mapped);
        if (!StringUtils.hasText(stringify(item.get("currentNode")))) {
            item.put("currentNode", "completed".equals(mapped) ? "流程结束" : "财务审核");
        }
        if ("completed".equals(mapped) && !StringUtils.hasText(stringify(item.get("currentHandler")))) {
            item.put("currentHandler", "");
        }
    }

    private String mapFlowState(Object raw) {
        if (raw == null) {
            return "processing";
        }
        String text = String.valueOf(raw).trim();
        if (!StringUtils.hasText(text)) {
            return "processing";
        }
        if ("1".equals(text) || "2".equals(text)
                || "完成".equals(text) || "流转完成".equals(text)
                || "ended".equalsIgnoreCase(text) || "completed".equalsIgnoreCase(text)
                || "finish".equalsIgnoreCase(text) || "finished".equalsIgnoreCase(text)) {
            return "completed";
        }
        if ("0".equals(text) || "进行中".equals(text) || "处理中".equals(text)
                || "processing".equalsIgnoreCase(text) || "in_progress".equalsIgnoreCase(text)) {
            return "processing";
        }
        return text;
    }

    private void localizeImageFields(Map<String, Object> item, String dataId) {
        item.put("images", toLocalImageUrls(item.get("images"), dataId, "images"));
        item.put("paymentReceipt", toLocalImageUrls(item.get("paymentReceipt"), dataId, "receipt"));
        // 兼容旧前端单字段 image
        Object images = item.get("images");
        if (images instanceof List && !((List<?>) images).isEmpty()) {
            item.put("image", ((List<?>) images).get(0));
        } else {
            item.put("image", "");
        }
        Object receipt = item.get("paymentReceipt");
        if (receipt instanceof List && !((List<?>) receipt).isEmpty()) {
            item.put("paymentReceipt", receipt);
        }
    }

    @SuppressWarnings("unchecked")
    private List<String> toLocalImageUrls(Object raw, String dataId, String folder) {
        List<String> urls = new ArrayList<>();
        if (raw instanceof List) {
            for (Object o : (List<?>) raw) {
                if (o != null && StringUtils.hasText(String.valueOf(o))) {
                    urls.add(String.valueOf(o));
                }
            }
        } else if (raw instanceof String && StringUtils.hasText((String) raw)) {
            String s = ((String) raw).trim();
            if (s.startsWith("[")) {
                try {
                    JSONArray arr = JSON.parseArray(s);
                    for (int i = 0; i < arr.size(); i++) {
                        urls.add(String.valueOf(arr.get(i)));
                    }
                } catch (Exception ignored) {
                    urls.add(s);
                }
            } else {
                urls.add(s);
            }
        }
        List<String> local = new ArrayList<>();
        for (String url : urls) {
            if (url.startsWith("/images/")) {
                local.add(url);
                continue;
            }
            String mapped = resolveLocalImageUrl(dataId, folder, url);
            local.add(StringUtils.hasText(mapped) ? mapped : url);
        }
        return local;
    }

    /** 同步后把付款申请图片/回执下载到 admin-app/public/images。 */
    public int downloadPaymentApplicationImages() {
        String entryId = requireEntryId("payment-application");
        Map<String, String> widgets = paymentApplicationWidgetMap();
        String imageWidget = widgets.get("图片");
        String receiptWidget = widgets.get("付款回执单");
        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getEntryId, entryId);
        List<JdyFormData> rows = jdyFormDataMapper.selectList(wrapper);
        int saved = 0;
        for (JdyFormData row : rows) {
            JSONObject raw = parseRaw(row.getRawData());
            saved += downloadImageArray(raw.get(imageWidget), row.getDataId(), "images");
            saved += downloadImageArray(raw.get(receiptWidget), row.getDataId(), "receipt");
        }
        log.info("付款申请图片落盘完成: {} 个文件", saved);
        return saved;
    }

    private int downloadImageArray(Object rawValue, String dataId, String folder) {
        if (!(rawValue instanceof JSONArray)) {
            return 0;
        }
        int count = 0;
        JSONArray arr = (JSONArray) rawValue;
        for (int i = 0; i < arr.size(); i++) {
            Object item = arr.get(i);
            String url = null;
            if (item instanceof JSONObject) {
                url = firstNonBlank(((JSONObject) item).getString("url"),
                        ((JSONObject) item).getString("previewUrl"));
            } else if (item != null) {
                url = String.valueOf(item);
            }
            if (!StringUtils.hasText(url) || url.startsWith("/images/")) {
                continue;
            }
            String local = downloadOneImage(dataId, folder, url);
            if (StringUtils.hasText(local)) {
                count++;
            }
        }
        return count;
    }

    private String resolveLocalImageUrl(String dataId, String folder, String remoteUrl) {
        if (!StringUtils.hasText(remoteUrl) || !StringUtils.hasText(dataId)) {
            return null;
        }
        try {
            Path file = localImagePath(dataId, folder, remoteUrl);
            if (Files.exists(file)) {
                return "/images/payment-application/" + safe Seg(dataId) + "/" + folder + "/" + file.getFileName();
            }
        } catch (Exception ignored) {
            // fall through
        }
        return null;
    }

    private String downloadOneImage(String dataId, String folder, String remoteUrl) {
        try {
            Path target = localImagePath(dataId, folder, remoteUrl);
            if (Files.exists(target) && Files.size(target) > 0) {
                return "/images/payment-application/" + safeSeg(dataId) + "/" + folder + "/" + target.getFileName();
            }
            Files.createDirectories(target.getParent());
            HttpURLConnection conn = (HttpURLConnection) new URL(remoteUrl).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "ZtDismantling/1.0");
            try (InputStream in = conn.getInputStream()) {
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            }
            return "/images/payment-application/" + safeSeg(dataId) + "/" + folder + "/" + target.getFileName();
        } catch (Exception e) {
            log.debug("下载付款申请图片失败: {} -> {}", remoteUrl, e.getMessage());
            return null;
        }
    }

    private Path localImagePath(String dataId, String folder, String remoteUrl) throws IOException {
        String ext = guessExt(remoteUrl);
        String hash = md5Short(remoteUrl);
        Path root = Paths.get(imageDir).toAbsolutePath().normalize();
        return root.resolve("payment-application").resolve(safeSeg(dataId)).resolve(folder).resolve(hash + ext);
    }

    private String safeSeg(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "unknown";
        }
        return raw.replaceAll("[^a-zA-Z0-9_-]", "_");
    }

    private String guessExt(String url) {
        String path = url;
        int q = path.indexOf('?');
        if (q > 0) {
            path = path.substring(0, q);
        }
        int dot = path.lastIndexOf('.');
        if (dot > 0 && path.length() - dot <= 5) {
            String ext = path.substring(dot).toLowerCase(Locale.ROOT);
            if (ext.matches("\\.(png|jpe?g|gif|webp|bmp)")) {
                return ext.equals(".jpeg") ? ".jpg" : ext;
            }
        }
        return ".png";
    }

    private String md5Short(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] dig = md.digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                sb.append(String.format("%02x", dig[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(Math.abs(text.hashCode()));
        }
    }

    private String stringify(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }