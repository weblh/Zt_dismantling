-- 议价库账号（仅访问 dismantling_platform_yj）
-- 执行前请替换密码；不要让本账号拥有 dismantling_platform.* 权限
-- 库本身须由备份导入生成，本脚本不创建/覆盖业务数据

CREATE USER IF NOT EXISTS 'dismantling_yj_user'@'localhost' IDENTIFIED BY 'CHANGE_ME_STRONG_SECRET';

GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE, SHOW VIEW, CREATE VIEW
ON dismantling_platform_yj.*
TO 'dismantling_yj_user'@'localhost';

-- 若迁移账号需要 DDL，可临时授予（生产应用账号建议不含 DDL）：
-- GRANT CREATE, ALTER, INDEX, TRIGGER, EVENT ON dismantling_platform_yj.* TO 'dismantling_yj_user'@'localhost';

FLUSH PRIVILEGES;

-- 隔离抽查（期望失败）：
-- mysql -u dismantling_yj_user -p -e "SELECT COUNT(*) FROM dismantling_platform.sys_user;"
