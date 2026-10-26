@echo off

REM Copy this file to env.bat and edit values for the target machine.

REM env.bat is loaded automatically by start-backend.bat.



REM Database

set DB_HOST=localhost

set DB_PORT=3306

set DB_NAME=dismantling_platform

set DB_USERNAME=hcr

set DB_PASSWORD=123456



REM DingTalk Stream (optional overrides; defaults are in application-prod.yml)

REM set DINGTALK_CLIENT_ID=your-client-id

REM set DINGTALK_CLIENT_SECRET=your-client-secret

REM set DINGTALK_AUTO_START=true

REM 钉钉扫码登录回调（须与开放平台一致）

REM set DINGTALK_LOGIN_REDIRECT=https://hxgc.cc/login

REM 工作通知 AgentId（付款申请抄送/测试通知）

REM set DINGTALK_AGENT_ID=4699470741

REM 付款申请 ≥1 万走钉钉 OA（processCode 默认资金使用申请模板，可改成「资金付款申请」）

REM set DINGTALK_PAYMENT_OA_THRESHOLD=10000

REM set DINGTALK_PAYMENT_OA_PROCESS_CODE=PROC-7CE13F4F-CCE0-4D21-9288-907C82977140



REM Backend port

set SERVER_PORT=8086

