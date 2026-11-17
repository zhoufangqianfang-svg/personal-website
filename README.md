# 方千方的开发小站 · onlyme.net.cn

个人网站仓库，两个站点放在一起：

| 站点 | 线上地址 | 代码位置 |
| --- | --- | --- |
| 门户（主站） | https://onlyme.net.cn | 仓库根目录：`index.html`、`style.css`、`main.js` 等 |
| 拾词 PickWord（图片点读工具） | https://pickword.onlyme.net.cn | `pickword/` 子目录 |

## 目录结构

```
.
├── index.html          # 门户首页
├── style.css           # 门户样式
├── main.js             # 门户交互（深浅色切换）
├── favicon.svg         # 门户图标
├── robots.txt          # 门户 robots
├── sitemap.xml         # 两个站点的 sitemap
├── deploy/             # Nginx / systemd / 部署脚本
└── pickword/           # 拾词（Vite + React + TypeScript）
    ├── src/
    ├── server/         # 本地开发 API 与生产 API 源码
    ├── api/            # Vercel Serverless 入口（备用）
    ├── public/         # OCR 引擎资源、离线词库
    └── README.md       # 拾词自己的详细说明
```

## 本地开发

门户是纯静态页面，直接双击 `index.html` 或用任意静态服务器打开即可。

拾词：

```bash
cd pickword
pnpm install
pnpm dev
```

默认地址 `http://localhost:5173`。朗读、翻译需要的 Key 参考 `pickword/.env.example`。

## 构建与部署

```bash
cd pickword
npm run build            # 产物：pickword/dist
```

API 服务打包（esbuild）：

```bash
cd pickword
node_modules/.pnpm/@esbuild+win32-x64@*/node_modules/@esbuild/win32-x64/esbuild.exe \
  server/api-server.ts --bundle --platform=node --format=esm \
  --outfile=server/api-server.mjs
```

打包上传：

```bash
tar -czf tools/pickword-deploy.tar.gz \
  index.html style.css main.js favicon.svg robots.txt sitemap.xml \
  pickword/dist pickword/server/api-server.mjs deploy
```

服务器上解压到 `/tmp/pw` 后执行 `bash deploy/setup.sh`；Nginx 配置、systemd 单元和目录布局都在 `deploy/` 里。

## 说明

- 仓库只保留源码与运行必需的静态资源；`node_modules/`、`dist/`、词库原始 CSV、TTS 缓存、本地测试产物都已忽略。
- 服务器密钥只放在服务器 `/opt/pickword/.env`，不进入仓库。
