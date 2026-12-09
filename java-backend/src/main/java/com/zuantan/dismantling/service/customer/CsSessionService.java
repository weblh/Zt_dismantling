package com.zuantan.dismantling.service.customer;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.dto.customer.SessionCreateRequest;
import com.zuantan.dismantling.entity.customer.CsAgent;
import com.zuantan.dismantling.entity.customer.CsMessage;
import com.zuantan.dismantling.entity.customer.CsSession;
import com.zuantan.dismantling.entity.customer.CsVisitor;
import com.zuantan.dismantling.mapper.customer.CsSessionMapper;
import com.zuantan.dismantling.mapper.customer.CsVisitorMapper;
import com.zuantan.dismantling.vo.customer.CsSessionVO;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@Service
@Profile("!bargain")
public class CsSessionService {

    private final CsSessionMapper sessionMapper;
    private final CsVisitorMapper visitorMapper;
    private final CsVisitorService visitorService;
    private final CsAgentService agentService;
    private final CsMessageService messageService;
    private final CsPushService pushService;

    public CsSessionService(CsSessionMapper sessionMapper,
                            CsVisitorMapper visitorMapper,
                            CsVisitorService visitorService,
                            CsAgentService agentService,
                            CsMessageService messageService,
                            CsPushService pushService) {
        this.sessionMapper = sessionMapper;
        this.visitorMapper = visitorMapper;
        this.visitorService = visitorService;
        this.agentService = agentService;
        this.messageService = messageService;
        this.pushService = pushService;
    }

    @Transactional
    public CsSessionVO createForVisitor(Long visitorId, SessionCreateRequest req) {
        visitorService.requireVisitor(visitorId);
        visitorService.touch(visitorId);

        CsSession open = sessionMapper.selectOne(new LambdaQueryWrapper<CsSession>()
                .eq(CsSession::getVisitorId, visitorId)
                .in(CsSession::getStatus, Arrays.asList(CsSession.STATUS_WAITING, CsSession.STATUS_ACTIVE))
                .orderByDesc(CsSession::getId)
                .last("LIMIT 1"));
        if (open != null) {
            return toVO(open, CsMessage.SENDER_VISITOR, visitorId);
        }

        LocalDateTime now = LocalDateTime.now();
        CsSession session = new CsSession();
        session.setSessionNo("S" + System.currentTimeMillis() + UUID.randomUUID().toString().substring(0, 6).toUpperCase());
        session.setVisitorId(visitorId);
        session.setStatus(CsSession.STATUS_WAITING);
        session.setSource(req != null && req.getSource() != null ? req.getSource() : "WEBSITE");
        session.setDeviceType(req != null ? req.getDeviceType() : null);
        session.setCreatedAt(now);
        session.setUpdatedAt(now);
        sessionMapper.insert(session);

        CsAgent auto = agentService.pickAvailableAgent();
        if (auto != null) {
            session.setAgentId(auto.getId());
            session.setStatus(CsSession.STATUS_ACTIVE);
            session.setUpdatedAt(LocalDateTime.now());
            sessionMapper.updateById(session);
            messageService.sendSystem(session.getId(), "客服 " + auto.getNickname() + " 已接入");
        } else {
            messageService.sendSystem(session.getId(), "您好，已收到咨询，客服接入前可先留言");
        }

        final CsSessionVO vo = toVO(session, CsMessage.SENDER_VISITOR, visitorId);
        afterCommit(() -> {
            pushService.pushToAgents("session.created", vo);
            if (CsSession.STATUS_ACTIVE.equals(vo.getStatus())) {
                pushService.pushToUser(CsPushService.visitorPrincipal(visitorId), "session.assigned", vo);
                CsAgent agent = agentService.getById(session.getAgentId());
                if (agent != null) {
                    pushService.pushToUser(CsPushService.agentPrincipal(agent.getUserId()), "session.assigned", vo);
                }
            }
        });
        return vo;
    }

