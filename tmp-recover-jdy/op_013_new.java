    @SuppressWarnings("unchecked")
    private void mergePaymentReceiptUpload(Map<String, Object> item, String rawData) {
        JSONObject raw = parseRaw(rawData);
        List<String> fromUpload = imageUrls(raw.get("_widget_1731378617521"));
        if (fromUpload.isEmpty()) {
            return;
        }
        List<String> merged = new ArrayList<>();
        Object existing = item.get("paymentReceipt");
        if (existing instanceof List) {
            for (Object o : (List<?>) existing) {
                if (o != null && StringUtils.hasText(String.valueOf(o))) {
                    merged.add(String.valueOf(o));
                }
            }
        }
        for (String u : fromUpload) {
            if (!merged.contains(u)) {
                merged.add(u);
            }
        }
        item.put("paymentReceipt", merged);
    }

    private void localizeImageFields(Map<String, Object> item, String dataId) {