#!/usr/bin/env bash
# 发版后向百度主动推送官网 URL（在 Linux 服务器上执行）
#
# Token 获取：百度搜索资源平台 → 普通收录 → API 提交
#
# 用法：
#   export BAIDU_PUSH_TOKEN="你的token"
#   bash baidu-sitemap-push.sh
#
# 或一次性：
#   BAIDU_PUSH_TOKEN="你的token" bash baidu-sitemap-push.sh

set -euo pipefail

SITE="${SITE:-https://hxgc.cc}"
TOKEN="${BAIDU_PUSH_TOKEN:-}"
SITEMAP_URL="${SITEMAP_URL:-https://hxgc.cc/sitemap.xml}"

URLS=$(cat <<EOF
${SITE}/
${SITE}/about
${SITE}/products
${SITE}/process
${SITE}/compliance
${SITE}/news
${SITE}/contact
${SITE}/inquiry
EOF
)

echo "=== 百度收录推送 ($SITE) ==="

echo "[1] 检查 sitemap..."
if curl -fsI --connect-timeout 15 "$SITEMAP_URL" >/dev/null; then
  echo "[OK] sitemap 可访问 → $SITEMAP_URL"
  echo "     请确认搜索资源平台已提交该 sitemap。"
else
  echo "[FAIL] 无法访问 $SITEMAP_URL"
  echo "       请先确认官网已发版且 sitemap.xml 在网站根目录。"
  exit 1
fi

if [[ -z "$TOKEN" ]]; then
  echo "[SKIP] 未设置 BAIDU_PUSH_TOKEN"
  echo "       export BAIDU_PUSH_TOKEN=\"从百度资源平台复制的token\""
  echo "       bash baidu-sitemap-push.sh"
  exit 0
fi

API="http://data.zz.baidu.com/urls?site=${SITE}&token=${TOKEN}"

echo "[2] 主动推送 URL..."
RESP=$(curl -sS -X POST "$API" \
  -H "Content-Type: text/plain" \
  --data-binary "$URLS")

echo "[OK] 接口返回：$RESP"

if echo "$RESP" | grep -q '"success"'; then
  echo "推送完成。success=成功条数，remain=当日剩余配额。"
else
  echo "[WARN] 返回异常，请检查：站点是否已验证、site 是否为 https://hxgc.cc、token 是否正确。"
  exit 1
fi