    public CsSessionVO currentForVisitor(Long visitorId) {
        CsSession open = sessionMapper.selectOne(new LambdaQueryWrapper<CsSession>()
                .eq(CsSession::getVisitorId, visitorId)
                .in(CsSession::getStatus, Arrays.asList(CsSession.STATUS_WAITING, CsSession.STATUS_ACTIVE))
                .orderByDesc(CsSession::getId)
                .last("LIMIT 1"));
        if (open == null) {
            return null;
        }
        return toVO(open, CsMessage.SENDER_VISITOR, visitorId);
    }

    public void assertVisitorOwns(Long sessionId, Long visitorId) {
        CsSession session = requireSession(sessionId);
        if (!session.getVisitorId().equals(visitorId)) {
            throw new RuntimeException("无权访问该会话");
        }
    }

    public void assertAgentCanAccess(Long sessionId, Long userId) {
        requireSession(sessionId);
        agentService.ensureAgentForUser(userId);
        // v1：登录后台且有菜单权限的客服可查看全部会话
    }

    @Transactional
    public CsSessionVO accept(Long sessionId, Long userId) {
        CsAgent agent = agentService.ensureAgentForUser(userId);
        if (agent.getEnabled() != null && agent.getEnabled() == 0) {
            throw new RuntimeException("客服账号已停用");
        }
        CsSession session = requireSession(sessionId);
        if (CsSession.STATUS_CLOSED.equals(session.getStatus())) {
            throw new RuntimeException("会话已结束，无法接入");
        }
        if (CsSession.STATUS_ACTIVE.equals(session.getStatus()) && agent.getId().equals(session.getAgentId())) {
            return toVO(session, CsMessage.SENDER_AGENT, agent.getId());
        }

        boolean takeover = CsSession.STATUS_ACTIVE.equals(session.getStatus())
                && session.getAgentId() != null
                && !session.getAgentId().equals(agent.getId());
        if (takeover) {
            if (!agentService.canManageOthers(userId)) {
                throw new RuntimeException("无权转接他人会话");
            }
        } else if (!CsSession.STATUS_WAITING.equals(session.getStatus())) {
            throw new RuntimeException("会话不可接入");
        }

        long load = agentService.countActiveSessions(agent.getId());
        int max = agent.getMaxSessions() == null ? 20 : agent.getMaxSessions();
        if (load >= max) {
            throw new RuntimeException("已达接待上限");
        }

        Long previousAgentId = session.getAgentId();
        String previousNickname = null;
        if (takeover && previousAgentId != null) {
            CsAgent previous = agentService.getById(previousAgentId);
            if (previous != null) {
                previousNickname = previous.getNickname();
            }
        }

        session.setAgentId(agent.getId());
        session.setStatus(CsSession.STATUS_ACTIVE);
        session.setUpdatedAt(LocalDateTime.now());
        if (takeover) {
            int updated = sessionMapper.update(session, new LambdaQueryWrapper<CsSession>()
                    .eq(CsSession::getId, sessionId)
                    .eq(CsSession::getStatus, CsSession.STATUS_ACTIVE)
                    .eq(CsSession::getAgentId, previousAgentId));
            if (updated == 0) {
                throw new RuntimeException("会话状态已变化，请刷新后重试");
            }
            String from = previousNickname != null && !previousNickname.isEmpty()
                    ? previousNickname
                    : "其他客服";
            messageService.sendSystem(sessionId,
                    "客服 " + agent.getNickname() + " 已从 " + from + " 转接接入");
        } else {
            int updated = sessionMapper.update(session, new LambdaQueryWrapper<CsSession>()
                    .eq(CsSession::getId, sessionId)
                    .eq(CsSession::getStatus, CsSession.STATUS_WAITING));
            if (updated == 0) {
                throw new RuntimeException("会话已被其他客服接入");
            }
            messageService.sendSystem(sessionId, "客服 " + agent.getNickname() + " 已接入");
        }

        final CsSessionVO vo = toVO(requireSession(sessionId), CsMessage.SENDER_AGENT, agent.getId());
        afterCommit(() -> {
            pushService.pushToSession(sessionId, "session.assigned", vo);
            pushService.pushToUser(CsPushService.visitorPrincipal(vo.getVisitorId()), "session.assigned", vo);
            pushService.pushToAgents("session.assigned", vo);
            if (takeover && previousAgentId != null) {
                CsAgent previous = agentService.getById(previousAgentId);
                if (previous != null && previous.getUserId() != null) {
                    pushService.pushToUser(CsPushService.agentPrincipal(previous.getUserId()), "session.assigned", vo);
                }
            }
        });
        return vo;
    }

