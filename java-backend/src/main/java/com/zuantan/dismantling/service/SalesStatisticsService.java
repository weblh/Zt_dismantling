package com.zuantan.dismantling.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 成品/配件销售统计：基于 MySQL 视图 v_sales_line 与日/月/年聚合视图。
 * 数据来源：成品销售审批单、成品销售台账、配件销售审批单、配件销售台账。
 */
@Service
public class SalesStatisticsService {

    private final JdbcTemplate jdbcTemplate;

    public SalesStatisticsService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Map<String, Object> getFinishedStatistics(String productName, String startDate, String endDate) {
        return getStatistics("finished", productName, startDate, endDate);
    }

    public Map<String, Object> getPartStatistics(String productName, String startDate, String endDate) {
        return getStatistics("part", productName, startDate, endDate);
    }

    private Map<String, Object> getStatistics(String salesType,
                                              String productName,
                                              String startDate,
                                              String endDate) {
        Map<String, Object> result = new LinkedHashMap<>();
        String prefix = "finished".equals(salesType) ? "v_finished_sales_stat" : "v_part_sales_stat";

        if (StringUtils.hasText(startDate) || StringUtils.hasText(endDate)) {
            List<Map<String, Object>> custom = queryRange(salesType, productName, startDate, endDate);
            result.put("today", custom);
            result.put("month", custom);
            result.put("year", custom);
            result.put("range", custom);
        } else {
            result.put("today", queryView(prefix + "_today", productName));
            result.put("month", queryView(prefix + "_month", productName));
            result.put("year", queryView(prefix + "_year", productName));
        }
        result.put("salesType", salesType);
        return result;
    }

    private List<Map<String, Object>> queryView(String viewName, String productName) {
        StringBuilder sql = new StringBuilder(
                "SELECT product_name AS productName, net_weight AS netWeight, total_price AS totalPrice FROM ");
        sql.append(viewName);
        List<Object> args = new ArrayList<>();
        if (StringUtils.hasText(productName)) {
            sql.append(" WHERE product_name = ?");
            args.add(productName.trim());
        }
        sql.append(" ORDER BY total_price DESC, product_name ASC");
        return mapRows(jdbcTemplate.queryForList(sql.toString(), args.toArray()));
    }

    private List<Map<String, Object>> queryRange(String salesType,
                                                 String productName,
                                                 String startDate,
                                                 String endDate) {
        StringBuilder sql = new StringBuilder(
                "SELECT product_name AS productName, "
                        + "ROUND(SUM(net_weight), 6) AS netWeight, "
                        + "ROUND(SUM(total_price), 2) AS totalPrice "
                        + "FROM v_sales_line WHERE sales_type = ?");
        List<Object> args = new ArrayList<>();
        args.add(salesType);
        if (StringUtils.hasText(productName)) {
            sql.append(" AND product_name = ?");
            args.add(productName.trim());
        }
        if (StringUtils.hasText(startDate)) {
            sql.append(" AND biz_date >= ?");
            args.add(startDate.trim());
        }
        if (StringUtils.hasText(endDate)) {
            sql.append(" AND biz_date <= ?");
            args.add(endDate.trim());
        }
        sql.append(" GROUP BY product_name ORDER BY totalPrice DESC, productName ASC");
        return mapRows(jdbcTemplate.queryForList(sql.toString(), args.toArray()));
    }

    private List<Map<String, Object>> mapRows(List<Map<String, Object>> rows) {
        List<Map<String, Object>> list = new ArrayList<>();
        int i = 1;
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("key", String.valueOf(i++));
            item.put("productName", stringify(row.get("productName")));
            item.put("netWeight", toNumber(row.get("netWeight")));
            item.put("totalPrice", toNumber(row.get("totalPrice")));
            list.add(item);
        }
        return list;
    }

    private static String stringify(Object v) {
        return v == null ? "" : String.valueOf(v);
    }

    private static Number toNumber(Object v) {
        if (v == null) {
            return 0;
        }
        if (v instanceof Number) {
            return (Number) v;
        }
        try {
            return new BigDecimal(String.valueOf(v).trim());
        } catch (Exception e) {
            return 0;
        }
    }
}
