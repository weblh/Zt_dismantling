-- 入场编号整线关联：主档 + 业务行链接
-- 在 dismantling_platform / dismantling_platform_yj 各执行一次

CREATE TABLE IF NOT EXISTS `biz_entry_master` (
  `entry_code` varchar(64) NOT NULL,
  `negotiation` varchar(64) DEFAULT NULL,
  `tonnage` decimal(18,4) DEFAULT NULL,
  `plate_number` varchar(64) DEFAULT NULL,
  `weigh_date` varchar(32) DEFAULT NULL,
  `return_date` varchar(32) DEFAULT NULL,
  `vehicle_type` varchar(128) DEFAULT NULL,
  `vehicle_model` varchar(128) DEFAULT NULL,
  `supplier` varchar(256) DEFAULT NULL,
  `salesperson` varchar(128) DEFAULT NULL,
  `return_location` varchar(128) DEFAULT NULL,
  `sync_status` varchar(16) DEFAULT NULL,
  `updated_from_biz` varchar(128) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`entry_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `biz_entry_link` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `entry_code` varchar(64) NOT NULL,
  `biz_key` varchar(128) NOT NULL,
  `record_key` varchar(128) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_biz_entry_link` (`entry_code`,`biz_key`,`record_key`),
  KEY `idx_biz_entry_link_code` (`entry_code`),
  KEY `idx_biz_entry_link_biz` (`biz_key`,`record_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
