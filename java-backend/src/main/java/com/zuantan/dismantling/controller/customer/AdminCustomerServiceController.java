package com.zuantan.dismantling.controller.customer;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.customer.MarkReadRequest;
import com.zuantan.dismantling.dto.customer.SendMessageRequest;
import com.zuantan.dismantling.dto.customer.TransferSessionRequest;
import com.zuantan.dismantling.entity.customer.CsAgent;
import com.zuantan.dismantling.entity.customer.CsMessage;
import com.zuantan.dismantling.service.customer.CsAgentService;
import com.zuantan.dismantling.service.customer.CsMessageService;
import com.zuantan.dismantling.service.customer.CsSessionService;
import com.zuantan.dismantling.service.customer.CsVisitorService;
import com.zuantan.dismantling.vo.customer.CsAgentVO;
import com.zuantan.dismantling.vo.customer.CsMessageVO;
import com.zuantan.dismantling.vo.customer.CsSessionVO;
import com.zuantan.dismantling.vo.customer.CsVisitorVO;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.util.List;

@RestController
@Profile("!bargain")
@RequestMapping("/api/admin/customer-service")
public class AdminCustomerServiceController {

    private final CsAgentService agentService;
    private final CsSessionService sessionService;
    private final CsMessageService messageService;
    private final CsVisitorService visitorService;

    public AdminCustomerServiceController(CsAgentService agentService,
                                          CsSessionService sessionService,
                                          CsMessageService messageService,
                                          CsVisitorService visitorService) {
        this.agentService = agentService;
        this.sessionService = sessionService;
        this.messageService = messageService;
        this.visitorService = visitorService;
    }

    @PostMapping("/agent/online")
    public Result<CsAgentVO> online(HttpServletRequest request) {
        try {
            return Result.success(agentService.toVO(agentService.online(requireUserId(request))));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/agent/offline")
    public Result<CsAgentVO> offline(HttpServletRequest request) {
        try {
            return Result.success(agentService.toVO(agentService.offline(requireUserId(request))));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/agent/heartbeat")
    public Result<CsAgentVO> heartbeat(HttpServletRequest request) {
        try {
            return Result.success(agentService.toVO(agentService.heartbeat(requireUserId(request))));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/agents")
    public Result<List<CsAgentVO>> agents() {
        return Result.success(agentService.listAgents());
    }

    @GetMapping("/sessions")
    public Result<PageResult<List<CsSessionVO>>> sessions(@RequestParam(required = false) String status,
                                                          @RequestParam(required = false) String keyword,
                                                          @RequestParam(defaultValue = "1") int pageNo,
                                                          @RequestParam(defaultValue = "20") int pageSize,
                                                          HttpServletRequest request) {
        try {
            CsAgent agent = agentService.ensureAgentForUser(requireUserId(request));
            return Result.success(sessionService.listForAdmin(status, keyword, pageNo, pageSize, agent.getId()));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/sessions/{id}")
    public Result<CsSessionVO> sessionDetail(@PathVariable Long id, HttpServletRequest request) {
        try {
            CsAgent agent = agentService.ensureAgentForUser(requireUserId(request));
            sessionService.assertAgentCanAccess(id, agent.getUserId());
            return Result.success(sessionService.getDetail(id, CsMessage.SENDER_AGENT, agent.getId()));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/sessions/{id}/accept")
    public Result<CsSessionVO> accept(@PathVariable Long id, HttpServletRequest request) {
        try {
            return Result.success(sessionService.accept(id, requireUserId(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/sessions/{id}/transfer")
    public Result<CsSessionVO> transfer(@PathVariable Long id,
                                        @RequestBody(required = false) TransferSessionRequest body,
                                        HttpServletRequest request) {
        try {
            Long targetAgentId = body != null ? body.getTargetAgentId() : null;
            return Result.success(sessionService.transfer(id, requireUserId(request), targetAgentId));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/sessions/{id}/close")
    public Result<CsSessionVO> close(@PathVariable Long id, HttpServletRequest request) {
        try {
            return Result.success(sessionService.close(id, requireUserId(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/messages")
    public Result<List<CsMessageVO>> messages(@RequestParam Long sessionId,
                                              @RequestParam(required = false) Long beforeId,
                                              @RequestParam(defaultValue = "50") int limit,
                                              HttpServletRequest request) {
        try {
            sessionService.assertAgentCanAccess(sessionId, requireUserId(request));
            return Result.success(messageService.listMessages(sessionId, beforeId, limit));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/messages/send")
    public Result<CsMessageVO> send(@RequestBody SendMessageRequest body, HttpServletRequest request) {
        try {
            if (body == null || body.getSessionId() == null) {
                return Result.error("缺少会话");
            }
            CsAgent agent = agentService.ensureAgentForUser(requireUserId(request));
            sessionService.assertAgentCanAccess(body.getSessionId(), agent.getUserId());
            CsMessageVO vo = messageService.send(
                    body.getSessionId(),
                    body.getClientMessageId(),
                    body.getContent(),
                    body.getMessageType(),
                    CsMessage.SENDER_AGENT,
                    agent.getId());
            return Result.success(vo);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/messages/read")
    public Result<Void> markRead(@RequestBody MarkReadRequest body, HttpServletRequest request) {
        try {
            if (body == null || body.getSessionId() == null || body.getLastReadMessageId() == null) {
                return Result.error("参数不完整");
            }
            CsAgent agent = agentService.ensureAgentForUser(requireUserId(request));
            sessionService.assertAgentCanAccess(body.getSessionId(), agent.getUserId());
            messageService.markRead(body.getSessionId(), CsMessage.SENDER_AGENT, agent.getId(), body.getLastReadMessageId());
            return Result.success();
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/visitors/{id}")
    public Result<CsVisitorVO> visitor(@PathVariable Long id) {
        try {
            return Result.success(visitorService.getVisitorProfile(id));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private Long requireUserId(HttpServletRequest request) {
        Object userId = request.getAttribute("userId");
        if (!(userId instanceof Long)) {
            throw new RuntimeException("未登录");
        }
        return (Long) userId;
    }
}
