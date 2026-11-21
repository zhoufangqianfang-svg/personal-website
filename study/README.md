# 自学资料库

访问 `/study/`。分类由上传时填写的分类自动生成，支持标题、分类和介绍搜索。访客可下载所有资料；PDF 可在线预览，PPT/PPTX 下载后使用演示软件打开。可以把同一 PPT 的 PDF 版本作为另一份资料上传，方便在线阅读。暂不使用第三方 Office 查看器，避免将文件发送到其他服务。

只有管理员可上传或删除。点击“管理资料”输入密码后，填写标题、分类、说明并选择文件即可。支持 PPT、PPTX、PDF、DOC、DOCX、XLSX、TXT、ZIP，单个文件最大 100 MB。没有预设密码，未配置时无法登录。会话持续 8 小时，服务重启后重新登录。

## 本地运行

需要 Node.js 18+，没有第三方依赖。在 `study/` 目录中，用环境变量设置 `STUDY_ADMIN_PASSWORD` 后运行 `node server.mjs`，访问 `http://127.0.0.1:8790/study/`。本地默认地址与允许的请求来源一致；使用其他地址时同步设置 `STUDY_PUBLIC_ORIGIN`。

测试：`node --test study/server.test.mjs`（仓库根目录）。

## 服务器首次安装

先安装 Node.js，并确认 systemd 单元中的路径 `/usr/local/bin/node` 与服务器一致。部署包需包含 `study/` 和 `deploy/study-library.service`。执行 `deploy/setup-study.sh` 会安装程序和创建低权限用户，上传文件存在独立持久目录 `/var/lib/study-library`，不会随程序升级覆盖。

首次安装将生成 `/opt/study-library/.env`（权限 600）。在服务器本地编辑该文件，填写管理员密码，保留 `STUDY_PUBLIC_ORIGIN=https://onlyme.net.cn`，再执行 `systemctl restart study-library`。不要把密码发到聊天、写进 Git 或放在网页脚本中。百炼等其他服务密钥与资料库无关。

当前只提供独立程序，没有修改主站入口或 Nginx 配置，也没有部署。以后接入时，由服务器将 `/study/` 转发到 `127.0.0.1:8790`，上传限制设为 100 MB。实际访问域名应与 `STUDY_PUBLIC_ORIGIN` 一致。

备份 `/var/lib/study-library/` 整个目录及受保护的 `.env` 文件。目录中的 `catalog.json` 保存分类和资料信息，其余文件为原文件。文件直接从应用下载，不暴露数据目录。上传的内容对所有访客公开，上传前确认可公开分享。

## 验收

1. 访客可以浏览、搜索、按分类筛选、下载；无法直接调用上传和删除接口。
2. 管理员登录后可上传 PDF/PPTX，刷新后资料仍在；退出后管理权限失效。
3. PDF 可预览，PPTX 以附件下载，下载内容与原文件一致。
4. 重启服务后资料保留，管理员需重新登录。
