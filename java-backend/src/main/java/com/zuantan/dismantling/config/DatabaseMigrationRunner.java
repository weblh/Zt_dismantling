package com.zuantan.dismantling.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import com.zuantan.dismantling.util.JdyBusinessForms;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Component
@Order(0)
public class DatabaseMigrationRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DatabaseMigrationRunner.class);

    private final JdbcTemplate jdbcTemplate;

    /** pricing=议价实例：去掉华成攒碳合屏菜单名，改为本端数据大屏 */
    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    public DatabaseMigrationRunner(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        addColumnIfMissing("dingtalk_approval_form", "event_id", "VARCHAR(128)");
        addColumnIfMissing("dingtalk_approval_form", "event_type", "VARCHAR(32)");
        addColumnIfMissing("dingtalk_approval_form", "biz_category_id", "VARCHAR(128)");
        addColumnIfMissing("dingtalk_approval_form", "approval_url", "VARCHAR(1024)");
        addColumnIfMissing("dingtalk_approval_form", "submit_time", "TIMESTAMP NULL");
        addColumnIfMissing("dingtalk_approval_form", "finish_time", "TIMESTAMP NULL");
        addColumnIfMissing("dingtalk_approval_form", "raw_event", "LONGTEXT");

        addColumnIfMissing("expense_reimbursement", "process_code", "VARCHAR(128)");
        addColumnIfMissing("expense_reimbursement", "company_name", "VARCHAR(256)");
        addColumnIfMissing("expense_reimbursement", "biz_category_id", "VARCHAR(128)");
        addColumnIfMissing("expense_reimbursement", "approval_url", "VARCHAR(1024)");
        addColumnIfMissing("expense_reimbursement", "submit_time", "TIMESTAMP NULL");
        addColumnIfMissing("expense_reimbursement", "finish_time", "TIMESTAMP NULL");
        addColumnIfMissing("expense_reimbursement_item", "attachment_info", "VARCHAR(1024)");
        addColumnIfMissing("expense_reimbursement_item", "attachment_files", "LONGTEXT");
        addColumnIfMissing("expense_reimbursement_item", "kingdee_voucher_id", "VARCHAR(64)");
        addColumnIfMissing("expense_reimbursement_item", "kingdee_voucher_no", "VARCHAR(64)");
        addColumnIfMissing("expense_reimbursement_item", "kingdee_push_error", "VARCHAR(512)");

        createTableIfMissing("fund_usage_application",
                "CREATE TABLE fund_usage_application (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "approval_form_id BIGINT, " +
                        "process_instance_id VARCHAR(128) NOT NULL UNIQUE, " +
                        "process_code VARCHAR(128), " +
                        "business_id VARCHAR(128), " +
                        "title VARCHAR(512), " +
                        "submitter_id VARCHAR(64), " +
                        "submitter_name VARCHAR(128), " +
                        "department VARCHAR(256), " +
                        "originator_dept VARCHAR(256), " +
                        "payment_type VARCHAR(128), " +
                        "payment_reason TEXT, " +
                        "total_amount DECIMAL(18, 2), " +
                        "total_amount_upper VARCHAR(256), " +
                        "attachment_info VARCHAR(1024), " +
                        "biz_category_id VARCHAR(128), " +
                        "approval_url VARCHAR(1024), " +
                        "submit_time TIMESTAMP NULL, " +
                        "finish_time TIMESTAMP NULL, " +
                        "approval_result VARCHAR(32), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("fund_usage_application_item",
                "CREATE TABLE fund_usage_application_item (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "application_id BIGINT NOT NULL, " +
                        "row_index INT, " +
                        "payment_type VARCHAR(128), " +
                        "payment_reason VARCHAR(512), " +
                        "payment_method VARCHAR(64), " +
                        "amount DECIMAL(18, 2), " +
                        "payee_name VARCHAR(256), " +
                        "payee_account VARCHAR(256), " +
                        "bank_name VARCHAR(256), " +
                        "bank_code VARCHAR(64), " +
                        "raw_row_json TEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "INDEX idx_application_id (application_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        addColumnIfMissing("fund_usage_application_item", "kingdee_voucher_id", "VARCHAR(64)");
        addColumnIfMissing("fund_usage_application_item", "kingdee_voucher_no", "VARCHAR(64)");
        addColumnIfMissing("fund_usage_application_item", "kingdee_push_error", "VARCHAR(512)");

        createTableIfMissing("kingdee_account_config",
                "CREATE TABLE kingdee_account_config (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "account_name VARCHAR(128) NOT NULL UNIQUE, " +
                        "kingdee_url VARCHAR(512) NOT NULL, " +
                        "db_id VARCHAR(64) NOT NULL, " +
                        "username VARCHAR(128) NOT NULL, " +
                        "password VARCHAR(256) NOT NULL, " +
                        "org_company_code VARCHAR(64), " +
                        "use_org_code VARCHAR(64), " +
                        "default_form_id VARCHAR(128), " +
                        "default_accounting_period VARCHAR(32), " +
                        "is_default TINYINT DEFAULT 0, " +
                        "status INT DEFAULT 1, " +
                        "description TEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        addColumnIfMissing("sys_user", "role", "VARCHAR(32) DEFAULT 'USER'");
        addColumnIfMissing("sys_user", "app_permissions", "VARCHAR(256) DEFAULT ''");
        addColumnIfMissing("sys_user", "dingtalk_userid", "VARCHAR(64)");
        addColumnIfMissing("sys_user", "dingtalk_unionid", "VARCHAR(64)");
        addColumnIfMissing("sys_user", "avatar", "VARCHAR(512)");
        addColumnIfMissing("sys_user", "dept_ids", "VARCHAR(512)");
        addColumnIfMissing("sys_user", "phone", "VARCHAR(20)");
        addColumnIfMissing("sys_user", "wechat_openid", "VARCHAR(64)");

        createTableIfMissing("sys_dept",
                "CREATE TABLE sys_dept (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "dingtalk_dept_id BIGINT NOT NULL, " +
                        "name VARCHAR(128) NOT NULL, " +
                        "parent_id BIGINT, " +
                        "dingtalk_parent_id BIGINT, " +
                        "sort_order INT DEFAULT 0, " +
                        "status INT DEFAULT 1, " +
                        "synced_at TIMESTAMP NULL, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_sys_dept_ding (dingtalk_dept_id), " +
                        "INDEX idx_sys_dept_parent (parent_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("sys_menu",
                "CREATE TABLE sys_menu (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "parent_id BIGINT DEFAULT 0, " +
                        "name VARCHAR(128) NOT NULL, " +
                        "path VARCHAR(256), " +
                        "icon VARCHAR(64), " +
                        "menu_type VARCHAR(8) DEFAULT 'M', " +
                        "sort_order INT DEFAULT 0, " +
                        "visible INT DEFAULT 1, " +
                        "status INT DEFAULT 1, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "INDEX idx_sys_menu_parent (parent_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("sys_role",
                "CREATE TABLE sys_role (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "code VARCHAR(64) NOT NULL, " +
                        "name VARCHAR(128) NOT NULL, " +
                        "remark VARCHAR(512), " +
                        "status INT DEFAULT 1, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_sys_role_code (code)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("sys_role_menu",
                "CREATE TABLE sys_role_menu (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "role_id BIGINT NOT NULL, " +
                        "menu_id BIGINT NOT NULL, " +
                        "UNIQUE KEY uk_sys_role_menu (role_id, menu_id), " +
                        "INDEX idx_sys_role_menu_role (role_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("sys_user_menu",
                "CREATE TABLE sys_user_menu (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "user_id BIGINT NOT NULL, " +
                        "menu_id BIGINT NOT NULL, " +
                        "UNIQUE KEY uk_sys_user_menu (user_id, menu_id), " +
                        "INDEX idx_sys_user_menu_user (user_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        // 简道云镜像表仍被业务收货/过磅/议价等使用，启动时确保存在（勿再 DROP）
        ensureJdyMirrorTables();

        createTableIfMissing("biz_app",
                "CREATE TABLE biz_app (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "code VARCHAR(64) NOT NULL UNIQUE, " +
                        "name VARCHAR(128) NOT NULL, " +
                        "description VARCHAR(512), " +
                        "status INT DEFAULT 1, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_form",
                "CREATE TABLE biz_form (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "app_id BIGINT NOT NULL, " +
                        "code VARCHAR(64) NOT NULL, " +
                        "name VARCHAR(256) NOT NULL, " +
                        "schema_json LONGTEXT, " +
                        "draft_schema_json LONGTEXT, " +
                        "version INT DEFAULT 1, " +
                        "status INT DEFAULT 1, " +
                        "source_entry_id VARCHAR(64), " +
                        "flow_enabled TINYINT DEFAULT 0, " +
                        "flow_definition_key VARCHAR(128), " +
                        "menu_group VARCHAR(64), " +
                        "sort_order INT DEFAULT 0, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_form_app_code (app_id, code), " +
                        "INDEX idx_biz_form_entry (source_entry_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_form_data",
                "CREATE TABLE biz_form_data (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "form_id BIGINT NOT NULL, " +
                        "data_uuid VARCHAR(64) NOT NULL, " +
                        "data_json LONGTEXT, " +
                        "flow_state VARCHAR(32) DEFAULT 'none', " +
                        "process_instance_id VARCHAR(64), " +
                        "creator_user_id BIGINT, " +
                        "creator_ding_id VARCHAR(64), " +
                        "creator_name VARCHAR(128), " +
                        "dept_ids VARCHAR(512), " +
                        "source_jdy_data_id VARCHAR(64), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_form_data_uuid (form_id, data_uuid), " +
                        "INDEX idx_biz_form_data_form (form_id), " +
                        "INDEX idx_biz_form_data_creator (creator_user_id), " +
                        "INDEX idx_biz_form_data_flow (flow_state)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_local_store",
                "CREATE TABLE biz_local_store (" +
                        "biz_key VARCHAR(128) PRIMARY KEY, " +
                        "rows_json LONGTEXT, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_process_node",
                "CREATE TABLE biz_process_node (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "node_key VARCHAR(64) NOT NULL, " +
                        "node_name VARCHAR(128) NOT NULL, " +
                        "node_type VARCHAR(32) DEFAULT 'approve', " +
                        "sort_order INT DEFAULT 0, " +
                        "branch VARCHAR(32) DEFAULT 'main', " +
                        "description VARCHAR(512), " +
                        "UNIQUE KEY uk_biz_process_node (biz_key, node_key, branch), " +
                        "INDEX idx_biz_process_node_biz (biz_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_process_timeline",
                "CREATE TABLE biz_process_timeline (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "node_key VARCHAR(64), " +
                        "node_name VARCHAR(128), " +
                        "action VARCHAR(64), " +
                        "operator_name VARCHAR(128), " +
                        "remark VARCHAR(512), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "INDEX idx_biz_process_timeline (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_record_comment",
                "CREATE TABLE biz_record_comment (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "content TEXT NOT NULL, " +
                        "author_name VARCHAR(128), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "INDEX idx_biz_record_comment (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_data_log",
                "CREATE TABLE biz_data_log (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "action VARCHAR(64), " +
                        "operator_name VARCHAR(128), " +
                        "summary VARCHAR(1024), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "INDEX idx_biz_data_log (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        addColumnIfMissing("sys_dept", "leader_user_id", "BIGINT NULL");

        createTableIfMissing("sys_user_role",
                "CREATE TABLE sys_user_role (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "user_id BIGINT NOT NULL, " +
                        "role_id BIGINT NOT NULL, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_sys_user_role (user_id, role_id), " +
                        "INDEX idx_sys_user_role_role (role_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_process_assignee",
                "CREATE TABLE biz_process_assignee (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "node_key VARCHAR(64) NOT NULL, " +
                        "branch VARCHAR(32) DEFAULT 'main', " +
                        "resolve_type VARCHAR(32) NOT NULL, " +
                        "resolve_value VARCHAR(128), " +
                        "sort_order INT DEFAULT 0, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_process_assignee (biz_key, node_key, branch, resolve_type, resolve_value), " +
                        "INDEX idx_biz_process_assignee_biz (biz_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_process_task",
                "CREATE TABLE biz_process_task (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "node_key VARCHAR(64) NOT NULL, " +
                        "node_name VARCHAR(128), " +
                        "branch VARCHAR(32) DEFAULT 'main', " +
                        "assignee_user_id BIGINT, " +
                        "assignee_name VARCHAR(128), " +
                        "status VARCHAR(32) DEFAULT 'pending', " +
                        "action VARCHAR(64), " +
                        "remark VARCHAR(512), " +
                        "acted_at TIMESTAMP NULL, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "INDEX idx_biz_process_task_assignee (assignee_user_id, status), " +
                        "INDEX idx_biz_process_task_record (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_process_runtime",
                "CREATE TABLE biz_process_runtime (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "process_status VARCHAR(64), " +
                        "current_node VARCHAR(128), " +
                        "current_handler VARCHAR(256), " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_process_runtime (biz_key, record_key), " +
                        "INDEX idx_biz_process_runtime_biz (biz_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        seedPaymentApplicationProcessNodes();
        seedPaymentApplicationOaBranchNodes();
        seedFinishedProductApprovalProcessNodes();
        seedPartApprovalProcessNodes();
        seedPaymentApprovalRolesAndAssignees();
        seedPaymentApplicationCcAssignees();
        ensureZhaoCaihongFinanceRole();
        seedSalesApprovalRolesUsersAndAssignees();

        createTableIfMissing("biz_oa_instance",
                "CREATE TABLE biz_oa_instance (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(64) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "process_instance_id VARCHAR(128) NOT NULL, " +
                        "process_code VARCHAR(128), " +
                        "phase VARCHAR(64), " +
                        "form_title VARCHAR(256), " +
                        "approval_result VARCHAR(64), " +
                        "approval_url VARCHAR(1024), " +
                        "approval_snapshot LONGTEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_oa_instance (process_instance_id), " +
                        "INDEX idx_biz_oa_record (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("dingtalk_oa_field_mapping",
                "CREATE TABLE dingtalk_oa_field_mapping (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "form_id VARCHAR(128) NOT NULL, " +
                        "oa_field_name VARCHAR(128) NOT NULL, " +
                        "biz_field_key VARCHAR(128), " +
                        "biz_field_label VARCHAR(128), " +
                        "biz_source VARCHAR(64), " +
                        "transform_hint VARCHAR(256), " +
                        "sort_order INT DEFAULT 0, " +
                        "remark VARCHAR(512), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_dingtalk_oa_field (form_id, oa_field_name), " +
                        "INDEX idx_dingtalk_oa_field_form (form_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        seedDingtalkOaFieldMappings();
        removeRetiredFundUsageOtherForm();

        createTableIfMissing("sys_dict_type",
                "CREATE TABLE sys_dict_type (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "code VARCHAR(64) NOT NULL, " +
                        "name VARCHAR(128) NOT NULL, " +
                        "entry_id VARCHAR(64), " +
                        "source VARCHAR(32) DEFAULT 'jdy', " +
                        "remark VARCHAR(512), " +
                        "sort_order INT DEFAULT 0, " +
                        "status INT DEFAULT 1, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_sys_dict_type_code (code)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("sys_dict_item",
                "CREATE TABLE sys_dict_item (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "type_code VARCHAR(64) NOT NULL, " +
                        "item_value VARCHAR(256) NOT NULL, " +
                        "item_label VARCHAR(256) NOT NULL, " +
                        "sort_order INT DEFAULT 0, " +
                        "status INT DEFAULT 1, " +
                        "app_id VARCHAR(64), " +
                        "source_app VARCHAR(32), " +
                        "jdy_data_id VARCHAR(64), " +
                        "extra_json LONGTEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_sys_dict_item (type_code, item_value, source_app), " +
                        "INDEX idx_sys_dict_item_type (type_code)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("bank_statement",
                "CREATE TABLE bank_statement (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "bank_source VARCHAR(32) NOT NULL, " +
                        "trade_time TIMESTAMP NULL, " +
                        "direction VARCHAR(16) NOT NULL, " +
                        "amount DECIMAL(18, 2) NOT NULL, " +
                        "balance DECIMAL(18, 2), " +
                        "counterparty_account VARCHAR(128), " +
                        "counterparty_name VARCHAR(256), " +
                        "purpose VARCHAR(512), " +
                        "summary VARCHAR(512), " +
                        "remark TEXT, " +
                        "receipt_info TEXT, " +
                        "voucher_no VARCHAR(128), " +
                        "counterparty_bank_no VARCHAR(64), " +
                        "counterparty_bank_name VARCHAR(256), " +
                        "serial_no VARCHAR(128), " +
                        "currency VARCHAR(32), " +
                        "fingerprint VARCHAR(256) NOT NULL, " +
                        "voucher_type VARCHAR(32), " +
                        "employee_name VARCHAR(128), " +
                        "payee_override VARCHAR(256), " +
                        "target_bank_name VARCHAR(256), " +
                        "suggested_voucher_type VARCHAR(32), " +
                        "suggested_employee_name VARCHAR(128), " +
                        "kingdee_voucher_id VARCHAR(64), " +
                        "kingdee_voucher_no VARCHAR(64), " +
                        "kingdee_push_error VARCHAR(512), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_bank_statement_fp (fingerprint), " +
                        "INDEX idx_bank_statement_source_time (bank_source, trade_time), " +
                        "INDEX idx_bank_statement_type (voucher_type), " +
                        "INDEX idx_bank_statement_push (kingdee_voucher_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("bank_statement_learn_rule",
                "CREATE TABLE bank_statement_learn_rule (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "bank_source VARCHAR(32) NOT NULL, " +
                        "counterparty_name VARCHAR(256) NOT NULL, " +
                        "purpose_keyword VARCHAR(256) NOT NULL DEFAULT '', " +
                        "voucher_type VARCHAR(32) NOT NULL, " +
                        "employee_name VARCHAR(128), " +
                        "target_bank_name VARCHAR(256), " +
                        "hit_count INT DEFAULT 1, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_bank_learn (bank_source, counterparty_name, purpose_keyword)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        addColumnIfMissing("bank_statement", "kingdee_exist_status", "INT DEFAULT 0");
        addColumnIfMissing("bank_statement", "kingdee_exist_voucher_word", "VARCHAR(32)");
        addColumnIfMissing("bank_statement", "kingdee_exist_voucher_no", "VARCHAR(64)");
        addColumnIfMissing("bank_statement", "kingdee_exist_checked_at", "TIMESTAMP NULL");

        // 官网询盘 / 客服聊天仅收车实例需要；议价实例不做官网聊天
        if (!isPricingPrimary()) {
            createTableIfMissing("website_inquiry",
                    "CREATE TABLE website_inquiry (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "contact_name VARCHAR(64) NOT NULL, " +
                            "phone VARCHAR(32) NOT NULL, " +
                            "email VARCHAR(128), " +
                            "company VARCHAR(128), " +
                            "category VARCHAR(32) NOT NULL, " +
                            "content TEXT NOT NULL, " +
                            "status VARCHAR(16) NOT NULL DEFAULT 'NEW', " +
                            "client_ip VARCHAR(64), " +
                            "remark VARCHAR(512), " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "INDEX idx_website_inquiry_status (status), " +
                            "INDEX idx_website_inquiry_created (created_at)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            createTableIfMissing("cs_agent",
                    "CREATE TABLE cs_agent (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "user_id BIGINT NOT NULL, " +
                            "nickname VARCHAR(64), " +
                            "status VARCHAR(16) NOT NULL DEFAULT 'OFFLINE', " +
                            "max_sessions INT NOT NULL DEFAULT 20, " +
                            "enabled TINYINT NOT NULL DEFAULT 1, " +
                            "last_heartbeat_at TIMESTAMP NULL, " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "UNIQUE KEY uk_cs_agent_user (user_id)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            createTableIfMissing("cs_visitor",
                    "CREATE TABLE cs_visitor (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "visitor_no VARCHAR(64) NOT NULL, " +
                            "nickname VARCHAR(64), " +
                            "source VARCHAR(32), " +
                            "device_type VARCHAR(32), " +
                            "client_ip VARCHAR(64), " +
                            "last_active_at TIMESTAMP NULL, " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "UNIQUE KEY uk_cs_visitor_no (visitor_no)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            createTableIfMissing("cs_session",
                    "CREATE TABLE cs_session (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "session_no VARCHAR(64) NOT NULL, " +
                            "visitor_id BIGINT NOT NULL, " +
                            "agent_id BIGINT NULL, " +
                            "status VARCHAR(16) NOT NULL DEFAULT 'WAITING', " +
                            "source VARCHAR(32), " +
                            "device_type VARCHAR(32), " +
                            "last_message_id BIGINT NULL, " +
                            "last_message_preview VARCHAR(200), " +
                            "last_message_at TIMESTAMP NULL, " +
                            "closed_at TIMESTAMP NULL, " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "UNIQUE KEY uk_cs_session_no (session_no), " +
                            "INDEX idx_cs_session_visitor (visitor_id), " +
                            "INDEX idx_cs_session_agent_status (agent_id, status), " +
                            "INDEX idx_cs_session_status_msg (status, last_message_at)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            createTableIfMissing("cs_message",
                    "CREATE TABLE cs_message (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "message_id VARCHAR(64) NOT NULL, " +
                            "client_message_id VARCHAR(64) NOT NULL, " +
                            "session_id BIGINT NOT NULL, " +
                            "sender_type VARCHAR(16) NOT NULL, " +
                            "sender_id BIGINT NULL, " +
                            "message_type VARCHAR(16) NOT NULL DEFAULT 'TEXT', " +
                            "content TEXT NOT NULL, " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "UNIQUE KEY uk_cs_message_id (message_id), " +
                            "UNIQUE KEY uk_cs_message_client (session_id, client_message_id), " +
                            "INDEX idx_cs_message_session_id (session_id, id)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            createTableIfMissing("cs_session_read",
                    "CREATE TABLE cs_session_read (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "session_id BIGINT NOT NULL, " +
                            "reader_type VARCHAR(16) NOT NULL, " +
                            "reader_id BIGINT NOT NULL, " +
                            "last_read_message_id BIGINT NOT NULL DEFAULT 0, " +
                            "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "UNIQUE KEY uk_cs_session_read (session_id, reader_type, reader_id)" +
                            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        }

        createTableIfMissing("retail_transfer_voucher",
                "CREATE TABLE retail_transfer_voucher (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "trade_time TIMESTAMP NULL, " +
                        "direction VARCHAR(16) NOT NULL, " +
                        "amount DECIMAL(18, 2) NOT NULL, " +
                        "balance DECIMAL(18, 2), " +
                        "counterparty_account VARCHAR(128), " +
                        "counterparty_name VARCHAR(256), " +
                        "purpose VARCHAR(512), " +
                        "summary VARCHAR(512), " +
                        "remark TEXT, " +
                        "receipt_info TEXT, " +
                        "serial_no VARCHAR(128), " +
                        "fingerprint VARCHAR(256) NOT NULL, " +
                        "retail_flag INT DEFAULT 0, " +
                        "kingdee_voucher_id VARCHAR(64), " +
                        "kingdee_voucher_no VARCHAR(64), " +
                        "kingdee_exist_status INT DEFAULT 0, " +
                        "kingdee_exist_voucher_word VARCHAR(32), " +
                        "kingdee_exist_voucher_no VARCHAR(64), " +
                        "kingdee_exist_checked_at TIMESTAMP NULL, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_retail_transfer_fp (fingerprint), " +
                        "INDEX idx_retail_transfer_time (trade_time), " +
                        "INDEX idx_retail_transfer_flag (retail_flag), " +
                        "INDEX idx_retail_transfer_exist (kingdee_exist_status)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("salary_detail",
                "CREATE TABLE salary_detail (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "period_year_month VARCHAR(16) NOT NULL, " +
                        "period_label VARCHAR(32), " +
                        "month_label VARCHAR(32), " +
                        "department VARCHAR(128), " +
                        "position VARCHAR(128), " +
                        "employee_name VARCHAR(128) NOT NULL, " +
                        "base_salary DECIMAL(18, 2), " +
                        "should_attend DECIMAL(18, 2), " +
                        "public_holiday_days DECIMAL(18, 2), " +
                        "actual_attend DECIMAL(18, 2), " +
                        "full_attendance_bonus DECIMAL(18, 2), " +
                        "overtime_performance DECIMAL(18, 2), " +
                        "dismantling_piecework DECIMAL(18, 2), " +
                        "adjustment DECIMAL(18, 2), " +
                        "seniority DECIMAL(18, 2), " +
                        "oil_meal_subsidy DECIMAL(18, 2), " +
                        "reward DECIMAL(18, 2), " +
                        "performance_salary DECIMAL(18, 2), " +
                        "gross_salary DECIMAL(18, 2), " +
                        "company_injury DECIMAL(18, 2), " +
                        "company_pension DECIMAL(18, 2), " +
                        "company_medical DECIMAL(18, 2), " +
                        "company_housing_fund DECIMAL(18, 2), " +
                        "company_unemployment DECIMAL(18, 2), " +
                        "company_insurance_subtotal DECIMAL(18, 2), " +
                        "personal_pension DECIMAL(18, 2), " +
                        "personal_medical DECIMAL(18, 2), " +
                        "personal_housing_fund DECIMAL(18, 2), " +
                        "personal_unemployment DECIMAL(18, 2), " +
                        "personal_insurance_subtotal DECIMAL(18, 2), " +
                        "insurance_total DECIMAL(18, 2), " +
                        "late_early_deduction DECIMAL(18, 2), " +
                        "assessment_deduction DECIMAL(18, 2), " +
                        "loan DECIMAL(18, 2), " +
                        "tax_social_makeup DECIMAL(18, 2), " +
                        "net_salary DECIMAL(18, 2), " +
                        "fingerprint VARCHAR(256) NOT NULL, " +
                        "source_file VARCHAR(512), " +
                        "matched_user_id BIGINT, " +
                        "dingtalk_userid VARCHAR(64), " +
                        "notify_status INT DEFAULT 0, " +
                        "notify_at TIMESTAMP NULL, " +
                        "notify_error VARCHAR(512), " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_salary_detail_fp (fingerprint), " +
                        "INDEX idx_salary_period (period_year_month), " +
                        "INDEX idx_salary_name (employee_name), " +
                        "INDEX idx_salary_user (matched_user_id), " +
                        "INDEX idx_salary_notify (notify_status)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        migrateKingdeeWriteMenusToBankStatement();
        migrateRetailTransferMenu();
        renameRetailTransferMenuToLedgerTransfer();
        migrateFlatbedRetailBusinessMenus();
        reorderFinanceDingtalkBeforeSystem();
        reorderBasicBeforeBusiness();

        removeDisplayDashboardMenus();
        removeHeadquartersDashboardMenu();
        alignDashboardMenuForPrimarySource();
        ensureReceiptOnlyDashboardMenu();
        hideCustomerServiceMenusForPricing();
        removeWarehouseMaster();
        removeRetiredOaMenus();
        removeVehicleReceiptStatisticsMenu();
        ensureVehicleReceiptSummaryMenu();
        removeRepairWorkOrderMenu();
        removeModifyShippingPrice();
        removePriceChangeModule();
        removeAgricultureMachineryModule();
        removeRecognitionModule();
        removeRetiredProcedureMenus();
        removePricingInventoryModule();
        removeNumberedPrefixMenus();
        dropRetiredOaJdyArtifacts();
        dropRetiredPlatformSatellites();
        dropFlowableTables();
        ensureWorkbenchMenu();
        ensureInquiryMenu();
        ensureSalaryDetailMenu();
        ensureWeighingSystemMenu();
        ensureGongchengPermissionMenu();
        purgeReceiptMirrorForPricing();
        ensureBizEntryChainTables();
        ensureBizRecycleBin();
    }

    /** 系统管理 → 共成权限配置；并确保 GONGCHENG 角色存在（仅超管可见该菜单）。 */
    private void ensureGongchengPermissionMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Integer roleTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role'",
                    Integer.class);
            if (roleTable != null && roleTable > 0) {
                Integer roleExists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role WHERE code = 'GONGCHENG'",
                        Integer.class);
                if (roleExists == null || roleExists == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role (code, name, remark, status) VALUES (?, ?, ?, 1)",
                            "GONGCHENG", "共成用户", "广州华翔共成 / HCR 第二组织默认角色，菜单在「共成权限配置」中勾选");
                    log.info("数据库迁移: 已创建角色 GONGCHENG");
                }
            }

            Long systemId = null;
            try {
                systemId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'system' AND parent_id = 0 ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                return;
            }
            if (systemId == null) {
                return;
            }
            String path = "/system/gongcheng-permissions";
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = ?", Integer.class, path);
            Long menuId;
            if (exists == null || exists == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) "
                                + "VALUES (?, ?, ?, ?, 'M', ?, 1, 1)",
                        systemId, "共成权限配置", path, "SafetyCertificateOutlined", 5);
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = ? ORDER BY id DESC LIMIT 1",
                        Long.class, path);
                log.info("数据库迁移: 已添加菜单 共成权限配置");
            } else {
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1",
                        Long.class, path);
                jdbcTemplate.update(
                        "UPDATE sys_menu SET name = ?, parent_id = ?, icon = ?, sort_order = ?, visible = 1, status = 1 "
                                + "WHERE path = ?",
                        "共成权限配置", systemId, "SafetyCertificateOutlined", 5, path);
            }
            // 字典/回收站顺延
            jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 6 WHERE path = '/system/dicts' AND parent_id = ?",
                    systemId);
            jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 7 WHERE path = '/system/recycle-bin' AND parent_id = ?",
                    systemId);

            // 系统管理菜单仅超管；不绑定 USER/INSPECTOR/GONGCHENG
            if (menuId != null) {
                Integer roleMenuTable = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES "
                                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                        Integer.class);
                if (roleMenuTable != null && roleMenuTable > 0) {
                    jdbcTemplate.update(
                            "DELETE FROM sys_role_menu WHERE menu_id = ? AND role_id IN "
                                    + "(SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR','GONGCHENG'))",
                            menuId);
                }
            }
        } catch (Exception e) {
            log.warn("补齐共成权限配置菜单跳过/失败: {}", e.getMessage());
        }
    }

    /** 业务软删除回收站表 + 各环节删除按钮权限 + 系统回收站菜单 */
    private void ensureBizRecycleBin() {
        createTableIfMissing("biz_recycle_bin",
                "CREATE TABLE biz_recycle_bin (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_id VARCHAR(128) NOT NULL, " +
                        "data_id VARCHAR(128), " +
                        "entry_code VARCHAR(64), " +
                        "title VARCHAR(512), " +
                        "status VARCHAR(16) NOT NULL DEFAULT 'deleted', " +
                        "payload_json LONGTEXT, " +
                        "deleted_by BIGINT, " +
                        "deleted_by_name VARCHAR(128), " +
                        "deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "purged_at TIMESTAMP NULL, " +
                        "UNIQUE KEY uk_biz_recycle (biz_key, record_id), " +
                        "KEY idx_biz_recycle_status (status, deleted_at), " +
                        "KEY idx_biz_recycle_biz (biz_key, status)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }

            Long systemId = null;
            try {
                systemId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'system' AND parent_id = 0 ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (systemId != null) {
                Long recycleMenuId = ensureSystemChildMenu(
                        systemId, "/system/recycle-bin", "回收站", "DeleteOutlined", 6);
                // 回收站在系统管理下，仅显式授权；给全部角色补权便于管理员在角色里再收紧
                grantMenuToAllRolesAndUserOverrides(recycleMenuId);
            }

            String[][] deleteActions = {
                    {"/business/receipt", "receipt", "删除"},
                    {"/kingdee/voucher", "weighing-sync", "删除"},
                    {"/production/weighing-inspection", "weighing-inspection", "删除"},
                    {"/production/inspection-photo", "inspection-photo", "删除"},
                    {"/business/vehicle-photo", "vehicle-photo", "删除"},
                    {"/production/scrapped-vehicle", "scrapped-vehicle", "删除"},
                    {"/production/pick-top-photo", "pick-top-photo", "删除"},
                    {"/production/disassembly", "disassembly", "删除"},
                    {"/production/comprehensive-disassembly", "comprehensive-disassembly", "删除"},
                    {"/business/settlement", "settlement", "删除"},
                    {"/business/payment-application", "payment-application", "删除"},
                    {"/business/flatbed-settlement", "flatbed-settlement", "删除"},
                    {"/business/flatbed-payment-application", "flatbed-payment-application", "删除"},
            };
            for (String[] item : deleteActions) {
                Long parentId = null;
                try {
                    parentId = jdbcTemplate.queryForObject(
                            "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1",
                            Long.class, item[0]);
                } catch (Exception ignored) {
                    // parent missing
                }
                if (parentId == null) {
                    continue;
                }
                String actionPath = "action:" + item[1] + ":delete";
                Long actionId = ensureButtonMenu(parentId, actionPath, item[2] + "权限", 90);
                grantMenuToAllRolesAndUserOverrides(actionId);
            }
            log.info("数据库迁移: 业务回收站表与删除权限菜单已就绪");
        } catch (Exception e) {
            log.warn("迁移业务回收站/删除权限跳过/失败: {}", e.getMessage());
        }
    }

    private Long ensureSystemChildMenu(Long parentId, String path, String name, String icon, int sortOrder) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_menu WHERE path = ?", Integer.class, path);
        if (exists != null && exists > 0) {
            jdbcTemplate.update(
                    "UPDATE sys_menu SET name = ?, sort_order = ?, parent_id = ?, icon = ?, "
                            + "menu_type = 'M', visible = 1, status = 1 WHERE path = ?",
                    name, sortOrder, parentId, icon, path);
        } else {
            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) "
                            + "VALUES (?,?,?,?, 'M', ?, 1, 1)",
                    parentId, name, path, icon, sortOrder);
        }
        return jdbcTemplate.queryForObject(
                "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1", Long.class, path);
    }

    /** 按钮权限：不在侧栏显示，需角色显式授权（临时全开策略下仍受 restricted 约束） */
    private Long ensureButtonMenu(Long parentId, String path, String name, int sortOrder) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_menu WHERE path = ?", Integer.class, path);
        if (exists != null && exists > 0) {
            jdbcTemplate.update(
                    "UPDATE sys_menu SET name = ?, sort_order = ?, parent_id = ?, "
                            + "menu_type = 'B', visible = 0, status = 1 WHERE path = ?",
                    name, sortOrder, parentId, path);
        } else {
            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) "
                            + "VALUES (?,?,?, NULL, 'B', ?, 0, 1)",
                    parentId, name, path, sortOrder);
        }
        return jdbcTemplate.queryForObject(
                "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1", Long.class, path);
    }

    /**
     * 入场编号整线关联：主档 + 业务行链接。
     * 任意环节改共享字段时，按 entry_code 回写主档并同步到链上其它单据。
     */
    private void ensureBizEntryChainTables() {
        createTableIfMissing("biz_entry_master",
                "CREATE TABLE biz_entry_master (" +
                        "entry_code VARCHAR(64) NOT NULL, " +
                        "negotiation VARCHAR(64), " +
                        "tonnage DECIMAL(18,4), " +
                        "plate_number VARCHAR(64), " +
                        "weigh_date VARCHAR(32), " +
                        "return_date VARCHAR(32), " +
                        "vehicle_type VARCHAR(128), " +
                        "vehicle_model VARCHAR(128), " +
                        "supplier VARCHAR(256), " +
                        "salesperson VARCHAR(128), " +
                        "return_location VARCHAR(128), " +
                        "sync_status VARCHAR(16), " +
                        "updated_from_biz VARCHAR(128), " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "PRIMARY KEY (entry_code)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("biz_entry_link",
                "CREATE TABLE biz_entry_link (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "entry_code VARCHAR(64) NOT NULL, " +
                        "biz_key VARCHAR(128) NOT NULL, " +
                        "record_key VARCHAR(128) NOT NULL, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_biz_entry_link (entry_code, biz_key, record_key), " +
                        "KEY idx_biz_entry_link_code (entry_code), " +
                        "KEY idx_biz_entry_link_biz (biz_key, record_key)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    /** 过磅系统数据管理：后院小磅 / 仓库大磅（免角色授权，登录即可见） */
    private void ensureWeighingSystemMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            createTableIfMissing("open_json_inbox",
                    "CREATE TABLE open_json_inbox (" +
                            "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                            "type VARCHAR(32) NOT NULL, " +
                            "content_type VARCHAR(128), " +
                            "body LONGTEXT, " +
                            "client_ip VARCHAR(64), " +
                            "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                            "INDEX idx_open_json_type_id (type, id)" +
                            ")");

            Long parentId;
            Integer parentExists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = 'weighing-system' AND parent_id = 0",
                    Integer.class);
            if (parentExists == null || parentExists == 0) {
                Integer prodSort = null;
                try {
                    prodSort = jdbcTemplate.queryForObject(
                            "SELECT sort_order FROM sys_menu WHERE path = 'production' AND parent_id = 0 ORDER BY id LIMIT 1",
                            Integer.class);
                } catch (Exception ignored) {
                    // ignore
                }
                int sort = prodSort != null ? prodSort + 1 : 40;
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                                "VALUES (0, '过磅系统数据管理', 'weighing-system', 'DashboardOutlined', 'D', ?, 1, 1)",
                        sort);
                parentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'weighing-system' AND parent_id = 0 ORDER BY id DESC LIMIT 1",
                        Long.class);
            } else {
                parentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'weighing-system' AND parent_id = 0 ORDER BY id LIMIT 1",
                        Long.class);
            }
            if (parentId == null) {
                return;
            }
            ensureWeighingSystemChild(parentId, "后院小磅管理", "/weighing-system/backyard-scale", "InboxOutlined", 1);
            ensureWeighingSystemChild(parentId, "仓库大磅管理", "/weighing-system/warehouse-scale", "DatabaseOutlined", 2);
            log.info("数据库迁移: 已确保过磅系统数据管理菜单");
        } catch (Exception e) {
            log.warn("补齐过磅系统数据管理菜单跳过/失败: {}", e.getMessage());
        }
    }

    private void ensureWeighingSystemChild(Long parentId, String name, String path, String icon, int sort) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_menu WHERE path = ?",
                Integer.class, path);
        if (exists != null && exists > 0) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                        "VALUES (?, ?, ?, ?, 'M', ?, 1, 1)",
                parentId, name, path, icon, sort);
    }

    /**
     * 议价实例与收车数据彻底隔离：清掉整库克隆时带过来的收车镜像与收车表单元数据。
     * 议价实例的本地业务写入统一走 jdy_pricing_form_data，不会再生出收车行。
     */
    private void purgeReceiptMirrorForPricing() {
        if (!isPricingPrimary()) {
            return;
        }
        try {
            int formData = jdbcTemplate.update(
                    "DELETE FROM jdy_form_data WHERE app_id IS NULL OR app_id <> ?",
                    JdyBusinessForms.PRICING_APP_ID);
            int forms = jdbcTemplate.update(
                    "DELETE FROM jdy_form WHERE app_id IS NULL OR app_id <> ?",
                    JdyBusinessForms.PRICING_APP_ID);
            if (formData > 0 || forms > 0) {
                log.info("议价实例清理收车克隆数据: jdy_form_data {} 条, jdy_form {} 条", formData, forms);
            }
        } catch (Exception e) {
            log.warn("议价实例清理收车镜像数据失败: {}", e.getMessage());
        }
    }

    /** 顶层目录「询价」+ 子页「询价列表」，授权 USER/INSPECTOR，并隐藏旧系统管理入口 */
    /**
     * 财务 → 工资明细；绑定 FINANCE / SUPER_ADMIN，并为昵称「康小娟」补用户级菜单。
     */
    private void ensureSalaryDetailMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Long financeId = null;
            try {
                financeId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'finance' AND parent_id = 0 ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (financeId == null) {
                return;
            }
            Long menuId;
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/finance/salary-details'",
                    Integer.class);
            if (exists == null || exists == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                                "VALUES (?, '工资明细', '/finance/salary-details', 'PayCircleOutlined', 'M', 2, 1, 1)",
                        financeId);
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/finance/salary-details' ORDER BY id DESC LIMIT 1",
                        Long.class);
                log.info("数据库迁移: 已添加工资明细菜单");
            } else {
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/finance/salary-details' ORDER BY id LIMIT 1",
                        Long.class);
            }
            if (menuId == null) {
                return;
            }
            List<Long> roleIds = jdbcTemplate.query(
                    "SELECT id FROM sys_role WHERE code IN ('SUPER_ADMIN','FINANCE','CFO')",
                    (rs, rowNum) -> rs.getLong("id"));
            for (Long roleId : roleIds) {
                Integer bound = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                        Integer.class, roleId, menuId);
                if (bound == null || bound == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                            roleId, menuId);
                }
            }
            // 康小娟：用户级菜单（有 sys_user_menu 时优先于角色）
            List<Long> userIds = jdbcTemplate.query(
                    "SELECT id FROM sys_user WHERE nickname LIKE '%康小娟%' AND (status IS NULL OR status = 1)",
                    (rs, rowNum) -> rs.getLong("id"));
            for (Long userId : userIds) {
                // 若该用户尚无任何 user_menu，先不强制写（避免覆盖角色权限策略）；
                // 仅追加本菜单；若用户已有 user_menu 记录则一并写入。
                Integer userMenuCount = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_user_menu WHERE user_id = ?",
                        Integer.class, userId);
                if (userMenuCount != null && userMenuCount > 0) {
                    Integer bound = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM sys_user_menu WHERE user_id = ? AND menu_id = ?",
                            Integer.class, userId, menuId);
                    if (bound == null || bound == 0) {
                        jdbcTemplate.update(
                                "INSERT INTO sys_user_menu (user_id, menu_id) VALUES (?, ?)",
                                userId, menuId);
                    }
                } else {
                    // 无用户级菜单时，把其角色改为 FINANCE（若当前为普通 USER），以便看到财务工资明细
                    try {
                        jdbcTemplate.update(
                                "UPDATE sys_user SET role = 'FINANCE' WHERE id = ? AND (role IS NULL OR role = '' OR role = 'USER')",
                                userId);
                    } catch (Exception ignored) {
                        // ignore
                    }
                    Integer bound = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM sys_user_menu WHERE user_id = ? AND menu_id = ?",
                            Integer.class, userId, menuId);
                    if (bound == null || bound == 0) {
                        jdbcTemplate.update(
                                "INSERT INTO sys_user_menu (user_id, menu_id) VALUES (?, ?)",
                                userId, menuId);
                    }
                    // 同时补 home/workbench，避免仅有单菜单无法进后台
                    for (String path : new String[]{"/home", "/workbench"}) {
                        Long mid = null;
                        try {
                            mid = jdbcTemplate.queryForObject(
                                    "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1",
                                    Long.class, path);
                        } catch (Exception ignored) {
                            // ignore
                        }
                        if (mid == null) {
                            continue;
                        }
                        Integer b = jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM sys_user_menu WHERE user_id = ? AND menu_id = ?",
                                Integer.class, userId, mid);
                        if (b == null || b == 0) {
                            jdbcTemplate.update(
                                    "INSERT INTO sys_user_menu (user_id, menu_id) VALUES (?, ?)",
                                    userId, mid);
                        }
                    }
                }
            }
            if (!userIds.isEmpty()) {
                log.info("数据库迁移: 已为康小娟等 {} 人确保工资明细权限", userIds.size());
            }
        } catch (Exception e) {
            log.warn("补齐工资明细菜单跳过/失败: {}", e.getMessage());
        }
    }

    private void ensureInquiryMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Long parentId;
            Integer parentExists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = 'inquiry' AND parent_id = 0",
                    Integer.class);
            if (parentExists == null || parentExists == 0) {
                Integer salesSort = null;
                try {
                    salesSort = jdbcTemplate.queryForObject(
                            "SELECT sort_order FROM sys_menu WHERE path = 'sales' AND parent_id = 0 ORDER BY id LIMIT 1",
                            Integer.class);
                } catch (Exception ignored) {
                    // ignore
                }
                int sort = salesSort != null ? salesSort + 1 : 50;
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                                "VALUES (0, '询价', 'inquiry', 'MailOutlined', 'D', ?, 1, 1)",
                        sort);
                parentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'inquiry' AND parent_id = 0 ORDER BY id DESC LIMIT 1",
                        Long.class);
            } else {
                parentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'inquiry' AND parent_id = 0 ORDER BY id LIMIT 1",
                        Long.class);
            }
            if (parentId == null) {
                return;
            }
            Long listId;
            Integer listExists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/inquiry/list'",
                    Integer.class);
            if (listExists == null || listExists == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                                "VALUES (?, '询价列表', '/inquiry/list', 'UnorderedListOutlined', 'M', 1, 1, 1)",
                        parentId);
                listId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/inquiry/list' ORDER BY id DESC LIMIT 1",
                        Long.class);
            } else {
                listId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/inquiry/list' ORDER BY id LIMIT 1",
                        Long.class);
            }
            bindMenuToBusinessRolesJdbc(parentId);
            bindMenuToBusinessRolesJdbc(listId);
            int hidden = jdbcTemplate.update(
                    "UPDATE sys_menu SET visible = 0 WHERE path = '/system/website-inquiry' AND (visible IS NULL OR visible = 1)");
            if (listId != null || hidden > 0) {
                log.info("数据库迁移: 已确保询价菜单（隐藏旧入口 {} 条）", hidden);
            }
        } catch (Exception e) {
            log.warn("补齐询价菜单跳过/失败: {}", e.getMessage());
        }
    }

    private void bindMenuToBusinessRolesJdbc(Long menuId) {
        if (menuId == null) {
            return;
        }
        List<Long> roleIds = jdbcTemplate.query(
                "SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR')",
                (rs, rowNum) -> rs.getLong("id"));
        for (Long roleId : roleIds) {
            Integer bound = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                    Integer.class, roleId, menuId);
            if (bound == null || bound == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                        roleId, menuId);
            }
        }
    }

    /** 顶层菜单「工作台」：审批待办 / 发起流程入口，紧挨华成攒碳大屏。 */
    private void ensureWorkbenchMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/workbench'",
                    Integer.class);
            if (exists != null && exists > 0) {
                return;
            }
            Integer homeSort = null;
            try {
                homeSort = jdbcTemplate.queryForObject(
                        "SELECT sort_order FROM sys_menu WHERE path = '/home' ORDER BY id LIMIT 1",
                        Integer.class);
            } catch (Exception ignored) {
                // ignore
            }
            int sort = homeSort != null ? homeSort + 1 : 11;
            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                            "VALUES (0, '工作台', '/workbench', 'AppstoreOutlined', 'M', ?, 1, 1)",
                    sort);
            Long menuId = jdbcTemplate.queryForObject(
                    "SELECT id FROM sys_menu WHERE path = '/workbench' ORDER BY id DESC LIMIT 1",
                    Long.class);
            if (menuId == null) {
                return;
            }
            List<Long> roleIds = jdbcTemplate.query(
                    "SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR')",
                    (rs, rowNum) -> rs.getLong("id"));
            for (Long roleId : roleIds) {
                Integer bound = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                        Integer.class, roleId, menuId);
                if (bound == null || bound == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                            roleId, menuId);
                }
            }
            log.info("数据库迁移: 已补回菜单 工作台");
        } catch (Exception e) {
            log.warn("补回工作台菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 顶层菜单：财务、钉钉排到最底部，紧挨系统管理上方。
     */
    private void reorderFinanceDingtalkBeforeSystem() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            int finance = jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 880 WHERE parent_id = 0 AND path = 'finance'");
            int dingtalk = jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 890 WHERE parent_id = 0 AND path = 'dingtalk'");
            int system = jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 900 WHERE parent_id = 0 AND path = 'system'");
            if (finance + dingtalk + system > 0) {
                log.info("数据库迁移: 已将财务/钉钉调整到系统管理上方 (finance={}, dingtalk={}, system={})",
                        finance, dingtalk, system);
            }
        } catch (Exception e) {
            log.warn("调整财务/钉钉菜单顺序失败: {}", e.getMessage());
        }
    }

    /**
     * 顶层菜单：基础排到业务正上方。
     */
    private void reorderBasicBeforeBusiness() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Integer businessSort = null;
            try {
                businessSort = jdbcTemplate.queryForObject(
                        "SELECT sort_order FROM sys_menu WHERE parent_id = 0 AND path = 'business' ORDER BY id LIMIT 1",
                        Integer.class);
            } catch (Exception ignored) {
                // no business menu
            }
            if (businessSort == null) {
                return;
            }
            int basicSort = Math.max(businessSort - 1, 0);
            int updated = jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = ? WHERE parent_id = 0 AND path = 'basic'",
                    basicSort);
            if (updated > 0) {
                log.info("数据库迁移: 已将基础调整到业务上方 (basic.sort_order={}, business.sort_order={})",
                        basicSort, businessSort);
            }
        } catch (Exception e) {
            log.warn("调整基础菜单到业务上方失败: {}", e.getMessage());
        }
    }

    /**
     * 写入金蝶：费用报销/资金使用申请 → 银行流水。
     */
    private void migrateKingdeeWriteMenusToBankStatement() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }

            List<Long> oldIds = new ArrayList<>(jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE path IN (" +
                            "'/business/expense-reimbursement','/business/fund-usage-application'" +
                            ") OR name IN ('费用报销明细','资金使用申请')",
                    (rs, rowNum) -> rs.getLong("id")));
            if (!oldIds.isEmpty()) {
                String idList = oldIds.stream().map(String::valueOf).collect(Collectors.joining(","));
                Integer roleMenuTable = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                        Integer.class);
                if (roleMenuTable != null && roleMenuTable > 0) {
                    jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                }
                jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                log.info("数据库迁移: 已移除钉钉写入金蝶旧菜单 {} 条", oldIds.size());
            }

            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/kingdee/bank-statement'",
                    Integer.class);
            if (exists != null && exists > 0) {
                return;
            }

            Long writeParentId = null;
            try {
                writeParentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'kingdee-write' OR name = '写入金蝶' ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (writeParentId == null) {
                try {
                    Long kingdeeId = jdbcTemplate.queryForObject(
                            "SELECT id FROM sys_menu WHERE path = 'kingdee' OR name = '金蝶' ORDER BY id LIMIT 1",
                            Long.class);
                    if (kingdeeId != null) {
                        jdbcTemplate.update(
                                "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                                        "VALUES (?, '写入金蝶', 'kingdee-write', 'SendOutlined', 'D', 3, 1, 1)",
                                kingdeeId);
                        writeParentId = jdbcTemplate.queryForObject(
                                "SELECT id FROM sys_menu WHERE path = 'kingdee-write' ORDER BY id DESC LIMIT 1",
                                Long.class);
                    }
                } catch (Exception e) {
                    log.warn("创建写入金蝶目录失败: {}", e.getMessage());
                }
            }
            if (writeParentId == null) {
                return;
            }

            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                            "VALUES (?, '银行流水', '/kingdee/bank-statement', 'BankOutlined', 'M', 1, 1, 1)",
                    writeParentId);
            Long menuId = jdbcTemplate.queryForObject(
                    "SELECT id FROM sys_menu WHERE path = '/kingdee/bank-statement' ORDER BY id DESC LIMIT 1",
                    Long.class);
            if (menuId != null) {
                Integer roleTable = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role'",
                        Integer.class);
                Integer roleMenuTable = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                        Integer.class);
                if (roleTable != null && roleTable > 0 && roleMenuTable != null && roleMenuTable > 0) {
                    List<Long> roleIds = jdbcTemplate.query(
                            "SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR','SUPER_ADMIN')",
                            (rs, rowNum) -> rs.getLong("id"));
                    for (Long roleId : roleIds) {
                        Integer bound = jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                                Integer.class, roleId, menuId);
                        if (bound == null || bound == 0) {
                            jdbcTemplate.update(
                                    "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                                    roleId, menuId);
                        }
                    }
                }
            }
            log.info("数据库迁移: 已添加银行流水菜单");
        } catch (Exception e) {
            log.warn("迁移写入金蝶菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 业务菜单：大板车结账 / 散户结账改名 / 大板车付款申请。
     * 顺序：收货 → 异地照片 → 大板结账 → 散户结账 → 大板付款 → 散户付款。
     * 权限：菜单对全部角色开放；有用户级菜单覆盖的账号也一并补上。
     */
    private void migrateFlatbedRetailBusinessMenus() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Long businessId = null;
            try {
                businessId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE (path = 'business' OR name = '业务') AND parent_id = 0 "
                                + "ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (businessId == null) {
                return;
            }
            jdbcTemplate.update(
                    "UPDATE sys_menu SET name = '散户业务结账', sort_order = 4 "
                            + "WHERE path = '/business/settlement' AND parent_id = ?",
                    businessId);
            jdbcTemplate.update(
                    "UPDATE sys_menu SET sort_order = 6 WHERE path = '/business/payment-application' AND parent_id = ?",
                    businessId);
            Long flatbedSettlementId = ensureBusinessChildMenu(
                    businessId, "/business/flatbed-settlement", "大板车业务结账", "CarOutlined", 3);
            Long flatbedPaymentId = ensureBusinessChildMenu(businessId, "/business/flatbed-payment-application",
                    "大板车业务结账付款申请", "PayCircleOutlined", 5);
            grantMenuToAllRolesAndUserOverrides(flatbedSettlementId);
            grantMenuToAllRolesAndUserOverrides(flatbedPaymentId);
            // 业务父菜单也确保各角色可见，避免子菜单有权限但目录被滤掉
            grantMenuToAllRolesAndUserOverrides(businessId);
            log.info("数据库迁移: 已调整大板/散户结账与付款菜单，并开放全部角色/用户级权限");
        } catch (Exception e) {
            log.warn("迁移大板/散户业务菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 确保业务子菜单存在并返回 id。已存在时也会纠正名称/排序/可见性，不再提前 return 跳过授权。
     */
    private Long ensureBusinessChildMenu(Long parentId, String path, String name, String icon, int sortOrder) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_menu WHERE path = ?", Integer.class, path);
        if (exists != null && exists > 0) {
            jdbcTemplate.update(
                    "UPDATE sys_menu SET name = ?, sort_order = ?, parent_id = ?, icon = ?, "
                            + "visible = 1, status = 1 WHERE path = ?",
                    name, sortOrder, parentId, icon, path);
        } else {
            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) "
                            + "VALUES (?,?,?,?, 'M', ?, 1, 1)",
                    parentId, name, path, icon, sortOrder);
        }
        return jdbcTemplate.queryForObject(
                "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1", Long.class, path);
    }

    /** 菜单授权给全部角色；并对已有 sys_user_menu 覆盖的用户补上该菜单。 */
    private void grantMenuToAllRolesAndUserOverrides(Long menuId) {
        if (menuId == null) {
            return;
        }
        List<Long> roleIds = jdbcTemplate.query(
                "SELECT id FROM sys_role",
                (rs, rowNum) -> rs.getLong("id"));
        for (Long roleId : roleIds) {
            Integer bound = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                    Integer.class, roleId, menuId);
            if (bound == null || bound == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)", roleId, menuId);
            }
        }
        Integer userMenuTable = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.TABLES "
                        + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_user_menu'",
                Integer.class);
        if (userMenuTable == null || userMenuTable == 0) {
            return;
        }
        List<Long> userIds = jdbcTemplate.query(
                "SELECT DISTINCT user_id FROM sys_user_menu",
                (rs, rowNum) -> rs.getLong("user_id"));
        for (Long userId : userIds) {
            Integer bound = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_user_menu WHERE user_id = ? AND menu_id = ?",
                    Integer.class, userId, menuId);
            if (bound == null || bound == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_user_menu (user_id, menu_id) VALUES (?, ?)", userId, menuId);
            }
        }
    }

    /** 写入金蝶下增加「台账转字号」菜单 */
    private void migrateRetailTransferMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/kingdee/retail-transfer'",
                    Integer.class);
            if (exists != null && exists > 0) {
                return;
            }
            Long writeParentId = null;
            try {
                writeParentId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = 'kingdee-write' OR name = '写入金蝶' ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (writeParentId == null) {
                return;
            }
            jdbcTemplate.update(
                    "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                            "VALUES (?, '台账转字号', '/kingdee/retail-transfer', 'UserOutlined', 'M', 2, 1, 1)",
                    writeParentId);
            Long menuId = jdbcTemplate.queryForObject(
                    "SELECT id FROM sys_menu WHERE path = '/kingdee/retail-transfer' ORDER BY id DESC LIMIT 1",
                    Long.class);
            if (menuId != null) {
                List<Long> roleIds = jdbcTemplate.query(
                        "SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR','SUPER_ADMIN')",
                        (rs, rowNum) -> rs.getLong("id"));
                for (Long roleId : roleIds) {
                    Integer bound = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                            Integer.class, roleId, menuId);
                    if (bound == null || bound == 0) {
                        jdbcTemplate.update(
                                "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                                roleId, menuId);
                    }
                }
            }
            log.info("数据库迁移: 已添加台账转字号菜单");
        } catch (Exception e) {
            log.warn("迁移台账转字号菜单跳过/失败: {}", e.getMessage());
        }
    }

    /** 将「散户转字号」菜单重命名为「台账转字号」 */
    private void renameRetailTransferMenuToLedgerTransfer() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            int updated = jdbcTemplate.update(
                    "UPDATE sys_menu SET name = '台账转字号' " +
                            "WHERE path = '/kingdee/retail-transfer' AND name = '散户转字号'");
            if (updated > 0) {
                log.info("数据库迁移: 已将散户转字号重命名为台账转字号");
            }
        } catch (Exception e) {
            log.warn("重命名台账转字号菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 去掉侧栏名称前的序号（如「1.业务收货」），菜单和页面保留。
     * 若序号菜单曾被误删，则按原路径补回。
     */
    private void removeNumberedPrefixMenus() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            int renamed = jdbcTemplate.update(
                    "UPDATE sys_menu SET name = REGEXP_REPLACE(name, '^[0-9]+\\\\.', '') " +
                            "WHERE name REGEXP '^[0-9]+\\\\.'");
            if (renamed > 0) {
                log.info("数据库迁移: 已去掉菜单序号前缀 {} 条", renamed);
            }
            ensureMenu("business", "业务收货", "/business/receipt", "ShoppingFilled", 1);
            ensureMenu("production", "过磅同步数据", "/kingdee/voucher", "DatabaseOutlined", 1);
            ensureMenu("production", "过磅查验", "/production/weighing-inspection", "UserOutlined", 2);
            ensureMenu("production", "查验照片", "/production/inspection-photo", "HomeOutlined", 3);
        } catch (Exception e) {
            log.warn("去掉菜单序号前缀跳过/失败: {}", e.getMessage());
        }
    }

    private void ensureMenu(String parentPath, String name, String path, String icon, int sort) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM sys_menu WHERE path = ?",
                Integer.class, path);
        if (exists != null && exists > 0) {
            return;
        }
        Long parentId = jdbcTemplate.queryForObject(
                "SELECT id FROM sys_menu WHERE path = ? ORDER BY id LIMIT 1",
                Long.class, parentPath);
        if (parentId == null) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) " +
                        "VALUES (?, ?, ?, ?, 'M', ?, 1, 1)",
                parentId, name, path, icon, sort);
        Long menuId = jdbcTemplate.queryForObject(
                "SELECT id FROM sys_menu WHERE path = ? ORDER BY id DESC LIMIT 1",
                Long.class, path);
        if (menuId == null) {
            return;
        }
        List<Long> roleIds = jdbcTemplate.query(
                "SELECT id FROM sys_role WHERE code IN ('USER','INSPECTOR')",
                (rs, rowNum) -> rs.getLong("id"));
        for (Long roleId : roleIds) {
            Integer bound = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                    Integer.class, roleId, menuId);
            if (bound == null || bound == 0) {
                jdbcTemplate.update(
                        "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                        roleId, menuId);
            }
        }
        log.info("数据库迁移: 已补回菜单 {}", name);
    }

    /** 下线旧「业务收车统计表」菜单（路径 /business/vehicle-receipt-statistics）。 */
    private void removeVehicleReceiptStatisticsMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            List<Long> ids = jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE path = '/business/vehicle-receipt-statistics' " +
                            "OR name = '业务收车统计表'",
                    (rs, rowNum) -> rs.getLong("id"));
            if (ids.isEmpty()) {
                return;
            }
            String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
            Integer roleMenuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                    Integer.class);
            if (roleMenuTable != null && roleMenuTable > 0) {
                jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
            }
            int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
            log.info("数据库迁移: 已删除业务收车统计表菜单 {} 条", deleted);
        } catch (Exception e) {
            log.warn("清理业务收车统计表菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 业务结账付款申请后增加「业务收车汇总统计」：按过磅日汇总台数/吨位/总价。
     */
    private void ensureVehicleReceiptSummaryMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            Long businessId = null;
            try {
                businessId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE (path = 'business' OR name = '业务') AND parent_id = 0 "
                                + "ORDER BY id LIMIT 1",
                        Long.class);
            } catch (Exception ignored) {
                // ignore
            }
            if (businessId == null) {
                return;
            }
            Long menuId = ensureBusinessChildMenu(
                    businessId,
                    "/business/vehicle-receipt-summary",
                    "业务收车汇总统计",
                    "BarChartOutlined",
                    7);
            grantMenuToAllRolesAndUserOverrides(menuId);
            log.info("数据库迁移: 已确保业务收车汇总统计菜单");
        } catch (Exception e) {
            log.warn("确保业务收车汇总统计菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线「修改价格」：菜单、本地行、简道云镜像与 biz_form 相关数据。
     * 简道云 entryId: 66a1feb91fcd7c001cc5682f
     */
    private void removePriceChangeModule() {
        final String entryId = "66a1feb91fcd7c001cc5682f";
        final String path = "/business/price-change";
        final String bizKey = "price-change";
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path = ? OR name = '修改价格'",
                        (rs, rowNum) -> rs.getLong("id"), path);
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除修改价格菜单 {} 条", deleted);
                }
            }

            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                int rows = jdbcTemplate.update(
                        "DELETE FROM biz_local_store WHERE biz_key IN ('price-change','修改价格')");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除修改价格 biz_local_store {} 条", rows);
                }
            }

            for (String table : new String[]{"biz_process_node", "biz_process_timeline", "biz_record_comment", "biz_data_log"}) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                        Integer.class, table);
                if (exists != null && exists > 0) {
                    int n = jdbcTemplate.update("DELETE FROM " + table + " WHERE biz_key = ?", bizKey);
                    if (n > 0) {
                        log.info("数据库迁移: 已删除修改价格 {} {} 条", table, n);
                    }
                }
            }

            Integer jdyData = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form_data'",
                    Integer.class);
            if (jdyData != null && jdyData > 0) {
                int n = jdbcTemplate.update("DELETE FROM jdy_form_data WHERE entry_id = ?", entryId);
                if (n > 0) {
                    log.info("数据库迁移: 已删除修改价格 jdy_form_data {} 条", n);
                }
            }
            Integer jdyForm = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form'",
                    Integer.class);
            if (jdyForm != null && jdyForm > 0) {
                int n = jdbcTemplate.update(
                        "DELETE FROM jdy_form WHERE entry_id = ? OR form_name = '修改价格'", entryId);
                if (n > 0) {
                    log.info("数据库迁移: 已删除修改价格 jdy_form {} 条", n);
                }
            }

            Integer bizFormTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form'",
                    Integer.class);
            if (bizFormTable != null && bizFormTable > 0) {
                List<Long> formIds = jdbcTemplate.query(
                        "SELECT id FROM biz_form WHERE source_entry_id = ? OR name = '修改价格' " +
                                "OR code IN ('price-change','modify-price')",
                        (rs, rowNum) -> rs.getLong("id"), entryId);
                if (!formIds.isEmpty()) {
                    String formIdList = formIds.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer bizFormData = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form_data'",
                            Integer.class);
                    if (bizFormData != null && bizFormData > 0) {
                        int dataRows = jdbcTemplate.update(
                                "DELETE FROM biz_form_data WHERE form_id IN (" + formIdList + ")");
                        log.info("数据库迁移: 已删除修改价格 biz_form_data {} 条", dataRows);
                    }
                    int forms = jdbcTemplate.update("DELETE FROM biz_form WHERE id IN (" + formIdList + ")");
                    log.info("数据库迁移: 已删除修改价格 biz_form {} 条", forms);
                }
            }
        } catch (Exception e) {
            log.warn("清理修改价格跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线「修改出货价格」：菜单、本地行、简道云镜像与 biz_form 相关数据。
     * 简道云 entryId: 66a2141e6ec2c4211996fbbb
     */
    private void removeModifyShippingPrice() {
        final String entryId = "66a2141e6ec2c4211996fbbb";
        final String path = "/sales/modify-shipping-price";
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path = ? OR name = '修改出货价格'",
                        (rs, rowNum) -> rs.getLong("id"), path);
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除修改出货价格菜单 {} 条", deleted);
                }
            }

            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                int rows = jdbcTemplate.update(
                        "DELETE FROM biz_local_store WHERE biz_key IN (" +
                                "'modify-shipping-price','shipping-price','修改出货价格')");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除修改出货价格 biz_local_store {} 条", rows);
                }
            }

            Integer jdyData = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form_data'",
                    Integer.class);
            if (jdyData != null && jdyData > 0) {
                int n = jdbcTemplate.update("DELETE FROM jdy_form_data WHERE entry_id = ?", entryId);
                if (n > 0) {
                    log.info("数据库迁移: 已删除修改出货价格 jdy_form_data {} 条", n);
                }
            }
            Integer jdyForm = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form'",
                    Integer.class);
            if (jdyForm != null && jdyForm > 0) {
                int n = jdbcTemplate.update(
                        "DELETE FROM jdy_form WHERE entry_id = ? OR form_name = '修改出货价格'", entryId);
                if (n > 0) {
                    log.info("数据库迁移: 已删除修改出货价格 jdy_form {} 条", n);
                }
            }

            Integer bizFormTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form'",
                    Integer.class);
            if (bizFormTable != null && bizFormTable > 0) {
                List<Long> formIds = jdbcTemplate.query(
                        "SELECT id FROM biz_form WHERE source_entry_id = ? OR name = '修改出货价格' " +
                                "OR code IN ('modify-shipping-price','shipping-price')",
                        (rs, rowNum) -> rs.getLong("id"), entryId);
                if (!formIds.isEmpty()) {
                    String formIdList = formIds.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer bizFormData = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form_data'",
                            Integer.class);
                    if (bizFormData != null && bizFormData > 0) {
                        int dataRows = jdbcTemplate.update(
                                "DELETE FROM biz_form_data WHERE form_id IN (" + formIdList + ")");
                        log.info("数据库迁移: 已删除修改出货价格 biz_form_data {} 条", dataRows);
                    }
                    int forms = jdbcTemplate.update("DELETE FROM biz_form WHERE id IN (" + formIdList + ")");
                    log.info("数据库迁移: 已删除修改出货价格 biz_form {} 条", forms);
                }
            }
        } catch (Exception e) {
            log.warn("清理修改出货价格跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线「农机业务」整模块：侧栏菜单、本地行、简道云镜像与 biz_form 相关数据。
     * entryId: 原材料入库/出库、成品入库/出库。
     */
    private void removeAgricultureMachineryModule() {
        final String[] entryIds = {
                "67b58e27968fd6ed2d5ad443",
                "67b58ef198eb089fc1101e83",
                "67b5955e38ab50d18779992e",
                "67b595f2eeea9e44d87de288"
        };
        final String[] bizKeys = {
                "machinery-inbound",
                "machinery-outbound",
                "machinery-stock",
                "finished-product-inbound",
                "finished-product-outbound",
                "finished-remaining"
        };
        final String[] formNames = {
                "原材料-农机入库",
                "原材料-农机出库",
                "原材料-农机剩余库存",
                "农机成品入库",
                "农机成品出库",
                "成品剩余",
                "农机业务"
        };
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path IN (" +
                                "'agriculture'," +
                                "'/agriculture/machinery-inbound'," +
                                "'/agriculture/machinery-outbound'," +
                                "'/agriculture/machinery-stock'," +
                                "'/agriculture/finished-product-inbound'," +
                                "'/agriculture/finished-product-outbound'," +
                                "'/agriculture/finished-remaining'" +
                                ") OR name IN (" +
                                "'农机业务','原材料-农机入库','原材料-农机出库','原材料-农机剩余库存'," +
                                "'农机成品入库','农机成品出库','成品剩余'" +
                                ")",
                        (rs, rowNum) -> rs.getLong("id")));
                // 含子菜单：父级 path=agriculture
                if (!ids.isEmpty()) {
                    String parentList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    List<Long> children = jdbcTemplate.query(
                            "SELECT id FROM sys_menu WHERE parent_id IN (" + parentList + ")",
                            (rs, rowNum) -> rs.getLong("id"));
                    for (Long childId : children) {
                        if (!ids.contains(childId)) {
                            ids.add(childId);
                        }
                    }
                }
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                        log.info("数据库迁移: 已清理农机业务角色菜单关联 {} 条", unbound);
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除农机业务菜单 {} 条", deleted);
                }
            }

            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                String keyList = java.util.Arrays.stream(bizKeys)
                        .map(k -> "'" + k + "'")
                        .collect(Collectors.joining(","));
                int rows = jdbcTemplate.update("DELETE FROM biz_local_store WHERE biz_key IN (" + keyList + ")");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除农机业务 biz_local_store {} 条", rows);
                }
            }

            for (String table : new String[]{"biz_process_node", "biz_process_timeline", "biz_record_comment", "biz_data_log"}) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                        Integer.class, table);
                if (exists != null && exists > 0) {
                    String keyList = java.util.Arrays.stream(bizKeys)
                            .map(k -> "'" + k + "'")
                            .collect(Collectors.joining(","));
                    int n = jdbcTemplate.update("DELETE FROM " + table + " WHERE biz_key IN (" + keyList + ")");
                    if (n > 0) {
                        log.info("数据库迁移: 已删除农机业务 {} {} 条", table, n);
                    }
                }
            }

            Integer jdyData = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form_data'",
                    Integer.class);
            if (jdyData != null && jdyData > 0) {
                for (String entryId : entryIds) {
                    int n = jdbcTemplate.update("DELETE FROM jdy_form_data WHERE entry_id = ?", entryId);
                    if (n > 0) {
                        log.info("数据库迁移: 已删除农机业务 jdy_form_data entry={} {} 条", entryId, n);
                    }
                }
            }
            Integer jdyForm = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form'",
                    Integer.class);
            if (jdyForm != null && jdyForm > 0) {
                String entryIn = java.util.Arrays.stream(entryIds)
                        .map(e -> "'" + e + "'")
                        .collect(Collectors.joining(","));
                String nameIn = java.util.Arrays.stream(formNames)
                        .map(n -> "'" + n + "'")
                        .collect(Collectors.joining(","));
                int n = jdbcTemplate.update(
                        "DELETE FROM jdy_form WHERE entry_id IN (" + entryIn + ") OR form_name IN (" + nameIn + ")");
                if (n > 0) {
                    log.info("数据库迁移: 已删除农机业务 jdy_form {} 条", n);
                }
            }

            Integer bizFormTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form'",
                    Integer.class);
            if (bizFormTable != null && bizFormTable > 0) {
                String entryIn = java.util.Arrays.stream(entryIds)
                        .map(e -> "'" + e + "'")
                        .collect(Collectors.joining(","));
                String keyIn = java.util.Arrays.stream(bizKeys)
                        .map(k -> "'" + k + "'")
                        .collect(Collectors.joining(","));
                String nameIn = java.util.Arrays.stream(formNames)
                        .map(n -> "'" + n + "'")
                        .collect(Collectors.joining(","));
                List<Long> formIds = jdbcTemplate.query(
                        "SELECT id FROM biz_form WHERE source_entry_id IN (" + entryIn + ") " +
                                "OR code IN (" + keyIn + ") OR name IN (" + nameIn + ") " +
                                "OR menu_group = '农机业务'",
                        (rs, rowNum) -> rs.getLong("id"));
                if (!formIds.isEmpty()) {
                    String formIdList = formIds.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer bizFormData = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form_data'",
                            Integer.class);
                    if (bizFormData != null && bizFormData > 0) {
                        int dataRows = jdbcTemplate.update(
                                "DELETE FROM biz_form_data WHERE form_id IN (" + formIdList + ")");
                        log.info("数据库迁移: 已删除农机业务 biz_form_data {} 条", dataRows);
                    }
                    int forms = jdbcTemplate.update("DELETE FROM biz_form WHERE id IN (" + formIdList + ")");
                    log.info("数据库迁移: 已删除农机业务 biz_form {} 条", forms);
                }
            }
        } catch (Exception e) {
            log.warn("清理农机业务跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线「识别」整模块：VIN识别、车辆档案识别。
     * 菜单、简道云镜像与 biz_form 相关数据一并清理。
     * entryId: VIN识别 / 车辆档案识别。
     */
    private void removeRecognitionModule() {
        final String[] entryIds = {
                "662862b4b50583466d931c7a",
                "65fa3de0ece826d5a80f29f5"
        };
        final String[] bizKeys = {
                "vin",
                "vehicle-archive",
                "vin-recognition",
                "vehicle-archive-recognition"
        };
        final String[] formNames = {
                "VIN识别",
                "车辆档案识别",
                "识别"
        };
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path IN (" +
                                "'recognition'," +
                                "'/recognition/vin'," +
                                "'/recognition/vehicle-archive'" +
                                ") OR name IN (" +
                                "'识别','VIN识别','车辆档案识别'" +
                                ")",
                        (rs, rowNum) -> rs.getLong("id")));
                if (!ids.isEmpty()) {
                    String parentList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    List<Long> children = jdbcTemplate.query(
                            "SELECT id FROM sys_menu WHERE parent_id IN (" + parentList + ")",
                            (rs, rowNum) -> rs.getLong("id"));
                    for (Long childId : children) {
                        if (!ids.contains(childId)) {
                            ids.add(childId);
                        }
                    }
                }
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                        log.info("数据库迁移: 已清理识别模块角色菜单关联 {} 条", unbound);
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除识别模块菜单 {} 条", deleted);
                }
            }

            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                String keyList = java.util.Arrays.stream(bizKeys)
                        .map(k -> "'" + k + "'")
                        .collect(Collectors.joining(","));
                int rows = jdbcTemplate.update("DELETE FROM biz_local_store WHERE biz_key IN (" + keyList + ")");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除识别模块 biz_local_store {} 条", rows);
                }
            }

            for (String table : new String[]{"biz_process_node", "biz_process_timeline", "biz_record_comment", "biz_data_log"}) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                        Integer.class, table);
                if (exists != null && exists > 0) {
                    String keyList = java.util.Arrays.stream(bizKeys)
                            .map(k -> "'" + k + "'")
                            .collect(Collectors.joining(","));
                    int n = jdbcTemplate.update("DELETE FROM " + table + " WHERE biz_key IN (" + keyList + ")");
                    if (n > 0) {
                        log.info("数据库迁移: 已删除识别模块 {} {} 条", table, n);
                    }
                }
            }

            Integer jdyData = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form_data'",
                    Integer.class);
            if (jdyData != null && jdyData > 0) {
                for (String entryId : entryIds) {
                    int n = jdbcTemplate.update("DELETE FROM jdy_form_data WHERE entry_id = ?", entryId);
                    if (n > 0) {
                        log.info("数据库迁移: 已删除识别模块 jdy_form_data entry={} {} 条", entryId, n);
                    }
                }
            }
            Integer jdyForm = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jdy_form'",
                    Integer.class);
            if (jdyForm != null && jdyForm > 0) {
                String entryIn = java.util.Arrays.stream(entryIds)
                        .map(e -> "'" + e + "'")
                        .collect(Collectors.joining(","));
                String nameIn = java.util.Arrays.stream(formNames)
                        .map(n -> "'" + n + "'")
                        .collect(Collectors.joining(","));
                int n = jdbcTemplate.update(
                        "DELETE FROM jdy_form WHERE entry_id IN (" + entryIn + ") OR form_name IN (" + nameIn + ")");
                if (n > 0) {
                    log.info("数据库迁移: 已删除识别模块 jdy_form {} 条", n);
                }
            }

            Integer bizFormTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form'",
                    Integer.class);
            if (bizFormTable != null && bizFormTable > 0) {
                String entryIn = java.util.Arrays.stream(entryIds)
                        .map(e -> "'" + e + "'")
                        .collect(Collectors.joining(","));
                String keyIn = java.util.Arrays.stream(bizKeys)
                        .map(k -> "'" + k + "'")
                        .collect(Collectors.joining(","));
                String nameIn = java.util.Arrays.stream(formNames)
                        .map(n -> "'" + n + "'")
                        .collect(Collectors.joining(","));
                List<Long> formIds = jdbcTemplate.query(
                        "SELECT id FROM biz_form WHERE source_entry_id IN (" + entryIn + ") " +
                                "OR code IN (" + keyIn + ") OR name IN (" + nameIn + ") " +
                                "OR menu_group = '识别'",
                        (rs, rowNum) -> rs.getLong("id"));
                if (!formIds.isEmpty()) {
                    String formIdList = formIds.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer bizFormData = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form_data'",
                            Integer.class);
                    if (bizFormData != null && bizFormData > 0) {
                        int dataRows = jdbcTemplate.update(
                                "DELETE FROM biz_form_data WHERE form_id IN (" + formIdList + ")");
                        log.info("数据库迁移: 已删除识别模块 biz_form_data {} 条", dataRows);
                    }
                    int forms = jdbcTemplate.update("DELETE FROM biz_form WHERE id IN (" + formIdList + ")");
                    log.info("数据库迁移: 已删除识别模块 biz_form {} 条", forms);
                }
            }
        } catch (Exception e) {
            log.warn("清理识别模块跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线手续模块三项：回收证明作废台账、欧海手续详情、回收证明统计看板。
     * 均为前端 mock 页，无独立业务表；仅清理 sys_menu / sys_role_menu。
     */
    private void removeRetiredProcedureMenus() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE path IN (" +
                            "'/agriculture/recycle-certificate-void'," +
                            "'/agriculture/ouhai-formalities'," +
                            "'/agriculture/recycle-statistics'" +
                            ") OR name IN (" +
                            "'回收证明作废台账','欧海手续详情','回收证明统计看板'" +
                            ")",
                    (rs, rowNum) -> rs.getLong("id")));
            if (ids.isEmpty()) {
                return;
            }
            String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
            Integer roleMenuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                    Integer.class);
            if (roleMenuTable != null && roleMenuTable > 0) {
                int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                log.info("数据库迁移: 已清理作废/欧海/统计看板角色菜单关联 {} 条", unbound);
            }
            int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
            log.info("数据库迁移: 已删除作废/欧海/统计看板菜单 {} 条", deleted);
        } catch (Exception e) {
            log.warn("清理作废/欧海/统计看板菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 下线「议价-库存台账」整模块：侧栏目录及子菜单、出入库本地单据、biz_form 分组。
     * 无独立库存业务表；简道云镜像 jdy_* 仍由其它模块共用，不在此删除。
     */
    private void removePricingInventoryModule() {
        final String[] bizKeys = {
                "product-inbound",
                "product-outbound",
                "other-inbound",
                "other-outbound"
        };
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path IN (" +
                                "'pricing-inventory'," +
                                "'open-pricing-inventory'," +
                                "'/part/part-stock'," +
                                "'/part/part-info-customer'," +
                                "'/finance/inventory-ledger'," +
                                "'/inventory/ledger'," +
                                "'/inventory/statistics'," +
                                "'/inventory/product-info'," +
                                "'/inventory/finished-product'," +
                                "'/inventory/warehouse-info'," +
                                "'/inventory/dashboard'," +
                                "'/inventory/product-inbound'," +
                                "'/inventory/product-outbound'," +
                                "'/inventory/other-inbound'," +
                                "'/inventory/other-outbound'," +
                                "'/inventory/inout-statistics'," +
                                "'/dashboard/inventory-statistics'" +
                                ") OR name IN (" +
                                "'议价-库存台账','打开议价端库存台账','配件库存','配件客户信息'," +
                                "'出入库台账','库存台账','出入库统计','产成品产品信息','成品产品信息'," +
                                "'仓库信息','产成品入库单','产成品出库单','其他入库单','其他出库单'" +
                                ")",
                        (rs, rowNum) -> rs.getLong("id")));
                if (!ids.isEmpty()) {
                    String parentList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    List<Long> children = jdbcTemplate.query(
                            "SELECT id FROM sys_menu WHERE parent_id IN (" + parentList + ")",
                            (rs, rowNum) -> rs.getLong("id"));
                    for (Long childId : children) {
                        if (!ids.contains(childId)) {
                            ids.add(childId);
                        }
                    }
                }
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                        log.info("数据库迁移: 已清理议价-库存台账角色菜单关联 {} 条", unbound);
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除议价-库存台账菜单 {} 条", deleted);
                }
            }

            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                String keyList = java.util.Arrays.stream(bizKeys)
                        .map(k -> "'" + k + "'")
                        .collect(Collectors.joining(","));
                int rows = jdbcTemplate.update("DELETE FROM biz_local_store WHERE biz_key IN (" + keyList + ")");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除议价-库存台账 biz_local_store {} 条", rows);
                }
            }

            for (String table : new String[]{"biz_process_node", "biz_process_timeline", "biz_record_comment", "biz_data_log"}) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.TABLES " +
                                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                        Integer.class, table);
                if (exists != null && exists > 0) {
                    String keyList = java.util.Arrays.stream(bizKeys)
                            .map(k -> "'" + k + "'")
                            .collect(Collectors.joining(","));
                    int n = jdbcTemplate.update("DELETE FROM " + table + " WHERE biz_key IN (" + keyList + ")");
                    if (n > 0) {
                        log.info("数据库迁移: 已删除议价-库存台账 {} {} 条", table, n);
                    }
                }
            }

            Integer bizForm = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_form'",
                    Integer.class);
            if (bizForm != null && bizForm > 0) {
                int updated = jdbcTemplate.update(
                        "UPDATE biz_form SET menu_group = '其他' WHERE menu_group = '议价-库存台账'");
                if (updated > 0) {
                    log.info("数据库迁移: 已重置议价-库存台账 biz_form.menu_group {} 条", updated);
                }
            }
        } catch (Exception e) {
            log.warn("清理议价-库存台账跳过/失败: {}", e.getMessage());
        }
    }

    /** 下线「维修工单」：菜单 + biz_local_store 行数据（无独立业务表）。 */
    private void removeRepairWorkOrderMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path IN (" +
                                "'/production/repair-work-order','/business/repair-work-order'" +
                                ") OR name = '维修工单'",
                        (rs, rowNum) -> rs.getLong("id"));
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除维修工单菜单 {} 条", deleted);
                }
            }
            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                int rows = jdbcTemplate.update(
                        "DELETE FROM biz_local_store WHERE biz_key = 'repair-work-order'");
                if (rows > 0) {
                    log.info("数据库迁移: 已删除维修工单 biz_local_store {} 条", rows);
                }
            }
        } catch (Exception e) {
            log.warn("清理维修工单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 移除已废弃的 OA / 简道云同步侧栏菜单。
     */
    private void removeRetiredOaMenus() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE name IN (" +
                            "'简道云同步','我的待办','我发起的','我处理的','抄送我的'" +
                            ") OR path IN (" +
                            "'/jdy/sync','todo','initiated','processed','copied'," +
                            "'/inspection/todo','/inspection/initiated','/inspection/processed','/inspection/copied'" +
                            ")",
                    (rs, rowNum) -> rs.getLong("id")));
            if (ids.isEmpty()) {
                return;
            }
            String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
            Integer roleMenuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                    Integer.class);
            if (roleMenuTable != null && roleMenuTable > 0) {
                int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                log.info("数据库迁移: 已清理 OA/简道云角色菜单关联 {} 条", unbound);
            }
            int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
            log.info("数据库迁移: 已删除 OA/简道云菜单 {} 条", deleted);
        } catch (Exception e) {
            log.warn("清理 OA/简道云菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 删除已下线的 OA 流程抄送表。
     * 注意：jdy_* 镜像表仍在使用，禁止在此 DROP。
     */
    private void dropRetiredOaJdyArtifacts() {
        dropTableIfExists("biz_flow_cc");
    }

    /** 业务收货/过磅/议价等依赖的简道云本地镜像表。 */
    private void ensureJdyMirrorTables() {
        createTableIfMissing("jdy_form",
                "CREATE TABLE jdy_form (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "app_id VARCHAR(64) NOT NULL, " +
                        "entry_id VARCHAR(64) NOT NULL, " +
                        "form_name VARCHAR(256), " +
                        "status INT DEFAULT 1, " +
                        "data_count INT DEFAULT 0, " +
                        "last_sync_at TIMESTAMP NULL, " +
                        "last_sync_message VARCHAR(512), " +
                        "widget_schema LONGTEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_jdy_form_entry (app_id, entry_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("jdy_form_data",
                "CREATE TABLE jdy_form_data (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "app_id VARCHAR(64) NOT NULL, " +
                        "entry_id VARCHAR(64) NOT NULL, " +
                        "data_id VARCHAR(64) NOT NULL, " +
                        "form_name VARCHAR(256), " +
                        "creator_name VARCHAR(128), " +
                        "creator_username VARCHAR(128), " +
                        "jdy_create_time VARCHAR(64), " +
                        "jdy_update_time VARCHAR(64), " +
                        "submit_date VARCHAR(16), " +
                        "raw_data LONGTEXT, " +
                        "synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_jdy_form_data (app_id, entry_id, data_id), " +
                        "INDEX idx_jdy_form_data_entry (entry_id), " +
                        "INDEX idx_jdy_form_data_synced (synced_at)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("jdy_pricing_form",
                "CREATE TABLE jdy_pricing_form (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "app_id VARCHAR(64) NOT NULL, " +
                        "entry_id VARCHAR(64) NOT NULL, " +
                        "form_name VARCHAR(256), " +
                        "status INT DEFAULT 1, " +
                        "data_count INT DEFAULT 0, " +
                        "last_sync_at TIMESTAMP NULL, " +
                        "last_sync_message VARCHAR(512), " +
                        "widget_schema LONGTEXT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_jdy_pricing_form_entry (app_id, entry_id)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("jdy_pricing_form_data",
                "CREATE TABLE jdy_pricing_form_data (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "app_id VARCHAR(64) NOT NULL, " +
                        "entry_id VARCHAR(64) NOT NULL, " +
                        "data_id VARCHAR(64) NOT NULL, " +
                        "form_name VARCHAR(256), " +
                        "creator_name VARCHAR(128), " +
                        "creator_username VARCHAR(128), " +
                        "jdy_create_time VARCHAR(64), " +
                        "jdy_update_time VARCHAR(64), " +
                        "submit_date VARCHAR(16), " +
                        "raw_data LONGTEXT, " +
                        "synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_jdy_pricing_form_data (app_id, entry_id, data_id), " +
                        "INDEX idx_jdy_pricing_form_data_entry (entry_id), " +
                        "INDEX idx_jdy_pricing_form_data_synced (synced_at)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("jdy_sync_log",
                "CREATE TABLE jdy_sync_log (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "sync_type VARCHAR(32), " +
                        "entry_id VARCHAR(64), " +
                        "form_name VARCHAR(256), " +
                        "form_count INT, " +
                        "success_forms INT, " +
                        "failed_forms INT, " +
                        "upserted_rows INT, " +
                        "message VARCHAR(1024), " +
                        "status VARCHAR(32), " +
                        "started_at TIMESTAMP NULL, " +
                        "finished_at TIMESTAMP NULL, " +
                        "INDEX idx_jdy_sync_log_started (started_at)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        createTableIfMissing("jdy_dashboard_snapshot",
                "CREATE TABLE jdy_dashboard_snapshot (" +
                        "id BIGINT AUTO_INCREMENT PRIMARY KEY, " +
                        "snapshot_key VARCHAR(128) NOT NULL, " +
                        "year INT, " +
                        "payload LONGTEXT, " +
                        "source_form_count BIGINT, " +
                        "source_data_count BIGINT, " +
                        "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, " +
                        "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " +
                        "UNIQUE KEY uk_jdy_dashboard_snapshot (snapshot_key, year)" +
                        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        addColumnIfMissing("jdy_form", "widget_schema", "LONGTEXT");
        addColumnIfMissing("jdy_pricing_form", "widget_schema", "LONGTEXT");
        addColumnIfMissing("jdy_form_data", "submit_date", "VARCHAR(16)");
        addColumnIfMissing("jdy_pricing_form_data", "submit_date", "VARCHAR(16)");
        ensureSalesStatisticsViews();
        ensureDashboardQueryIndexes();
    }

    /** 大屏按 entry + 提交日聚合的索引，避免全表扫描；并回填空 submit_date 以便走索引。 */
    private void ensureDashboardQueryIndexes() {
        createIndexIfMissing("jdy_form_data", "idx_jdy_form_data_entry_submit",
                "CREATE INDEX idx_jdy_form_data_entry_submit ON jdy_form_data (entry_id, submit_date)");
        createIndexIfMissing("jdy_pricing_form_data", "idx_jdy_pricing_form_data_entry_submit",
                "CREATE INDEX idx_jdy_pricing_form_data_entry_submit ON jdy_pricing_form_data (entry_id, submit_date)");
        backfillSubmitDateIfMissing("jdy_form_data");
        backfillSubmitDateIfMissing("jdy_pricing_form_data");
    }

    private void backfillSubmitDateIfMissing(String table) {
        try {
            jdbcTemplate.update(
                    "UPDATE " + table + " SET submit_date = LEFT(jdy_create_time, 10) "
                            + "WHERE (submit_date IS NULL OR submit_date = '') "
                            + "AND jdy_create_time IS NOT NULL AND CHAR_LENGTH(jdy_create_time) >= 10");
        } catch (Exception ignored) {
            // 回填失败不影响启动；大屏查询仍可按 submit_date 过滤已有数据
        }
    }

    /**
     * 成品/配件销售统计视图：以台账为准汇总本日/本月/本年（与简道云口径一致，避免审批+台账双计）。
     */
    private void ensureSalesStatisticsViews() {
        try {
            try {
                jdbcTemplate.execute("DROP VIEW IF EXISTS v_sales_raw");
            } catch (Exception ignored) {
                // optional cleanup
            }
            jdbcTemplate.execute(
                    "CREATE OR REPLACE VIEW v_sales_line AS "
                            + "SELECT src.entry_id, "
                            + "CASE src.entry_id "
                            + "WHEN '663b3b4ad1a1f61d38420867' THEN 'finished-product-ledger' "
                            + "WHEN '67b585f3e7521f1d18cd0cf2' THEN 'part-ledger' "
                            + "ELSE src.entry_id END AS biz_key, "
                            + "CASE "
                            + "WHEN src.entry_id = '663b3b4ad1a1f61d38420867' THEN 'finished' "
                            + "WHEN src.entry_id = '67b585f3e7521f1d18cd0cf2' THEN 'part' "
                            + "ELSE 'other' END AS sales_type, "
                            + "src.data_id, src.app_id, "
                            + "COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.category')),''),"
                            + "NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.category')),'null'),'其他') AS product_name, "
                            + "COALESCE("
                            + "CASE WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data,'$.net_weight')) IN ('INTEGER','DOUBLE','DECIMAL') "
                            + "THEN CAST(JSON_EXTRACT(src.raw_data,'$.net_weight') AS DECIMAL(18,6)) ELSE NULL END,"
                            + "CASE WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data,'$._widget_1747795452009')) IN ('INTEGER','DOUBLE','DECIMAL') "
                            + "THEN CAST(JSON_EXTRACT(src.raw_data,'$._widget_1747795452009') AS DECIMAL(18,6)) ELSE NULL END,"
                            + "CASE WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data,'$._widget_1747795479048')) IN ('INTEGER','DOUBLE','DECIMAL') "
                            + "THEN CAST(JSON_EXTRACT(src.raw_data,'$._widget_1747795479048') AS DECIMAL(18,6)) ELSE NULL END,"
                            + "0) AS net_weight, "
                            + "COALESCE("
                            + "CASE WHEN JSON_TYPE(JSON_EXTRACT(src.raw_data,'$.total_price')) IN ('INTEGER','DOUBLE','DECIMAL') "
                            + "THEN CAST(JSON_EXTRACT(src.raw_data,'$.total_price') AS DECIMAL(18,2)) ELSE NULL END,"
                            + "0) AS total_price, "
                            + "COALESCE("
                            + "DATE(CONVERT_TZ(STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.ales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00')),"
                            + "DATE(CONVERT_TZ(STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.sales_date')),''),'null'),19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00')),"
                            + "STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.ales_date')),''),'null'),10),'%Y-%m-%d'),"
                            + "STR_TO_DATE(LEFT(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(src.raw_data,'$.sales_date')),''),'null'),10),'%Y-%m-%d'),"
                            + "STR_TO_DATE(src.submit_date,'%Y-%m-%d'),"
                            + "STR_TO_DATE(LEFT(src.jdy_create_time,10),'%Y-%m-%d')"
                            + ") AS biz_date "
                            + "FROM ("
                            + "SELECT app_id, entry_id, data_id, raw_data, submit_date, jdy_create_time FROM jdy_form_data "
                            + "WHERE entry_id IN ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2') "
                            + "UNION ALL "
                            + "SELECT app_id, entry_id, data_id, raw_data, submit_date, jdy_create_time FROM jdy_pricing_form_data "
                            + "WHERE entry_id IN ('663b3b4ad1a1f61d38420867','67b585f3e7521f1d18cd0cf2')"
                            + ") src");

            createPeriodStatView("v_finished_sales_stat_today", "finished", "day");
            createPeriodStatView("v_finished_sales_stat_month", "finished", "month");
            createPeriodStatView("v_finished_sales_stat_year", "finished", "year");
            createPeriodStatView("v_part_sales_stat_today", "part", "day");
            createPeriodStatView("v_part_sales_stat_month", "part", "month");
            createPeriodStatView("v_part_sales_stat_year", "part", "year");
            log.info("数据库迁移: 成品/配件销售统计视图已就绪");
        } catch (Exception e) {
            log.warn("创建销售统计视图跳过/失败: {}", e.getMessage());
        }
    }

    private void createPeriodStatView(String viewName, String salesType, String period) {
        String dateFilter;
        if ("day".equals(period)) {
            dateFilter = "biz_date = CURDATE()";
        } else if ("month".equals(period)) {
            dateFilter = "biz_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01') "
                    + "AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)";
        } else {
            dateFilter = "biz_date >= DATE_FORMAT(CURDATE(), '%Y-01-01') "
                    + "AND biz_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-01-01'), INTERVAL 1 YEAR)";
        }
        jdbcTemplate.execute(
                "CREATE OR REPLACE VIEW `" + viewName + "` AS "
                        + "SELECT product_name, "
                        + "ROUND(SUM(net_weight), 6) AS net_weight, "
                        + "ROUND(SUM(total_price), 2) AS total_price "
                        + "FROM v_sales_line "
                        + "WHERE sales_type = '" + salesType + "' AND " + dateFilter + " "
                        + "GROUP BY product_name");
    }

    /** 删除未使用的低代码附属表（版本/ACL/打印/看板）。 */
    private void dropRetiredPlatformSatellites() {
        String[] tables = {
                "biz_form_version",
                "biz_form_acl",
                "biz_print_template",
                "biz_dashboard"
        };
        for (String table : tables) {
            dropTableIfExists(table);
        }
    }

    /** 删除 Flowable 自动建表（已下线流程引擎）。 */
    private void dropFlowableTables() {
        try {
            List<String> tables = jdbcTemplate.query(
                    "SELECT TABLE_NAME FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() "
                            + "AND (TABLE_NAME LIKE 'act\\_%' OR TABLE_NAME LIKE 'flw\\_%' "
                            + "OR TABLE_NAME LIKE 'ACT\\_%' OR TABLE_NAME LIKE 'FLW\\_%')",
                    (rs, rowNum) -> rs.getString(1));
            for (String table : tables) {
                dropTableIfExists(table);
            }
            if (!tables.isEmpty()) {
                log.info("数据库迁移: 已清理 Flowable 相关表 {} 张", tables.size());
            }
        } catch (Exception e) {
            log.warn("清理 Flowable 表跳过/失败: {}", e.getMessage());
        }
    }

    private void dropTableIfExists(String table) {
        try {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                    Integer.class, table);
            if (count == null || count == 0) {
                return;
            }
            jdbcTemplate.execute("DROP TABLE IF EXISTS `" + table + "`");
            log.info("数据库迁移: 已删除废弃表 {}", table);
        } catch (Exception e) {
            log.warn("删除废弃表 {} 跳过/失败: {}", table, e.getMessage());
        }
    }

    /**
     * 收车实例新增「收车数据大屏」(/home/receipt)，与华成攒碳合屏并列；议价实例不创建。
     */
    private void ensureReceiptOnlyDashboardMenu() {
        try {
            boolean pricing = StringUtils.hasText(primarySource)
                    && ("pricing".equalsIgnoreCase(primarySource.trim()) || "议价".equals(primarySource.trim()));
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            if (pricing) {
                List<Long> ids = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path = '/home/receipt'",
                        (rs, rowNum) -> rs.getLong("id"));
                if (ids.isEmpty()) {
                    return;
                }
                String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                try {
                    jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                    jdbcTemplate.update("DELETE FROM sys_user_menu WHERE menu_id IN (" + idList + ")");
                } catch (Exception ignored) {
                    // ignore
                }
                int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                if (deleted > 0) {
                    log.info("数据库迁移: 议价实例已移除收车数据大屏菜单 {} 条", deleted);
                }
                return;
            }

            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM sys_menu WHERE path = '/home/receipt'",
                    Integer.class);
            Long menuId;
            if (exists == null || exists == 0) {
                Integer homeOrder = 10;
                try {
                    homeOrder = jdbcTemplate.queryForObject(
                            "SELECT sort_order FROM sys_menu WHERE path = '/home' ORDER BY id LIMIT 1",
                            Integer.class);
                } catch (Exception ignored) {
                    // ignore
                }
                int sort = (homeOrder == null ? 10 : homeOrder) + 1;
                jdbcTemplate.update(
                        "INSERT INTO sys_menu (parent_id, name, path, icon, menu_type, sort_order, visible, status) "
                                + "VALUES (0, '收车数据大屏', '/home/receipt', 'DashboardOutlined', 'M', ?, 1, 1)",
                        sort);
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/home/receipt' ORDER BY id DESC LIMIT 1",
                        Long.class);
                log.info("数据库迁移: 已添加收车数据大屏菜单");
            } else {
                menuId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_menu WHERE path = '/home/receipt' ORDER BY id LIMIT 1",
                        Long.class);
                jdbcTemplate.update(
                        "UPDATE sys_menu SET name = '收车数据大屏', visible = 1, status = 1 WHERE path = '/home/receipt'");
            }
            if (menuId == null) {
                return;
            }
            // 与华成攒碳大屏绑定同一批角色
            List<Long> roleIds = jdbcTemplate.query(
                    "SELECT DISTINCT rm.role_id FROM sys_role_menu rm "
                            + "INNER JOIN sys_menu m ON m.id = rm.menu_id WHERE m.path = '/home'",
                    (rs, rowNum) -> rs.getLong("role_id"));
            if (roleIds.isEmpty()) {
                roleIds = jdbcTemplate.query(
                        "SELECT id FROM sys_role WHERE code IN ('SUPER_ADMIN','ADMIN')",
                        (rs, rowNum) -> rs.getLong("id"));
            }
            for (Long roleId : roleIds) {
                Integer bound = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role_menu WHERE role_id = ? AND menu_id = ?",
                        Integer.class, roleId, menuId);
                if (bound == null || bound == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)",
                            roleId, menuId);
                }
            }
        } catch (Exception e) {
            log.warn("确保收车数据大屏菜单跳过/失败: {}", e.getMessage());
        }
    }

    private boolean isPricingPrimary() {
        return StringUtils.hasText(primarySource)
                && ("pricing".equalsIgnoreCase(primarySource.trim()) || "议价".equals(primarySource.trim()));
    }

    /**
     * 议价实例不提供客服聊天：隐藏「客服中心」及工作台菜单（同步收车菜单后也会生效）。
     */
    private void hideCustomerServiceMenusForPricing() {
        if (!isPricingPrimary()) {
            return;
        }
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            int n = jdbcTemplate.update(
                    "UPDATE sys_menu SET visible = 0 "
                            + "WHERE (path = 'customer-service' OR path LIKE '/customer-service%') "
                            + "AND (visible IS NULL OR visible = 1)");
            if (n > 0) {
                log.info("数据库迁移: 议价实例已隐藏客服聊天菜单 {} 条", n);
            }
        } catch (Exception e) {
            log.warn("隐藏议价客服菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 议价实例：/home 改为「议价数据大屏」（本端数据，非华成攒碳合屏）。
     * 收车实例：恢复「华成攒碳大屏」。
     */
    private void alignDashboardMenuForPrimarySource() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            boolean pricing = isPricingPrimary();
            if (pricing) {
                int n = jdbcTemplate.update(
                        "UPDATE sys_menu SET name = '议价数据大屏' "
                                + "WHERE path = '/home' AND name IN ('华成攒碳大屏', '总部大屏', '华成攒碳 · 经营可视大屏')");
                if (n > 0) {
                    log.info("数据库迁移: 议价实例已将 /home 菜单更名为议价数据大屏（{} 条）", n);
                }
            } else {
                int n = jdbcTemplate.update(
                        "UPDATE sys_menu SET name = '华成攒碳大屏' "
                                + "WHERE path = '/home' AND name IN ('议价数据大屏', '总部大屏')");
                if (n > 0) {
                    log.info("数据库迁移: 收车实例已将 /home 菜单恢复为华成攒碳大屏（{} 条）", n);
                }
            }
        } catch (Exception e) {
            log.warn("对齐大屏菜单名称跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 移除重复的「总部大屏」菜单，统一保留「华成攒碳大屏」(/home)。
     */
    private void removeHeadquartersDashboardMenu() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            List<Long> ids = jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE path = '/headquarters-dashboard' OR name = '总部大屏'",
                    (rs, rowNum) -> rs.getLong("id"));
            if (ids.isEmpty()) {
                return;
            }
            String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
            Integer roleMenuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                    Integer.class);
            if (roleMenuTable != null && roleMenuTable > 0) {
                int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                log.info("数据库迁移: 已清理总部大屏角色菜单关联 {} 条", unbound);
            }
            int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
            log.info("数据库迁移: 已删除总部大屏菜单 {} 条", deleted);
        } catch (Exception e) {
            log.warn("清理总部大屏菜单跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 移除「展示看板」目录及其子菜单（不影响华成攒碳大屏等共用能力）。
     */
    private void removeDisplayDashboardMenus() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable == null || menuTable == 0) {
                return;
            }
            List<Long> ids = new ArrayList<>(jdbcTemplate.query(
                    "SELECT id FROM sys_menu WHERE name = '展示看板' OR path IN (" +
                            "'dashboard', " +
                            "'/dashboard/business-overview', " +
                            "'/dashboard/business-staff', " +
                            "'/dashboard/vehicle-query', " +
                            "'/dashboard/disassembly-dashboard'" +
                            ")",
                    (rs, rowNum) -> rs.getLong("id")));
            if (!ids.isEmpty()) {
                String inClause = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                List<Long> childIds = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE parent_id IN (" + inClause + ")",
                        (rs, rowNum) -> rs.getLong("id"));
                for (Long childId : childIds) {
                    if (!ids.contains(childId)) {
                        ids.add(childId);
                    }
                }
            }
            if (ids.isEmpty()) {
                return;
            }
            String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
            Integer roleMenuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                    Integer.class);
            if (roleMenuTable != null && roleMenuTable > 0) {
                int unbound = jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                log.info("数据库迁移: 已清理展示看板角色菜单关联 {} 条", unbound);
            }
            int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
            log.info("数据库迁移: 已删除展示看板菜单 {} 条", deleted);
        } catch (Exception e) {
            log.warn("清理展示看板菜单跳过/失败: {}", e.getMessage());
        }
    }

    /** 下线基础资料「仓库」：菜单、字典和本地行一并删除。 */
    private void removeWarehouseMaster() {
        try {
            Integer menuTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_menu'",
                    Integer.class);
            if (menuTable != null && menuTable > 0) {
                List<Long> ids = jdbcTemplate.query(
                        "SELECT id FROM sys_menu WHERE path = '/basic/warehouse' OR (name = '仓库' AND path LIKE '%warehouse%')",
                        (rs, rowNum) -> rs.getLong("id"));
                if (!ids.isEmpty()) {
                    String idList = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
                    Integer roleMenuTable = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM information_schema.TABLES " +
                                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_role_menu'",
                            Integer.class);
                    if (roleMenuTable != null && roleMenuTable > 0) {
                        jdbcTemplate.update("DELETE FROM sys_role_menu WHERE menu_id IN (" + idList + ")");
                    }
                    int deleted = jdbcTemplate.update("DELETE FROM sys_menu WHERE id IN (" + idList + ")");
                    log.info("数据库迁移: 已删除仓库菜单 {} 条", deleted);
                }
            }
            Integer dictItem = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_dict_item'",
                    Integer.class);
            if (dictItem != null && dictItem > 0) {
                int items = jdbcTemplate.update(
                        "DELETE FROM sys_dict_item WHERE type_code = 'warehouse' OR type_code = 'form:66f8b152abee705881eec3a5'");
                log.info("数据库迁移: 已删除仓库字典项 {} 条", items);
            }
            Integer dictType = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sys_dict_type'",
                    Integer.class);
            if (dictType != null && dictType > 0) {
                jdbcTemplate.update(
                        "DELETE FROM sys_dict_type WHERE code = 'warehouse' OR code = 'form:66f8b152abee705881eec3a5' OR entry_id = '66f8b152abee705881eec3a5'");
            }
            Integer local = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_local_store'",
                    Integer.class);
            if (local != null && local > 0) {
                jdbcTemplate.update("DELETE FROM biz_local_store WHERE biz_key = 'warehouse'");
            }
        } catch (Exception e) {
            log.warn("清理仓库基础资料跳过/失败: {}", e.getMessage());
        }
    }

    private void addColumnIfMissing(String table, String column, String definition) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.COLUMNS " +
                        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
                Integer.class, table, column);
        if (count != null && count > 0) {
            return;
        }
        jdbcTemplate.execute("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition);
        log.info("数据库迁移: {}.{} 已添加", table, column);
    }

    private void createIndexIfMissing(String table, String indexName, String ddl) {
        try {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.STATISTICS "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?",
                    Integer.class, table, indexName);
            if (count != null && count > 0) {
                return;
            }
            jdbcTemplate.execute(ddl);
            log.info("数据库迁移: 索引 {}.{} 已创建", table, indexName);
        } catch (Exception e) {
            log.warn("创建索引 {}.{} 跳过/失败: {}", table, indexName, e.getMessage());
        }
    }

    private void createTableIfMissing(String table, String ddl) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.TABLES " +
                        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                Integer.class, table);
        if (count != null && count > 0) {
            return;
        }
        jdbcTemplate.execute(ddl);
        log.info("数据库迁移: 表 {} 已创建", table);
    }

    /**
     * 散户付款申请首节点（财务审核）需赵彩虹收到待办/工作通知：昵称匹配则绑定 FINANCE 角色。
     */
    private void ensureZhaoCaihongFinanceRole() {
        try {
            Long financeRoleId;
            try {
                financeRoleId = jdbcTemplate.queryForObject(
                        "SELECT id FROM sys_role WHERE code = 'FINANCE' LIMIT 1", Long.class);
            } catch (Exception e) {
                return;
            }
            if (financeRoleId == null) {
                return;
            }
            List<Long> userIds = jdbcTemplate.query(
                    "SELECT id FROM sys_user WHERE (nickname LIKE '%赵彩虹%' OR username LIKE '%赵彩虹%') "
                            + "AND (status IS NULL OR status = 1)",
                    (rs, i) -> rs.getLong(1));
            if (userIds.isEmpty()) {
                log.info("数据库迁移: 未找到用户「赵彩虹」，跳过 FINANCE 绑定（需钉钉同步后重跑）");
                return;
            }
            int bound = 0;
            for (Long userId : userIds) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_user_role WHERE user_id = ? AND role_id = ?",
                        Integer.class, userId, financeRoleId);
                if (exists == null || exists == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_user_role (user_id, role_id) VALUES (?,?)",
                            userId, financeRoleId);
                    bound++;
                }
            }
            if (bound > 0) {
                log.info("数据库迁移: 已为赵彩虹等 {} 人绑定 FINANCE 角色", bound);
            }
        } catch (Exception e) {
            log.warn("绑定赵彩虹 FINANCE 角色跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 付款申请审批角色 + 节点审批人映射；并将 SUPER_ADMIN 用户挂到审批角色便于联调。
     */
    private void seedPaymentApprovalRolesAndAssignees() {
        try {
            Object[][] roles = {
                    {"FINANCE", "财务审核", "付款申请财务审核岗"},
                    {"CFO", "财务总监", "付款申请财务总监岗"},
                    {"VICE_GM", "副总经理", "付款申请副总经理岗"},
                    {"GM", "总经理", "付款申请总经理岗"},
                    {"GC_GM", "共成总经理", "付款申请共成总经理岗"},
                    {"SALESMAN", "业务员", "大板/散户付款发起岗"},
            };
            for (Object[] r : roles) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role WHERE code = ?", Integer.class, r[0]);
                if (exists == null || exists == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role (code, name, remark, status) VALUES (?,?,?,1)",
                            r[0], r[1], r[2]);
                }
            }

            Integer assigneeCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_process_assignee WHERE biz_key = 'payment-application'",
                    Integer.class);
            if (assigneeCount == null || assigneeCount == 0) {
                Object[][] assignees = {
                        {"finance_audit", "main", "role_code", "FINANCE", 1},
                        {"cfo", "main", "role_code", "CFO", 1},
                        {"vice_gm", "main", "role_code", "VICE_GM", 1},
                        {"gm", "main", "role_code", "GM", 1},
                        {"gc_gm", "main", "role_code", "GC_GM", 1},
                        {"upload_receipt", "main", "role_code", "FINANCE", 1},
                        {"finance_audit_short", "short", "role_code", "FINANCE", 1},
                };
                for (Object[] a : assignees) {
                    jdbcTemplate.update(
                            "INSERT INTO biz_process_assignee (biz_key, node_key, branch, resolve_type, resolve_value, sort_order) "
                                    + "VALUES ('payment-application',?,?,?,?,?)",
                            a[0], a[1], a[2], a[3], a[4]);
                }
                log.info("数据库迁移: 已种子化付款申请节点审批人映射");
            }

            // 联调：所有 SUPER_ADMIN 用户挂上审批角色（已有则跳过）
            List<Long> adminIds = jdbcTemplate.query(
                    "SELECT id FROM sys_user WHERE role = 'SUPER_ADMIN' AND (status IS NULL OR status = 1)",
                    (rs, i) -> rs.getLong(1));
            List<Long> roleIds = jdbcTemplate.query(
                    "SELECT id FROM sys_role WHERE code IN ('FINANCE','CFO','VICE_GM','GM','GC_GM')",
                    (rs, i) -> rs.getLong(1));
            for (Long userId : adminIds) {
                for (Long roleId : roleIds) {
                    Integer bound = jdbcTemplate.queryForObject(
                            "SELECT COUNT(*) FROM sys_user_role WHERE user_id = ? AND role_id = ?",
                            Integer.class, userId, roleId);
                    if (bound == null || bound == 0) {
                        jdbcTemplate.update(
                                "INSERT INTO sys_user_role (user_id, role_id) VALUES (?,?)",
                                userId, roleId);
                    }
                }
            }
            if (!adminIds.isEmpty() && !roleIds.isEmpty()) {
                log.info("数据库迁移: 已为 {} 个超管挂载付款审批角色", adminIds.size());
            }
        } catch (Exception e) {
            log.warn("种子化付款审批角色/映射跳过/失败: {}", e.getMessage());
        }
    }

    /** 业务结账付款申请流程节点（对齐简道云 V3：主链审批 + 短链抄送）。 */
    private void seedPaymentApplicationProcessNodes() {
        try {
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_process_node WHERE biz_key = 'payment-application'",
                    Integer.class);
            if (exists != null && exists > 0) {
                return;
            }
            Object[][] nodes = {
                    {"start", "流程发起节点", "start", 1, "main", "提交付款申请"},
                    {"finance_audit", "财务审核", "approve", 2, "main", "财务审核"},
                    {"cfo", "财务总监", "approve", 3, "main", "财务总监审批"},
                    {"vice_gm", "副总经理", "approve", 4, "main", "副总经理审批"},
                    {"gm", "总经理", "approve", 5, "main", "总经理审批"},
                    {"gc_gm", "共成总经理", "approve", 6, "main", "共成总经理审批"},
                    {"upload_receipt", "财务上传回执单", "upload", 7, "main", "财务上传付款回执单"},
                    {"cc", "抄送节点", "cc", 8, "main", "抄送相关人员（钉钉通知）"},
                    {"end", "流程结束", "end", 9, "main", "流程结束"},
                    {"start", "流程发起节点", "start", 1, "short", "提交付款申请"},
                    {"finance_audit_short", "财务审核", "approve", 2, "short", "短链财务审核"},
                    {"cc_short", "抄送节点", "cc", 3, "short", "抄送（钉钉通知）"},
                    {"end_short", "流程结束", "end", 4, "short", "流程结束"},
                    {"start", "流程发起节点", "start", 1, "oa", "提交付款申请（≥1万走钉钉OA）"},
                    {"oa_submit", "钉钉OA资金付款申请", "oa", 2, "oa", "发起钉钉资金付款申请审批"},
                    {"end_oa", "流程结束", "end", 3, "oa", "钉钉OA审批结束后同步"},
            };
            for (Object[] n : nodes) {
                jdbcTemplate.update(
                        "INSERT INTO biz_process_node (biz_key, node_key, node_name, node_type, sort_order, branch, description) " +
                                "VALUES ('payment-application',?,?,?,?,?,?)",
                        n[0], n[1], n[2], n[3], n[4], n[5]);
            }
            log.info("数据库迁移: 已种子化业务结账付款申请流程节点");
        } catch (Exception e) {
            log.warn("种子化付款申请流程节点跳过/失败: {}", e.getMessage());
        }
    }

    /** 已有环境补齐 oa 分支节点（金额≥1万走钉钉资金付款申请）。 */
    private void seedPaymentApplicationOaBranchNodes() {
        try {
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_process_node WHERE biz_key = 'payment-application' AND branch = 'oa'",
                    Integer.class);
            if (exists != null && exists > 0) {
                return;
            }
            Object[][] nodes = {
                    {"start", "流程发起节点", "start", 1, "oa", "提交付款申请（≥1万走钉钉OA）"},
                    {"oa_submit", "钉钉OA资金付款申请", "oa", 2, "oa", "发起钉钉资金付款申请审批"},
                    {"end_oa", "流程结束", "end", 3, "oa", "钉钉OA审批结束后同步"},
            };
            for (Object[] n : nodes) {
                jdbcTemplate.update(
                        "INSERT INTO biz_process_node (biz_key, node_key, node_name, node_type, sort_order, branch, description) " +
                                "VALUES ('payment-application',?,?,?,?,?,?)",
                        n[0], n[1], n[2], n[3], n[4], n[5]);
            }
            log.info("数据库迁移: 已补齐付款申请 oa 分支节点");
        } catch (Exception e) {
            log.warn("补齐付款申请 oa 分支跳过/失败: {}", e.getMessage());
        }
    }

    /** 抄送节点默认挂财务角色，便于发钉钉通知。 */
    private void seedPaymentApplicationCcAssignees() {
        try {
            Object[][] rows = {
                    {"cc", "main", "role_code", "FINANCE", 1},
                    {"cc_short", "short", "role_code", "FINANCE", 1},
            };
            for (Object[] a : rows) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM biz_process_assignee WHERE biz_key = 'payment-application' "
                                + "AND node_key = ? AND branch = ? AND resolve_type = ? AND resolve_value = ?",
                        Integer.class, a[0], a[1], a[2], a[3]);
                if (exists == null || exists == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO biz_process_assignee (biz_key, node_key, branch, resolve_type, resolve_value, sort_order) "
                                    + "VALUES ('payment-application',?,?,?,?,?)",
                            a[0], a[1], a[2], a[3], a[4]);
                }
            }
        } catch (Exception e) {
            log.warn("种子化付款申请抄送人跳过/失败: {}", e.getMessage());
        }
    }

    /**
     * 销售审批联调账号：销售 / 库管 / 财务 / 副总，默认密码 123456；
     * 并绑定节点审批人（成品 + 配件）。超管同时挂全部审批角色便于代批。
     */
    private void seedSalesApprovalRolesUsersAndAssignees() {
        try {
            Object[][] roles = {
                    {"SALES", "销售", "成品/配件销售审批-销售岗"},
                    {"WAREHOUSE", "库管", "成品/配件销售审批-库管岗"},
                    {"FINANCE", "财务审核", "财务审核岗"},
                    {"VICE_GM", "副总经理", "副总经理岗"},
            };
            for (Object[] r : roles) {
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_role WHERE code = ?", Integer.class, r[0]);
                if (exists == null || exists == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_role (code, name, remark, status) VALUES (?,?,?,1)",
                            r[0], r[1], r[2]);
                }
            }

            // username, nickname, roleCode
            Object[][] users = {
                    {"xiaoshou", "销售员", "SALES"},
                    {"kuguan", "库管员", "WAREHOUSE"},
                    {"caiwu", "财务员", "FINANCE"},
                    {"fuzong", "副总经理", "VICE_GM"},
            };
            String pwdHash = cn.hutool.crypto.digest.BCrypt.hashpw("123456");
            for (Object[] u : users) {
                String username = String.valueOf(u[0]);
                String nickname = String.valueOf(u[1]);
                String roleCode = String.valueOf(u[2]);
                Long userId;
                List<Long> found = jdbcTemplate.query(
                        "SELECT id FROM sys_user WHERE username = ? LIMIT 1",
                        (rs, i) -> rs.getLong(1), username);
                if (found.isEmpty()) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_user (username, password, nickname, role, app_permissions, status) "
                                    + "VALUES (?,?,?,'USER',?,1)",
                            username, pwdHash, nickname, "receipt,pricing,inspection");
                    userId = jdbcTemplate.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
                    log.info("数据库迁移: 已创建销售审批账号 {} / 123456", username);
                } else {
                    userId = found.get(0);
                }
                if (userId == null) continue;
                Long roleId = jdbcTemplate.query(
                        "SELECT id FROM sys_role WHERE code = ? LIMIT 1",
                        (rs, i) -> rs.getLong(1), roleCode).stream().findFirst().orElse(null);
                if (roleId == null) continue;
                Integer bound = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM sys_user_role WHERE user_id = ? AND role_id = ?",
                        Integer.class, userId, roleId);
                if (bound == null || bound == 0) {
                    jdbcTemplate.update(
                            "INSERT INTO sys_user_role (user_id, role_id) VALUES (?,?)",
                            userId, roleId);
                }
            }

            // 节点审批人：固定联调账号（避免 FINANCE 等角色下大量用户把「当前负责人」刷爆）
            String[] bizKeys = {"finished-product-approval", "part-approval"};
            Object[][] assignees = {
                    {"sales", "xiaoshou"},
                    {"warehouse", "kuguan"},
                    {"finance", "caiwu"},
                    {"vice_gm", "fuzong"},
                    {"cc", "caiwu"},
            };
            for (String bizKey : bizKeys) {
                jdbcTemplate.update(
                        "DELETE FROM biz_process_assignee WHERE biz_key = ? AND node_key IN "
                                + "('sales','warehouse','finance','vice_gm','cc') AND branch = 'main'",
                        bizKey);
                int sort = 1;
                for (Object[] a : assignees) {
                    jdbcTemplate.update(
                            "INSERT INTO biz_process_assignee "
                                    + "(biz_key, node_key, branch, resolve_type, resolve_value, sort_order) "
                                    + "VALUES (?,?,'main','username',?,?)",
                            bizKey, a[0], a[1], sort++);
                }
            }

            // 超管不挂审批角色：代批走 SUPER_ADMIN 判断，避免进入节点审批人列表
            List<Long> adminIds = jdbcTemplate.query(
                    "SELECT id FROM sys_user WHERE role = 'SUPER_ADMIN' AND (status IS NULL OR status = 1)",
                    (rs, i) -> rs.getLong(1));
            List<Long> roleIds = jdbcTemplate.query(
                    "SELECT id FROM sys_role WHERE code IN ('SALES','WAREHOUSE','FINANCE','VICE_GM')",
                    (rs, i) -> rs.getLong(1));
            for (Long userId : adminIds) {
                for (Long roleId : roleIds) {
                    jdbcTemplate.update(
                            "DELETE FROM sys_user_role WHERE user_id = ? AND role_id = ?",
                            userId, roleId);
                }
            }

            // 审批人规则变更后：重建进行中单据的 pending 待办与负责人展示
            rebuildSalesApprovalPendingForRuntime();
            log.info("数据库迁移: 销售审批角色/账号/节点审批人已就绪（固定账号）");
        } catch (Exception e) {
            log.warn("种子化销售审批账号跳过/失败: {}", e.getMessage());
        }
    }

    /** 按当前节点与固定审批人，重建成品/配件销售审批进行中待办。 */
    private void rebuildSalesApprovalPendingForRuntime() {
        try {
            Integer runtimeTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_process_runtime'",
                    Integer.class);
            if (runtimeTable == null || runtimeTable == 0) return;

            List<Map<String, Object>> runtimes = jdbcTemplate.query(
                    "SELECT biz_key, record_key, process_status, current_node FROM biz_process_runtime "
                            + "WHERE biz_key IN ('finished-product-approval','part-approval') "
                            + "AND process_status IN ('审批中','processing','处理中')",
                    (rs, i) -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("bizKey", rs.getString("biz_key"));
                        m.put("recordKey", rs.getString("record_key"));
                        m.put("currentNode", rs.getString("current_node"));
                        return m;
                    });
            for (Map<String, Object> rt : runtimes) {
                String bizKey = String.valueOf(rt.get("bizKey"));
                String recordKey = String.valueOf(rt.get("recordKey"));
                String currentNode = rt.get("currentNode") == null ? "销售" : String.valueOf(rt.get("currentNode"));
                List<Map<String, Object>> nodes = jdbcTemplate.query(
                        "SELECT node_key, node_name FROM biz_process_node "
                                + "WHERE biz_key = ? AND branch = 'main' AND node_type = 'approve' "
                                + "ORDER BY sort_order, id",
                        (rs, i) -> {
                            Map<String, Object> m = new LinkedHashMap<>();
                            m.put("nodeKey", rs.getString("node_key"));
                            m.put("nodeName", rs.getString("node_name"));
                            return m;
                        },
                        bizKey);
                String nodeKey = null;
                String nodeName = currentNode;
                for (Map<String, Object> n : nodes) {
                    String name = String.valueOf(n.get("nodeName"));
                    if (currentNode.equals(name) || currentNode.contains(name) || name.contains(currentNode)) {
                        nodeKey = String.valueOf(n.get("nodeKey"));
                        nodeName = name;
                        break;
                    }
                }
                if (nodeKey == null && !nodes.isEmpty()) {
                    nodeKey = String.valueOf(nodes.get(0).get("nodeKey"));
                    nodeName = String.valueOf(nodes.get(0).get("nodeName"));
                }
                if (nodeKey == null) continue;

                List<Map<String, Object>> users = jdbcTemplate.query(
                        "SELECT u.id, u.nickname, u.username FROM biz_process_assignee a "
                                + "INNER JOIN sys_user u ON u.username = a.resolve_value "
                                + "WHERE a.biz_key = ? AND a.node_key = ? AND a.branch = 'main' "
                                + "AND a.resolve_type IN ('username','fixed_user') "
                                + "AND (u.status IS NULL OR u.status = 1) ORDER BY a.sort_order, a.id",
                        (rs, i) -> {
                            Map<String, Object> m = new LinkedHashMap<>();
                            m.put("id", rs.getLong("id"));
                            String nick = rs.getString("nickname");
                            String un = rs.getString("username");
                            m.put("name", (nick != null && !nick.trim().isEmpty()) ? nick.trim() : un);
                            return m;
                        },
                        bizKey, nodeKey);
                if (users.isEmpty()) continue;

                jdbcTemplate.update(
                        "UPDATE biz_process_task SET status = 'cancelled' "
                                + "WHERE biz_key = ? AND record_key = ? AND status = 'pending'",
                        bizKey, recordKey);
                StringBuilder handlers = new StringBuilder();
                for (Map<String, Object> u : users) {
                    jdbcTemplate.update(
                            "INSERT INTO biz_process_task "
                                    + "(biz_key, record_key, node_key, node_name, branch, assignee_user_id, assignee_name, status) "
                                    + "VALUES (?,?,?,?, 'main', ?, ?, 'pending')",
                            bizKey, recordKey, nodeKey, nodeName, u.get("id"), u.get("name"));
                    if (handlers.length() > 0) handlers.append('、');
                    handlers.append(u.get("name"));
                }
                jdbcTemplate.update(
                        "UPDATE biz_process_runtime SET current_node = ?, current_handler = ?, updated_at = NOW() "
                                + "WHERE biz_key = ? AND record_key = ?",
                        nodeName, handlers.toString(), bizKey, recordKey);
            }
            if (!runtimes.isEmpty()) {
                log.info("数据库迁移: 已按固定审批人重建 {} 条销售审批待办", runtimes.size());
            }
        } catch (Exception e) {
            log.warn("重建销售审批待办跳过/失败: {}", e.getMessage());
        }
    }

    /** 成品销售审批单流程节点（对齐简道云 V2：销售 → 库管 → 财务 → 副总经理 → 抄送）。 */
    private void seedFinishedProductApprovalProcessNodes() {
        seedSalesApprovalProcessNodes(
                "finished-product-approval",
                "提交成品销售审批单",
                "成品销售审批单");
    }

    /** 配件销售审批单流程节点（与成品销售审批单相同 V2）。 */
    private void seedPartApprovalProcessNodes() {
        seedSalesApprovalProcessNodes(
                "part-approval",
                "提交配件销售审批单",
                "配件销售审批单");
    }

    private void seedSalesApprovalProcessNodes(String bizKey, String startDesc, String label) {
        try {
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_process_node WHERE biz_key = ?",
                    Integer.class, bizKey);
            if (exists != null && exists > 0) {
                return;
            }
            Object[][] nodes = {
                    {"start", "流程发起节点", "start", 1, "main", startDesc},
                    {"sales", "销售", "approve", 2, "main", "销售确认"},
                    {"warehouse", "库管", "approve", 3, "main", "库管审批"},
                    {"finance", "财务", "approve", 4, "main", "财务审批"},
                    {"vice_gm", "副总经理", "approve", 5, "main", "副总经理审批"},
                    {"cc", "抄送节点", "cc", 6, "main", "抄送相关人员"},
                    {"end", "流程结束", "end", 7, "main", "流程结束"},
            };
            for (Object[] n : nodes) {
                jdbcTemplate.update(
                        "INSERT INTO biz_process_node (biz_key, node_key, node_name, node_type, sort_order, branch, description) " +
                                "VALUES (?,?,?,?,?,?,?)",
                        bizKey, n[0], n[1], n[2], n[3], n[4], n[5]);
            }
            log.info("数据库迁移: 已种子化{}流程节点", label);
        } catch (Exception e) {
            log.warn("种子化{}流程节点跳过/失败: {}", label, e.getMessage());
        }
    }

    /**
     * 钉钉 OA 表单字段映射（业务结账付款申请 → 钉钉控件）。
     * 仅存映射预览/出站填表用，不改动业务列表字段定义。
     */
    private void seedDingtalkOaFieldMappings() {
        try {
            // 资金使用申请（工商银行）
            seedOaMappingsForForm(
                    "PROC-7CE13F4F-CCE0-4D21-9288-907C82977140",
                    "payment-application",
                    fundUsagePaymentMappings());
            // 散户收车付款申请（晋商银行）
            seedOaMappingsForForm(
                    "PROC-161C48B1-8511-4A5C-BE6D-C0A27A0AAF10",
                    "payment-application",
                    retailVehiclePaymentMappings());
        } catch (Exception e) {
            log.warn("种子化钉钉OA字段映射跳过/失败: {}", e.getMessage());
        }
    }

    /** 下线「资金使用申请（其他）」：删表单配置与字段映射。 */
    private void removeRetiredFundUsageOtherForm() {
        final String formId = "PROC-33C01114-1CDE-48C4-84E6-FD5A1D5386CD";
        try {
            Integer mappingTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dingtalk_oa_field_mapping'",
                    Integer.class);
            if (mappingTable != null && mappingTable > 0) {
                int mappings = jdbcTemplate.update(
                        "DELETE FROM dingtalk_oa_field_mapping WHERE form_id = ?", formId);
                if (mappings > 0) {
                    log.info("数据库迁移: 已删除资金使用申请（其他）字段映射 {} 条", mappings);
                }
            }
            Integer formTable = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dingtalk_form_config'",
                    Integer.class);
            if (formTable != null && formTable > 0) {
                int forms = jdbcTemplate.update(
                        "DELETE FROM dingtalk_form_config WHERE form_id = ?", formId);
                if (forms > 0) {
                    log.info("数据库迁移: 已删除资金使用申请（其他）表单配置");
                }
            }
        } catch (Exception e) {
            log.warn("清理资金使用申请（其他）跳过/失败: {}", e.getMessage());
        }
    }

    private Object[][] fundUsagePaymentMappings() {
        return new Object[][]{
                {"部门", "department", "部门", null, "申请人部门"},
                {"付款事由", "paymentReason", "付款事由", "空则拼「业务结账付款申请 + 日期」", null},
                {"总金额", "totalAmount", "合计金额(小写)", null, "与合计金额同值"},
                {"合计金额", "totalAmount", "合计金额(小写)", null, null},
                {"付款类型", "paymentMethod", "付款方式", "cash→现金；transfer/bank→转账", null},
                {"收款单位", "payeeName1", "收款单位1", null, null},
                {"收款账号", "bankAccount1", "银行账号1", "优先 bankAccount1，否则 payeeAccount1", null},
                {"开户行", "bankName1", "开户行1", null, null},
        };
    }

    private Object[][] retailVehiclePaymentMappings() {
        return new Object[][]{
                {"部门", "department", "部门", null, "散户收车付款申请"},
                {"付款事由", "paymentReason", "付款事由", "空则拼业务结账日期说明", null},
                {"付款金额", "totalAmount", "合计金额(小写)", null, null},
                {"总金额", "totalAmount", "合计金额(小写)", null, "兼容控件名"},
                {"合计金额", "totalAmount", "合计金额(小写)", null, null},
                {"付款方式", "paymentMethod", "付款方式", "cash→现金；transfer/bank→转账", null},
                {"付款类型", "paymentMethod", "付款方式", null, "兼容控件名"},
                {"收款单位", "payeeName1", "收款单位1", null, null},
                {"收款人", "payeeName1", "收款单位1", null, "兼容控件名"},
                {"收款账号", "bankAccount1", "银行账号1", "优先 bankAccount1，否则 payeeAccount1", null},
                {"开户行", "bankName1", "开户行1", null, null},
                {"车辆数量", "vehicleCount", "车辆数量", null, "明细汇总"},
                {"总吨位", "totalTonnage", "总吨位", null, "明细汇总"},
        };
    }

    private void seedOaMappingsForForm(String formId, String bizSource, Object[][] rows) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM dingtalk_oa_field_mapping WHERE form_id = ?",
                Integer.class, formId);
        if (exists != null && exists > 0) {
            return;
        }
        int order = 1;
        for (Object[] r : rows) {
            jdbcTemplate.update(
                    "INSERT INTO dingtalk_oa_field_mapping "
                            + "(form_id, oa_field_name, biz_field_key, biz_field_label, biz_source, "
                            + "transform_hint, sort_order, remark) VALUES (?,?,?,?,?,?,?,?)",
                    formId, r[0], r[1], r[2], bizSource, r[3], order++, r[4]);
        }
        log.info("数据库迁移: 已种子化钉钉OA字段映射 formId={}, count={}", formId, rows.length);
    }

}
