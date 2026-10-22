            Map<String, Object> item = mapRow(row.getId(), row.getDataId(), row.getRawData(), row.getCreatorName(),
                    row.getJdyCreateTime(), row.getJdyUpdateTime(), fieldMap, labelToWidget);
            item.put("details", mapPaymentDetails(item.get("details"), detailWidgets));
            localizeImageFields(item, row.getDataId());
            enrichPaymentProcessFields(item);
            records.add(item);