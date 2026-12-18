-- =============================================================================
-- 云库（宝塔 MySQL 8）：过磅查验「回车日期」按「提交日」对齐
-- 库1 收车：dismantling_platform      → 表 jdy_form_data
-- 库2 议价：dismantling_platform_yj   → 表 jdy_pricing_form_data
-- 过磅查验 entry_id = 662dc4486b4c3bc965464bae
--
-- 使用：宝塔 → 数据库 → 对应库「管理」→ SQL 窗口
--   A. 先跑「核对」（两个库各跑一遍）
--   B. 再跑「修正」（确认条数后再执行；建议先备份）
-- 默认：提交日 = 2026-12-05，且仅修正「回车日比提交日早 1 天」
-- =============================================================================

-- ############################################################################
-- ######################  一、收车库 dismantling_platform  ####################
-- ############################################################################

USE dismantling_platform;

-- ---------- A1. 核对：镜像差异汇总 ----------
SELECT
  LEFT(COALESCE(
    NULLIF(TRIM(submit_date), ''),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
    jdy_create_time
  ), 10) AS submit_day,
  LEFT(COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
  ), 10) AS return_day,
  COUNT(*) AS cnt
FROM jdy_form_data
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND NULLIF(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      )), '') IS NOT NULL
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
      ), 10) <> '2026-12-05'
GROUP BY submit_day, return_day;

-- ---------- A2. 核对：镜像明细 ----------
SELECT
  id,
  data_id,
  creator_name,
  COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code'))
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
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04'
ORDER BY id DESC
LIMIT 200;

-- ---------- A3. 核对：本端 biz_local ----------
SELECT
  jt.code,
  jt.plateNumber,
  jt.returnDate,
  jt.submitTime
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
  AND LEFT(jt.submitTime, 10) = '2026-12-05'
  AND LEFT(jt.returnDate, 10) = '2026-12-04';

-- ---------- B1. 备份（可选，建议）----------
-- CREATE TABLE jdy_form_data_bak_rd_20261214 AS
-- SELECT * FROM jdy_form_data WHERE entry_id = '662dc4486b4c3bc965464bae';
-- CREATE TABLE biz_local_store_bak_rd_20261214 AS
-- SELECT * FROM biz_local_store WHERE biz_key = 'weighing-inspection';

-- ---------- B2. 修正：收车镜像（回车日 12-04 → 12-05）----------
UPDATE jdy_form_data
SET raw_data = JSON_SET(
      COALESCE(raw_data, '{}'),
      '$.return_date', '2026-12-05',
      '$.returnDate', '2026-12-05',
      '$.回车日期', '2026-12-05'
    ),
    jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'),
    updated_at = NOW()
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04';

-- ---------- B3. 修正：收车 biz_local ----------
SET SESSION group_concat_max_len = 1073741824;

UPDATE biz_local_store s
SET rows_json = (
  SELECT CAST(CONCAT('[', IFNULL(GROUP_CONCAT(row_json ORDER BY ord SEPARATOR ','), ''), ']') AS JSON)
  FROM (
    SELECT
      jt.ord,
      CASE
        WHEN LEFT(jt.submitTime, 10) = '2026-12-05'
         AND LEFT(jt.returnDate, 10) = '2026-12-04'
        THEN JSON_SET(jt.row_obj, '$.returnDate', '2026-12-05')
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
  ) t
),
updated_at = NOW()
WHERE s.biz_key = 'weighing-inspection'
  AND s.rows_json IS NOT NULL
  AND JSON_TYPE(s.rows_json) = 'ARRAY';

-- ---------- B4. 修正：入场主档（有则改）----------
UPDATE biz_entry_master m
INNER JOIN (
  SELECT
    COALESCE(
      JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')),
      JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code'))
    ) AS entry_code
  FROM jdy_form_data
  WHERE entry_id = '662dc4486b4c3bc965464bae'
    AND LEFT(COALESCE(
          NULLIF(TRIM(submit_date), ''),
          JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
          JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
          jdy_create_time, ''
        ), 10) = '2026-12-05'
) x ON x.entry_code = m.entry_code
SET m.return_date = '2026-12-05',
    m.updated_from_biz = 'fix-return-20261205',
    m.updated_at = NOW()
WHERE LEFT(IFNULL(m.return_date, ''), 10) = '2026-12-04'
   OR m.return_date IS NULL
   OR m.return_date = '';

