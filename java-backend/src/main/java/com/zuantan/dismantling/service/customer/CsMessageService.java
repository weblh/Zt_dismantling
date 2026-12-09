package com.zuantan.dismantling.service.customer;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.customer.CsAgent;
import com.zuantan.dismantling.entity.customer.CsMessage;
import com.zuantan.dismantling.entity.customer.CsSession;
import com.zuantan.dismantling.entity.customer.CsSessionRead;
import com.zuantan.dismantling.mapper.customer.CsMessageMapper;
import com.zuantan.dismantling.mapper.customer.CsSessionMapper;
import com.zuantan.dismantling.mapper.customer.CsSessionReadMapper;
import com.zuantan.dismantling.vo.customer.CsMessageVO;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

@Service
@Profile("!bargain")
public class CsMessageService {

    public static final int MAX_CONTENT_LENGTH = 2000;

    private final CsMessageMapper messageMapper;
    private final CsSessionMapper sessionMapper;
    private final CsSessionReadMapper sessionReadMapper;
    private final CsAgentService agentService;
    private final CsPushService pushService;

    public CsMessageService(CsMessageMapper messageMapper,
                            CsSessionMapper sessionMapper,
                            CsSessionReadMapper sessionReadMapper,
                            CsAgentService agentService,
                            CsPushService pushService) {
        this.messageMapper = messageMapper;
        this.sessionMapper = sessionMapper;
        this.sessionReadMapper = sessionReadMapper;
        this.agentService = agentService;
        this.pushService = pushService;
    }

    @Transactional
    public CsMessageVO send(Long sessionId,
                            String clientMessageId,
                            String content,
                            String messageType,
                            String senderType,
                            Long senderId) {
        if (sessionId == null) {
            throw new RuntimeException("缺少会话");
        }
        if (content == null || content.trim().isEmpty()) {
            throw new RuntimeException("消息不能为空");
        }
        String text = content.trim();
        if (text.length() > MAX_CONTENT_LENGTH) {
            throw new RuntimeException("消息过长");
        }
        String clientId = clientMessageId == null || clientMessageId.trim().isEmpty()
                ? UUID.randomUUID().toString().replace("-", "")
                : clientMessageId.trim();

        CsMessage existing = messageMapper.selectOne(new LambdaQueryWrapper<CsMessage>()
                .eq(CsMessage::getSessionId, sessionId)
                .eq(CsMessage::getClientMessageId, clientId)
                .last("LIMIT 1"));
        if (existing != null) {
            return toVO(existing);
        }

        CsSession session = sessionMapper.selectById(sessionId);
        if (session == null) {
            throw new RuntimeException("会话不存在");
        }
        if (CsSession.STATUS_CLOSED.equals(session.getStatus()) && !CsMessage.SENDER_SYSTEM.equals(senderType)) {
            throw new RuntimeException("会话已结束");
        }
        assertCanSend(session, senderType, senderId);

        String type = messageType == null || messageType.trim().isEmpty() ? CsMessage.TYPE_TEXT : messageType.trim();
        if (CsMessage.SENDER_SYSTEM.equals(senderType)) {
            type = CsMessage.TYPE_SYSTEM;
        }

        LocalDateTime now = LocalDateTime.now();
        CsMessage message = new CsMessage();
        message.setMessageId("M" + System.currentTimeMillis() + UUID.randomUUID().toString().substring(0, 8));
        message.setClientMessageId(clientId);
        message.setSessionId(sessionId);
        message.setSenderType(senderType);
        message.setSenderId(senderId);
        message.setMessageType(type);
        message.setContent(text);
        message.setCreatedAt(now);
        try {
            messageMapper.insert(message);
        } catch (DuplicateKeyException e) {
            CsMessage again = messageMapper.selectOne(new LambdaQueryWrapper<CsMessage>()
                    .eq(CsMessage::getSessionId, sessionId)
                    .eq(CsMessage::getClientMessageId, clientId)
                    .last("LIMIT 1"));
            if (again != null) {
                return toVO(again);
            }
            throw e;
        }

        String preview = text.length() > 100 ? text.substring(0, 100) : text;
        session.setLastMessageId(message.getId());
        session.setLastMessagePreview(preview);
        session.setLastMessageAt(now);
        session.setUpdatedAt(now);
        sessionMapper.updateById(session);

        final CsMessageVO vo = toVO(message);
        final CsSession sessionSnapshot = session;
        afterCommit(() -> {
            pushService.pushToSession(sessionId, "chat.message", vo);
            pushService.pushToUser(CsPushService.visitorPrincipal(sessionSnapshot.getVisitorId()), "chat.message", vo);
            if (sessionSnapshot.getAgentId() != null) {
                CsAgent agent = agentService.getById(sessionSnapshot.getAgentId());
                if (agent != null) {
                    pushService.pushToUser(CsPushService.agentPrincipal(agent.getUserId()), "chat.message", vo);
                }
            } else if (CsMessage.SENDER_VISITOR.equals(senderType)) {
                pushService.pushToAgents("chat.message", vo);
            }
            if (CsMessage.SENDER_VISITOR.equals(senderType)) {
                pushService.pushToUser(CsPushService.visitorPrincipal(senderId), "chat.message.ack", vo);
            } else if (CsMessage.SENDER_AGENT.equals(senderType)) {
                Long agentUserId = resolveAgentUserId(senderId);
                if (agentUserId != null) {
                    pushService.pushToUser(CsPushService.agentPrincipal(agentUserId), "chat.message.ack", vo);
                }
            }
        });
        return vo;
    }

