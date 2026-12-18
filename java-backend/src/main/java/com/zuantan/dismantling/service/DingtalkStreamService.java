package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.dingtalk.open.app.api.GenericEventListener;
import com.dingtalk.open.app.api.OpenDingTalkClient;
import com.dingtalk.open.app.api.OpenDingTalkStreamClientBuilder;
import com.dingtalk.open.app.api.message.GenericOpenDingTalkEvent;
import com.dingtalk.open.app.api.security.AuthClientCredential;
import com.dingtalk.open.app.stream.protocol.event.EventAckStatus;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.config.DingtalkOrgCredential;
import com.zuantan.dismantling.config.DingtalkOrgRegistry;
import com.zuantan.dismantling.dto.DingtalkConfigRequest;
import com.zuantan.dismantling.dto.DingtalkStatusResponse;
import com.zuantan.dismantling.entity.DingtalkEvent;
import com.zuantan.dismantling.mapper.DingtalkEventMapper;
import com.zuantan.dismantling.util.DingtalkApprovalEventUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class DingtalkStreamService {

    private static final Logger log = LoggerFactory.getLogger(DingtalkStreamService.class);

    private final DingtalkEventMapper eventMapper;
    private final DingtalkFormConfigService formConfigService;
    private final DingtalkApprovalFormService approvalFormService;
    private final DingtalkApiService dingtalkApiService;
    private final DingtalkOrgRegistry orgRegistry;

    /** 运行时覆盖主组织凭证（管理页保存配置时写入，不影响 secondary） */
    private volatile String runtimePrimaryClientId;
    private volatile String runtimePrimaryClientSecret;

    private final Map<String, OpenDingTalkClient> streamClients = new LinkedHashMap<>();
    private final Map<String, AtomicBoolean> connectedFlags = new LinkedHashMap<>();

    public DingtalkStreamService(DingtalkEventMapper eventMapper,
                                 DingtalkFormConfigService formConfigService,
                                 DingtalkApprovalFormService approvalFormService,
                                 DingtalkApiService dingtalkApiService,
                                 DingtalkOrgRegistry orgRegistry) {
        this.eventMapper = eventMapper;
        this.formConfigService = formConfigService;
        this.approvalFormService = approvalFormService;
        this.dingtalkApiService = dingtalkApiService;
        this.orgRegistry = orgRegistry;
    }

    public DingtalkStatusResponse getStatus() {
        DingtalkStatusResponse status = new DingtalkStatusResponse();
        List<DingtalkOrgCredential> orgs = resolveStreamOrgs();
        boolean anyConfigured = !orgs.isEmpty();
        boolean anyConnected = connectedFlags.values().stream().anyMatch(AtomicBoolean::get);
        DingtalkOrgCredential primary = orgs.stream().filter(DingtalkOrgCredential::isPrimary).findFirst()
                .orElse(orgs.isEmpty() ? null : orgs.get(0));

        status.setConfigured(anyConfigured);
        status.setConnected(anyConnected);
        status.setClientId(primary != null ? maskClientId(primary.getClientId()) : "");

        List<Map<String, Object>> orgStatuses = new ArrayList<>();
        for (DingtalkOrgCredential c : orgs) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("key", c.getKey());
            item.put("name", c.getName());
            item.put("clientId", maskClientId(c.getClientId()));
            item.put("corpId", c.getCorpId());
            item.put("primary", c.isPrimary());
            AtomicBoolean flag = connectedFlags.get(c.getKey());
            item.put("connected", flag != null && flag.get());
            orgStatuses.add(item);
        }
        status.setOrgs(orgStatuses);

        if (!anyConfigured) {
            status.setMessage("未配置钉钉 Stream 凭证");
        } else if (anyConnected) {
            long n = connectedFlags.values().stream().filter(AtomicBoolean::get).count();
            status.setMessage("Stream 通道已连接 (" + n + "/" + orgs.size() + " 组织)");
        } else {
            status.setMessage("Stream 通道未连接");
        }
        return status;
    }

    public synchronized void updateConfig(DingtalkConfigRequest request) {
        this.runtimePrimaryClientId = request.getClientId();
        this.runtimePrimaryClientSecret = request.getClientSecret();
        dingtalkApiService.updateCredentials(request.getClientId(), request.getClientSecret());
        if (Boolean.TRUE.equals(request.getAutoStart())) {
            start();
        }
    }

    public synchronized void start() {
        List<DingtalkOrgCredential> orgs = resolveStreamOrgs();
        if (orgs.isEmpty()) {
            throw new RuntimeException("请先配置钉钉 Client ID 和 Client Secret");
        }
        stopInternal();
        int started = 0;
        RuntimeException lastError = null;
        for (DingtalkOrgCredential org : orgs) {
            try {
                startOne(org);
                started++;
            } catch (RuntimeException e) {
                lastError = e;
                log.error("钉钉 Stream 启动失败(org={}): {}", org.getKey(), e.getMessage());
            }
        }
        if (started == 0 && lastError != null) {
            throw lastError;
        }
    }

    public synchronized void stop() {
        stopInternal();
    }

    public PageResult<java.util.List<DingtalkEvent>> listEvents(int pageNo, int pageSize, String eventType) {
        Page<DingtalkEvent> page = new Page<>(pageNo, pageSize);
        LambdaQueryWrapper<DingtalkEvent> wrapper = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(eventType)) {
            wrapper.like(DingtalkEvent::getEventType, eventType);
        }
        wrapper.orderByDesc(DingtalkEvent::getCreatedAt);
        Page<DingtalkEvent> result = eventMapper.selectPage(page, wrapper);
        return new PageResult<>(result.getTotal(), result.getRecords());
    }

    public DingtalkEvent getEventDetail(Long id) {
        DingtalkEvent event = eventMapper.selectById(id);
        if (event == null) {
            throw new RuntimeException("事件不存在");
        }
        return event;
    }

    private void startOne(DingtalkOrgCredential org) {
        try {
            OpenDingTalkClient client = OpenDingTalkStreamClientBuilder.custom()
                    .credential(new AuthClientCredential(org.getClientId(), org.getClientSecret()))
                    .registerAllEventListener(new GenericEventListener() {
                        @Override
                        public EventAckStatus onEvent(GenericOpenDingTalkEvent event) {
                            return handleEvent(event, org);
                        }
                    })
                    .build();
            client.start();
            streamClients.put(org.getKey(), client);
            connectedFlags.computeIfAbsent(org.getKey(), k -> new AtomicBoolean(false)).set(true);
            log.info("钉钉 Stream 通道已启动, org={}, clientId={}", org.getKey(), maskClientId(org.getClientId()));
        } catch (Exception e) {
            connectedFlags.computeIfAbsent(org.getKey(), k -> new AtomicBoolean(false)).set(false);
            throw new RuntimeException("Stream 通道启动失败(" + org.getKey() + "): " + e.getMessage(), e);
        }
    }

    private EventAckStatus handleEvent(GenericOpenDingTalkEvent event, DingtalkOrgCredential org) {
        try {
            String eventType = event.getEventType();
            Object data = event.getData();
            JSONObject eventJson = DingtalkApprovalEventUtil.normalizePayload(parseEventData(data));

            if (isApprovalEvent(eventType)) {
                logApprovalEvent(eventType, eventJson, org);

                String processCode = DingtalkApprovalEventUtil.extractProcessCode(eventJson);
                if (!formConfigService.isFormAllowed(processCode)) {
                    log.info("审批事件被过滤: org={}, type={}, processCode={}, 表单未在允许列表中",
                            org.getKey(), eventType, processCode);
                    return EventAckStatus.SUCCESS;
                }
                log.info("审批事件已允许: org={}, type={}, processCode={}", org.getKey(), eventType, processCode);

                if (DingtalkApprovalEventUtil.isFinishEvent(eventJson)) {
                    approvalFormService.saveOnApprovalFinish(eventJson);
                }
            } else if (isOaFormEvent(eventType)) {
                String formId = extractFormId(eventJson);
                if (!formConfigService.isFormAllowed(formId)) {
                    log.info("OA表单事件被过滤: org={}, type={}, formId={}, 表单未在允许列表中",
                            org.getKey(), eventType, formId);
                    return EventAckStatus.SUCCESS;
                }
                log.info("OA表单事件已允许: org={}, type={}, formId={}", org.getKey(), eventType, formId);
            }

            DingtalkEvent record = new DingtalkEvent();
            record.setEventId(event.getEventId());
            record.setEventType(eventType);
            record.setEventBornTime(event.getEventBornTime());
            record.setEventData(eventJson == null ? null : eventJson.toJSONString());
            record.setStatus("SUCCESS");
            record.setCreatedAt(LocalDateTime.now());
            eventMapper.insert(record);
            log.info("收到钉钉事件: org={}, type={}, id={}", org.getKey(), eventType, event.getEventId());
            return EventAckStatus.SUCCESS;
        } catch (Exception e) {
            log.error("处理钉钉事件失败(org={})", org.getKey(), e);
            return EventAckStatus.LATER;
        }
    }

    private JSONObject parseEventData(Object data) {
        if (data == null) {
            return null;
        }
        try {
            if (data instanceof JSONObject) {
                return (JSONObject) data;
            }
            String jsonStr = data instanceof String ? (String) data : JSON.toJSONString(data);
            return JSON.parseObject(jsonStr);
        } catch (Exception e) {
            log.warn("解析事件数据失败", e);
            return null;
        }
    }

    private void logApprovalEvent(String eventType, JSONObject eventJson, DingtalkOrgCredential org) {
        if (eventJson == null) {
            log.info("收到审批事件: org={}, type={}, 事件数据为空", org.getKey(), eventType);
            return;
        }
        log.info("收到审批事件: org={}, type={}", org.getKey(), eventType);
        log.info("监听的表单ID(processCode): {}", DingtalkApprovalEventUtil.extractProcessCode(eventJson));
        log.info("审批实例ID: {}", DingtalkApprovalEventUtil.extractProcessInstanceId(eventJson));
        log.info("事件数据: {}", eventJson.toJSONString());
    }

    private boolean isApprovalEvent(String eventType) {
        return eventType != null && eventType.startsWith("bpms_");
    }

    private boolean isOaFormEvent(String eventType) {
        return eventType != null && (
            eventType.contains("form") ||
            eventType.contains("oa")
        );
    }

    private String extractFormId(JSONObject json) {
        if (json == null) {
            return null;
        }
        String processCode = DingtalkApprovalEventUtil.extractProcessCode(json);
        if (StringUtils.hasText(processCode)) {
            return processCode;
        }
        if (json.containsKey("formId")) {
            return json.getString("formId");
        }
        if (json.containsKey("bizId")) {
            return json.getString("bizId");
        }
        JSONObject innerData = json.getJSONObject("data");
        if (innerData != null && innerData.containsKey("formId")) {
            return innerData.getString("formId");
        }
        return null;
    }

    private void stopInternal() {
        for (Map.Entry<String, OpenDingTalkClient> entry : streamClients.entrySet()) {
            try {
                entry.getValue().stop();
            } catch (Exception e) {
                log.warn("停止 Stream 客户端异常(org={})", entry.getKey(), e);
            }
            AtomicBoolean flag = connectedFlags.get(entry.getKey());
            if (flag != null) {
                flag.set(false);
            }
        }
        streamClients.clear();
    }

    private List<DingtalkOrgCredential> resolveStreamOrgs() {
        List<DingtalkOrgCredential> list = new ArrayList<>();
        for (DingtalkOrgCredential c : orgRegistry.streamOrgs()) {
            if (c.isPrimary() && StringUtils.hasText(runtimePrimaryClientId)
                    && StringUtils.hasText(runtimePrimaryClientSecret)) {
                DingtalkOrgCredential override = new DingtalkOrgCredential();
                override.setKey(c.getKey());
                override.setName(c.getName());
                override.setAppId(c.getAppId());
                override.setClientId(runtimePrimaryClientId);
                override.setClientSecret(runtimePrimaryClientSecret);
                override.setCorpId(c.getCorpId());
                override.setAgentId(c.getAgentId());
                override.setPrimary(true);
                override.setStreamEnabled(true);
                list.add(override);
            } else if (c.isConfigured()) {
                list.add(c);
            }
        }
        return list;
    }

    private String maskClientId(String id) {
        if (!StringUtils.hasText(id)) {
            return "";
        }
        if (id.length() <= 8) {
            return id.substring(0, 2) + "****";
        }
        return id.substring(0, 4) + "****" + id.substring(id.length() - 4);
    }
}
