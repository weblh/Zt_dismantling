# 双环境议价系统改造 Skill

## 项目固定信息

- 原数据库：`dismantling_platform`（名称绝对不允许修改）
- 新数据库：`dismantling_platform_yj`（从原库完整复制）
- 技术栈：React（admin-app / web）+ Java Spring Boot + MySQL
- Redis：未使用，不得引入
- 议价 API 统一前缀：`/bargain`（`server.servlet.context-path=/bargain`）

## 最高优先级约束

1. 不得修改、删除、重命名或覆盖原数据库 `dismantling_platform`
2. 不得让议价服务连接原数据库
3. 不得重写现有业务模块；优先环境配置与 Spring Profile
4. 不得擅自改变现有页面和业务逻辑
5. 不得引入 Redis
6. 未经确认不得执行 DROP/TRUNCATE/覆盖生产库
7. 密码、密钥不得写入代码仓库（示例文件除外）

## 本仓库落地方式

| 维度 | 原后台 | 议价系统 |
|------|--------|----------|
| 前端构建 | `npm run build:admin` → `dist-admin/` | `npm run build:bargain` → `dist-bargain/` |
| 本地前端 | `npm run dev` :5173 | `npm run dev:bargain` :5175 |
| Java Profile | 默认 / `bendi` / `admin` | `bargain` |
| 端口 | 8084 本地 / 8086 生产 | 8085 |
| Context Path | `/` | `/bargain` |
| 数据库 | `dismantling_platform` | `dismantling_platform_yj` |
| 账号 | 原账号 | `dismantling_yj_user`（仅 yj 库） |

## 常用命令

```bash
# 复制数据库（不改原库；会整库覆盖 yj）
powershell -ExecutionPolicy Bypass -File ./deploy/sql/copy-bargain-database.ps1

# 仅同步系统管理数据到议价库（菜单/用户/角色/部门/字典/权限；不改业务表、不改原库）
powershell -ExecutionPolicy Bypass -File ./deploy/sql/sync-bargain-system-data.ps1

# 原后台
cd java-backend && mvn spring-boot:run -Dspring-boot.run.profiles=bendi
cd admin-app && npm run dev

# 议价
cd java-backend && mvn spring-boot:run -Dspring-boot.run.profiles=bargain
cd admin-app && npm run dev:bargain

# 构建
cd admin-app && npm run build:admin && npm run build:bargain
```

## 简道云同步隔离

| | 收车实例 | 议价实例（`bargain` Profile） |
|--|----------|-------------------------------|
| 简道云应用 | `65c1cb717f6b878acaadd2ab` | `67ff16f5714711e0b87f173b` |
| 配置 | `jiandaoyun.app-id` + `primary-source=receipt` | `app-id`/`pricing-app-id` + `primary-source=pricing` |
| OpenAPI | `/app/entry/data/list` + 收车 app_id | 同一 OpenAPI，**换议价 app_id** |
| 落库表 | `jdy_form_data` | `jdy_pricing_form_data` |

说明：浏览器里的 `combined_group` / `get_locale_list` 是简道云前端内部接口；本系统开放接口统一用 `api.jiandaoyun.com/api/v5`，靠 **app_id** 区分收车/议价数据源。

## 华成攒碳合屏（议价镜像 → 收车）

- 合屏只挂在**收车**实例（菜单「华成攒碳大屏」`/home`，`source=all`）。
- 收车本端大屏：菜单「收车数据大屏」`/home/receipt`（`source=receipt`）。
- 议价侧菜单为「议价数据大屏」（本端数据，`source=pricing`），不做合屏。
- 收车 / 议价各自看板入口与数据源独立；前端共用同一套看板样式（`dashboard.css`），互不影响业务数据。
- **议价不做客服聊天**：`bargain` Profile 不加载 CS WebSocket/API；菜单隐藏「客服中心」；补表脚本议价库不建 `cs_*` / `website_inquiry`。
- 收车进程每天 **10:00**（`Asia/Shanghai`）只读拉取 `_yj.jdy_pricing_form_data` → 收车库同表，刷新华成攒碳大屏。
- 配置：`dashboard.pricing-mirror.*`（`application-bendi.yml` / 生产 `application-prod.yml` 默认开；**bargain 强制关**）。
- 手动触发：`POST /api/jdy/dashboard/sync-pricing-mirror`（仅收车且 enabled）。
- 约束：议价进程仍不得连接 `dismantling_platform`；同步账号仅需对 yj 库 SELECT。
- 生产账号默认跟主库 `DB_USERNAME`/`DB_PASSWORD`（勿默默用 root）。若报 `pricing-mirror-yj Connection timed out`：先确认 `dismantling_platform_yj` 存在，再给主库账号授权，例如  
  `GRANT SELECT ON dismantling_platform_yj.* TO 'hcr'@'localhost'; FLUSH PRIVILEGES;`  
  或在 `env.bat` 设置 `PRICING_MIRROR_DB_USERNAME` / `PRICING_MIRROR_DB_PASSWORD` 后重启收车后端。

## 前端路径隔离（防串库）

| 场景 | 行为 |
|------|------|
| 收车站访问 `/pricing/*` 或 `/H5/pricing/*` | **外跳**独立议价站（`VITE_APP_PRICING_URL`，生产 `/bargain-web`），禁止在收车 API 上跑议价页 |
| 议价站访问 `/pricing/*` | 去掉前缀落到 `/production/...` 等根路径，与收车生产模块路径一致 |
| 生产 H5 | 两套构建共用 `PROD_PORTAL_ENTRIES` + 同一套 `app/pages/production/*`；数据只走各自 `VITE_API_BASE_URL` |

切勿再在收车前端本地挂载议价业务页（旧 `pricingChildDefs` 已停用）。

## 验收要点

- 议价启动日志数据源为 `dismantling_platform_yj`
- `dismantling_yj_user` 访问原库被拒绝
- 议价改数据不影响原库，反之亦然
- 接口路径为 `/bargain/api/...`，Nginx 不重复拼接 `/bargain`
- 议价实例点「同步」日志中 `appId=67ff16f…` 且写入 `jdy_pricing_form_data`
- 收车 10:00 同步后，华成攒碳大屏议价分项有更新；议价进程 `pricing-mirror.enabled=false`
- 收车站打开旧链接 `/pricing/production/...` 会跳到议价站，不会写收车库
