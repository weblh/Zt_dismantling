<#
.SYNOPSIS
  将原库 dismantling_platform 的系统管理数据同步到议价库 dismantling_platform_yj。
  仅覆盖 sys_*（菜单 / 用户 / 角色 / 部门 / 字典 / 权限关联），不改业务与简道云镜像表，不改原库。

.EXAMPLE
  .\deploy\sql\sync-bargain-system-data.ps1
.EXAMPLE
  .\deploy\sql\sync-bargain-system-data.ps1 -MysqlUser root -MysqlPassword '***'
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

# 顺序：先主表后关联表；导入前会 TRUNCATE 目标库同名表
$SysTables = @(
  'sys_dept',
  'sys_dict_type',
  'sys_dict_item',
  'sys_menu',
  'sys_role',
  'sys_user',
  'sys_role_menu',
  'sys_user_role',
  'sys_user_menu'
)

$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$dumpFile = Join-Path $BackupDir "sys_tables_from_${SourceDb}_$ts.sql"
$yjBackup = Join-Path $BackupDir "sys_tables_yj_before_sync_$ts.sql"

Write-Host "==> Backup current $TargetDb sys_* -> $yjBackup" -ForegroundColor Cyan
& $mysqldump -u $MysqlUser "-p$MysqlPassword" `
  --single-transaction --hex-blob --default-character-set=utf8mb4 `
  --complete-insert --skip-triggers `
  $TargetDb @SysTables --result-file=$yjBackup
if ($LASTEXITCODE -ne 0) { throw "yj backup mysqldump failed: $LASTEXITCODE" }

Write-Host "==> Dump $SourceDb sys_* -> $dumpFile" -ForegroundColor Cyan
& $mysqldump -u $MysqlUser "-p$MysqlPassword" `
  --single-transaction --hex-blob --default-character-set=utf8mb4 `
  --complete-insert --skip-triggers --no-create-info `
  $SourceDb @SysTables --result-file=$dumpFile
if ($LASTEXITCODE -ne 0) { throw "source mysqldump failed: $LASTEXITCODE" }

$size = (Get-Item $dumpFile).Length
Write-Host "    dump size=$size"
if ($size -lt 100) { throw 'Dump too small' }

Write-Host "==> Truncate $TargetDb sys_* then import" -ForegroundColor Cyan
$truncateSql = @"
SET FOREIGN_KEY_CHECKS=0;
TRUNCATE TABLE ``sys_user_menu``;
TRUNCATE TABLE ``sys_user_role``;
TRUNCATE TABLE ``sys_role_menu``;
TRUNCATE TABLE ``sys_user``;
TRUNCATE TABLE ``sys_role``;
TRUNCATE TABLE ``sys_menu``;
TRUNCATE TABLE ``sys_dict_item``;
TRUNCATE TABLE ``sys_dict_type``;
TRUNCATE TABLE ``sys_dept``;
SET FOREIGN_KEY_CHECKS=1;
"@
& $mysql -u $MysqlUser "-p$MysqlPassword" --default-character-set=utf8mb4 $TargetDb -e $truncateSql
if ($LASTEXITCODE -ne 0) { throw 'TRUNCATE failed' }

cmd /c "`"$mysql`" -u $MysqlUser -p$MysqlPassword --default-character-set=utf8mb4 $TargetDb < `"$dumpFile`""
if ($LASTEXITCODE -ne 0) { throw "import failed: $LASTEXITCODE" }

Write-Host '==> Verify row counts' -ForegroundColor Cyan
$verify = ($SysTables | ForEach-Object {
  "SELECT '$_' AS tbl, (SELECT COUNT(*) FROM ``$SourceDb``.``$_``) AS src, (SELECT COUNT(*) FROM ``$TargetDb``.``$_``) AS yj"
}) -join " UNION ALL "
& $mysql -u $MysqlUser "-p$MysqlPassword" --default-character-set=utf8mb4 -e $verify

$mismatch = & $mysql -u $MysqlUser "-p$MysqlPassword" -N -e @"
SELECT COUNT(*) FROM (
$(($SysTables | ForEach-Object {
  "SELECT '$_' AS tbl, (SELECT COUNT(*) FROM ``$SourceDb``.``$_``) AS src, (SELECT COUNT(*) FROM ``$TargetDb``.``$_``) AS yj"
}) -join " UNION ALL ")
) t WHERE src <> yj;
"@
if ([int]$mismatch -gt 0) {
  throw "Count mismatch after sync (tables differing: $mismatch)"
}

Write-Host 'Done. Original DB untouched; bargain business tables untouched.' -ForegroundColor Green
Write-Host "Source dump: $dumpFile"
Write-Host "YJ backup:   $yjBackup"
