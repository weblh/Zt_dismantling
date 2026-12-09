-- 清空业务数据，保留账号/菜单/角色/字典/钉钉/金蝶/流程节点配置
-- 用法（先备份！）:
--   mysqldump -uroot -p dismantling_platform > backup_receipt.sql
--   mysql -uroot -p dismantling_platform < wipe-business-data-keep-sys.sql
-- 议价库同理对 dismantling_platform_yj 执行。
-- 清空后：打开各业务页点「同步」或「重新同步所有」从简道云重拉。

SET FOREIGN_KEY_CHECKS = 0;

-- 仅 TRUNCATE 当前库已存在的表（收车库 / 议价库表集合不完全一致）
DROP PROCEDURE IF EXISTS wipe_biz_if_exists;
DELIMITER $$
CREATE PROCEDURE wipe_biz_if_exists()
BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE tname VARCHAR(128);
  DECLARE cur CURSOR FOR
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = DATABASE()
      AND table_name IN (
        'biz_local_store',
        'biz_form_data',
        'biz_data_log',
        'biz_record_comment',
        'biz_process_task',
        'biz_process_timeline',
        'biz_process_runtime',
        'biz_oa_instance',
        'fund_usage_application_item',
        'fund_usage_application',
        'expense_reimbursement_item',
        'expense_reimbursement',
        'jdy_form_data',
        'jdy_pricing_form_data',
        'jdy_sync_log',
        'jdy_dashboard_snapshot',
        'jdy_form',
        'jdy_pricing_form',
        'bank_statement',
        'retail_transfer_voucher',
        'salary_detail',
        'open_json_inbox',
        'website_inquiry',
        'cs_message',
        'cs_session_read',
        'cs_session',
        'cs_visitor'
      );
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;

  OPEN cur;
  read_loop: LOOP
    FETCH cur INTO tname;
    IF done = 1 THEN
      LEAVE read_loop;
    END IF;
    SET @sql = CONCAT('TRUNCATE TABLE `', tname, '`');
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END LOOP;
  CLOSE cur;
END$$
DELIMITER ;

CALL wipe_biz_if_exists();
DROP PROCEDURE IF EXISTS wipe_biz_if_exists;

SET FOREIGN_KEY_CHECKS = 1;

SELECT 'wipe done' AS status, DATABASE() AS db_name,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'biz_local_store') AS has_biz_local,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'sys_user') AS has_sys_user;
