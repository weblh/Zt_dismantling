package com.zuantan.dismantling.dto;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 软删除请求：前端带上完整行快照，避免镜像行在本库找不到时丢数据 */
public class BizSoftDeleteRequest {

    private List<Item> items = new ArrayList<>();

    public List<Item> getItems() {
        return items;
    }

    public void setItems(List<Item> items) {
        this.items = items != null ? items : new ArrayList<>();
    }

    public static class Item {
        private Object id;
        private String dataId;
        private String entryCode;
        private Map<String, Object> payload;

        public Object getId() {
            return id;
        }

        public void setId(Object id) {
            this.id = id;
        }

        public String getDataId() {
            return dataId;
        }

        public void setDataId(String dataId) {
            this.dataId = dataId;
        }

        public String getEntryCode() {
            return entryCode;
        }

        public void setEntryCode(String entryCode) {
            this.entryCode = entryCode;
        }

        public Map<String, Object> getPayload() {
            return payload;
        }

        public void setPayload(Map<String, Object> payload) {
            this.payload = payload;
        }
    }
}
