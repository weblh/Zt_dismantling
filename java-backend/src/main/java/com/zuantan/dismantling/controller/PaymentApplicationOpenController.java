package com.zuantan.dismantling.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.PrintWriter;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * 钉钉工作通知「查看详情」入口：走 /api（nginx 一定能转到后端），再跳到 H5 付款申请详情。
 * 避免侧栏直接打开 SPA 深链时出现 nginx 404。
 */
@RestController
@RequestMapping("/api/open/payment-application")
public class PaymentApplicationOpenController {

    @Value("${dingtalk.login.frontend-callback:https://hxgc.cc/login}")
    private String frontendCallback;

    @GetMapping(produces = MediaType.TEXT_HTML_VALUE)
    public void open(@RequestParam String id, HttpServletResponse response) throws IOException {
        String dataId = id == null ? "" : id.trim();
        String encoded = URLEncoder.encode(dataId, StandardCharsets.UTF_8.name());
        String target = frontendBaseUrl() + "/H5/business/payment-application/detail?id=" + encoded;
        String safe = escapeHtml(target);
        response.setStatus(HttpServletResponse.SC_OK);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType("text/html;charset=UTF-8");
        response.setHeader("Cache-Control", "no-store");
        try (PrintWriter out = response.getWriter()) {
            out.write("<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"UTF-8\"/>");
            out.write("<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>");
            out.write("<meta http-equiv=\"refresh\" content=\"0;url=" + safe + "\"/>");
            out.write("<title>打开付款申请</title>");
            out.write("<script>location.replace(" + toJsString(target) + ");</script>");
            out.write("</head><body style=\"font-family:sans-serif;padding:24px;line-height:1.6\">");
            out.write("<p>正在打开付款申请详情…</p>");
            out.write("<p><a href=\"" + safe + "\">若未自动跳转，请点击这里</a></p>");
            out.write("<p style=\"color:#666;word-break:break-all\">目标地址：" + safe + "</p>");
            out.write("</body></html>");
        }
    }

    private String frontendBaseUrl() {
        String cb = frontendCallback == null ? "https://hxgc.cc/login" : frontendCallback.trim();
        int idx = cb.indexOf("/login");
        if (idx > 0) {
            return cb.substring(0, idx);
        }
        if (cb.endsWith("/")) {
            return cb.substring(0, cb.length() - 1);
        }
        return cb;
    }

    private static String escapeHtml(String s) {
        if (!StringUtils.hasText(s)) {
            return "";
        }
        return s.replace("&", "&amp;")
                .replace("\"", "&quot;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");
    }

    private static String toJsString(String s) {
        if (s == null) {
            return "''";
        }
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "").replace("\r", "") + "'";
    }
}
