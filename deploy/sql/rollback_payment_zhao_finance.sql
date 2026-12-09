-- 将「业务结账付款申请」回退到赵彩虹财务审核前（短链：金额 3248 / 编号 6Z4035 / 晋LWV008）
-- 库：dismantling_platform_yj
-- 赵彩虹：sys_user.id=39, username=ding_1767935174900639
--
-- 使用：先只跑「一、定位」确认 @data_id，再跑「二、回退」。

-- ========== 一、定位 ==========
SELECT id, data_id, creator_name, jdy_create_time,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.processStatus')) AS processStatus,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.currentNode')) AS currentNode,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.currentHandler')) AS currentHandler,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.branch')) AS branch,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.totalAmount')) AS totalAmount
FROM jdy_pricing_form_data
WHERE entry_id = '66f8e827c75fa95816c2bef3'
  AND (raw_data LIKE '%6Z4035%' OR raw_data LIKE '%晋LWV008%' OR raw_data LIKE '%乔秋玲%')
ORDER BY id DESC;

-- 若上表无结果，再查收车镜像表：
SELECT id, data_id, creator_name, jdy_create_time,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.processStatus')) AS processStatus,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.currentNode')) AS currentNode
FROM jdy_form_data
WHERE entry_id = '66f8e827c75fa95816c2bef3'
  AND (raw_data LIKE '%6Z4035%' OR raw_data LIKE '%晋LWV008%')
ORDER BY id DESC;

SELECT id, record_key, node_key, node_name, assignee_user_id, assignee_name, status, action, created_at, acted_at
FROM biz_process_task
WHERE biz_key = 'payment-application'
  AND created_at >= '2026-12-03'
ORDER BY id DESC;

SELECT id, record_key, node_key, node_name, action, operator_name, remark, created_at
FROM biz_process_timeline
WHERE biz_key = 'payment-application'
  AND created_at >= '2026-12-03'
ORDER BY id DESC;

-- ========== 二、回退（把下面 data_id 换成上一步查到的值）==========
SET @data_id = 'local-pay-1796288066286';
SET @zhao_user_id = 39;
SET @zhao_name = '赵彩虹';

START TRANSACTION;

-- 1) 单据状态回到「财务审核 / 进行中」
UPDATE jdy_pricing_form_data
SET raw_data = JSON_SET(
        COALESCE(raw_data, '{}'),
        '$.processStatus', 'processing',
        '$.flowState', 'processing',
        '$.流程状态', 'processing',
        '$.currentNode', '财务审核',
        '$.当前节点', '财务审核',
        '$.currentHandler', @zhao_name,
        '$.当前负责人', @zhao_name,
        '$.branch', 'short',
        '$.processBranch', 'short'
    ),
    jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s')
WHERE entry_id = '66f8e827c75fa95816c2bef3'
  AND data_id = @data_id;

-- 若实际写在 jdy_form_data，取消下面注释再执行：
-- UPDATE jdy_form_data
-- SET raw_data = JSON_SET(
--         COALESCE(raw_data, '{}'),
--         '$.processStatus', 'processing',
--         '$.flowState', 'processing',
--         '$.流程状态', 'processing',
--         '$.currentNode', '财务审核',
--         '$.当前节点', '财务审核',
--         '$.currentHandler', @zhao_name,
--         '$.当前负责人', @zhao_name,
--         '$.branch', 'short',
--         '$.processBranch', 'short'
--     ),
--     jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s')
-- WHERE entry_id = '66f8e827c75fa95816c2bef3'
--   AND data_id = @data_id;

-- 2) runtime（有则改）
INSERT INTO biz_process_runtime (biz_key, record_key, process_status, current_node, current_handler)
VALUES ('payment-application', @data_id, 'processing', '财务审核', @zhao_name)
ON DUPLICATE KEY UPDATE
    process_status = 'processing',
    current_node = '财务审核',
    current_handler = @zhao_name,
    updated_at = NOW();

-- 3) 删掉财务审核之后的流程动态（同意 / 抄送 / 流程结束）
DELETE FROM biz_process_timeline
WHERE biz_key = 'payment-application'
  AND record_key = @data_id
  AND (
        node_key IN ('finance_audit_short', 'finance_audit', 'cc_short', 'cc', 'end_short', 'end')
        OR action IN ('同意', '抄送', '流程结束', '驳回')
      )
  AND NOT (node_key = 'start' OR action = '提交申请');

-- 4) 财务待办改回 pending（短链节点 finance_audit_short）
UPDATE biz_process_task
SET status = 'pending',
    action = NULL,
    remark = NULL,
    acted_at = NULL
WHERE biz_key = 'payment-application'
  AND record_key = @data_id
  AND node_key IN ('finance_audit_short', 'finance_audit')
  AND assignee_user_id = @zhao_user_id;

-- 若上面 UPDATE 影响 0 行，补插一条待办：
INSERT INTO biz_process_task (
    biz_key, record_key, node_key, node_name, branch,
    assignee_user_id, assignee_name, status
)
SELECT 'payment-application', @data_id, 'finance_audit_short', '财务审核', 'short',
       @zhao_user_id, @zhao_name, 'pending'
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM biz_process_task
    WHERE biz_key = 'payment-application'
      AND record_key = @data_id
      AND node_key IN ('finance_audit_short', 'finance_audit')
      AND assignee_user_id = @zhao_user_id
      AND status = 'pending'
);

-- 5) 取消抄送等后续残留任务
UPDATE biz_process_task
SET status = 'cancelled', acted_at = NOW()
WHERE biz_key = 'payment-application'
  AND record_key = @data_id
  AND node_key NOT IN ('finance_audit_short', 'finance_audit')
  AND status = 'pending';

-- 6) 可选：清空已填回执/图片，方便重新上传
-- UPDATE jdy_pricing_form_data
-- SET raw_data = JSON_SET(
--         raw_data,
--         '$.paymentReceipt', JSON_ARRAY(),
--         '$.付款回执单', JSON_ARRAY(),
--         '$.images', JSON_ARRAY(),
--         '$.图片', JSON_ARRAY(),
--         '$.image', ''
--     )
-- WHERE entry_id = '66f8e827c75fa95816c2bef3' AND data_id = @data_id;

COMMIT;

-- ========== 三、校验 ==========
SELECT data_id,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.processStatus')) AS processStatus,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.currentNode')) AS currentNode,
       JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$.currentHandler')) AS currentHandler
FROM jdy_pricing_form_data
WHERE data_id = @data_id;

SELECT id, node_key, node_name, assignee_name, status, action
FROM biz_process_task
WHERE biz_key = 'payment-application' AND record_key = @data_id
ORDER BY id;

SELECT id, node_key, node_name, action, operator_name, created_at
FROM biz_process_timeline
WHERE biz_key = 'payment-application' AND record_key = @data_id
ORDER BY id;
