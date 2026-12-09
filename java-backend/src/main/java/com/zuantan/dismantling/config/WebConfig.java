package com.zuantan.dismantling.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Paths;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final JwtInterceptor jwtInterceptor;

    @Value("${jiandaoyun.image-dir:../admin-app/public/images}")
    private String imageDir;

    public WebConfig(JwtInterceptor jwtInterceptor) {
        this.jwtInterceptor = jwtInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(jwtInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns(
                        "/api/auth/login",
                        "/api/auth/phone-login",
                        "/api/auth/phone-activate",
                        "/api/auth/logout",
                        "/api/auth/dashboard-exchange",
                        "/api/auth/dingtalk/qr-config",
                        "/api/auth/dingtalk/qr-callback",
                        "/api/auth/dingtalk/free-login",
                        "/api/auth/wechat/login",
                        "/api/auth/wechat/bind",
                        "/api/website/inquiry",
                        // 官网客服：访客注册免登录，其余 visitor API 使用访客 JWT
                        "/api/customer-service/visitor/register",
                        // 地磅上报：用 weighing.inbound-api-key，不走登录 JWT
                        "/api/open/v5/app/entry/data/create",
                        "/api/open/weighing-sync",
                        "/api/open/finished-product-approval",
                        // 扫码上传：手机端无登录态
                        "/api/open/qr-photo/**",
                        "/api/open/qr-photo/*",
                        "/api/open/qr-photo/*/**",
                        // 钉钉工资条通知入口（无需登录，再跳 H5）
                        "/api/open/salary-payslip",
                        "/api/open/salary-payslip/**",
                        // 钉钉付款申请「查看详情」入口（无需登录，再跳 H5）
                        "/api/open/payment-application",
                        "/api/open/payment-application/**",
                        // 开放 JSON 接收：免登录，不校验报文结构
                        "/api/open/json-receive",
                        "/api/open/json-receive/**",
                        // 地磅上报双写：本地收件箱 + 转发简道云 webhook
                        "/api/open/weighbridge-hook",
                        "/api/open/weighbridge-hook/**"
                );
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true);
    }

    /** 付款申请等同步图片：/images/** → admin-app/public/images */
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String location = Paths.get(imageDir).toAbsolutePath().normalize().toUri().toString();
        if (!location.endsWith("/")) {
            location = location + "/";
        }
        registry.addResourceHandler("/images/**")
                .addResourceLocations(location);
    }
}
