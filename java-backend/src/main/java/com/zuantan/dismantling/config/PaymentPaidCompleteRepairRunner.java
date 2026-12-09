package com.zuantan.dismantling.config;

import com.zuantan.dismantling.service.PaymentApplicationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * 启动后纠偏：财务已上传付款回执却仍卡在财务总监等节点的付款申请，自动完结。
 */
@Component
@Order(80)
public class PaymentPaidCompleteRepairRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(PaymentPaidCompleteRepairRunner.class);

    private final PaymentApplicationService paymentApplicationService;

    public PaymentPaidCompleteRepairRunner(PaymentApplicationService paymentApplicationService) {
        this.paymentApplicationService = paymentApplicationService;
    }

    @Override
    public void run(String... args) {
        try {
            int n = paymentApplicationService.repairStuckPaidProcesses();
            if (n > 0) {
                log.info("启动纠偏：已完结 {} 条「财务已付仍流转中」的付款申请", n);
            }
        } catch (Exception e) {
            log.warn("启动纠偏付款申请跳过: {}", e.getMessage());
        }
    }
}
