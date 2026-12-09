@echo off
REM Copy to env-bargain.bat on the server (do not commit real secrets)
set BARGAIN_DB_HOST=localhost
set BARGAIN_DB_PORT=3306
set BARGAIN_DB_USERNAME=dismantling_yj_user
set BARGAIN_DB_PASSWORD=CHANGE_ME
set BARGAIN_SERVER_PORT=8085
set BARGAIN_JWT_SECRET=CHANGE_ME_LONG_RANDOM_SECRET
set BARGAIN_DINGTALK_LOGIN_REDIRECT=https://hxgc.cc/bargain-web/login
set BARGAIN_UPLOAD_DIR=./data/uploads-bargain
