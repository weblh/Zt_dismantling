<#
.SYNOPSIS
  Build three frontends + backend and publish for hxgc.cc root deploy
.DESCRIPTION
  Default target: D:\E\nginx-1.26.3\nginx-1.26.3\apps\hxgc
  Layout (base=/):
    apps/hxgc/                 ← 收车 admin-app
    apps/hxgc/bargain-web/     ← 议价独立前端（admin-app bargain 构建）
    apps/hxgc/app/             ← jar + yml (denied by nginx)
.EXAMPLE
  .\deploy\pack.ps1
.EXAMPLE
  .\deploy\pack.ps1 -SkipBackend
#>
param(
  [string]$TargetDir = '',
  [string]$BasePath = '/',
  [int]$BackendPort = 5000,
  [int]$BargainPort = 8085,
  [switch]$SkipBackend,
  [switch]$SkipFrontend
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$DefaultTarget = 'D:\E\nginx-1.26.3\nginx-1.26.3\apps\hxgc'
if (-not $TargetDir) { $TargetDir = $DefaultTarget }

$AppDir = Join-Path $TargetDir 'app'
$LogsDir = Join-Path $TargetDir 'logs'
$Backend = Join-Path $Root 'java-backend'
$ProdYmlSrc = Join-Path $PSScriptRoot 'package\backend\application-prod.yml'

$BaseRoot = $BasePath.TrimEnd('/')
$ApiBase = if ($BaseRoot) { "$BaseRoot/api" } else { '/api' }
$ReceiptUrl = if ($BaseRoot) { $BaseRoot } else { '/' }
$PricingUrl = if ($BaseRoot) { "$BaseRoot/bargain-web/login" } else { '/bargain-web/login' }

$Frontends = @(
  @{
    Name     = 'receipt'
    Dir      = Join-Path $Root 'admin-app'
    Mode     = 'admin'
    Base     = $BasePath
    Dest     = $TargetDir
    OutDir   = 'dist-admin'
    ApiBase  = $ApiBase
  },
  @{
    Name     = 'bargain'
    Dir      = Join-Path $Root 'admin-app'
    Mode     = 'bargain'
    Base     = "$BaseRoot/bargain-web/"
    Dest     = Join-Path $TargetDir 'bargain-web'
    OutDir   = 'dist-bargain'
    ApiBase  = if ($BaseRoot) { "$BaseRoot/bargain/api" } else { '/bargain/api' }
  }
)

Write-Host "==> target: $TargetDir" -ForegroundColor Cyan
Write-Host "==> base:   $BasePath"
Write-Host "==> port:   $BackendPort"
Write-Host "==> apps:   receipt=$ReceiptUrl  bargain=$PricingUrl"

New-Item -ItemType Directory -Force -Path $TargetDir, $AppDir, $LogsDir | Out-Null

function Build-FrontendApp {
  param($App)

  Write-Host "==> Build $($App.Name) ($($App.Dir))" -ForegroundColor Cyan
  if (-not (Test-Path $App.Dir)) {
    throw "Frontend directory not found: $($App.Dir)"
  }

  Push-Location $App.Dir
  try {
    if (-not (Test-Path 'node_modules')) {
      npm install
      if ($LASTEXITCODE -ne 0) { throw "npm install failed for $($App.Name) with exit $LASTEXITCODE" }
    }

    $env:VITE_BASE = $App.Base
    $env:VITE_API_BASE_URL = $App.ApiBase
    $env:VITE_APP_RECEIPT_URL = $ReceiptUrl
    $env:VITE_APP_PRICING_URL = $PricingUrl

    if ($App.Mode -eq 'bargain') {
      npm run build:bargain
    } else {
      npm run build:admin
    }
    if ($LASTEXITCODE -ne 0) { throw "frontend build failed for $($App.Name) with exit $LASTEXITCODE" }
  } finally {
    Pop-Location
    Remove-Item Env:VITE_BASE -ErrorAction SilentlyContinue
    Remove-Item Env:VITE_API_BASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:VITE_APP_RECEIPT_URL -ErrorAction SilentlyContinue
    Remove-Item Env:VITE_APP_PRICING_URL -ErrorAction SilentlyContinue
  }

  $distIndex = Join-Path $App.Dir "$($App.OutDir)\index.html"
  $indexHtml = Get-Content $distIndex -Raw -ErrorAction Stop
  $baseTrim = $App.Base.TrimEnd('/')
  # 根路径 base=/ 时资源为 /assets/；子路径时校验 base 前缀
  if ($baseTrim) {
    if ($indexHtml -notmatch [regex]::Escape("$baseTrim/assets/")) {
      throw "$($App.Name) build missing base path '$($App.Base)' in index.html"
    }
  } elseif ($indexHtml -notmatch '/assets/') {
    throw "$($App.Name) build missing /assets/ in index.html (root deploy)"
  }
}

if (-not $SkipFrontend) {
  foreach ($app in $Frontends) {
    Build-FrontendApp -App $app
  }

  Write-Host '==> Copy frontend dist' -ForegroundColor Cyan
  $Keep = @(
    'app', 'logs',
    'start-backend.bat', 'start-bargain-backend.bat',
    'zt-dismantling-service.exe', 'zt-dismantling-service.xml',
    'zt-bargain-service.exe', 'zt-bargain-service.xml'
  )
  Get-ChildItem $TargetDir -Force | Where-Object {
    $_.Name -notin $Keep
  } | Remove-Item -Recurse -Force

  foreach ($app in $Frontends) {
    New-Item -ItemType Directory -Force -Path $app.Dest | Out-Null
    Copy-Item -Path (Join-Path $app.Dir "$($app.OutDir)\*") -Destination $app.Dest -Recurse -Force
    Write-Host "  $($app.Name) -> $($app.Dest)" -ForegroundColor DarkGray
  }
}

if (-not $SkipBackend) {
  Push-Location $Backend
  try {
    Write-Host '==> Build receipt backend jar' -ForegroundColor Cyan
    if (Test-Path '.\mvnw.cmd') {
      .\mvnw.cmd -DskipTests package
    } else {
      mvn -DskipTests package
    }
    if ($LASTEXITCODE -ne 0) { throw "Maven package (receipt) failed with exit $LASTEXITCODE" }

    Write-Host '==> Build bargain backend jar' -ForegroundColor Cyan
    if (Test-Path '.\mvnw.cmd') {
      .\mvnw.cmd -DskipTests -Pbargain package
    } else {
      mvn -DskipTests -Pbargain package
    }
    if ($LASTEXITCODE -ne 0) { throw "Maven package (bargain) failed with exit $LASTEXITCODE" }
  } finally {
    Pop-Location
  }

  $JarSrc = Join-Path $Backend 'target\dismantling-backend-1.0.0.jar'
  $BargainJarSrc = Join-Path $Backend 'target\dismantling-bargain-backend-1.0.0.jar'
  if (-not (Test-Path $JarSrc)) {
    throw "Backend jar not found: $JarSrc"
  }
  if (-not (Test-Path $BargainJarSrc)) {
    throw "Bargain backend jar not found: $BargainJarSrc"
  }

  Copy-Item -Path $JarSrc -Destination (Join-Path $AppDir 'dismantling-backend-1.0.0.jar') -Force
  Copy-Item -Path $BargainJarSrc -Destination (Join-Path $AppDir 'dismantling-bargain-backend-1.0.0.jar') -Force
  if (Test-Path $ProdYmlSrc) {
    Copy-Item -Path $ProdYmlSrc -Destination (Join-Path $AppDir 'application-prod.yml') -Force
  }
  $BargainYmlSrc = Join-Path $PSScriptRoot 'package\backend\application-bargain.yml'
  if (Test-Path $BargainYmlSrc) {
    Copy-Item -Path $BargainYmlSrc -Destination (Join-Path $AppDir 'application-bargain.yml') -Force
  }

  $EnvBat = @"
@echo off
set DB_HOST=localhost
set DB_PORT=3306
set DB_NAME=dismantling_platform
set DB_USERNAME=root
set DB_PASSWORD=123456
set SERVER_PORT=$BackendPort
"@
  $EnvExample = Join-Path $AppDir 'env.example.bat'
  Set-Content -Path $EnvExample -Value $EnvBat -Encoding ASCII
  $EnvBatPath = Join-Path $AppDir 'env.bat'
  if (-not (Test-Path $EnvBatPath)) {
    Set-Content -Path $EnvBatPath -Value $EnvBat -Encoding ASCII
  }
}

# WinSW service definition
$SvcXmlDst = Join-Path $TargetDir 'zt-dismantling-service.xml'
$SvcExeDst = Join-Path $TargetDir 'zt-dismantling-service.exe'
$JavaExe = if (Test-Path 'D:\F\jdk\bin\java.exe') { 'D:\F\jdk\bin\java.exe' } else { 'java' }
$SvcXml = @"
<service>
    <id>ZtDismantlingService</id>
    <name>ZtDismantlingService</name>
    <description>Zt Dismantling Backend Service (port $BackendPort)</description>
    <executable>$JavaExe</executable>
    <arguments>-Xms512m -Xmx2048m -XX:+UseG1GC -jar dismantling-backend-1.0.0.jar --spring.config.additional-location=./application-prod.yml --server.port=$BackendPort</arguments>
    <workingdirectory>$AppDir</workingdirectory>
    <startmode>Automatic</startmode>
    <logpath>$LogsDir</logpath>
    <logmode>rotate</logmode>
    <env name="DB_HOST" value="localhost" />
    <env name="DB_PORT" value="3306" />
    <env name="DB_NAME" value="dismantling_platform" />
    <env name="DB_USERNAME" value="root" />
    <env name="DB_PASSWORD" value="123456" />
    <env name="SERVER_PORT" value="$BackendPort" />
</service>
"@
Set-Content -Path $SvcXmlDst -Value $SvcXml -Encoding UTF8

if (-not (Test-Path $SvcExeDst)) {
  $WinSwCandidates = @(
    (Join-Path $TargetDir '..\leasing_entity\leasing-entity-service.exe'),
    (Join-Path $TargetDir '..\atourly\atourly-service.exe'),
    'D:\E\nginx-1.26.3\nginx-1.26.3\fengchi-service.exe'
  )
  $WinSw = $WinSwCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($WinSw) {
    Copy-Item -Path $WinSw -Destination $SvcExeDst -Force
    Write-Host "  Copied WinSW -> zt-dismantling-service.exe" -ForegroundColor DarkGray
  } else {
    Write-Host '  [WARN] WinSW exe not found; service install skipped' -ForegroundColor Yellow
  }
}

# 议价独立服务：独立 jar + 独立数据库（dismantling_platform_yj）
$BargainSvcXmlDst = Join-Path $TargetDir 'zt-bargain-service.xml'
$BargainSvcExeDst = Join-Path $TargetDir 'zt-bargain-service.exe'
$BargainSvcXml = @"
<service>
    <id>ZtBargainService</id>
    <name>ZtBargainService</name>
    <description>Zt Bargain Backend Service (port $BargainPort)</description>
    <executable>$JavaExe</executable>
    <arguments>-jar dismantling-bargain-backend-1.0.0.jar --spring.config.additional-location=./application-bargain.yml --server.port=$BargainPort</arguments>
    <workingdirectory>$AppDir</workingdirectory>
    <startmode>Automatic</startmode>
    <logpath>$LogsDir</logpath>
    <logmode>rotate</logmode>
    <env name="BARGAIN_DB_HOST" value="localhost" />
    <env name="BARGAIN_DB_PORT" value="3306" />
    <env name="BARGAIN_DB_USERNAME" value="root" />
    <env name="BARGAIN_DB_PASSWORD" value="123456" />
    <env name="BARGAIN_SERVER_PORT" value="$BargainPort" />
</service>
"@
Set-Content -Path $BargainSvcXmlDst -Value $BargainSvcXml -Encoding UTF8

if ((Test-Path $SvcExeDst) -and -not (Test-Path $BargainSvcExeDst)) {
  Copy-Item -Path $SvcExeDst -Destination $BargainSvcExeDst -Force
  Write-Host "  Copied WinSW -> zt-bargain-service.exe" -ForegroundColor DarkGray
}

$BargainEnvBat = @"
@echo off
set BARGAIN_DB_HOST=localhost
set BARGAIN_DB_PORT=3306
set BARGAIN_DB_USERNAME=root
set BARGAIN_DB_PASSWORD=123456
set BARGAIN_SERVER_PORT=$BargainPort
"@
Set-Content -Path (Join-Path $AppDir 'env-bargain.example.bat') -Value $BargainEnvBat -Encoding ASCII
$BargainEnvBatPath = Join-Path $AppDir 'env-bargain.bat'
if (-not (Test-Path $BargainEnvBatPath)) {
  Set-Content -Path $BargainEnvBatPath -Value $BargainEnvBat -Encoding ASCII
}

$BargainStartBat = @"
@echo off
REM Prefer Windows service. Manual fallback if service not installed.
cd /d "%~dp0"
sc query ZtBargainService >nul 2>&1
if %ERRORLEVEL%==0 (
  echo Starting ZtBargainService ...
  net start ZtBargainService
  goto :eof
)
cd /d "%~dp0app"
if exist env-bargain.bat call env-bargain.bat
if not defined BARGAIN_SERVER_PORT set BARGAIN_SERVER_PORT=$BargainPort
echo Service not installed. Starting dismantling-bargain-backend on :%BARGAIN_SERVER_PORT% ...
java -jar dismantling-bargain-backend-1.0.0.jar --spring.config.additional-location=./application-bargain.yml --server.port=%BARGAIN_SERVER_PORT%
pause
"@
Set-Content -Path (Join-Path $TargetDir 'start-bargain-backend.bat') -Value $BargainStartBat -Encoding ASCII

$StartBat = @"
@echo off
REM Prefer Windows service. Manual fallback if service not installed.
cd /d "%~dp0"
sc query ZtDismantlingService >nul 2>&1
if %ERRORLEVEL%==0 (
  echo Starting ZtDismantlingService ...
  net start ZtDismantlingService
  goto :eof
)
cd /d "%~dp0app"
if exist env.bat call env.bat
if not defined SERVER_PORT set SERVER_PORT=$BackendPort
echo Service not installed. Starting dismantling-backend on :%SERVER_PORT% ...
java -Xms512m -Xmx2048m -XX:+UseG1GC -jar dismantling-backend-1.0.0.jar --spring.config.additional-location=./application-prod.yml --server.port=%SERVER_PORT%
pause
"@
Set-Content -Path (Join-Path $TargetDir 'start-backend.bat') -Value $StartBat -Encoding ASCII

Write-Host 'Done.' -ForegroundColor Green
$ReceiptPath = if ($ReceiptUrl -eq '/') { '/login' } else { "$ReceiptUrl/login" }
Write-Host "  收车:     https://hxgc.cc$ReceiptPath"
Write-Host "  收货议价: https://hxgc.cc$PricingUrl"
Write-Host "  API:      https://hxgc.cc$ApiBase/* -> 127.0.0.1:$BackendPort/api/*"
Write-Host "  议价API:  https://hxgc.cc/bargain/* -> 127.0.0.1:$BargainPort/bargain/*"
Write-Host '  Service:  ZtDismantlingService (收车) / ZtBargainService (议价)'
Write-Host '    install: apps\hxgc\zt-dismantling-service.exe install'
Write-Host '             apps\hxgc\zt-bargain-service.exe install'
Write-Host '    start:   net start ZtDismantlingService / net start ZtBargainService'
Write-Host '    stop:    net stop ZtDismantlingService / net stop ZtBargainService'
Write-Host '    restart: apps\hxgc\zt-dismantling-service.exe restart'
Write-Host '  Nginx:    nginx -s reload'
