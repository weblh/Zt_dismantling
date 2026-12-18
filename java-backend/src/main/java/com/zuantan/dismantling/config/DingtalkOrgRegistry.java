package com.zuantan.dismantling.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

/**
 * 钉钉多组织凭证注册表：主组织保持原配置，额外组织通过 dingtalk.secondary 接入。
 */
@Component
public class DingtalkOrgRegistry {

    private final DingtalkSecondaryOrgProperties secondary;

    @Value("${dingtalk.stream.client-id:}")
    private String primaryClientId;

    @Value("${dingtalk.stream.client-secret:}")
    private String primaryClientSecret;

    @Value("${dingtalk.corp-id:${jiandaoyun.corp-id:}}")
    private String primaryCorpId;

    @Value("${dingtalk.agent-id:${jiandaoyun.agent-id:}}")
    private String primaryAgentId;

    @Value("${dingtalk.app-id:}")
    private String primaryAppId;

    public DingtalkOrgRegistry(DingtalkSecondaryOrgProperties secondary) {
        this.secondary = secondary;
    }

    public DingtalkOrgCredential primary() {
        DingtalkOrgCredential c = new DingtalkOrgCredential();
        c.setKey("primary");
        c.setName("主组织");
        c.setAppId(primaryAppId);
        c.setClientId(primaryClientId);
        c.setClientSecret(primaryClientSecret);
        c.setCorpId(primaryCorpId);
        c.setAgentId(primaryAgentId);
        c.setPrimary(true);
        c.setStreamEnabled(true);
        return c;
    }

    public Optional<DingtalkOrgCredential> secondary() {
        if (secondary == null || !secondary.isEnabled()) {
            return Optional.empty();
        }
        if (!StringUtils.hasText(secondary.getClientId()) || !StringUtils.hasText(secondary.getClientSecret())) {
            return Optional.empty();
        }
        DingtalkOrgCredential c = new DingtalkOrgCredential();
        c.setKey(StringUtils.hasText(secondary.getKey()) ? secondary.getKey().trim() : "secondary");
        c.setName(StringUtils.hasText(secondary.getName()) ? secondary.getName().trim() : "第二组织");
        c.setAppId(secondary.getAppId());
        c.setClientId(secondary.getClientId().trim());
        c.setClientSecret(secondary.getClientSecret().trim());
        c.setCorpId(secondary.getCorpId());
        c.setAgentId(secondary.getAgentId());
        c.setPrimary(false);
        c.setStreamEnabled(secondary.isStreamEnabled());
        return Optional.of(c);
    }

    /** 已配置的全部组织（主组织优先） */
    public List<DingtalkOrgCredential> allConfigured() {
        List<DingtalkOrgCredential> list = new ArrayList<>();
        DingtalkOrgCredential primary = primary();
        if (primary.isConfigured()) {
            list.add(primary);
        }
        secondary().ifPresent(list::add);
        return Collections.unmodifiableList(list);
    }

    /** 需要启动 Stream 的组织 */
    public List<DingtalkOrgCredential> streamOrgs() {
        List<DingtalkOrgCredential> list = new ArrayList<>();
        for (DingtalkOrgCredential c : allConfigured()) {
            if (c.isStreamEnabled()) {
                list.add(c);
            }
        }
        return Collections.unmodifiableList(list);
    }

    public Optional<DingtalkOrgCredential> findByCorpId(String corpId) {
        if (!StringUtils.hasText(corpId)) {
            return Optional.empty();
        }
        for (DingtalkOrgCredential c : allConfigured()) {
            if (c.matchesCorpId(corpId)) {
                return Optional.of(c);
            }
        }
        return Optional.empty();
    }

    public Optional<DingtalkOrgCredential> findByClientId(String clientId) {
        if (!StringUtils.hasText(clientId)) {
            return Optional.empty();
        }
        for (DingtalkOrgCredential c : allConfigured()) {
            if (c.matchesClientId(clientId)) {
                return Optional.of(c);
            }
        }
        return Optional.empty();
    }

    /**
     * 解析登录用组织：优先 corpId / clientId 命中，否则返回主组织（若已配置）。
     */
    public DingtalkOrgCredential resolveForLogin(String corpId, String clientId) {
        Optional<DingtalkOrgCredential> byCorp = findByCorpId(corpId);
        if (byCorp.isPresent()) {
            return byCorp.get();
        }
        Optional<DingtalkOrgCredential> byClient = findByClientId(clientId);
        if (byClient.isPresent()) {
            return byClient.get();
        }
        DingtalkOrgCredential primary = primary();
        if (primary.isConfigured()) {
            return primary;
        }
        return secondary().orElse(primary);
    }
}
