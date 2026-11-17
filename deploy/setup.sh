#!/bin/bash
set -e

mkdir -p /opt/pickword/server
mkdir -p /var/www/pickword
touch /opt/pickword/.env
chmod 600 /opt/pickword/.env

rm -rf /var/www/pickword/dist
cp -r /tmp/pw/dist /var/www/pickword/dist
cp /tmp/pw/server/api-server.mjs /opt/pickword/server/api-server.mjs

# 个人主页（暂放 /portal/）
rm -rf /var/www/portal
cp -r /tmp/pw/homepage /var/www/portal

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
