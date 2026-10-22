                        String url = firstNonBlank(obj.getString("url"), obj.getString("previewUrl"));
                        if (!StringUtils.hasText(url)) {
                            url = obj.getString("name");
                        }
                        urls.add(StringUtils.hasText(url) ? url : ("img-" + i));