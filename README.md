# 拾词 PickWord

> 一张英文图，拾起每一个词。

上传或拍一张英文图片，拾词在浏览器本地识别文字，排成可以点读的句子：点句子朗读并展开中文译文，点单词查看音标、释义、例句和常用搭配。

## 当前进度：第 3 阶段（OCR + 翻译 + 完整词库）

已实现：

- 上传 / 拖拽图片后在**浏览器本地 OCR**（tesseract.js），图片不上传服务器
- 图片预处理：等比缩放、灰度、对比度拉伸；识别进度实时显示
- **只保留英文**：自动去掉音标、中文、词性标记、页码、页眉，只留下英文
- **单词单独成行**：某一行清洗后只剩一个英文单词时（单词表条目、标题词），它会单独占一行，不并进段落
- **按行距还原段落**：同一段里的句子连排，段落之间留空，不再是“一句一块”
- 识别置信度展示；低于 72% 提示重拍或用「编辑文字」直接改
- **点句子自动翻译**：百炼 Qwen-MT，服务端缓存同一句只花一次钱
- **45,000 常用词的离线词库**：首次查词加载约 1.9MB（gzip），含音标、词性、中文释义、词形变化
- 约 40 个精选词条额外带例句、常用搭配、词性变化（派生词）
- 阅读页：点句朗读、逐词高亮、点词卡片、原图对照、文字可编辑
- 桌面右侧固定栏 / 手机底部抽屉两种形态
- 深色模式（跟随系统，可手动切换并记住）、手机适配
- 朗读统一走云端合成（百炼 Qwen-TTS，默认音色 Serena）；顶栏可在 Serena / Cherry / Ethan / Moon / Kai / Maia 之间切换并试听，选择会记住；云端失败不再混用本机音色，保证同一个声音
- 页面内「朗读设置」：保存后输入框立刻清空，页面不显示任何 Key 片段，可一键清除
- 首页显示当前局域网的手机访问地址

## 已知限制

- 手写体、严重倾斜、低分辨率、多栏排版的识别率会明显下降；多栏文章的分栏顺序也可能错
- 单词表的音标和中文会被去掉，只保留英文单词本身；整页单词表会变成一列单词
- 首次识别要下载约 15MB 资源（英文模型 + 引擎），建议在 Wi-Fi 下第一次使用，之后走浏览器缓存
- 词库音标只有一套（ECDICT 以英式记法为主），美 / 英双音标只在少量精选词条里有
- 例句、常用搭配、词性变化目前只在精选词条里；其余 4 万多词只有音标、词性和释义
- 翻译需要联网并配置百炼 Key；没配置时句子仍可朗读，只是没有译文
- 词库不含短语、专有名词和非常用词，查不到时会显示「词典未收录」

## 本地运行

需要 Node.js 18+。

```bash
pnpm install
pnpm dev
```

默认地址 `http://localhost:5173`（本机当前启动在 `5180` 端口）。
同一 Wi-Fi 下，手机访问 `http://<电脑局域网 IP>:5173` 即可，首页底部会显示当前地址。

构建生产版本：

```bash
pnpm build
```

## 线上部署

当前线上地址：**https://pickword.onlyme.net.cn**（HTTP 自动跳转 HTTPS，证书由 Let's Encrypt 自动续期）。门户首页在 **https://onlyme.net.cn**。

- 服务器：阿里云轻量应用服务器，Ubuntu 24.04，2 核 2G，华北 2（北京）
- 架构：Nginx 托管 `dist/` 静态文件，`/api/` 反向代理到 `127.0.0.1:8787` 的 Node 服务
- 进程：systemd 服务 `pickword-api`，启动 `/opt/pickword/server/api-server.mjs`
- 配置：`/opt/pickword/.env`（权限 600，只有服务器本机可读），Key 只放服务端
- 部署文件：`deploy/nginx.conf`、`deploy/pickword-api.service`、`deploy/setup.sh`
- 远程工具：`tools/ssh/remote.mjs`（基于 ssh2，上传 / 执行命令）

重新部署：

```bash
npm run build
# 用 esbuild 打包 API：见 deploy 说明
tar -czf tools/pickword-deploy.tar.gz dist server/api-server.mjs deploy
# 上传后执行 deploy/setup.sh
```



## 目录

```
src/
  App.tsx               应用状态与页面切换
  components/           Header / Landing / Scanner / Reader / WordCard / Sheet / SettingsModal
  data/passage.ts       示例文章
  data/dictionary.ts    精选词条（例句 / 搭配 / 词性变化）+ 同步查词
  lib/fullDict.ts       45k 词库加载、解压、词形还原
  lib/lookupWord.ts     先查精选词条，再查全量词库
  lib/ocr.ts            图片预处理、tesseract 识别、段落与分句还原
  lib/speech.ts         浏览器朗读与逐词高亮（含无 boundary 事件时的降级）
  lib/cloudTts.ts       云端朗读播放 + 按音频时长估算的逐词高亮
  lib/configApi.ts      读写朗读配置
  lib/translate.ts      句子翻译请求
  lib/text.ts           分词与字符偏移
  styles.css            设计系统与响应式
server/dev-api.ts       开发用接口：保存配置、TTS、翻译、局域网地址
public/ocr/             离线 OCR 引擎、wasm 与英文模型
public/dict/            裁剪后的词库（约 1.9MB gzip）
scripts/                词库构建、图片生成、headless 浏览器自检
shots/                  自检截图
```

## 词库数据

词库裁剪自开源项目 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT License），
按词频与 Oxford / Collins 标记取 45,000 个常用词，构建脚本是 `scripts/build-dict.py`。
全量 CSV 不随项目分发，只提交裁剪后的 `public/dict/ecdict.json.gz`。

## 云端朗读配置

打开网站后点右上角的**设置图标**，两种方式二选一：

- **最简单：百炼（DashScope）API Key**（`sk-` 开头）。只填第一栏，下面两栏留空即可，声音是 Qwen-TTS 的 Serena（顶栏可换音色）。
- **智能语音交互**：填 AppKey + AccessKey ID + Secret，区域按项目选上海或北京，权限 `AliyunNLSFullAccess`。

保存后点「试听一句」，成功就能在手机上听到。

隐私处理：

- 保存后输入框立刻清空，页面任何位置都不显示 Key 或 Key 片段
- 服务端接口只返回「是否已配置」，不返回 Key
- 直接访问 `.env.local` 返回 403
- 要彻底移除，点设置里的「清除」

配置写到本机 `.env.local`（已在 `.gitignore` 里）。保存接口只允许本机访问，手机能听但不能改配置。

注意：不要购买「录音文件识别」的时长包——那是语音转文字，和朗读无关。

## 下一步

1. 部署：阿里云轻量（Ubuntu 24.04，2C2G，北京）+ Nginx + systemd；域名 `onlyme.net.cn`，HTTPS 已开，ICP 备案待提交
2. 可选：用大模型给普通词补例句、搭配、词性变化（按需生成 + 缓存）
3. 多栏排版与更差的图片质量（可选接云端 OCR 兜底）

未做（按约定暂缓）：账号、生词本、数据库、导出、分享链接。
