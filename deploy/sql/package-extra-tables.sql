-- 发包补表：简道云镜像 + 工资（收车 / 议价共用）
-- 收车库另需：package-extra-cs-chat-tables.sql
-- 议价库只跑本文件（不做聊天）
--   mysql -uroot -p dismantling_platform < deploy/sql/package-extra-cs-chat-tables.sql
--   mysql -uroot -p dismantling_platform < deploy/sql/package-extra-tables.sql
--   mysql -uroot -p dismantling_platform_yj < deploy/sql/package-extra-tables.sql

-- ========== 简道云镜像（收车 + 议价） ==========
CREATE TABLE IF NOT EXISTS jdy_form (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  app_id VARCHAR(64) NOT NULL,
  entry_id VARCHAR(64) NOT NULL,
  form_name VARCHAR(256),
  status INT DEFAULT 1,
  data_count INT DEFAULT 0,
  last_sync_at TIMESTAMP NULL,
  last_sync_message VARCHAR(512),
  widget_schema LONGTEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_jdy_form_entry (app_id, entry_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jdy_form_data (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  app_id VARCHAR(64) NOT NULL,
  entry_id VARCHAR(64) NOT NULL,
  data_id VARCHAR(64) NOT NULL,
  form_name VARCHAR(256),
  creator_name VARCHAR(128),
  creator_username VARCHAR(128),
  jdy_create_time VARCHAR(64),
  jdy_update_time VARCHAR(64),
  submit_date VARCHAR(16),
  raw_data LONGTEXT,
  synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_jdy_form_data (app_id, entry_id, data_id),
  INDEX idx_jdy_form_data_entry (entry_id),
  INDEX idx_jdy_form_data_synced (synced_at),
  INDEX idx_jdy_form_data_entry_submit (entry_id, submit_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jdy_pricing_form (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  app_id VARCHAR(64) NOT NULL,
  entry_id VARCHAR(64) NOT NULL,
  form_name VARCHAR(256),
  status INT DEFAULT 1,
  data_count INT DEFAULT 0,
  last_sync_at TIMESTAMP NULL,
  last_sync_message VARCHAR(512),
  widget_schema LONGTEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_jdy_pricing_form_entry (app_id, entry_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jdy_pricing_form_data (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  app_id VARCHAR(64) NOT NULL,
  entry_id VARCHAR(64) NOT NULL,
  data_id VARCHAR(64) NOT NULL,
  form_name VARCHAR(256),
  creator_name VARCHAR(128),
  creator_username VARCHAR(128),
  jdy_create_time VARCHAR(64),
  jdy_update_time VARCHAR(64),
  submit_date VARCHAR(16),
  raw_data LONGTEXT,
  synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_jdy_pricing_form_data (app_id, entry_id, data_id),
  INDEX idx_jdy_pricing_form_data_entry (entry_id),
  INDEX idx_jdy_pricing_form_data_synced (synced_at),
  INDEX idx_jdy_pricing_form_data_entry_submit (entry_id, submit_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jdy_sync_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  sync_type VARCHAR(32),
  entry_id VARCHAR(64),
  form_name VARCHAR(256),
  form_count INT,
  success_forms INT,
  failed_forms INT,
  upserted_rows INT,
  message VARCHAR(1024),
  status VARCHAR(32),
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  INDEX idx_jdy_sync_log_started (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jdy_dashboard_snapshot (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  snapshot_key VARCHAR(128) NOT NULL,
  year INT,
  payload LONGTEXT,
  source_form_count BIGINT,
  source_data_count BIGINT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_jdy_dashboard_snapshot (snapshot_key, year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ========== 工资明细 ==========
CREATE TABLE IF NOT EXISTS salary_detail (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  period_year_month VARCHAR(16) NOT NULL,
  period_label VARCHAR(32),
  month_label VARCHAR(32),
  department VARCHAR(128),
  position VARCHAR(128),
  employee_name VARCHAR(128) NOT NULL,
  base_salary DECIMAL(18, 2),
  should_attend DECIMAL(18, 2),
  public_holiday_days DECIMAL(18, 2),
  actual_attend DECIMAL(18, 2),
  full_attendance_bonus DECIMAL(18, 2),
  overtime_performance DECIMAL(18, 2),
  dismantling_piecework DECIMAL(18, 2),
  adjustment DECIMAL(18, 2),
  seniority DECIMAL(18, 2),
  oil_meal_subsidy DECIMAL(18, 2),
  reward DECIMAL(18, 2),
  performance_salary DECIMAL(18, 2),
  gross_salary DECIMAL(18, 2),
  company_injury DECIMAL(18, 2),
  company_pension DECIMAL(18, 2),
  company_medical DECIMAL(18, 2),
  company_housing_fund DECIMAL(18, 2),
  company_unemployment DECIMAL(18, 2),
  company_insurance_subtotal DECIMAL(18, 2),
  personal_pension DECIMAL(18, 2),
  personal_medical DECIMAL(18, 2),
  personal_housing_fund DECIMAL(18, 2),
  personal_unemployment DECIMAL(18, 2),
  personal_insurance_subtotal DECIMAL(18, 2),
  insurance_total DECIMAL(18, 2),
  late_early_deduction DECIMAL(18, 2),
  assessment_deduction DECIMAL(18, 2),
  loan DECIMAL(18, 2),
  tax_social_makeup DECIMAL(18, 2),
  net_salary DECIMAL(18, 2),
  fingerprint VARCHAR(256) NOT NULL,
  source_file VARCHAR(512),
  matched_user_id BIGINT,
  dingtalk_userid VARCHAR(64),
  notify_status INT DEFAULT 0,
  notify_at TIMESTAMP NULL,
  notify_error VARCHAR(512),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_salary_detail_fp (fingerprint),
  INDEX idx_salary_period (period_year_month),
  INDEX idx_salary_name (employee_name),
  INDEX idx_salary_user (matched_user_id),
  INDEX idx_salary_notify (notify_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