    @Transactional
    public CsSessionVO transfer(Long sessionId, Long userId, Long targetAgentId) {
        if (!agentService.canManageOthers(userId)) {
            throw new RuntimeException("无权转接会话");
        }
        if (targetAgentId == null) {
            throw new RuntimeException("请选择转接客服");
        }
        CsAgent operator = agentService.ensureAgentForUser(userId);
        CsAgent target = agentService.getById(targetAgentId);
        if (target == null || (target.getEnabled() != null && target.getEnabled() == 0)) {
            throw new RuntimeException("目标客服不可用");
        }
        CsSession session = requireSession(sessionId);
        if (!CsSession.STATUS_WAITING.equals(session.getStatus())
                && !CsSession.STATUS_ACTIVE.equals(session.getStatus())) {
            throw new RuntimeException("会话不可转接");
        }
        if (target.getId().equals(session.getAgentId()) && CsSession.STATUS_ACTIVE.equals(session.getStatus())) {
            return toVO(session, CsMessage.SENDER_AGENT, operator.getId());
        }

        long load = agentService.countActiveSessions(target.getId());
        int max = target.getMaxSessions() == null ? 20 : target.getMaxSessions();
        boolean alreadyCounted = target.getId().equals(session.getAgentId())
                && CsSession.STATUS_ACTIVE.equals(session.getStatus());
        if (!alreadyCounted && load >= max) {
            throw new RuntimeException("目标客服已达接待上限");
        }

        Long previousAgentId = session.getAgentId();
        session.setAgentId(target.getId());
        session.setStatus(CsSession.STATUS_ACTIVE);
        session.setUpdatedAt(LocalDateTime.now());
        sessionMapper.updateById(session);
        messageService.sendSystem(sessionId,
                "会话已由 " + operator.getNickname() + " 转接给客服 " + target.getNickname());

        final CsSessionVO vo = toVO(requireSession(sessionId), CsMessage.SENDER_AGENT, operator.getId());
        afterCommit(() -> {
            pushService.pushToSession(sessionId, "session.assigned", vo);
            pushService.pushToUser(CsPushService.visitorPrincipal(vo.getVisitorId()), "session.assigned", vo);
            pushService.pushToAgents("session.assigned", vo);
            if (target.getUserId() != null) {
                pushService.pushToUser(CsPushService.agentPrincipal(target.getUserId()), "session.assigned", vo);
            }
            if (previousAgentId != null && !previousAgentId.equals(target.getId())) {
                CsAgent previous = agentService.getById(previousAgentId);
                if (previous != null && previous.getUserId() != null) {
                    pushService.pushToUser(CsPushService.agentPrincipal(previous.getUserId()), "session.assigned", vo);
                }
            }
        });
        return vo;
    }

    @Transactional
    public CsSessionVO close(Long sessionId, Long userId) {
        CsAgent agent = agentService.ensureAgentForUser(userId);
        CsSession session = requireSession(sessionId);
        if (CsSession.STATUS_CLOSED.equals(session.getStatus())) {
            return toVO(session, CsMessage.SENDER_AGENT, agent.getId());
        }
        if (session.getAgentId() != null && !session.getAgentId().equals(agent.getId())) {
            // 等待中：任意客服可关；ACTIVE：仅接待客服或督导（超管/郭文杰）可关
            if (CsSession.STATUS_ACTIVE.equals(session.getStatus())
                    && !agentService.canManageOthers(userId)) {
                throw new RuntimeException("无权结束他人会话");
            }
        }
        session.setStatus(CsSession.STATUS_CLOSED);
        session.setClosedAt(LocalDateTime.now());
        session.setUpdatedAt(LocalDateTime.now());
        sessionMapper.updateById(session);
        boolean closedOthers = session.getAgentId() != null && !session.getAgentId().equals(agent.getId());
        messageService.sendSystem(sessionId,
                closedOthers ? ("会话已被 " + agent.getNickname() + " 结束") : "会话已结束");

        final CsSessionVO vo = toVO(session, CsMessage.SENDER_AGENT, agent.getId());
        afterCommit(() -> {
            pushService.pushToSession(sessionId, "session.closed", vo);
            pushService.pushToUser(CsPushService.visitorPrincipal(vo.getVisitorId()), "session.closed", vo);
            pushService.pushToAgents("session.closed", vo);
        });
        return vo;
    }

