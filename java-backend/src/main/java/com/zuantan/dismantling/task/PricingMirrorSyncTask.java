package com.zuantan.dismantling.task;

import com.zuantan.dismantling.config.PricingMirrorProperties;
import com.zuantan.dismantling.service.PricingMirrorSyncService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 每天 10:00（Asia/Shanghai）把议价库议价镜像拉到收车库，刷新华成攒碳合屏。
 */
@Component
@ConditionalOnProperty(prefix = "dashboard.pricing-mirror", name = "enabled", havingValue = "true")
public class PricingMirrorSyncTask {

    private static final Logger log = LoggerFactory.getLogger(PricingMirrorSyncTask.class);

    private final PricingMirrorSyncService pricingMirrorSyncService;
    private final PricingMirrorProperties properties;

    public PricingMirrorSyncTask(PricingMirrorSyncService pricingMirrorSyncService,
                                 PricingMirrorProperties properties) {
        this.pricingMirrorSyncService = pricingMirrorSyncService;
        this.properties = properties;
    }

    @Scheduled(cron = "${dashboard.pricing-mirror.cron:0 0 10 * * ?}", zone = "Asia/Shanghai")
    public void syncPricingMirrorDaily() {
        if (!properties.isEnabled()) {
            return;
        }
        log.info("开始执行议价库→收车库大屏镜像定时同步");
        try {
            Map<String, Object> result = pricingMirrorSyncService.syncNow();
            log.info("议价库→收车库大屏镜像定时同步结束: {}", result.get("message"));
        } catch (Exception e) {
            log.error("议价库→收车库大屏镜像定时同步失败: {}", e.getMessage(), e);
        }
    }
}
