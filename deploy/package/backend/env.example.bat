@echo off

REM Copy this file to env.bat and edit values for the target machine.

REM env.bat is loaded automatically by start-backend.bat.



REM Database

set DB_HOST=localhost

set DB_PORT=3306

set DB_NAME=dismantling_platform

set DB_USERNAME=hcr

set DB_PASSWORD=123456

REM 华成攒碳合屏「同步议价」：默认复用上面的 DB_* 连 dismantling_platform_yj
REM 若议价库账号不同，再单独设置（账号需对 yj 库有 SELECT）
REM set PRICING_MIRROR_DB_HOST=localhost
REM set PRICING_MIRROR_DB_PORT=3306
REM set PRICING_MIRROR_DB_USERNAME=hcr
REM set PRICING_MIRROR_DB_PASSWORD=123456
REM set PRICING_MIRROR_SYNC_ENABLED=true



REM DingTalk Stream (optional overrides; defaults are in application-prod.yml)

REM set DINGTALK_CLIENT_ID=your-client-id

REM set DINGTALK_CLIENT_SECRET=your-client-secret

REM set DINGTALK_AUTO_START=true

REM 钉钉扫码登录回调（须与开放平台一致）

REM set DINGTALK_LOGIN_REDIRECT=https://hxgc.cc/login

REM 工作通知 AgentId（付款申请抄送/测试通知）

REM set DINGTALK_AGENT_ID=4699470741

REM 第二组织（华翔共成HCR，与主组织并存；默认已写入 application-prod.yml）

REM set DINGTALK_SECONDARY_ENABLED=true

REM set DINGTALK_SECONDARY_CLIENT_ID=dingu7hmfyoqty2c59py

REM set DINGTALK_SECONDARY_CLIENT_SECRET=your-secondary-secret

REM set DINGTALK_SECONDARY_CORP_ID=dinged14c00f0e0daff8f2c783f7214b6d69

REM set DINGTALK_SECONDARY_AGENT_ID=5197146248

REM set DINGTALK_SECONDARY_STREAM_ENABLED=true

REM 付款申请 ≥1 万走钉钉 OA（processCode 默认资金使用申请模板，可改成「资金付款申请」）

REM set DINGTALK_PAYMENT_OA_THRESHOLD=10000

REM set DINGTALK_PAYMENT_OA_PROCESS_CODE=PROC-7CE13F4F-CCE0-4D21-9288-907C82977140



REM Backend port

set SERVER_PORT=8086

