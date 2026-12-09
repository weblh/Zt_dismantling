package com.zuantan.dismantling.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.annotation.PreDestroy;
import javax.sql.DataSource;

/**
 * 收车进程只读连接议价库，用于大屏议价镜像同步。
 * <p>
 * 注意：一旦自定义任意 {@link JdbcTemplate} Bean，Boot 的
 * {@code @ConditionalOnMissingBean(JdbcOperations)} 会停掉默认主库 JdbcTemplate。
 * 因此这里必须同时声明 {@code @Primary} 主库 JdbcTemplate，否则全站会误连议价库。
 */
@Configuration
@ConditionalOnProperty(prefix = "dashboard.pricing-mirror", name = "enabled", havingValue = "true")
public class PricingMirrorDataSourceConfig {

    private HikariDataSource pricingMirrorDataSource;

    /** 主库（dismantling_platform）JdbcTemplate，供业务 / 大屏 / 迁移使用 */
    @Bean
    @Primary
    public JdbcTemplate jdbcTemplate(DataSource dataSource) {
        return new JdbcTemplate(dataSource);
    }

    /** 议价库只读，仅 PricingMirrorSyncService 通过 @Qualifier 注入 */
    @Bean(name = "pricingMirrorJdbcTemplate")
    public JdbcTemplate pricingMirrorJdbcTemplate(PricingMirrorProperties properties) {
        HikariDataSource ds = new HikariDataSource();
        ds.setPoolName("pricing-mirror-yj");
        ds.setJdbcUrl(properties.getUrl());
        ds.setUsername(properties.getUsername());
        ds.setPassword(properties.getPassword());
        ds.setDriverClassName(properties.getDriverClassName());
        ds.setMaximumPoolSize(2);
        ds.setMinimumIdle(0);
        ds.setReadOnly(true);
        ds.setConnectionTimeout(15_000);
        ds.setValidationTimeout(5_000);
        ds.setMaxLifetime(600_000);
        // 启动时不强制连议价库（避免 yj 暂不可用拖垮收车进程）；首次同步再报错
        ds.setInitializationFailTimeout(-1);
        this.pricingMirrorDataSource = ds;
        org.slf4j.LoggerFactory.getLogger(PricingMirrorDataSourceConfig.class).info(
                "pricing-mirror-yj 已配置: user={}, url={}",
                properties.getUsername(),
                properties.getUrl());
        return new JdbcTemplate(ds);
    }

    @PreDestroy
    public void closePricingMirrorPool() {
        if (pricingMirrorDataSource != null && !pricingMirrorDataSource.isClosed()) {
            pricingMirrorDataSource.close();
        }
    }
}
