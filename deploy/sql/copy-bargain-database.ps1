<#
.SYNOPSIS
  将 dismantling_platform 完整复制为 dismantling_platform_yj（不修改原库）
.EXAMPLE
  .\deploy\sql\copy-bargain-database.ps1
.EXAMPLE
  .\deploy\sql\copy-bargain-database.ps1 -MysqlUser root -MysqlPassword '***'
#>
param(
  [string]$MysqlBin = 'F:\mysql-8.0.18-winx64\mysql-8.0.18-winx64\bin',
  [string]$MysqlUser = 'root',
  [string]$MysqlPassword = '123456',
  [string]$SourceDb = 'dismantling_platform',
  [string]$TargetDb = 'dismantling_platform_yj',
  [string]$BackupDir = ''
)

$ErrorActionPreference = 'Stop'
if ($SourceDb -ne 'dismantling_platform') {
  throw "SourceDb must remain dismantling_platform (got: $SourceDb)"
}
if ($TargetDb -eq 'dismantling_platform') {
  throw 'Refusing to use dismantling_platform as target'
}

$mysql = Join-Path $MysqlBin 'mysql.exe'
$mysqldump = Join-Path $MysqlBin 'mysqldump.exe'
if (-not (Test-Path $mysql)) { throw "mysql not found: $mysql" }
if (-not (Test-Path $mysqldump)) { throw "mysqldump not found: $mysqldump" }

$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not $BackupDir) {
  $BackupDir = Join-Path $Root 'data-backups'
}
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$dumpFile = Join-Path $BackupDir "${SourceDb}_data_only_$ts.sql"

Write-Host "==> Backup $SourceDb -> $dumpFile" -ForegroundColor Cyan
& $mysqldump -u $MysqlUser "-p$MysqlPassword" `
  --single-transaction --routines --triggers --events --hex-blob `
  --default-character-set=utf8mb4 `
  $SourceDb --result-file=$dumpFile
if ($LASTEXITCODE -ne 0) { throw "mysqldump failed: $LASTEXITCODE" }

$size = (Get-Item $dumpFile).Length
Write-Host "    size=$size"
if ($size -lt 1000) { throw 'Backup too small' }

Write-Host "==> Recreate empty $TargetDb" -ForegroundColor Cyan
& $mysql -u $MysqlUser "-p$MysqlPassword" -e "DROP DATABASE IF EXISTS ``$TargetDb``; CREATE DATABASE ``$TargetDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
if ($LASTEXITCODE -ne 0) { throw 'CREATE DATABASE failed' }

Write-Host "==> Import into $TargetDb" -ForegroundColor Cyan
$args = "-u $MysqlUser -p$MysqlPassword --default-character-set=utf8mb4 $TargetDb"
cmd /c "`"$mysql`" $args < `"$dumpFile`""
if ($LASTEXITCODE -ne 0) { throw "import failed: $LASTEXITCODE" }

Write-Host '==> Compare table/view counts' -ForegroundColor Cyan
& $mysql -u $MysqlUser "-p$MysqlPassword" -e @"
SELECT
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$SourceDb' AND TABLE_TYPE='BASE TABLE') AS src_tables,
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$TargetDb' AND TABLE_TYPE='BASE TABLE') AS yj_tables,
  (SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA='$SourceDb') AS src_views,
  (SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA='$TargetDb') AS yj_views;
"@

Write-Host 'Done. Original database untouched.' -ForegroundColor Green
Write-Host "Dump: $dumpFile"
