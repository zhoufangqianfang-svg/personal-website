#!/bin/bash
set -e

mkdir -p /opt/pickword/server
mkdir -p /var/www/pickword
touch /opt/pickword/.env
chmod 600 /opt/pickword/.env

rm -rf /var/www/pickword/dist
cp -r /tmp/pw/pickword/dist /var/www/pickword/dist
cp /tmp/pw/pickword/server/api-server.mjs /opt/pickword/server/api-server.mjs

# 个人主页（门户，根域名）
rm -rf /var/www/portal
mkdir -p /var/www/portal
cp /tmp/pw/index.html /tmp/pw/style.css /tmp/pw/main.js /tmp/pw/favicon.svg /tmp/pw/robots.txt /tmp/pw/sitemap.xml /var/www/portal/

cp /tmp/pw/deploy/nginx.conf /etc/nginx/sites-available/pickword
ln -sf /etc/nginx/sites-available/pickword /etc/nginx/sites-enabled/pickword
rm -f /etc/nginx/sites-enabled/default

cp /tmp/pw/deploy/pickword-api.service /etc/systemd/system/pickword-api.service
systemctl daemon-reload
systemctl enable pickword-api >/dev/null 2>&1 || true
systemctl restart pickword-api
nginx -t
systemctl restart nginx

sleep 1
systemctl is-active pickword-api
curl -s -o /dev/null -w "local index: %{http_code}\n" http://127.0.0.1/
curl -s -o /dev/null -w "local api config: %{http_code}\n" http://127.0.0.1/api/config
