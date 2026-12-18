-- =============================================================================
-- 过磅查验：核对「回车日期 ≠ 提交日」，并按提交日批量修正回车日期
-- -----------------------------------------------------------------------------
-- 库：收车 dismantling_platform；议价 dismantling_platform_yj（各执行一遍）
-- 过磅查验 entry_id = 662dc4486b4c3bc965464bae
--
-- 用法：
--   1) 改下面两个变量
--   2) 只跑「一、核对」确认样例
--   3) 取消「二、备份」注释并执行
--   4) 跑「三、修正」整段（含 START/COMMIT）
--   5) 再跑「一、核对」复核；biz_local 若 JSON_ARRAYAGG 失败，改用同目录 Node 脚本
--
-- 默认只改「回车日 = 提交日 - 1 天」；若要对齐所有不一致，设 @only_off_by_one = 0
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

SET @scope_submit_day = '2026-12-05';  -- 置 '' 表示不限提交日
SET @only_off_by_one = 1;              -- 1=仅差 1 天；0=凡不一致都改
SET @wi_entry = '662dc4486b4c3bc965464bae';

-- ========== 一、核对 ==========

-- 1.1 镜像：差异汇总
SELECT
  submit_day,
  return_day,
  DATEDIFF(submit_day, return_day) AS days_submit_minus_return,
  COUNT(*) AS cnt
FROM (
  SELECT
    CASE
      WHEN v.return_raw IS NULL OR v.return_raw = '' THEN NULL
      WHEN v.return_raw REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN LEFT(v.return_raw, 10)
      WHEN v.return_raw LIKE '%Z' THEN DATE_FORMAT(
             DATE_ADD(STR_TO_DATE(REPLACE(LEFT(v.return_raw, 19), 'T', ' '), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),
             '%Y-%m-%d')
      ELSE LEFT(v.return_raw, 10)
    END AS return_day,
    CASE
      WHEN v.submit_raw IS NULL OR v.submit_raw = '' THEN NULL
      WHEN v.submit_raw LIKE '%Z' THEN DATE_FORMAT(
             DATE_ADD(STR_TO_DATE(REPLACE(LEFT(v.submit_raw, 19), 'T', ' '), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),
             '%Y-%m-%d')
      ELSE LEFT(v.submit_raw, 10)
    END AS submit_day
  FROM (
    SELECT
      NULLIF(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')),
        ''
      )), '') AS return_raw,
      NULLIF(TRIM(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time,
        ''
      )), '') AS submit_raw
    FROM jdy_form_data
    WHERE entry_id = @wi_entry
  ) v
) t
WHERE return_day IS NOT NULL
  AND submit_day IS NOT NULL
  AND return_day <> submit_day
  AND (@scope_submit_day = '' OR submit_day = @scope_submit_day)
  AND (@only_off_by_one = 0 OR DATEDIFF(submit_day, return_day) = 1)
GROUP BY submit_day, return_day, DATEDIFF(submit_day, return_day)
ORDER BY submit_day DESC, cnt DESC;

-- 1.2 镜像：差异明细（最多 100）
SELECT
  id,
  data_id,
  creator_name AS submitter,
  COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.entryCode'))
  ) AS code,
  COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.car_number')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.plateNumber'))
  ) AS plate,
  COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
  ) AS return_raw,
  COALESCE(
    NULLIF(TRIM(submit_date), ''),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
    jdy_create_time
  ) AS submit_raw
FROM jdy_form_data
WHERE entry_id = @wi_entry
  AND (
    @scope_submit_day = ''
    OR submit_date = @scope_submit_day
    OR LEFT(COALESCE(
         JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
         JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
         jdy_create_time, ''
       ), 10) = @scope_submit_day
  )
  AND NULLIF(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      )), '') IS NOT NULL
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
      ), 10)
      <> LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time
      ), 10)
ORDER BY id DESC
LIMIT 100;

