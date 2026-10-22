            if ("photos".equals(field) || "pickTopPhotos".equals(field)
                    || "inspectionPhotos".equals(field) || "images".equals(field)
                    || "paymentReceipt".equals(field) || "attachments".equals(field)
                    || "image".equals(field) || "attachment".equals(field)) {
                java.util.List<String> urls = new java.util.ArrayList<>();
                for (int i = 0; i < arr.size(); i++) {
                    Object item = arr.get(i);
                    if (item instanceof JSONObject) {
                        JSONObject obj = (JSONObject) item;
                        String url = firstNonBlank(obj.getString("url"), obj.getString("previewUrl"),
                                obj.getString("name"));
                        urls.add(StringUtils.hasText(url) ? url : ("img-" + i));
                    } else if (item != null) {
                        urls.add(String.valueOf(item));
                    }
                }
                return urls;
            }