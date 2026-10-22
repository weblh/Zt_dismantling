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