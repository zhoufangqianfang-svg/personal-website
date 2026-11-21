#!/bin/bash
set -eu
SOURCE="$(cd "$(dirname "$0")/.." && pwd)"
id -u study-library >/dev/null 2>&1 || useradd --system --home /nonexistent --shell /usr/sbin/nologin study-library
install -d -m 755 /opt/study-library
install -d -o study-library -g study-library -m 700 /var/lib/study-library
install -m 644 "$SOURCE"/study/server.mjs "$SOURCE"/study/index.html "$SOURCE"/study/style.css "$SOURCE"/study/preview.css "$SOURCE"/study/app.js /opt/study-library/
rm -rf /opt/study-library/vendor
cp -R "$SOURCE/study/vendor" /opt/study-library/
if [ ! -f /opt/study-library/.env ]; then
  install -m 600 "$SOURCE/study/.env.example" /opt/study-library/.env
fi
install -m 644 "$SOURCE/deploy/study-library.service" /etc/systemd/system/study-library.service
systemctl daemon-reload
systemctl enable study-library
systemctl restart study-library
echo '资料库程序已安装。首次使用请在服务器填写 /opt/study-library/.env 中的管理密码，再重启 study-library。'
