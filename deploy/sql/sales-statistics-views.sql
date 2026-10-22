-- 销售统计视图：成品/配件「本日/本月/本年」
-- 口径与简道云一致：以台账为准（审批单入账后会进入台账，避免审批+台账双计）
--   成品销售统计 ← 成品销售台账 663b3b4ad1a1f61d38420867
--   配件销售统计 ← 配件销售台账 67b585f3e7521f1d18cd0cf2
-- 数据源含收车/议价双应用镜像表

CREATE OR REPLACE VIEW v_sales_line AS
SELECT
    src.entry_id,
    CASE src.entry_id
        WHEN '663b3b4ad1a1f61d38420867' THEN 'finished-product-ledger'
        WHEN '67b585f3e7521f1d18cd0cf2' THEN 'part-ledger'
        ELSE src.entry_id
    END AS biz_key,
    CASE
        WHEN src.entry_id = '663b3b4ad1a1f61d38420867' THEN 'finished'
        WHEN src.entry_id = '67b585f3e7521f1d18cd0cf2' THEN 'part'
        ELSE 'other'
    END AS sales_type,
    src.data_id,
    src.app_id,
    COALESCE(
        NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.category')), ''),
        NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.category')), 'null'),
        '其他'
    ) AS product_name,
    COALESCE(
        CASE
            WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data, '$.net_weight')) IN ('INTEGER', 'DOUBLE', 'DECIMAL')
                THEN CAST(JSON_EXTRACT(src.raw_data, '$.net_weight') AS DECIMAL(18, 6))
            ELSE NULL
        END,
        CASE
            WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data, '$._widget_1747795452009')) IN ('INTEGER', 'DOUBLE', 'DECIMAL')
                THEN CAST(JSON_EXTRACT(src.raw_data, '$._widget_1747795452009') AS DECIMAL(18, 6))
            ELSE NULL
        END,
        CASE
            WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data, '$._widget_1747795479048')) IN ('INTEGER', 'DOUBLE', 'DECIMAL')
                THEN CAST(JSON_EXTRACT(src.raw_data, '$._widget_1747795479048') AS DECIMAL(18, 6))
            ELSE NULL
        END,
        0
    ) AS net_weight,
    COALESCE(
        CASE
            WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data, '$.total_price')) IN ('INTEGER', 'DOUBLE', 'DECIMAL')
                THEN CAST(JSON_EXTRACT(src.raw_data, '$.total_price') AS DECIMAL(18, 2))
            ELSE NULL
        END,
        0
    ) AS total_price,
    COALESCE(
        DATE(CONVERT_TZ(
            STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.ales_date')), ''), 'null'), 19), '%Y-%m-%dT%H:%i:%s'),
            '+00:00', '+08:00')),
        DATE(CONVERT_TZ(
            STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.sales_date')), ''), 'null'), 19), '%Y-%m-%dT%H:%i:%s'),
            '+00:00', '+08:00')),
        STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.ales_date')), ''), 'null'), 10), '%Y-%m-%d'),
        STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data, '$.sales_date')), ''), 'null'), 10), '%Y-%m-%d'),
        STR_TO_DATE(src.submit_date, '%Y-%m-%d'),
        STR_TO_DATE(LEFT(src.jdy_create_time, 10), '%Y-%m-%d')
    ) AS biz_date
FROM (
    SELECT app_id, entry_id, data_id, raw_data, submit_date, jdy_create_time
    FROM jdy_form_data
    WHERE entry_id IN ('663b3b4ad1a1f61d38420867', '67b585f3e7521f1d18cd0cf2')
    UNION ALL
    SELECT app_id, entry_id, data_id, raw_data, submit_date, jdy_create_time
    FROM jdy_pricing_form_data
    WHERE entry_id IN ('663b3b4ad1a1f61d38420867', '67b585f3e7521f1d18cd0cf2')
) src;

CREATE OR REPLACE VIEW v_finished_sales_stat_today AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'finished' AND biz_date = CURDATE()
GROUP BY product_name;

CREATE OR REPLACE VIEW v_finished_sales_stat_month AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'finished'
  AND biz_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
  AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)
GROUP BY product_name;

CREATE OR REPLACE VIEW v_finished_sales_stat_year AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'finished'
  AND biz_date >= DATE_FORMAT(CURDATE(), '%Y-01-01')
  AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-01-01'), INTERVAL 1 YEAR)
GROUP BY product_name;

CREATE OR REPLACE VIEW v_part_sales_stat_today AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'part' AND biz_date = CURDATE()
GROUP BY product_name;

CREATE OR REPLACE VIEW v_part_sales_stat_month AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'part'
  AND biz_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
  AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)
GROUP BY product_name;

CREATE OR REPLACE VIEW v_part_sales_stat_year AS
SELECT product_name, ROUND(SUM(net_weight), 6) AS net_weight, ROUND(SUM(total_price), 2) AS total_price
FROM v_sales_line
WHERE sales_type = 'part'
  AND biz_date >= DATE_FORMAT(CURDATE(), '%Y-01-01')
  AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-01-01'), INTERVAL 1 YEAR)
GROUP BY product_name;
