package com.zuantan.dismantling.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.entity.OpenJsonInbox;
import com.zuantan.dismantling.mapper.OpenJsonInboxMapper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class OpenJsonInboxService {

    private final OpenJsonInboxMapper openJsonInboxMapper;

    public OpenJsonInboxService(OpenJsonInboxMapper openJsonInboxMapper) {
        this.openJsonInboxMapper = openJsonInboxMapper;
    }

    public OpenJsonInbox save(String type, String contentType, String body, String clientIp) {
        OpenJsonInbox row = new OpenJsonInbox();
        row.setType(type);
        row.setContentType(contentType);
        row.setBody(body == null ? "" : body);
        row.setClientIp(clientIp);
        row.setCreatedAt(LocalDateTime.now());
        openJsonInboxMapper.insert(row);
        return row;
    }

    public PageResult<List<OpenJsonInbox>> list(String type, int pageNo, int pageSize, String keyword) {
        int safePage = Math.max(pageNo, 1);
        int safeSize = Math.min(Math.max(pageSize, 1), 100);
        LambdaQueryWrapper<OpenJsonInbox> q = new LambdaQueryWrapper<OpenJsonInbox>()
                .eq(OpenJsonInbox::getType, type)
                .orderByDesc(OpenJsonInbox::getId);
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            q.and(w -> w.like(OpenJsonInbox::getBody, kw)
                    .or().like(OpenJsonInbox::getClientIp, kw)
                    .or().like(OpenJsonInbox::getContentType, kw));
        }
        Page<OpenJsonInbox> page = openJsonInboxMapper.selectPage(new Page<>(safePage, safeSize), q);
        return new PageResult<>(page.getTotal(), page.getRecords());
    }
}