    public CsSessionVO getDetail(Long sessionId, String readerType, Long readerId) {
        return toVO(requireSession(sessionId), readerType, readerId);
    }

    public PageResult<List<CsSessionVO>> listForAdmin(String status, String keyword, int pageNo, int pageSize, Long agentId) {
        int pn = Math.max(pageNo, 1);
        int ps = Math.min(Math.max(pageSize, 1), 100);
        LambdaQueryWrapper<CsSession> qw = new LambdaQueryWrapper<>();
        if (status != null && !status.trim().isEmpty()) {
            qw.eq(CsSession::getStatus, status.trim());
        }
        if (keyword != null && !keyword.trim().isEmpty()) {
            String kw = keyword.trim();
            List<CsVisitor> visitors = visitorMapper.selectList(new LambdaQueryWrapper<CsVisitor>()
                    .like(CsVisitor::getNickname, kw)
                    .or()
                    .like(CsVisitor::getVisitorNo, kw)
                    .last("LIMIT 50"));
            List<Long> visitorIds = new ArrayList<>();
            for (CsVisitor v : visitors) {
                visitorIds.add(v.getId());
            }
            qw.and(w -> {
                w.like(CsSession::getSessionNo, kw)
                        .or()
                        .like(CsSession::getLastMessagePreview, kw);
                if (!visitorIds.isEmpty()) {
                    w.or().in(CsSession::getVisitorId, visitorIds);
                }
            });
        }
        qw.orderByDesc(CsSession::getLastMessageAt).orderByDesc(CsSession::getId);
        Page<CsSession> page = sessionMapper.selectPage(new Page<>(pn, ps), qw);
        List<CsSessionVO> records = new ArrayList<>();
        for (CsSession row : page.getRecords()) {
            records.add(toVO(row, CsMessage.SENDER_AGENT, agentId));
        }
        return new PageResult<>(page.getTotal(), records);
    }

    public CsSession requireSession(Long sessionId) {
        CsSession session = sessionMapper.selectById(sessionId);
        if (session == null) {
            throw new RuntimeException("会话不存在");
        }
        return session;
    }

    public CsSessionVO toVO(CsSession session, String readerType, Long readerId) {
        CsSessionVO vo = new CsSessionVO();
        vo.setId(session.getId());
        vo.setSessionNo(session.getSessionNo());
        vo.setStatus(session.getStatus());
        vo.setSource(session.getSource());
        vo.setDeviceType(session.getDeviceType());
        vo.setVisitorId(session.getVisitorId());
        vo.setAgentId(session.getAgentId());
        vo.setLastMessagePreview(session.getLastMessagePreview());
        vo.setLastMessageAt(session.getLastMessageAt());
        vo.setCreatedAt(session.getCreatedAt());
        vo.setClosedAt(session.getClosedAt());

        CsVisitor visitor = visitorMapper.selectById(session.getVisitorId());
        if (visitor != null) {
            vo.setVisitorNickname(visitor.getNickname());
            vo.setVisitorNo(visitor.getVisitorNo());
        }
        if (session.getAgentId() != null) {
            CsAgent agent = agentService.getById(session.getAgentId());
            if (agent != null) {
                vo.setAgentNickname(agent.getNickname());
            }
        }
        if (readerType != null && readerId != null) {
            vo.setUnreadCount(messageService.unreadCount(session.getId(), readerType, readerId));
        } else {
            vo.setUnreadCount(0L);
        }
        return vo;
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
