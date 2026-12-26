#!/usr/bin/env bash
# 部署 IP 查询页：同步静态文件 + nginx 配置，然后 reload。
# 换机器时改下面三个变量即可。
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SITE_DIR="${SITE_DIR:-/var/www/ip-query}"
CONF_DIR="${CONF_DIR:-/etc/nginx/conf.d}"
NGINX_RELOAD="${NGINX_RELOAD:-nginx -s reload}"
NGINX_TEST="${NGINX_TEST:-nginx -t}"

echo "==> 同步静态文件到 $SITE_DIR"
mkdir -p "$SITE_DIR/index/assets" "$SITE_DIR/log"
rsync -a --delete "$HERE/site/" "$SITE_DIR/index/"

echo "==> 复制 nginx 配置到 $CONF_DIR"
mkdir -p "$CONF_DIR"
install -m 0644 "$HERE/deploy/ip-query.conf" "$CONF_DIR/ip-query.conf"
install -m 0644 "$HERE/deploy/headers.inc" "$SITE_DIR/headers.inc"

chmod -R a+rX "$SITE_DIR/index"

echo "==> 校验配置"
$NGINX_TEST

echo "==> reload"
$NGINX_RELOAD

echo "==> 完成，检查 https://ip.example.com/"
