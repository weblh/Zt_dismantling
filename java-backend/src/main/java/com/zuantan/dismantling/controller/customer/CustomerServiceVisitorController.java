package com.zuantan.dismantling.controller.customer;

import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.customer.MarkReadRequest;
import com.zuantan.dismantling.dto.customer.SendMessageRequest;
import com.zuantan.dismantling.dto.customer.SessionCreateRequest;
import com.zuantan.dismantling.dto.customer.VisitorRegisterRequest;
import com.zuantan.dismantling.entity.customer.CsMessage;
import com.zuantan.dismantling.service.customer.CsMessageService;
import com.zuantan.dismantling.service.customer.CsSessionService;
import com.zuantan.dismantling.service.customer.CsVisitorService;
import com.zuantan.dismantling.vo.customer.CsMessageVO;
import com.zuantan.dismantling.vo.customer.CsSessionVO;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

@RestController
@Profile("!bargain")
@RequestMapping("/api/customer-service")
public class CustomerServiceVisitorController {

    private final CsVisitorService visitorService;
    private final CsSessionService sessionService;
    private final CsMessageService messageService;

    public CustomerServiceVisitorController(CsVisitorService visitorService,
                                            CsSessionService sessionService,
                                            CsMessageService messageService) {
        this.visitorService = visitorService;
        this.sessionService = sessionService;
        this.messageService = messageService;
    }

    @PostMapping("/visitor/register")
    public Result<Map<String, Object>> register(@RequestBody(required = false) VisitorRegisterRequest body,
                                                HttpServletRequest request) {
        try {
            return Result.success(visitorService.register(body == null ? new VisitorRegisterRequest() : body, resolveClientIp(request)));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/session/create")
    public Result<CsSessionVO> createSession(@RequestBody(required = false) SessionCreateRequest body,
                                             HttpServletRequest request) {
        try {
            Long visitorId = requireVisitorId(request);
            return Result.success(sessionService.createForVisitor(visitorId, body == null ? new SessionCreateRequest() : body));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/session/current")
    public Result<CsSessionVO> currentSession(HttpServletRequest request) {
        try {
            Long visitorId = requireVisitorId(request);
            return Result.success(sessionService.currentForVisitor(visitorId));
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
            Long visitorId = requireVisitorId(request);
            sessionService.assertVisitorOwns(sessionId, visitorId);
            return Result.success(messageService.listMessages(sessionId, beforeId, limit));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/messages/send")
    public Result<CsMessageVO> send(@RequestBody SendMessageRequest body, HttpServletRequest request) {
        try {
            Long visitorId = requireVisitorId(request);
            if (body == null || body.getSessionId() == null) {
                return Result.error("缺少会话");
            }
            sessionService.assertVisitorOwns(body.getSessionId(), visitorId);
            CsMessageVO vo = messageService.send(
                    body.getSessionId(),
                    body.getClientMessageId(),
                    body.getContent(),
                    body.getMessageType(),
                    CsMessage.SENDER_VISITOR,
                    visitorId);
            return Result.success(vo);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/messages/read")
    public Result<Void> markRead(@RequestBody MarkReadRequest body, HttpServletRequest request) {
        try {
            Long visitorId = requireVisitorId(request);
            if (body == null || body.getSessionId() == null || body.getLastReadMessageId() == null) {
                return Result.error("参数不完整");
            }
            sessionService.assertVisitorOwns(body.getSessionId(), visitorId);
            messageService.markRead(body.getSessionId(), CsMessage.SENDER_VISITOR, visitorId, body.getLastReadMessageId());
            return Result.success();
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private Long requireVisitorId(HttpServletRequest request) {
        Object visitorId = request.getAttribute("visitorId");
        if (!(visitorId instanceof Long)) {
            throw new RuntimeException("未登录访客");
        }
        return (Long) visitorId;
    }

    private static String resolveClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.trim().isEmpty()) {
            return forwarded.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.trim().isEmpty()) {
            return realIp.trim();
        }
        return request.getRemoteAddr();
    }
}
