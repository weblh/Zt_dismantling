-- 完整建表（收车库，无数据）
-- 执行：mysql -uroot -p < deploy/sql/full-schema-dismantling_platform.sql
CREATE DATABASE IF NOT EXISTS dismantling_platform DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dismantling_platform;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bank_statement` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `bank_source` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `trade_time` timestamp NULL DEFAULT NULL,
  `direction` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` decimal(18,2) NOT NULL,
  `balance` decimal(18,2) DEFAULT NULL,
  `counterparty_account` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `counterparty_name` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `purpose` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `summary` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `remark` text COLLATE utf8mb4_unicode_ci,
  `receipt_info` text COLLATE utf8mb4_unicode_ci,
  `voucher_no` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `counterparty_bank_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `counterparty_bank_name` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `serial_no` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `currency` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fingerprint` varchar(256) COLLATE utf8mb4_unicode_ci NOT NULL,
  `voucher_type` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `employee_name` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payee_override` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `target_bank_name` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `suggested_voucher_type` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `suggested_employee_name` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_voucher_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_voucher_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_push_error` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `kingdee_exist_status` int(11) DEFAULT '0',
  `kingdee_exist_voucher_word` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_exist_voucher_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_exist_checked_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bank_statement_fp` (`fingerprint`),
  KEY `idx_bank_statement_source_time` (`bank_source`,`trade_time`),
  KEY `idx_bank_statement_type` (`voucher_type`),
  KEY `idx_bank_statement_push` (`kingdee_voucher_id`)
) ENGINE=InnoDB AUTO_INCREMENT=185 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bank_statement_learn_rule` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `bank_source` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `counterparty_name` varchar(256) COLLATE utf8mb4_unicode_ci NOT NULL,
  `purpose_keyword` varchar(256) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `voucher_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `employee_name` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `target_bank_name` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `hit_count` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bank_learn` (`bank_source`,`counterparty_name`,`purpose_keyword`)
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_app` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_data_log` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `action` varchar(64) DEFAULT NULL,
  `operator_name` varchar(128) DEFAULT NULL,
  `summary` varchar(1024) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_biz_data_log` (`biz_key`,`record_key`)
) ENGINE=InnoDB AUTO_INCREMENT=32 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_form` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app_id` bigint(20) NOT NULL,
  `code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `schema_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `draft_schema_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `version` int(11) DEFAULT '1',
  `status` int(11) DEFAULT '1',
  `source_entry_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `flow_enabled` tinyint(4) DEFAULT '0',
  `flow_definition_key` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menu_group` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sort_order` int(11) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_form_app_code` (`app_id`,`code`)
) ENGINE=InnoDB AUTO_INCREMENT=38 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_form_data` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `form_id` bigint(20) NOT NULL,
  `data_uuid` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `data_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `flow_state` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'none',
  `process_instance_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `creator_user_id` bigint(20) DEFAULT NULL,
  `creator_ding_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `creator_name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `dept_ids` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `source_jdy_data_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_form_data_uuid` (`form_id`,`data_uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_local_store` (
  `biz_key` varchar(128) NOT NULL,
  `rows_json` longtext,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`biz_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_oa_instance` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(64) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `process_instance_id` varchar(128) NOT NULL,
  `process_code` varchar(128) DEFAULT NULL,
  `phase` varchar(64) DEFAULT NULL,
  `form_title` varchar(256) DEFAULT NULL,
  `approval_result` varchar(64) DEFAULT NULL,
  `approval_url` varchar(1024) DEFAULT NULL,
  `approval_snapshot` longtext,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_oa_instance` (`process_instance_id`),
  KEY `idx_biz_oa_record` (`biz_key`,`record_key`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_process_assignee` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `node_key` varchar(64) NOT NULL,
  `branch` varchar(32) DEFAULT 'main',
  `resolve_type` varchar(32) NOT NULL,
  `resolve_value` varchar(128) DEFAULT NULL,
  `sort_order` int(11) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_process_assignee` (`biz_key`,`node_key`,`branch`,`resolve_type`,`resolve_value`),
  KEY `idx_biz_process_assignee_biz` (`biz_key`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_process_node` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `node_key` varchar(64) NOT NULL,
  `node_name` varchar(128) NOT NULL,
  `node_type` varchar(32) DEFAULT 'approve',
  `sort_order` int(11) DEFAULT '0',
  `branch` varchar(32) DEFAULT 'main',
  `description` varchar(512) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_process_node` (`biz_key`,`node_key`,`branch`),
  KEY `idx_biz_process_node_biz` (`biz_key`)
) ENGINE=InnoDB AUTO_INCREMENT=31 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_process_task` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `node_key` varchar(64) NOT NULL,
  `node_name` varchar(128) DEFAULT NULL,
  `branch` varchar(32) DEFAULT 'main',
  `assignee_user_id` bigint(20) DEFAULT NULL,
  `assignee_name` varchar(128) DEFAULT NULL,
  `status` varchar(32) DEFAULT 'pending',
  `action` varchar(64) DEFAULT NULL,
  `remark` varchar(512) DEFAULT NULL,
  `acted_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_biz_process_task_assignee` (`assignee_user_id`,`status`),
  KEY `idx_biz_process_task_record` (`biz_key`,`record_key`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_process_timeline` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `node_key` varchar(64) DEFAULT NULL,
  `node_name` varchar(128) DEFAULT NULL,
  `action` varchar(64) DEFAULT NULL,
  `operator_name` varchar(128) DEFAULT NULL,
  `remark` varchar(512) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_biz_process_timeline` (`biz_key`,`record_key`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `biz_record_comment` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `biz_key` varchar(128) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `content` text NOT NULL,
  `author_name` varchar(128) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_biz_record_comment` (`biz_key`,`record_key`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cs_agent` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `nickname` varchar(64) DEFAULT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'OFFLINE',
  `max_sessions` int(11) NOT NULL DEFAULT '20',
  `enabled` tinyint(4) NOT NULL DEFAULT '1',
  `last_heartbeat_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cs_agent_user` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cs_message` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `message_id` varchar(64) NOT NULL,
  `client_message_id` varchar(64) NOT NULL,
  `session_id` bigint(20) NOT NULL,
  `sender_type` varchar(16) NOT NULL,
  `sender_id` bigint(20) DEFAULT NULL,
  `message_type` varchar(16) NOT NULL DEFAULT 'TEXT',
  `content` text NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cs_message_id` (`message_id`),
  UNIQUE KEY `uk_cs_message_client` (`session_id`,`client_message_id`),
  KEY `idx_cs_message_session_id` (`session_id`,`id`)
) ENGINE=InnoDB AUTO_INCREMENT=136 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cs_session` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `session_no` varchar(64) NOT NULL,
  `visitor_id` bigint(20) NOT NULL,
  `agent_id` bigint(20) DEFAULT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'WAITING',
  `source` varchar(32) DEFAULT NULL,
  `device_type` varchar(32) DEFAULT NULL,
  `last_message_id` bigint(20) DEFAULT NULL,
  `last_message_preview` varchar(200) DEFAULT NULL,
  `last_message_at` timestamp NULL DEFAULT NULL,
  `closed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cs_session_no` (`session_no`),
  KEY `idx_cs_session_visitor` (`visitor_id`),
  KEY `idx_cs_session_agent_status` (`agent_id`,`status`),
  KEY `idx_cs_session_status_msg` (`status`,`last_message_at`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cs_session_read` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `session_id` bigint(20) NOT NULL,
  `reader_type` varchar(16) NOT NULL,
  `reader_id` bigint(20) NOT NULL,
  `last_read_message_id` bigint(20) NOT NULL DEFAULT '0',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cs_session_read` (`session_id`,`reader_type`,`reader_id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cs_visitor` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `visitor_no` varchar(64) NOT NULL,
  `nickname` varchar(64) DEFAULT NULL,
  `source` varchar(32) DEFAULT NULL,
  `device_type` varchar(32) DEFAULT NULL,
  `client_ip` varchar(64) DEFAULT NULL,
  `last_active_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cs_visitor_no` (`visitor_no`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dingtalk_approval_form` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `process_instance_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `process_code` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `business_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `title` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `staff_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approval_result` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `form_components` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `raw_detail` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `event_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `event_type` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `biz_category_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approval_url` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submit_time` timestamp NULL DEFAULT NULL,
  `finish_time` timestamp NULL DEFAULT NULL,
  `raw_event` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`id`),
  UNIQUE KEY `process_instance_id` (`process_instance_id`)
) ENGINE=InnoDB AUTO_INCREMENT=219 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dingtalk_config` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `client_id` varchar(128) DEFAULT NULL,
  `client_secret` varchar(256) DEFAULT NULL,
  `auto_start` tinyint(4) DEFAULT '0',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dingtalk_event` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `event_id` varchar(128) DEFAULT NULL,
  `event_type` varchar(128) DEFAULT NULL,
  `event_born_time` bigint(20) DEFAULT NULL,
  `event_data` longtext,
  `status` varchar(32) DEFAULT 'SUCCESS',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=858 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dingtalk_form_config` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `form_id` varchar(128) NOT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `description` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `form_id` (`form_id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dingtalk_oa_field_mapping` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `form_id` varchar(128) NOT NULL,
  `oa_field_name` varchar(128) NOT NULL,
  `biz_field_key` varchar(128) DEFAULT NULL,
  `biz_field_label` varchar(128) DEFAULT NULL,
  `biz_source` varchar(64) DEFAULT NULL,
  `transform_hint` varchar(256) DEFAULT NULL,
  `sort_order` int(11) DEFAULT '0',
  `remark` varchar(512) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dingtalk_oa_field` (`form_id`,`oa_field_name`),
  KEY `idx_dingtalk_oa_field_form` (`form_id`)
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `expense_reimbursement` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `approval_form_id` bigint(20) DEFAULT NULL,
  `process_instance_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `business_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `title` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submitter_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submitter_name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `total_amount` decimal(18,2) DEFAULT NULL,
  `bank_account` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_name` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approval_result` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `process_code` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `company_name` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `biz_category_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approval_url` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submit_time` timestamp NULL DEFAULT NULL,
  `finish_time` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `process_instance_id` (`process_instance_id`)
) ENGINE=InnoDB AUTO_INCREMENT=57 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `expense_reimbursement_item` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `reimbursement_id` bigint(20) NOT NULL,
  `row_index` int(11) DEFAULT NULL,
  `expense_type` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expense_date` date DEFAULT NULL,
  `amount` decimal(18,2) DEFAULT NULL,
  `description` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `invoice_info` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `raw_row_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `attachment_info` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attachment_files` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `kingdee_voucher_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_voucher_no` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_push_error` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_reimbursement_id` (`reimbursement_id`)
) ENGINE=InnoDB AUTO_INCREMENT=1571 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fund_usage_application` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `approval_form_id` bigint(20) DEFAULT NULL,
  `process_instance_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `process_code` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `business_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `title` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submitter_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submitter_name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `originator_dept` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payment_type` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payment_reason` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `total_amount` decimal(18,2) DEFAULT NULL,
  `total_amount_upper` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attachment_info` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `biz_category_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approval_url` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submit_time` timestamp NULL DEFAULT NULL,
  `finish_time` timestamp NULL DEFAULT NULL,
  `approval_result` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `process_instance_id` (`process_instance_id`)
) ENGINE=InnoDB AUTO_INCREMENT=156 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fund_usage_application_item` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `application_id` bigint(20) NOT NULL,
  `row_index` int(11) DEFAULT NULL,
  `payment_type` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payment_reason` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payment_method` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `amount` decimal(18,2) DEFAULT NULL,
  `payee_name` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payee_account` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_name` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `raw_row_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `kingdee_voucher_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_voucher_no` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_push_error` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_application_id` (`application_id`)
) ENGINE=InnoDB AUTO_INCREMENT=252 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_dashboard_snapshot` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `snapshot_key` varchar(128) NOT NULL,
  `year` int(11) DEFAULT NULL,
  `payload` longtext,
  `source_form_count` bigint(20) DEFAULT NULL,
  `source_data_count` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jdy_dashboard_snapshot` (`snapshot_key`,`year`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_form` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app_id` varchar(64) NOT NULL,
  `entry_id` varchar(64) NOT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `data_count` int(11) DEFAULT '0',
  `last_sync_at` timestamp NULL DEFAULT NULL,
  `last_sync_message` varchar(512) DEFAULT NULL,
  `widget_schema` longtext,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jdy_form_entry` (`app_id`,`entry_id`)
) ENGINE=InnoDB AUTO_INCREMENT=17 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_form_data` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app_id` varchar(64) NOT NULL,
  `entry_id` varchar(64) NOT NULL,
  `data_id` varchar(64) NOT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `creator_name` varchar(128) DEFAULT NULL,
  `creator_username` varchar(128) DEFAULT NULL,
  `jdy_create_time` varchar(64) DEFAULT NULL,
  `jdy_update_time` varchar(64) DEFAULT NULL,
  `submit_date` varchar(16) DEFAULT NULL,
  `raw_data` longtext,
  `synced_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jdy_form_data` (`app_id`,`entry_id`,`data_id`),
  KEY `idx_jdy_form_data_entry` (`entry_id`),
  KEY `idx_jdy_form_data_synced` (`synced_at`),
  KEY `idx_jdy_form_data_entry_submit` (`entry_id`,`submit_date`)
) ENGINE=InnoDB AUTO_INCREMENT=328525 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_pricing_form` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app_id` varchar(64) NOT NULL,
  `entry_id` varchar(64) NOT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `data_count` int(11) DEFAULT '0',
  `last_sync_at` timestamp NULL DEFAULT NULL,
  `last_sync_message` varchar(512) DEFAULT NULL,
  `widget_schema` longtext,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jdy_pricing_form_entry` (`app_id`,`entry_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_pricing_form_data` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app_id` varchar(64) NOT NULL,
  `entry_id` varchar(64) NOT NULL,
  `data_id` varchar(64) NOT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `creator_name` varchar(128) DEFAULT NULL,
  `creator_username` varchar(128) DEFAULT NULL,
  `jdy_create_time` varchar(64) DEFAULT NULL,
  `jdy_update_time` varchar(64) DEFAULT NULL,
  `submit_date` varchar(16) DEFAULT NULL,
  `raw_data` longtext,
  `synced_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jdy_pricing_form_data` (`app_id`,`entry_id`,`data_id`),
  KEY `idx_jdy_pricing_form_data_entry` (`entry_id`),
  KEY `idx_jdy_pricing_form_data_synced` (`synced_at`),
  KEY `idx_jdy_pricing_form_data_entry_submit` (`entry_id`,`submit_date`)
) ENGINE=InnoDB AUTO_INCREMENT=10533 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jdy_sync_log` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `sync_type` varchar(32) DEFAULT NULL,
  `entry_id` varchar(64) DEFAULT NULL,
  `form_name` varchar(256) DEFAULT NULL,
  `form_count` int(11) DEFAULT NULL,
  `success_forms` int(11) DEFAULT NULL,
  `failed_forms` int(11) DEFAULT NULL,
  `upserted_rows` int(11) DEFAULT NULL,
  `message` varchar(1024) DEFAULT NULL,
  `status` varchar(32) DEFAULT NULL,
  `started_at` timestamp NULL DEFAULT NULL,
  `finished_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_jdy_sync_log_started` (`started_at`)
) ENGINE=InnoDB AUTO_INCREMENT=24 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `kingdee_account_config` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `account_name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `kingdee_url` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `db_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `org_company_code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `use_org_code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `default_form_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `default_accounting_period` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_default` tinyint(4) DEFAULT '0',
  `status` int(11) DEFAULT '1',
  `description` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `account_name` (`account_name`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_transfer_voucher` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `trade_time` timestamp NULL DEFAULT NULL,
  `direction` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` decimal(18,2) NOT NULL,
  `balance` decimal(18,2) DEFAULT NULL,
  `counterparty_account` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `counterparty_name` varchar(256) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `purpose` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `summary` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `remark` text COLLATE utf8mb4_unicode_ci,
  `receipt_info` text COLLATE utf8mb4_unicode_ci,
  `serial_no` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fingerprint` varchar(256) COLLATE utf8mb4_unicode_ci NOT NULL,
  `retail_flag` int(11) DEFAULT '0',
  `kingdee_voucher_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_voucher_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_exist_status` int(11) DEFAULT '0',
  `kingdee_exist_voucher_word` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_exist_voucher_no` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kingdee_exist_checked_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_retail_transfer_fp` (`fingerprint`),
  KEY `idx_retail_transfer_time` (`trade_time`),
  KEY `idx_retail_transfer_flag` (`retail_flag`),
  KEY `idx_retail_transfer_exist` (`kingdee_exist_status`)
) ENGINE=InnoDB AUTO_INCREMENT=7393 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `salary_detail` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `period_year_month` varchar(16) NOT NULL,
  `period_label` varchar(32) DEFAULT NULL,
  `month_label` varchar(32) DEFAULT NULL,
  `department` varchar(128) DEFAULT NULL,
  `position` varchar(128) DEFAULT NULL,
  `employee_name` varchar(128) NOT NULL,
  `base_salary` decimal(18,2) DEFAULT NULL,
  `should_attend` decimal(18,2) DEFAULT NULL,
  `public_holiday_days` decimal(18,2) DEFAULT NULL,
  `actual_attend` decimal(18,2) DEFAULT NULL,
  `full_attendance_bonus` decimal(18,2) DEFAULT NULL,
  `overtime_performance` decimal(18,2) DEFAULT NULL,
  `dismantling_piecework` decimal(18,2) DEFAULT NULL,
  `adjustment` decimal(18,2) DEFAULT NULL,
  `seniority` decimal(18,2) DEFAULT NULL,
  `oil_meal_subsidy` decimal(18,2) DEFAULT NULL,
  `reward` decimal(18,2) DEFAULT NULL,
  `performance_salary` decimal(18,2) DEFAULT NULL,
  `gross_salary` decimal(18,2) DEFAULT NULL,
  `company_injury` decimal(18,2) DEFAULT NULL,
  `company_pension` decimal(18,2) DEFAULT NULL,
  `company_medical` decimal(18,2) DEFAULT NULL,
  `company_housing_fund` decimal(18,2) DEFAULT NULL,
  `company_unemployment` decimal(18,2) DEFAULT NULL,
  `company_insurance_subtotal` decimal(18,2) DEFAULT NULL,
  `personal_pension` decimal(18,2) DEFAULT NULL,
  `personal_medical` decimal(18,2) DEFAULT NULL,
  `personal_housing_fund` decimal(18,2) DEFAULT NULL,
  `personal_unemployment` decimal(18,2) DEFAULT NULL,
  `personal_insurance_subtotal` decimal(18,2) DEFAULT NULL,
  `insurance_total` decimal(18,2) DEFAULT NULL,
  `late_early_deduction` decimal(18,2) DEFAULT NULL,
  `assessment_deduction` decimal(18,2) DEFAULT NULL,
  `loan` decimal(18,2) DEFAULT NULL,
  `tax_social_makeup` decimal(18,2) DEFAULT NULL,
  `net_salary` decimal(18,2) DEFAULT NULL,
  `fingerprint` varchar(256) NOT NULL,
  `source_file` varchar(512) DEFAULT NULL,
  `matched_user_id` bigint(20) DEFAULT NULL,
  `dingtalk_userid` varchar(64) DEFAULT NULL,
  `notify_status` int(11) DEFAULT '0',
  `notify_at` timestamp NULL DEFAULT NULL,
  `notify_error` varchar(512) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_salary_detail_fp` (`fingerprint`),
  KEY `idx_salary_period` (`period_year_month`),
  KEY `idx_salary_name` (`employee_name`),
  KEY `idx_salary_user` (`matched_user_id`),
  KEY `idx_salary_notify` (`notify_status`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_dept` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `dingtalk_dept_id` bigint(20) NOT NULL,
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `parent_id` bigint(20) DEFAULT NULL,
  `dingtalk_parent_id` bigint(20) DEFAULT NULL,
  `sort_order` int(11) DEFAULT '0',
  `status` int(11) DEFAULT '1',
  `synced_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `leader_user_id` bigint(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_dept_ding` (`dingtalk_dept_id`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_dict_item` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `type_code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `item_value` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `item_label` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `sort_order` int(11) DEFAULT '0',
  `status` int(11) DEFAULT '1',
  `app_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `source_app` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `jdy_data_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `extra_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_dict_item` (`type_code`,`item_value`,`source_app`),
  KEY `idx_sys_dict_item_type` (`type_code`)
) ENGINE=InnoDB AUTO_INCREMENT=3197 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_dict_type` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `entry_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `source` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'jdy',
  `remark` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sort_order` int(11) DEFAULT '0',
  `status` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_dict_type_code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_menu` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `parent_id` bigint(20) DEFAULT '0',
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `path` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `icon` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menu_type` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'M',
  `sort_order` int(11) DEFAULT '0',
  `visible` int(11) DEFAULT '1',
  `status` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=98 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_role` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `code` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `remark` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_role_code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_role_menu` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `role_id` bigint(20) NOT NULL,
  `menu_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_role_menu` (`role_id`,`menu_id`)
) ENGINE=InnoDB AUTO_INCREMENT=212 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_user` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `username` varchar(64) NOT NULL,
  `password` varchar(128) NOT NULL,
  `nickname` varchar(64) DEFAULT NULL,
  `status` int(11) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `role` varchar(32) DEFAULT 'USER',
  `app_permissions` varchar(256) DEFAULT '',
  `dingtalk_userid` varchar(64) DEFAULT NULL,
  `dingtalk_unionid` varchar(64) DEFAULT NULL,
  `avatar` varchar(512) DEFAULT NULL,
  `dept_ids` varchar(512) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `wechat_openid` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=74 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_user_menu` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `menu_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_user_menu` (`user_id`,`menu_id`),
  KEY `idx_sys_user_menu_user` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=802 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sys_user_role` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `role_id` bigint(20) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_user_role` (`user_id`,`role_id`),
  KEY `idx_sys_user_role_role` (`role_id`)
) ENGINE=InnoDB AUTO_INCREMENT=37 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_finished_sales_stat_month` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_finished_sales_stat_today` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_finished_sales_stat_year` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_part_sales_stat_month` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_part_sales_stat_today` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_part_sales_stat_year` AS SELECT 
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_sales_line` AS SELECT 
 1 AS `entry_id`,
 1 AS `biz_key`,
 1 AS `sales_type`,
 1 AS `data_id`,
 1 AS `app_id`,
 1 AS `product_name`,
 1 AS `net_weight`,
 1 AS `total_price`,
 1 AS `biz_date`*/;
SET character_set_client = @saved_cs_client;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `website_inquiry` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `contact_name` varchar(64) NOT NULL,
  `phone` varchar(32) NOT NULL,
  `email` varchar(128) DEFAULT NULL,
  `company` varchar(128) DEFAULT NULL,
  `category` varchar(32) NOT NULL,
  `content` text NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'NEW',
  `client_ip` varchar(64) DEFAULT NULL,
  `remark` varchar(512) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_website_inquiry_status` (`status`),
  KEY `idx_website_inquiry_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_month`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_finished_sales_stat_month` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-%m-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-%m-01') + interval 1 month))) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_today`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_finished_sales_stat_today` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` = curdate())) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_year`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_finished_sales_stat_year` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-01-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-01-01') + interval 1 year))) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_month`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_part_sales_stat_month` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-%m-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-%m-01') + interval 1 month))) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_today`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_part_sales_stat_today` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` = curdate())) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_year`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_part_sales_stat_year` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-01-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-01-01') + interval 1 year))) group by `v_sales_line`.`product_name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `v_sales_line`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_sales_line` AS select `src`.`entry_id` AS `entry_id`,(case `src`.`entry_id` when '663b3b4ad1a1f61d38420867' then 'finished-product-ledger' when '67b585f3e7521f1d18cd0cf2' then 'part-ledger' else `src`.`entry_id` end) AS `biz_key`,(case when (`src`.`entry_id` = '663b3b4ad1a1f61d38420867') then 'finished' when (`src`.`entry_id` = '67b585f3e7521f1d18cd0cf2') then 'part' else 'other' end) AS `sales_type`,`src`.`data_id` AS `data_id`,`src`.`app_id` AS `app_id`,coalesce(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.category')),''),nullif(json_unquote(json_extract(`src`.`raw_data`,'$.category')),'null'),'鍏朵粬') AS `product_name`,coalesce((case when (json_type(json_extract(`src`.`raw_data`,'$.net_weight')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$.net_weight') as decimal(18,6)) else NULL end),(case when (json_type(json_extract(`src`.`raw_data`,'$._widget_1747795452009')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$._widget_1747795452009') as decimal(18,6)) else NULL end),(case when (json_type(json_extract(`src`.`raw_data`,'$._widget_1747795479048')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$._widget_1747795479048') as decimal(18,6)) else NULL end),0) AS `net_weight`,coalesce((case when (json_type(json_extract(`src`.`raw_data`,'$.total_price')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$.total_price') as decimal(18,2)) else NULL end),0) AS `total_price`,coalesce(cast(convert_tz(str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.ales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00') as date),cast(convert_tz(str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.sales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00') as date),str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.ales_date')),''),'null'),10),'%Y-%m-%d'),str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.sales_date')),''),'null'),10),'%Y-%m-%d'),str_to_date(`src`.`submit_date`,'%Y-%m-%d'),str_to_date(left(`src`.`jdy_create_time`,10),'%Y-%m-%d')) AS `biz_date` from (select `jdy_form_data`.`app_id` AS `app_id`,`jdy_form_data`.`entry_id` AS `entry_id`,`jdy_form_data`.`data_id` AS `data_id`,`jdy_form_data`.`raw_data` AS `raw_data`,`jdy_form_data`.`submit_date` AS `submit_date`,`jdy_form_data`.`jdy_create_time` AS `jdy_create_time` from `jdy_form_data` where (`jdy_form_data`.`entry_id` in ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2')) union all select `jdy_pricing_form_data`.`app_id` AS `app_id`,`jdy_pricing_form_data`.`entry_id` AS `entry_id`,`jdy_pricing_form_data`.`data_id` AS `data_id`,`jdy_pricing_form_data`.`raw_data` AS `raw_data`,`jdy_pricing_form_data`.`submit_date` AS `submit_date`,`jdy_pricing_form_data`.`jdy_create_time` AS `jdy_create_time` from `jdy_pricing_form_data` where (`jdy_pricing_form_data`.`entry_id` in ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2'))) `src` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

-- ========== views ==========
SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_sales_line` AS SELECT   1 AS `entry_id`,  1 AS `biz_key`,  1 AS `sales_type`,  1 AS `data_id`,  1 AS `app_id`,  1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`,  1 AS `biz_date`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_finished_sales_stat_today` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_finished_sales_stat_month` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_finished_sales_stat_year` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_part_sales_stat_today` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_part_sales_stat_month` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; SET @saved_cs_client     = @@character_set_client; /*!50503 SET character_set_client = utf8mb4 */; /*!50001 CREATE VIEW `v_part_sales_stat_year` AS SELECT   1 AS `product_name`,  1 AS `net_weight`,  1 AS `total_price`*/; SET character_set_client = @saved_cs_client; /*!50001 DROP VIEW IF EXISTS `v_sales_line`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_sales_line` AS select `src`.`entry_id` AS `entry_id`,(case `src`.`entry_id` when '663b3b4ad1a1f61d38420867' then 'finished-product-ledger' when '67b585f3e7521f1d18cd0cf2' then 'part-ledger' else `src`.`entry_id` end) AS `biz_key`,(case when (`src`.`entry_id` = '663b3b4ad1a1f61d38420867') then 'finished' when (`src`.`entry_id` = '67b585f3e7521f1d18cd0cf2') then 'part' else 'other' end) AS `sales_type`,`src`.`data_id` AS `data_id`,`src`.`app_id` AS `app_id`,coalesce(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.category')),''),nullif(json_unquote(json_extract(`src`.`raw_data`,'$.category')),'null'),'鍏朵粬') AS `product_name`,coalesce((case when (json_type(json_extract(`src`.`raw_data`,'$.net_weight')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$.net_weight') as decimal(18,6)) else NULL end),(case when (json_type(json_extract(`src`.`raw_data`,'$._widget_1747795452009')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$._widget_1747795452009') as decimal(18,6)) else NULL end),(case when (json_type(json_extract(`src`.`raw_data`,'$._widget_1747795479048')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$._widget_1747795479048') as decimal(18,6)) else NULL end),0) AS `net_weight`,coalesce((case when (json_type(json_extract(`src`.`raw_data`,'$.total_price')) in ('INTEGER','DOUBLE','DECIMAL')) then cast(json_extract(`src`.`raw_data`,'$.total_price') as decimal(18,2)) else NULL end),0) AS `total_price`,coalesce(cast(convert_tz(str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.ales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00') as date),cast(convert_tz(str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.sales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00') as date),str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.ales_date')),''),'null'),10),'%Y-%m-%d'),str_to_date(left(nullif(nullif(json_unquote(json_extract(`src`.`raw_data`,'$.sales_date')),''),'null'),10),'%Y-%m-%d'),str_to_date(`src`.`submit_date`,'%Y-%m-%d'),str_to_date(left(`src`.`jdy_create_time`,10),'%Y-%m-%d')) AS `biz_date` from (select `jdy_form_data`.`app_id` AS `app_id`,`jdy_form_data`.`entry_id` AS `entry_id`,`jdy_form_data`.`data_id` AS `data_id`,`jdy_form_data`.`raw_data` AS `raw_data`,`jdy_form_data`.`submit_date` AS `submit_date`,`jdy_form_data`.`jdy_create_time` AS `jdy_create_time` from `jdy_form_data` where (`jdy_form_data`.`entry_id` in ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2')) union all select `jdy_pricing_form_data`.`app_id` AS `app_id`,`jdy_pricing_form_data`.`entry_id` AS `entry_id`,`jdy_pricing_form_data`.`data_id` AS `data_id`,`jdy_pricing_form_data`.`raw_data` AS `raw_data`,`jdy_pricing_form_data`.`submit_date` AS `submit_date`,`jdy_pricing_form_data`.`jdy_create_time` AS `jdy_create_time` from `jdy_pricing_form_data` where (`jdy_pricing_form_data`.`entry_id` in ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2'))) `src` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_today`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_finished_sales_stat_today` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` = curdate())) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_month`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_finished_sales_stat_month` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-%m-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-%m-01') + interval 1 month))) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_finished_sales_stat_year`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_finished_sales_stat_year` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'finished') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-01-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-01-01') + interval 1 year))) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_today`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_part_sales_stat_today` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` = curdate())) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_month`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_part_sales_stat_month` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-%m-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-%m-01') + interval 1 month))) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */; /*!50001 DROP VIEW IF EXISTS `v_part_sales_stat_year`*/; /*!50001 SET @saved_cs_client          = @@character_set_client */; /*!50001 SET @saved_cs_results         = @@character_set_results */; /*!50001 SET @saved_col_connection     = @@collation_connection */; /*!50001 SET character_set_client      = utf8mb4 */; /*!50001 SET character_set_results     = utf8mb4 */; /*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */; /*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */ /*!50001 VIEW `v_part_sales_stat_year` AS select `v_sales_line`.`product_name` AS `product_name`,round(sum(`v_sales_line`.`net_weight`),6) AS `net_weight`,round(sum(`v_sales_line`.`total_price`),2) AS `total_price` from `v_sales_line` where ((`v_sales_line`.`sales_type` = 'part') and (`v_sales_line`.`biz_date` >= date_format(curdate(),'%Y-01-01')) and (`v_sales_line`.`biz_date` < (date_format(curdate(),'%Y-01-01') + interval 1 year))) group by `v_sales_line`.`product_name` */; /*!50001 SET character_set_client      = @saved_cs_client */; /*!50001 SET character_set_results     = @saved_cs_results */; /*!50001 SET collation_connection      = @saved_col_connection */;
