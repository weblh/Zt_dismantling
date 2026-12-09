-- 客服聊天 + 官网询盘（仅收车库 dismantling_platform）
--   mysql -uroot -p dismantling_platform < deploy/sql/package-extra-cs-chat-tables.sql

-- ========== 客服聊天 ==========
CREATE TABLE IF NOT EXISTS cs_agent (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  nickname VARCHAR(64),
  status VARCHAR(16) NOT NULL DEFAULT 'OFFLINE',
  max_sessions INT NOT NULL DEFAULT 20,
  enabled TINYINT NOT NULL DEFAULT 1,
  last_heartbeat_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cs_agent_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cs_visitor (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visitor_no VARCHAR(64) NOT NULL,
  nickname VARCHAR(64),
  source VARCHAR(32),
  device_type VARCHAR(32),
  client_ip VARCHAR(64),
  last_active_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cs_visitor_no (visitor_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cs_session (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  session_no VARCHAR(64) NOT NULL,
  visitor_id BIGINT NOT NULL,
  agent_id BIGINT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'WAITING',
  source VARCHAR(32),
  device_type VARCHAR(32),
  last_message_id BIGINT NULL,
  last_message_preview VARCHAR(200),
  last_message_at TIMESTAMP NULL,
  closed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cs_session_no (session_no),
  INDEX idx_cs_session_visitor (visitor_id),
  INDEX idx_cs_session_agent_status (agent_id, status),
  INDEX idx_cs_session_status_msg (status, last_message_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cs_message (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  message_id VARCHAR(64) NOT NULL,
  client_message_id VARCHAR(64) NOT NULL,
  session_id BIGINT NOT NULL,
  sender_type VARCHAR(16) NOT NULL,
  sender_id BIGINT NULL,
  message_type VARCHAR(16) NOT NULL DEFAULT 'TEXT',
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cs_message_id (message_id),
  UNIQUE KEY uk_cs_message_client (session_id, client_message_id),
  INDEX idx_cs_message_session_id (session_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cs_session_read (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT NOT NULL,
  reader_type VARCHAR(16) NOT NULL,
  reader_id BIGINT NOT NULL,
  last_read_message_id BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cs_session_read (session_id, reader_type, reader_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ========== 官网询盘 ==========
CREATE TABLE IF NOT EXISTS website_inquiry (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  contact_name VARCHAR(64) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(128),
  company VARCHAR(128),
  category VARCHAR(32) NOT NULL,
  content TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'NEW',
  client_ip VARCHAR(64),
  remark VARCHAR(512),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_website_inquiry_status (status),
  INDEX idx_website_inquiry_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