-- 1.3 本端 biz_local 差异
SELECT
  jt.code,
  jt.plateNumber,
  jt.returnDate,
  jt.submitTime,
  LEFT(jt.submitTime, 10) AS submit_day,
  DATEDIFF(LEFT(jt.submitTime, 10), LEFT(jt.returnDate, 10)) AS days_diff
FROM biz_local_store s
JOIN JSON_TABLE(
  s.rows_json,
  '$[*]' COLUMNS (
    code VARCHAR(64) PATH '$.code',
    plateNumber VARCHAR(64) PATH '$.plateNumber',
    returnDate VARCHAR(64) PATH '$.returnDate',
    submitTime VARCHAR(64) PATH '$.submitTime'
  )
) jt
WHERE s.biz_key = 'weighing-inspection'
  AND jt.returnDate IS NOT NULL AND jt.returnDate <> ''
  AND jt.submitTime IS NOT NULL AND jt.submitTime <> ''
  AND LEFT(jt.returnDate, 10) <> LEFT(jt.submitTime, 10)
  AND (@scope_submit_day = '' OR LEFT(jt.submitTime, 10) = @scope_submit_day)
  AND (@only_off_by_one = 0 OR DATEDIFF(LEFT(jt.submitTime, 10), LEFT(jt.returnDate, 10)) = 1)
ORDER BY jt.submitTime DESC
LIMIT 200;

-- ========== 二、备份（建议）==========
-- CREATE TABLE jdy_form_data_bak_return_20261214 AS
-- SELECT * FROM jdy_form_data WHERE entry_id = '662dc4486b4c3bc965464bae';
-- CREATE TABLE biz_local_store_bak_return_20261214 AS
-- SELECT * FROM biz_local_store WHERE biz_key = 'weighing-inspection';
-- CREATE TABLE biz_entry_master_bak_return_20261214 AS
-- SELECT * FROM biz_entry_master;

-- ========== 三、修正 ==========
START TRANSACTION;

-- 待改 id + 目标回车日
DROP TEMPORARY TABLE IF EXISTS tmp_wi_return_fix;
CREATE TEMPORARY TABLE tmp_wi_return_fix AS
SELECT
  id,
  submit_day AS new_return_day
FROM (
  SELECT
    f.id,
    CASE
      WHEN v.return_raw IS NULL OR v.return_raw = '' THEN NULL
      WHEN v.return_raw REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN LEFT(v.return_raw, 10)
      WHEN v.return_raw LIKE '%Z' THEN DATE_FORMAT(
             DATE_ADD(STR_TO_DATE(REPLACE(LEFT(v.return_raw, 19), 'T', ' '), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),
             '%Y-%m-%d')
      ELSE LEFT(v.return_raw, 10)
    END AS return_day,
    CASE
      WHEN v.submit_raw IS NULL OR v.submit_raw = '' THEN NULL
      WHEN v.submit_raw LIKE '%Z' THEN DATE_FORMAT(
             DATE_ADD(STR_TO_DATE(REPLACE(LEFT(v.submit_raw, 19), 'T', ' '), '%Y-%m-%d %H:%i:%s'), INTERVAL 8 HOUR),
             '%Y-%m-%d')
      ELSE LEFT(v.submit_raw, 10)
    END AS submit_day
  FROM jdy_form_data f
  JOIN (
    SELECT
      id,
      NULLIF(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      )), '') AS return_raw,
      NULLIF(TRIM(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      )), '') AS submit_raw
    FROM jdy_form_data
    WHERE entry_id = @wi_entry
  ) v ON v.id = f.id
  WHERE f.entry_id = @wi_entry
) x
WHERE return_day IS NOT NULL
  AND submit_day IS NOT NULL
  AND return_day <> submit_day
  AND (@scope_submit_day = '' OR submit_day = @scope_submit_day)
  AND (@only_off_by_one = 0 OR DATEDIFF(submit_day, return_day) = 1);

SELECT COUNT(*) AS jdy_rows_to_fix FROM tmp_wi_return_fix;

