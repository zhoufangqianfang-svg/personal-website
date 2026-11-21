import http from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { promises as fs, createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.pdf': 'application/pdf', '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip' };
const MAX = 100 * 1024 * 1024;

export async function createStudyServer({ dataDir = process.env.STUDY_DATA_DIR || path.join(ROOT, 'data'), password = process.env.STUDY_ADMIN_PASSWORD || '', origin = process.env.STUDY_PUBLIC_ORIGIN || 'http://127.0.0.1:8790' } = {}) {
  if (password && password.length < 16) throw Error('管理员密码请设置为至少 16 位');
  const publicUrl = new URL(origin);
  if (publicUrl.origin !== origin || !['http:', 'https:'].includes(publicUrl.protocol)) throw Error('STUDY_PUBLIC_ORIGIN 应只包含协议和域名，不带末尾斜杠');
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  const catalogPath = path.join(dataDir, 'catalog.json');
  let catalog;
  try { catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; catalog = []; }
  const salt = randomBytes(16);
  const hash = scryptSync(password || randomBytes(32).toString('hex'), salt, 64);
  const sessions = new Map();
  const failures = new Map();
  let mutation = Promise.resolve();
  const persist = async (next) => { const tmp = catalogPath + '.tmp'; await fs.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600 }); await fs.rename(tmp, catalogPath); catalog = next; };
  const serialize = (fn) => { const result = mutation.then(fn); mutation = result.catch(() => {}); return result; };
  const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
  const bodyJson = async (req) => { let text = ''; for await (const chunk of req) { text += chunk; if (Buffer.byteLength(text) > 4096) throw Error('请求过大'); } return JSON.parse(text || '{}'); };
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    const url = new URL(req.url, origin);
    const token = /(?:^|;\s*)study_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    const expires = sessions.get(token);
    const admin = Boolean(expires && expires > Date.now());
    for (const [key, time] of sessions) if (time < Date.now()) sessions.delete(key);
    try {
      if (['POST', 'DELETE', 'PUT', 'PATCH'].includes(req.method) && req.headers.origin !== origin) return json(res, 403, { error: '请从资料库页面操作' });
      if (url.pathname === '/study/api/session' && req.method === 'GET') return json(res, 200, { admin, loginEnabled: Boolean(password) });
      if (url.pathname === '/study/api/login' && req.method === 'POST') {
        if (!password) return json(res, 503, { error: '管理员登录尚未配置' });
        const ip = req.socket.remoteAddress;
        const now = Date.now();
        for (const [key, entry] of failures) if (entry.until < now) failures.delete(key);
        const entry = failures.get(ip) || { count: 0, until: now + 15 * 60_000 };
        if (entry.count >= 5) return json(res, 429, { error: '尝试次数过多，请 15 分钟后重试' });
        const input = await bodyJson(req);
        if (typeof input.password !== 'string' || !timingSafeEqual(scryptSync(input.password, salt, 64), hash)) { entry.count++; failures.set(ip, entry); return json(res, 401, { error: '密码不正确' }); }
        failures.delete(ip);
        if (sessions.size >= 20) sessions.delete(sessions.keys().next().value);
        const nextToken = randomBytes(32).toString('hex');
        sessions.set(nextToken, now + 8 * 3600_000);
        res.setHeader('Set-Cookie', `study_session=${nextToken}; Path=/study/; HttpOnly; SameSite=Strict; Max-Age=28800${origin.startsWith('https:') ? '; Secure' : ''}`);
        return json(res, 200, { admin: true });
      }
      if (url.pathname === '/study/api/logout' && req.method === 'POST') { sessions.delete(token); res.setHeader('Set-Cookie', 'study_session=; Path=/study/; HttpOnly; SameSite=Strict; Max-Age=0'); return json(res, 200, { ok: true }); }
      if (url.pathname === '/study/api/materials' && req.method === 'GET') return json(res, 200, catalog);
      if (url.pathname === '/study/api/materials' && req.method === 'POST') {
        if (!admin) return json(res, 401, { error: '请先登录管理员账号' });
        const title = (url.searchParams.get('title') || '').trim();
        const category = (url.searchParams.get('category') || '').trim();
        const description = (url.searchParams.get('description') || '').trim();
        const filename = path.basename(url.searchParams.get('filename') || '');
        const ext = path.extname(filename).toLowerCase();
        if (!title || title.length > 100 || !category || category.length > 40 || description.length > 500 || !TYPES[ext]) return json(res, 400, { error: '请填写标题和分类，并选择支持的文件格式' });
        const id = randomUUID();
        const target = path.join(dataDir, id + ext);
        let size = 0;
        try {
          await pipeline(req, new Transform({ transform(chunk, _, cb) { size += chunk.length; cb(size > MAX ? Error('单个文件不能超过 100 MB') : null, chunk); } }), createWriteStream(target + '.part', { flags: 'wx', mode: 0o600 }));
          if (!size) throw Error('不能上传空文件');
          await fs.rename(target + '.part', target);
          const item = { id, title, category, description, filename, ext, size, createdAt: new Date().toISOString() };
          await serialize(() => persist([item, ...catalog]));
          return json(res, 201, item);
        } catch (e) { await fs.rm(target + '.part', { force: true }); await fs.rm(target, { force: true }); throw e; }
      }
      const previewRoute = /^\/study\/api\/materials\/([a-f0-9-]+)\/preview$/.exec(url.pathname);
      if (previewRoute && req.method === 'GET') {
        const item = catalog.find(x => x.id === previewRoute[1]);
        if (!item) return json(res, 404, { error: '资料不存在' });
        if (item.ext !== '.txt') return json(res, 415, { error: '该资料请使用 PDF 预览' });
        const handle = await fs.open(path.join(dataDir, item.id + item.ext), 'r');
        try {
          const buffer = Buffer.alloc(128 * 1024);
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
          return json(res, 200, { text: buffer.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, ''), truncated: item.size > bytesRead });
        } finally { await handle.close(); }
      }
      if (previewRoute && req.method === 'POST') {
        if (!admin) return json(res, 401, { error: '请先登录管理员账号' });
        if (!catalog.some(x => x.id === previewRoute[1])) return json(res, 404, { error: '资料不存在' });
        const previewFile = `${randomUUID()}.preview.pdf`;
        const target = path.join(dataDir, previewFile);
        let size = 0, prefix = Buffer.alloc(0);
        try {
          await pipeline(req, new Transform({ transform(chunk, _, cb) {
            size += chunk.length;
            if (prefix.length < 5) prefix = Buffer.concat([prefix, chunk.subarray(0, 5 - prefix.length)]);
            cb(size > 20 * 1024 * 1024 ? Error('预览 PDF 不能超过 20 MB') : null, chunk);
          } }), createWriteStream(target, { flags: 'wx', mode: 0o600 }));
          if (prefix.toString('ascii') !== '%PDF-') throw Error('请选择有效的 PDF 预览文件');
          const updated = await serialize(async () => {
            const item = catalog.find(x => x.id === previewRoute[1]);
            if (!item) throw Error('资料已被删除，请刷新页面');
            const next = { ...item, previewFile, previewSize: size, previewUpdatedAt: new Date().toISOString() };
            await persist(catalog.map(x => x.id === item.id ? next : x));
            if (item.previewFile) await fs.rm(path.join(dataDir, item.previewFile), { force: true }).catch(() => {});
            return next;
          });
          return json(res, 200, updated);
        } catch (e) { await fs.rm(target, { force: true }); throw e; }
      }
      const remove = /^\/study\/api\/materials\/([a-f0-9-]+)$/.exec(url.pathname);
      if (remove && req.method === 'DELETE') {
        if (!admin) return json(res, 401, { error: '请先登录管理员账号' });
        await serialize(async () => { const item = catalog.find(x => x.id === remove[1]); if (!item) return; await persist(catalog.filter(x => x.id !== item.id)); await fs.rm(path.join(dataDir, item.id + item.ext), { force: true }); if (item.previewFile) await fs.rm(path.join(dataDir, item.previewFile), { force: true }); });
        return json(res, 200, { ok: true });
      }
      const file = /^\/study\/files\/([a-f0-9-]+)$/.exec(url.pathname);
      if (file && req.method === 'GET') {
        const item = catalog.find(x => x.id === file[1]);
        if (!item) return json(res, 404, { error: '资料不存在' });
        const inline = url.searchParams.get('preview') === '1';
        if (inline && item.ext !== '.pdf' && !item.previewFile) return json(res, 404, { error: '这份资料还没有 PDF 预览，请下载原文件查看' });
        const companion = inline && Boolean(item.previewFile);
        const filename = companion ? item.title + '.pdf' : item.filename;
        res.writeHead(200, { 'Content-Type': inline ? 'application/pdf' : TYPES[item.ext], 'Content-Length': companion ? item.previewSize : item.size, 'Cache-Control': inline ? 'no-store' : 'private, no-cache', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="download${inline ? '.pdf' : item.ext}"; filename*=UTF-8''${encodeURIComponent(filename)}` });
        await pipeline(createReadStream(path.join(dataDir, companion ? item.previewFile : item.id + item.ext)), res); return;
      }
      if (req.method === 'GET' && ['/study/vendor/pdf.min.mjs', '/study/vendor/pdf.worker.min.mjs'].includes(url.pathname)) {
        const data = await fs.readFile(path.join(ROOT, 'vendor', path.basename(url.pathname)));
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(data); return;
      }
      if (req.method === 'GET' && ['/study', '/study/', '/study/index.html', '/study/app.js', '/study/style.css', '/study/preview.css'].includes(url.pathname)) {
        const name = url.pathname.endsWith('.js') || url.pathname.endsWith('.css') ? path.basename(url.pathname) : 'index.html';
        const data = await fs.readFile(path.join(ROOT, name));
        res.writeHead(200, { 'Content-Type': name.endsWith('.js') ? 'application/javascript; charset=utf-8' : name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(data); return;
      }
      json(res, 404, { error: '页面不存在' });
    } catch (e) { if (!res.headersSent && !res.destroyed) json(res, 400, { error: e.message }); else res.destroy(); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await createStudyServer();
  server.listen(Number(process.env.PORT || 8790), '127.0.0.1', () => console.log('资料库：http://127.0.0.1:' + (process.env.PORT || 8790) + '/study/'));
}
