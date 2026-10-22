                        String url = firstNonBlank(obj.getString("url"), obj.getString("previewUrl"),
                                obj.getString("name"));
                        urls.add(StringUtils.hasText(url) ? url : ("img-" + i));