-- 3.1 镜像 raw_data
UPDATE jdy_form_data f
INNER JOIN tmp_wi_return_fix t ON t.id = f.id
SET f.raw_data = JSON_SET(
      COALESCE(f.raw_data, '{}'),
      '$.return_date', t.new_return_day,
      '$.returnDate', t.new_return_day,
      '$.回车日期', t.new_return_day
    ),
    f.jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'),
    f.updated_at = NOW();

-- 3.2 本端 biz_local
-- 警告：rows_json 常含图片 URL，GROUP_CONCAT 易被截断。推荐用同目录：
--   node fix-weighing-return-date.mjs --submit-day=2026-12-05 --dry-run
--   node fix-weighing-return-date.mjs --submit-day=2026-12-05 --apply
-- 若坚持纯 SQL 且数据量小，可取消下面注释，并先 SET SESSION group_concat_max_len = 1073741824;
/*
SET SESSION group_concat_max_len = 1073741824;
UPDATE biz_local_store s
SET rows_json = (
  SELECT CAST(CONCAT('[', GROUP_CONCAT(row_json ORDER BY ord SEPARATOR ','), ']') AS JSON)
  FROM (
    SELECT
      jt.ord,
      CASE
        WHEN jt.returnDate IS NOT NULL AND jt.returnDate <> ''
         AND jt.submitTime IS NOT NULL AND jt.submitTime <> ''
         AND LEFT(jt.returnDate, 10) <> LEFT(jt.submitTime, 10)
         AND (@scope_submit_day = '' OR LEFT(jt.submitTime, 10) = @scope_submit_day)
         AND (@only_off_by_one = 0 OR DATEDIFF(LEFT(jt.submitTime, 10), LEFT(jt.returnDate, 10)) = 1)
        THEN JSON_SET(jt.row_obj, '$.returnDate', LEFT(jt.submitTime, 10))
        ELSE jt.row_obj
      END AS row_json
    FROM JSON_TABLE(
      s.rows_json,
      '$[*]' COLUMNS (
        ord FOR ORDINALITY,
        returnDate VARCHAR(64) PATH '$.returnDate',
        submitTime VARCHAR(64) PATH '$.submitTime',
        row_obj JSON PATH '$'
      )
    ) jt
  ) rebuilt
),
updated_at = NOW()
WHERE s.biz_key = 'weighing-inspection'
  AND s.rows_json IS NOT NULL
  AND JSON_LENGTH(s.rows_json) > 0;
*/

-- 3.3 入场主档
UPDATE biz_entry_master m
INNER JOIN (
  SELECT
    jt.code AS entry_code,
    LEFT(jt.submitTime, 10) AS new_return
  FROM biz_local_store s
  JOIN JSON_TABLE(
    s.rows_json,
    '$[*]' COLUMNS (
      code VARCHAR(64) PATH '$.code',
      submitTime VARCHAR(64) PATH '$.submitTime'
    )
  ) jt
  WHERE s.biz_key = 'weighing-inspection'
    AND jt.code IS NOT NULL AND jt.code <> ''
    AND jt.submitTime IS NOT NULL AND jt.submitTime <> ''
    AND (@scope_submit_day = '' OR LEFT(jt.submitTime, 10) = @scope_submit_day)
) x ON x.entry_code = m.entry_code
SET m.return_date = x.new_return,
    m.updated_from_biz = 'fix-return-to-submit-day',
    m.updated_at = NOW()
WHERE m.return_date IS NULL
   OR m.return_date = ''
   OR LEFT(m.return_date, 10) <> x.new_return;

COMMIT;

-- ========== 四、复核 ==========
-- 再执行 1.1 / 1.3，期望范围内 cnt=0
-- 议价库：USE dismantling_platform_yj; 后重复本脚本（或把 jdy_form_data 换成 jdy_pricing_form_data）
-- 页面仍旧：刷新过磅查验；必要时清浏览器该站 localStorage 后重开
