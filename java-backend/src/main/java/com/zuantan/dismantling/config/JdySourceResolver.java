package com.zuantan.dismantling.config;

import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * 收车 / 议价数据源路由：根据 jiandaoyun.primary-source 决定当前实例应读写的镜像表与简道云应用。
 * <p>收车实例：jdy_form_data + 收车 appId；议价实例：jdy_pricing_form_data + 议价 appId。
 */
@Component
public class JdySourceResolver {

    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    public boolean isPricing() {
        if (!StringUtils.hasText(primarySource)) {
            return false;
        }
        String source = primarySource.trim();
        return "pricing".equalsIgnoreCase(source) || "议价".equals(source);
    }

    /** 当前实例应使用的镜像数据表。 */
    public String mirrorTable() {
        return isPricing() ? "jdy_pricing_form_data" : "jdy_form_data";
    }

    /** 当前实例应使用的简道云应用 ID。 */
    public String currentAppId() {
        return isPricing() ? JdyBusinessForms.PRICING_APP_ID : JdyBusinessForms.APP_ID;
    }
}