-- ---------- C. 收车复核（期望 cnt=0 / 无行）----------
SELECT COUNT(*) AS still_mismatch_mirror
FROM jdy_form_data
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04';


-- ############################################################################
-- ####################  二、议价库 dismantling_platform_yj  ###################
-- ############################################################################

USE dismantling_platform_yj;

-- ---------- A1. 核对：议价镜像差异汇总 ----------
SELECT
  LEFT(COALESCE(
    NULLIF(TRIM(submit_date), ''),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
    jdy_create_time
  ), 10) AS submit_day,
  LEFT(COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
  ), 10) AS return_day,
  COUNT(*) AS cnt
FROM jdy_pricing_form_data
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND NULLIF(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      )), '') IS NOT NULL
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期'))
      ), 10) <> '2026-12-05'
GROUP BY submit_day, return_day;

-- ---------- A2. 核对：议价镜像明细 ----------
SELECT
  id,
  data_id,
  creator_name,
  COALESCE(
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')),
    JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code'))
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
FROM jdy_pricing_form_data
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04'
ORDER BY id DESC
LIMIT 200;

-- ---------- A3. 核对：议价 biz_local ----------
SELECT
  jt.code,
  jt.plateNumber,
  jt.returnDate,
  jt.submitTime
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
  AND LEFT(jt.submitTime, 10) = '2026-12-05'
  AND LEFT(jt.returnDate, 10) = '2026-12-04';

-- ---------- B1. 备份（可选）----------
-- CREATE TABLE jdy_pricing_form_data_bak_rd_20261214 AS
-- SELECT * FROM jdy_pricing_form_data WHERE entry_id = '662dc4486b4c3bc965464bae';
-- CREATE TABLE biz_local_store_bak_rd_20261214 AS
-- SELECT * FROM biz_local_store WHERE biz_key = 'weighing-inspection';

-- ---------- B2. 修正：议价镜像 ----------
UPDATE jdy_pricing_form_data
SET raw_data = JSON_SET(
      COALESCE(raw_data, '{}'),
      '$.return_date', '2026-12-05',
      '$.returnDate', '2026-12-05',
      '$.回车日期', '2026-12-05'
    ),
    jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'),
    updated_at = NOW()
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04';

-- ---------- B3. 修正：议价 biz_local ----------
SET SESSION group_concat_max_len = 1073741824;

UPDATE biz_local_store s
SET rows_json = (
  SELECT CAST(CONCAT('[', IFNULL(GROUP_CONCAT(row_json ORDER BY ord SEPARATOR ','), ''), ']') AS JSON)
  FROM (
    SELECT
      jt.ord,
      CASE
        WHEN LEFT(jt.submitTime, 10) = '2026-12-05'
         AND LEFT(jt.returnDate, 10) = '2026-12-04'
        THEN JSON_SET(jt.row_obj, '$.returnDate', '2026-12-05')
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
  ) t
),
updated_at = NOW()
WHERE s.biz_key = 'weighing-inspection'
  AND s.rows_json IS NOT NULL
  AND JSON_TYPE(s.rows_json) = 'ARRAY';

-- ---------- B4. 修正：议价入场主档 ----------
UPDATE biz_entry_master m
INNER JOIN (
  SELECT
    COALESCE(
      JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.number')),
      JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.code'))
    ) AS entry_code
  FROM jdy_pricing_form_data
  WHERE entry_id = '662dc4486b4c3bc965464bae'
    AND LEFT(COALESCE(
          NULLIF(TRIM(submit_date), ''),
          JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
          JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
          jdy_create_time, ''
        ), 10) = '2026-12-05'
) x ON x.entry_code = m.entry_code
SET m.return_date = '2026-12-05',
    m.updated_from_biz = 'fix-return-20261205',
    m.updated_at = NOW()
WHERE LEFT(IFNULL(m.return_date, ''), 10) = '2026-12-04'
   OR m.return_date IS NULL
   OR m.return_date = '';

-- ---------- C. 议价复核 ----------
SELECT COUNT(*) AS still_mismatch_mirror
FROM jdy_pricing_form_data
WHERE entry_id = '662dc4486b4c3bc965464bae'
  AND LEFT(COALESCE(
        NULLIF(TRIM(submit_date), ''),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.submitTime')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.createTime')),
        jdy_create_time, ''
      ), 10) = '2026-12-05'
  AND LEFT(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.return_date')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.returnDate')),
        JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.回车日期')), ''
      ), 10) = '2026-12-04';
