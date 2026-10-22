            Map<String, Object> item = mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget);
            item.put("details", mapPaymentDetails(item.get("details"), detailWidgets));
            // 合并回执单上传控件（_widget_1731378617521）到 paymentReceipt
            mergePaymentReceiptUpload(item, row.getRawData());
            localizeImageFields(item, row.getDataId());
            enrichPaymentProcessFields(item);
            records.add(item);