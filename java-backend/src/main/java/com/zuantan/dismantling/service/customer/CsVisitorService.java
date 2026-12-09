package com.zuantan.dismantling.service.customer;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.dto.customer.VisitorRegisterRequest;
import com.zuantan.dismantling.entity.customer.CsSession;
import com.zuantan.dismantling.entity.customer.CsVisitor;
import com.zuantan.dismantling.mapper.customer.CsSessionMapper;
import com.zuantan.dismantling.mapper.customer.CsVisitorMapper;
import com.zuantan.dismantling.util.JwtUtil;
import com.zuantan.dismantling.vo.customer.CsVisitorVO;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Service
@Profile("!bargain")
public class CsVisitorService {

    private final CsVisitorMapper visitorMapper;
    private final CsSessionMapper sessionMapper;
    private final JwtUtil jwtUtil;

    public CsVisitorService(CsVisitorMapper visitorMapper, CsSessionMapper sessionMapper, JwtUtil jwtUtil) {
        this.visitorMapper = visitorMapper;
        this.sessionMapper = sessionMapper;
        this.jwtUtil = jwtUtil;
    }

    @Transactional
    public Map<String, Object> register(VisitorRegisterRequest req, String clientIp) {
        LocalDateTime now = LocalDateTime.now();
        CsVisitor visitor = new CsVisitor();
        visitor.setVisitorNo("V" + System.currentTimeMillis() + UUID.randomUUID().toString().substring(0, 6).toUpperCase());
        String nickname = req != null && req.getNickname() != null && !req.getNickname().trim().isEmpty()
                ? req.getNickname().trim()
                : "访客" + visitor.getVisitorNo().substring(Math.max(0, visitor.getVisitorNo().length() - 4));
        visitor.setNickname(nickname);
        visitor.setSource(req != null && req.getSource() != null ? req.getSource() : "WEBSITE");
        visitor.setDeviceType(req != null ? req.getDeviceType() : null);
        visitor.setClientIp(clientIp);
        visitor.setLastActiveAt(now);
        visitor.setCreatedAt(now);
        visitor.setUpdatedAt(now);
        visitorMapper.insert(visitor);

        String token = jwtUtil.generateVisitorToken(visitor.getId(), visitor.getVisitorNo());
        Map<String, Object> data = new HashMap<>();
        data.put("visitorId", visitor.getId());
        data.put("visitorNo", visitor.getVisitorNo());
        data.put("nickname", visitor.getNickname());
        data.put("token", token);
        return data;
    }

    public CsVisitor requireVisitor(Long visitorId) {
        CsVisitor visitor = visitorMapper.selectById(visitorId);
        if (visitor == null) {
            throw new RuntimeException("访客不存在");
        }
        return visitor;
    }

    public void touch(Long visitorId) {
        CsVisitor visitor = visitorMapper.selectById(visitorId);
        if (visitor == null) {
            return;
        }
        visitor.setLastActiveAt(LocalDateTime.now());
        visitor.setUpdatedAt(LocalDateTime.now());
        visitorMapper.updateById(visitor);
    }

    public CsVisitorVO getVisitorProfile(Long visitorId) {
        CsVisitor visitor = requireVisitor(visitorId);
        CsVisitorVO vo = new CsVisitorVO();
        vo.setId(visitor.getId());
        vo.setVisitorNo(visitor.getVisitorNo());
        vo.setNickname(visitor.getNickname());
        vo.setSource(visitor.getSource());
        vo.setDeviceType(visitor.getDeviceType());
        vo.setClientIp(visitor.getClientIp());
        vo.setLastActiveAt(visitor.getLastActiveAt());
        vo.setCreatedAt(visitor.getCreatedAt());
        Long count = sessionMapper.selectCount(new LambdaQueryWrapper<CsSession>()
                .eq(CsSession::getVisitorId, visitorId));
        vo.setHistorySessionCount(count == null ? 0L : count);
        return vo;
    }
}
