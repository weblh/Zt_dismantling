package com.zuantan.dismantling.service.customer;

import com.zuantan.dismantling.vo.customer.CsWsEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

@Service
@Profile("!bargain")
public class CsPushService {

    private final SimpMessagingTemplate messagingTemplate;

    public CsPushService(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    public void pushToUser(String principalName, String event, Object data) {
        if (principalName == null || principalName.isEmpty()) {
            return;
        }
        messagingTemplate.convertAndSendToUser(principalName, "/queue/chat", new CsWsEvent(event, data));
    }

    public void pushToSession(Long sessionId, String event, Object data) {
        if (sessionId == null) {
            return;
        }
        messagingTemplate.convertAndSend("/topic/session/" + sessionId, new CsWsEvent(event, data));
    }

    public void pushToAgents(String event, Object data) {
        messagingTemplate.convertAndSend("/topic/agent/sessions", new CsWsEvent(event, data));
    }

    public static String visitorPrincipal(Long visitorId) {
        return "VISITOR:" + visitorId;
    }

    public static String agentPrincipal(Long userId) {
        return "AGENT:" + userId;
    }
}
