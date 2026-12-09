package com.zuantan.dismantling.websocket;

import com.zuantan.dismantling.dto.customer.MarkReadRequest;
import com.zuantan.dismantling.dto.customer.SendMessageRequest;
import com.zuantan.dismantling.entity.customer.CsAgent;
import com.zuantan.dismantling.entity.customer.CsMessage;
import com.zuantan.dismantling.service.customer.CsAgentService;
import com.zuantan.dismantling.service.customer.CsMessageService;
import com.zuantan.dismantling.service.customer.CsSessionService;
import com.zuantan.dismantling.vo.customer.CsMessageVO;
import com.zuantan.dismantling.vo.customer.CsWsEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
@Profile("!bargain")
public class ChatWsController {

    private final CsSessionService sessionService;
    private final CsMessageService messageService;
    private final CsAgentService agentService;

    public ChatWsController(CsSessionService sessionService,
                            CsMessageService messageService,
                            CsAgentService agentService) {
        this.sessionService = sessionService;
        this.messageService = messageService;
        this.agentService = agentService;
    }

    @MessageMapping("/chat.send")
    @SendToUser("/queue/chat")
    public CsWsEvent send(SendMessageRequest body, Principal principal) {
        CsPrincipal cs = requirePrincipal(principal);
        if (body == null || body.getSessionId() == null) {
            throw new IllegalArgumentException("缺少会话");
        }
        CsMessageVO vo;
        if (cs.isVisitor()) {
            sessionService.assertVisitorOwns(body.getSessionId(), cs.getId());
            vo = messageService.send(
                    body.getSessionId(),
                    body.getClientMessageId(),
                    body.getContent(),
                    body.getMessageType(),
                    CsMessage.SENDER_VISITOR,
                    cs.getId());
        } else {
            CsAgent agent = agentService.ensureAgentForUser(cs.getId());
            sessionService.assertAgentCanAccess(body.getSessionId(), cs.getId());
            vo = messageService.send(
                    body.getSessionId(),
                    body.getClientMessageId(),
                    body.getContent(),
                    body.getMessageType(),
                    CsMessage.SENDER_AGENT,
                    agent.getId());
        }
        return new CsWsEvent("chat.message.ack", vo);
    }

    @MessageMapping("/chat.read")
    @SendToUser("/queue/chat")
    public CsWsEvent read(MarkReadRequest body, Principal principal) {
        CsPrincipal cs = requirePrincipal(principal);
        if (body == null || body.getSessionId() == null || body.getLastReadMessageId() == null) {
            throw new IllegalArgumentException("已读参数不完整");
        }
        if (cs.isVisitor()) {
            sessionService.assertVisitorOwns(body.getSessionId(), cs.getId());
            messageService.markRead(body.getSessionId(), CsMessage.SENDER_VISITOR, cs.getId(), body.getLastReadMessageId());
        } else {
            CsAgent agent = agentService.ensureAgentForUser(cs.getId());
            sessionService.assertAgentCanAccess(body.getSessionId(), cs.getId());
            messageService.markRead(body.getSessionId(), CsMessage.SENDER_AGENT, agent.getId(), body.getLastReadMessageId());
        }
        return new CsWsEvent("chat.message.read", body);
    }

    @MessageExceptionHandler
    @SendToUser("/queue/chat")
    public CsWsEvent handleException(Throwable ex) {
        String msg = ex.getMessage() == null ? "消息处理失败" : ex.getMessage();
        return new CsWsEvent("connection.error", msg);
    }

    private CsPrincipal requirePrincipal(Principal principal) {
        if (!(principal instanceof CsPrincipal)) {
            throw new IllegalArgumentException("未认证");
        }
        return (CsPrincipal) principal;
    }
}
