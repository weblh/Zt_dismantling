package com.zuantan.dismantling.service.customer;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.entity.customer.CsAgent;
import com.zuantan.dismantling.entity.customer.CsSession;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.mapper.customer.CsAgentMapper;
import com.zuantan.dismantling.mapper.customer.CsSessionMapper;
import com.zuantan.dismantling.util.AppPermissionUtil;
import com.zuantan.dismantling.vo.customer.CsAgentVO;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
@Profile("!bargain")
public class CsAgentService {

    private final CsAgentMapper agentMapper;
    private final CsSessionMapper sessionMapper;
    private final SysUserMapper sysUserMapper;

    public CsAgentService(CsAgentMapper agentMapper, CsSessionMapper sessionMapper, SysUserMapper sysUserMapper) {
        this.agentMapper = agentMapper;
        this.sessionMapper = sessionMapper;
        this.sysUserMapper = sysUserMapper;
    }

    @Transactional
    public CsAgent ensureAgentForUser(Long userId) {
        CsAgent agent = getByUserId(userId);
        if (agent != null) {
            return agent;
        }
        SysUser user = sysUserMapper.selectById(userId);
        agent = new CsAgent();
        agent.setUserId(userId);
        agent.setNickname(user != null && user.getNickname() != null && !user.getNickname().isEmpty()
                ? user.getNickname()
                : (user != null ? user.getUsername() : ("客服" + userId)));
        agent.setStatus(CsAgent.STATUS_OFFLINE);
        agent.setMaxSessions(20);
        agent.setEnabled(1);
        LocalDateTime now = LocalDateTime.now();
        agent.setCreatedAt(now);
        agent.setUpdatedAt(now);
        try {
            agentMapper.insert(agent);
            return agent;
        } catch (DuplicateKeyException e) {
            // online/heartbeat 等并发会同时创建，命中 uk_cs_agent_user 后回查即可
            CsAgent existing = getByUserId(userId);
            if (existing != null) {
                return existing;
            }
            throw e;
        }
    }

    @Transactional
    public CsAgent online(Long userId) {
        CsAgent agent = ensureAgentForUser(userId);
        agent.setStatus(CsAgent.STATUS_ONLINE);
        agent.setLastHeartbeatAt(LocalDateTime.now());
        agent.setUpdatedAt(LocalDateTime.now());
        agentMapper.updateById(agent);
        return agent;
    }

    @Transactional
    public CsAgent offline(Long userId) {
        CsAgent agent = ensureAgentForUser(userId);
        agent.setStatus(CsAgent.STATUS_OFFLINE);
        agent.setUpdatedAt(LocalDateTime.now());
        agentMapper.updateById(agent);
        return agent;
    }

    @Transactional
    public CsAgent heartbeat(Long userId) {
        CsAgent agent = ensureAgentForUser(userId);
        agent.setStatus(CsAgent.STATUS_ONLINE);
        agent.setLastHeartbeatAt(LocalDateTime.now());
        agent.setUpdatedAt(LocalDateTime.now());
        agentMapper.updateById(agent);
        return agent;
    }

    public CsAgent getById(Long agentId) {
        return agentId == null ? null : agentMapper.selectById(agentId);
    }

    public CsAgent getByUserId(Long userId) {
        if (userId == null) {
            return null;
        }
        return agentMapper.selectOne(new LambdaQueryWrapper<CsAgent>()
                .eq(CsAgent::getUserId, userId)
                .last("LIMIT 1"));
    }

    public long countActiveSessions(Long agentId) {
        if (agentId == null) {
            return 0L;
        }
        Long count = sessionMapper.selectCount(new LambdaQueryWrapper<CsSession>()
                .eq(CsSession::getAgentId, agentId)
                .eq(CsSession::getStatus, CsSession.STATUS_ACTIVE));
        return count == null ? 0L : count;
    }

    public CsAgent pickAvailableAgent() {
        List<CsAgent> agents = agentMapper.selectList(new LambdaQueryWrapper<CsAgent>()
                .eq(CsAgent::getStatus, CsAgent.STATUS_ONLINE)
                .eq(CsAgent::getEnabled, 1)
                .orderByAsc(CsAgent::getId));
        CsAgent best = null;
        long bestLoad = Long.MAX_VALUE;
        for (CsAgent agent : agents) {
            int max = agent.getMaxSessions() == null ? 20 : agent.getMaxSessions();
            long load = countActiveSessions(agent.getId());
            if (load >= max) {
                continue;
            }
            if (load < bestLoad) {
                bestLoad = load;
                best = agent;
            }
        }
        return best;
    }

    public List<CsAgentVO> listAgents() {
        List<CsAgent> agents = agentMapper.selectList(new LambdaQueryWrapper<CsAgent>()
                .orderByDesc(CsAgent::getUpdatedAt));
        List<CsAgentVO> list = new ArrayList<>();
        for (CsAgent agent : agents) {
            CsAgentVO vo = new CsAgentVO();
            vo.setId(agent.getId());
            vo.setUserId(agent.getUserId());
            vo.setNickname(agent.getNickname());
            vo.setStatus(agent.getStatus());
            vo.setMaxSessions(agent.getMaxSessions());
            vo.setEnabled(agent.getEnabled());
            vo.setLastHeartbeatAt(agent.getLastHeartbeatAt());
            vo.setActiveSessionCount(countActiveSessions(agent.getId()));
            list.add(vo);
        }
        return list;
    }

    public CsAgentVO toVO(CsAgent agent) {
        if (agent == null) {
            return null;
        }
        CsAgentVO vo = new CsAgentVO();
        vo.setId(agent.getId());
        vo.setUserId(agent.getUserId());
        vo.setNickname(agent.getNickname());
        vo.setStatus(agent.getStatus());
        vo.setMaxSessions(agent.getMaxSessions());
        vo.setEnabled(agent.getEnabled());
        vo.setLastHeartbeatAt(agent.getLastHeartbeatAt());
        vo.setActiveSessionCount(countActiveSessions(agent.getId()));
        vo.setCanManageOthers(canManageOthers(agent.getUserId()));
        return vo;
    }

    public boolean canManageOthers(Long userId) {
        if (userId == null) {
            return false;
        }
        SysUser user = sysUserMapper.selectById(userId);
        if (user == null) {
            return false;
        }
        return AppPermissionUtil.canSuperviseCustomerService(user.getRole(), user.getNickname());
    }
}