    @Transactional
    public CsMessageVO sendSystem(Long sessionId, String content) {
        return send(sessionId,
                "SYS-" + UUID.randomUUID().toString().replace("-", ""),
                content,
                CsMessage.TYPE_SYSTEM,
                CsMessage.SENDER_SYSTEM,
                null);
    }

    public List<CsMessageVO> listMessages(Long sessionId, Long beforeId, int limit) {
        if (sessionId == null) {
            throw new RuntimeException("缺少会话");
        }
        int size = limit <= 0 ? 50 : Math.min(limit, 100);
        LambdaQueryWrapper<CsMessage> qw = new LambdaQueryWrapper<CsMessage>()
                .eq(CsMessage::getSessionId, sessionId)
                .orderByDesc(CsMessage::getId)
                .last("LIMIT " + size);
        if (beforeId != null && beforeId > 0) {
            qw.lt(CsMessage::getId, beforeId);
        }
        List<CsMessage> rows = messageMapper.selectList(qw);
        List<CsMessageVO> list = new ArrayList<>();
        for (CsMessage row : rows) {
            list.add(toVO(row));
        }
        Collections.reverse(list);
        return list;
    }

    @Transactional
    public void markRead(Long sessionId, String readerType, Long readerId, Long lastReadMessageId) {
        if (sessionId == null || readerType == null || readerId == null || lastReadMessageId == null) {
            throw new RuntimeException("已读参数不完整");
        }
        CsSessionRead existing = sessionReadMapper.selectOne(new LambdaQueryWrapper<CsSessionRead>()
                .eq(CsSessionRead::getSessionId, sessionId)
                .eq(CsSessionRead::getReaderType, readerType)
                .eq(CsSessionRead::getReaderId, readerId)
                .last("LIMIT 1"));
        LocalDateTime now = LocalDateTime.now();
        if (existing == null) {
            CsSessionRead row = new CsSessionRead();
            row.setSessionId(sessionId);
            row.setReaderType(readerType);
            row.setReaderId(readerId);
            row.setLastReadMessageId(lastReadMessageId);
            row.setUpdatedAt(now);
            sessionReadMapper.insert(row);
        } else if (existing.getLastReadMessageId() == null || lastReadMessageId > existing.getLastReadMessageId()) {
            existing.setLastReadMessageId(lastReadMessageId);
            existing.setUpdatedAt(now);
            sessionReadMapper.updateById(existing);
        }

        afterCommit(() -> pushService.pushToSession(sessionId, "chat.message.read", new java.util.HashMap<String, Object>() {{
            put("sessionId", sessionId);
            put("readerType", readerType);
            put("readerId", readerId);
            put("lastReadMessageId", lastReadMessageId);
        }}));
    }

    public long unreadCount(Long sessionId, String readerType, Long readerId) {
        if (sessionId == null || readerType == null || readerId == null) {
            return 0L;
        }
        CsSessionRead read = sessionReadMapper.selectOne(new LambdaQueryWrapper<CsSessionRead>()
                .eq(CsSessionRead::getSessionId, sessionId)
                .eq(CsSessionRead::getReaderType, readerType)
                .eq(CsSessionRead::getReaderId, readerId)
                .last("LIMIT 1"));
        long cursor = read == null || read.getLastReadMessageId() == null ? 0L : read.getLastReadMessageId();
        String opposite = CsMessage.SENDER_VISITOR.equals(readerType)
                ? CsMessage.SENDER_AGENT
                : CsMessage.SENDER_VISITOR;
        Long count = messageMapper.selectCount(new LambdaQueryWrapper<CsMessage>()
                .eq(CsMessage::getSessionId, sessionId)
                .eq(CsMessage::getSenderType, opposite)
                .gt(CsMessage::getId, cursor));
        return count == null ? 0L : count;
    }

    public CsMessageVO toVO(CsMessage message) {
        CsMessageVO vo = new CsMessageVO();
        vo.setId(message.getId());
        vo.setMessageId(message.getMessageId());
        vo.setClientMessageId(message.getClientMessageId());
        vo.setSessionId(message.getSessionId());
        vo.setSenderType(message.getSenderType());
        vo.setSenderId(message.getSenderId());
        vo.setMessageType(message.getMessageType());
        vo.setContent(message.getContent());
        vo.setCreatedAt(message.getCreatedAt());
        return vo;
    }

    private void assertCanSend(CsSession session, String senderType, Long senderId) {
        if (CsMessage.SENDER_SYSTEM.equals(senderType)) {
            return;
        }
        if (CsMessage.SENDER_VISITOR.equals(senderType)) {
            if (!session.getVisitorId().equals(senderId)) {
                throw new RuntimeException("无权向该会话发消息");
            }
            return;
        }
        if (CsMessage.SENDER_AGENT.equals(senderType)) {
            CsAgent agent = agentService.getById(senderId);
            if (agent == null) {
                throw new RuntimeException("客服不存在");
            }
            if (session.getAgentId() == null || !session.getAgentId().equals(agent.getId())) {
                throw new RuntimeException("请先接入会话后再回复");
            }
            return;
        }
        throw new RuntimeException("未知发送方");
    }

    private Long resolveAgentUserId(Long agentId) {
        CsAgent agent = agentService.getById(agentId);
        return agent == null ? null : agent.getUserId();
    }

    private void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }
}
