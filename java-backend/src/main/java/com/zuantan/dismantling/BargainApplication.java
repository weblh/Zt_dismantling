package com.zuantan.dismantling;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.util.StringUtils;

/**
 * 议价专用启动入口。
 *
 * <p>打包：mvn -Pbargain package → dismantling-bargain-backend-1.0.0.jar</p>
 *
 * <p>该包固定激活 bargain profile，并强制校验数据源必须是 dismantling_platform_yj；
 * 校验发生在容器创建之前，避免误连收车库后执行启动清理/同步。</p>
 */
public final class BargainApplication {

    private static final String PRICING_DB_MARK = "dismantling_platform_yj";

    private BargainApplication() {
    }

    public static void main(String[] args) {
        SpringApplication app = new SpringApplication(DismantlingApplication.class);
        app.setAdditionalProfiles("bargain");
        app.addListeners((ApplicationListener<ApplicationEnvironmentPreparedEvent>) event -> {
            String url = event.getEnvironment().getProperty("spring.datasource.url", "");
            if (!StringUtils.hasText(url) || !url.contains(PRICING_DB_MARK)) {
                throw new IllegalStateException(
                        "议价包只能连接 " + PRICING_DB_MARK + "，当前数据源为：" + url
                                + "。请检查 application-bargain.yml 或 BARGAIN_DB_* 环境变量。");
            }
        });
        app.run(args);
    }
}
