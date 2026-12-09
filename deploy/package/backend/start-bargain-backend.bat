@echo off
setlocal enabledelayedexpansion

set "BACKEND_DIR=%~dp0"
cd /d "%BACKEND_DIR%"

if not exist "%BACKEND_DIR%dismantling-bargain-backend-1.0.0.jar" (
  echo [ERROR] dismantling-bargain-backend-1.0.0.jar not found
  exit /b 1
)

if exist "%BACKEND_DIR%env-bargain.bat" (
  call "%BACKEND_DIR%env-bargain.bat"
)

if not exist "%BACKEND_DIR%logs" mkdir "%BACKEND_DIR%logs"

if not defined BARGAIN_SERVER_PORT set BARGAIN_SERVER_PORT=8085
if not defined JAVA_OPTS set JAVA_OPTS=-Xms512m -Xmx1536m

set "JAR=%BACKEND_DIR%dismantling-bargain-backend-1.0.0.jar"
set "CONFIG=%BACKEND_DIR%application-bargain.yml"
set "LOGFILE=%BACKEND_DIR%logs\bargain-backend.log"

set "PORT_UP=0"
for /f "delims=" %%a in ('netstat -ano 2^>nul ^| findstr ":%BARGAIN_SERVER_PORT% " ^| findstr "LISTENING"') do set "PORT_UP=1"

if "!PORT_UP!"=="1" (
  echo Bargain backend already listening on port %BARGAIN_SERVER_PORT%
  exit /b 0
)

echo Starting bargain backend on port %BARGAIN_SERVER_PORT% ...
echo JAR: %JAR%
echo Config: %CONFIG%
echo DB: dismantling_platform_yj only

where javaw >nul 2>&1
if errorlevel 1 (
  start "" /D "%BACKEND_DIR%" /B java %JAVA_OPTS% -jar "%JAR%" --spring.profiles.active=bargain --spring.config.additional-location="%CONFIG%" >> "%LOGFILE%" 2>&1
) else (
  start "" /D "%BACKEND_DIR%" javaw %JAVA_OPTS% -jar "%JAR%" --spring.profiles.active=bargain --spring.config.additional-location="%CONFIG%"
)

echo Waiting for port %BARGAIN_SERVER_PORT% ...
set "PORT_UP=0"
for /L %%n in (1,1,45) do (
  timeout /t 1 /nobreak >nul
  for /f "delims=" %%a in ('netstat -ano 2^>nul ^| findstr ":%BARGAIN_SERVER_PORT% " ^| findstr "LISTENING"') do set "PORT_UP=1"
  if "!PORT_UP!"=="1" goto :started
)

echo [WARN] Bargain backend did not start within 45s. Check logs\bargain-backend.log
exit /b 1

:started
echo Bargain backend started. Log: %LOGFILE%
echo Health: http://127.0.0.1:%BARGAIN_SERVER_PORT%/bargain/api/auth/dingtalk/qr-config
exit /b 0
