#Requires -Version 5.1
<#
.SYNOPSIS
  发版后向百度提交 sitemap / 主动推送官网 URL（hxgc.cc）

.DESCRIPTION
  1) 可选：请求百度 sitemap 更新通知（ping）
  2) 使用「普通收录 - 资源提交 - API 提交」的 token 做主动推送

  Token 获取：
    https://ziyuan.baidu.com/  → 用户中心 → 资源管理 → 数据引入 → 普通收录 → API 提交

  用法示例：
    $env:BAIDU_PUSH_TOKEN = "你的token"
    .\baidu-sitemap-push.ps1

    # 或：
    .\baidu-sitemap-push.ps1 -Token "你的token" -SkipPing
#>
param(
  [string]$Site = "https://hxgc.cc",
  [string]$Token = $env:BAIDU_PUSH_TOKEN,
  [string]$SitemapUrl = "https://hxgc.cc/sitemap.xml",
  [switch]$SkipPing,
  [switch]$SkipPush
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$urls = @(
  "$Site/",
  "$Site/about",
  "$Site/products",
  "$Site/process",
  "$Site/compliance",
  "$Site/news",
  "$Site/contact",
  "$Site/inquiry"
)

Write-Host "=== 百度收录推送 ($Site) ===" -ForegroundColor Cyan

# --- 1. Sitemap 更新通知（无需 token，辅助提醒百度抓取）---
if (-not $SkipPing) {
  $ping = "https://www.baidu.com/s?wd=" + [uri]::EscapeDataString($SitemapUrl)
  try {
    # 备用：部分环境可用 data.zz.baidu.com 的 sitemap 接口；此处以 HEAD 探测 sitemap 可访问性为主
    $head = Invoke-WebRequest -Uri $SitemapUrl -Method Head -UseBasicParsing -TimeoutSec 20
    Write-Host "[OK] sitemap 可访问 HTTP $($head.StatusCode) → $SitemapUrl" -ForegroundColor Green
    Write-Host "     请在搜索资源平台「资源提交 → sitemap」确认已提交该地址。" -ForegroundColor DarkGray
    Write-Host "     （参考搜索页探测已生成：$ping）" -ForegroundColor DarkGray
  }
  catch {
    Write-Host "[FAIL] 无法访问 sitemap：$SitemapUrl" -ForegroundColor Red
    Write-Host "       $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "       请先确认官网已发版且 public/sitemap.xml 已上线。" -ForegroundColor Yellow
  }
}

# --- 2. 主动推送 API ---
if ($SkipPush) {
  Write-Host "[SKIP] 已跳过主动推送 (-SkipPush)" -ForegroundColor Yellow
  exit 0
}

if ([string]::IsNullOrWhiteSpace($Token)) {
  Write-Host "[SKIP] 未设置 Token。请执行：" -ForegroundColor Yellow
  Write-Host '  $env:BAIDU_PUSH_TOKEN = "从百度资源平台复制的token"' -ForegroundColor Yellow
  Write-Host "  .\baidu-sitemap-push.ps1" -ForegroundColor Yellow
  exit 0
}

$api = "http://data.zz.baidu.com/urls?site=$([uri]::EscapeDataString($Site))&token=$([uri]::EscapeDataString($Token))"
$body = ($urls -join "`n") + "`n"

try {
  $resp = Invoke-RestMethod -Uri $api -Method Post -Body $body -ContentType "text/plain" -TimeoutSec 30
  Write-Host "[OK] 主动推送完成" -ForegroundColor Green
  $resp | ConvertTo-Json -Compress | Write-Host
  if ($null -ne $resp.success) {
    Write-Host "成功条数: $($resp.success)  剩余配额: $($resp.remain)" -ForegroundColor Green
  }
  if ($resp.not_same_site -or $resp.not_valid) {
    Write-Host "请检查站点是否与平台绑定一致，以及 URL 是否合法。" -ForegroundColor Yellow
  }
}
catch {
  Write-Host "[FAIL] 主动推送失败：$($_.Exception.Message)" -ForegroundColor Red
  if ($_.ErrorDetails.Message) { Write-Host $_.ErrorDetails.Message -ForegroundColor Red }
  exit 1
}
