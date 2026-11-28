import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const ENV_PATH = path.resolve(process.cwd(), '.env.local');
const ENV_KEYS = [
  'ALIYUN_NLS_APPKEY',
  'ALIYUN_ACCESS_KEY_ID',
  'ALIYUN_ACCESS_KEY_SECRET',
  'ALIYUN_NLS_REGION',
  'DASHSCOPE_API_KEY',
  'DASHSCOPE_WORKSPACE_ID',
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

function loadEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return;
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

function readEnvValues(): Record<string, string> {
  const values: Record<string, string> = {};
  if (!fs.existsSync(ENV_PATH)) return values;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
}

function region(): string {
  return process.env.ALIYUN_NLS_REGION || 'cn-shanghai';
}

type Accent = 'us' | 'uk';

const ACCENT_VOICES = {
  dashscope: { us: 'Annie_v3.1', uk: 'Emily_v3.1' },
  nls: { us: 'annie', uk: 'olivia' },
} as const;

function dashscopeKey(): string {
  if (process.env.DASHSCOPE_API_KEY) return process.env.DASHSCOPE_API_KEY;
  const appkey = process.env.ALIYUN_NLS_APPKEY ?? '';
  return appkey.startsWith('sk-') ? appkey : '';
}

function dashscopeWorkspaceId(): string {
  return process.env.DASHSCOPE_WORKSPACE_ID ?? '';
}

function nlsConfigured(): boolean {
  const appkey = process.env.ALIYUN_NLS_APPKEY ?? '';
  return Boolean(
    appkey &&
      !appkey.startsWith('sk-') &&
      process.env.ALIYUN_ACCESS_KEY_ID &&
      process.env.ALIYUN_ACCESS_KEY_SECRET,
  );
}

function provider(): 'dashscope' | 'nls' | null {
  if (dashscopeKey()) return 'dashscope';
  if (nlsConfigured()) return 'nls';
  return null;
}

function configured(): boolean {
  return provider() !== null;
}

function ttsConfigured(): boolean {
  const current = provider();
  if (current === 'dashscope') return Boolean(dashscopeWorkspaceId());
  return current === 'nls';
}

function describeError(error: unknown): string {
  const err = error as Error & { cause?: { code?: string; message?: string } };
  const cause = err.cause?.code || err.cause?.message;
  return cause ? `${err.message}（${cause}）` : err.message || String(error);
}

function configPayload() {
  // 只返回是否已配置，绝不返回任何 Key 片段。
  return {
    available: true,
    configured: configured(),
    ttsConfigured: ttsConfigured(),
    provider: provider(),
    region: region(),
  };
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function isProxied(req: IncomingMessage): boolean {
  return Boolean(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']);
}

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function isLoopback(req: IncomingMessage): boolean {
  // 经过隧道/反向代理的请求一律当作外部请求，禁止改配置。
  if (isProxied(req)) return false;
  const address = req.socket.remoteAddress ?? '';
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > 32 * 1024) throw new Error('请求体太大');
    chunks.push(buffer);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function percentEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '%20');
}

let tokenCache: { id: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.id;

  const params: Record<string, string> = {
    AccessKeyId: process.env.ALIYUN_ACCESS_KEY_ID ?? '',
    Action: 'CreateToken',
    Format: 'JSON',
    RegionId: region(),
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: crypto.randomUUID(),
    SignatureVersion: '1.0',
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: '2019-02-28',
  };

  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join('&');
  const stringToSign = `GET&%2F&${percentEncode(canonical)}`;
  const signature = crypto
    .createHmac('sha1', `${process.env.ALIYUN_ACCESS_KEY_SECRET ?? ''}&`)
    .update(stringToSign)
    .digest('base64');

  const url = `https://nls-meta.${region()}.aliyuncs.com/?${canonical}&Signature=${percentEncode(signature)}`;
  const response = await fetch(url);
  const data = (await response.json().catch(() => null)) as
    | { Token?: { Id?: string; ExpireTime?: number }; Code?: string; Message?: string }
    | null;

  if (!response.ok || !data?.Token?.Id) {
    throw new Error(data?.Message || data?.Code || `获取 token 失败（HTTP ${response.status}）`);
  }

  tokenCache = {
    id: data.Token.Id,
    expiresAt: (data.Token.ExpireTime ?? Math.floor(Date.now() / 1000) + 86_000) * 1000,
  };
  return tokenCache.id;
}

async function synthesizeChunk(text: string, voiceName: string): Promise<Buffer> {
  const token = await getToken();
  const body = JSON.stringify({
    appkey: process.env.ALIYUN_NLS_APPKEY,
    token,
    text,
    format: 'mp3',
    sample_rate: 16000,
    voice: voiceName,
    volume: 60,
    speech_rate: 0,
    pitch_rate: 0,
  });

  const response = await fetch(`https://nls-gateway-${region()}.aliyuncs.com/stream/v1/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('audio') || contentType.includes('mpeg')) {
    return Buffer.from(await response.arrayBuffer());
  }

  const data = (await response.json().catch(() => null)) as { message?: string; Message?: string } | null;
  throw new Error(data?.message || data?.Message || `语音合成失败（HTTP ${response.status}）`);
}

async function synthesize(text: string, voiceName: string): Promise<Buffer> {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > 280) {
    let cut = rest.lastIndexOf(' ', 280);
    if (cut < 120) cut = 280;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    buffers.push(await synthesizeChunk(chunk, voiceName));
  }
  return Buffer.concat(buffers);
}

async function synthesizeDashscope(text: string, apiKey: string, voiceName: string): Promise<Buffer> {
  const workspaceId = dashscopeWorkspaceId();
  const response = await fetch(
    `https://${workspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen-audio-3.1-tts-flash',
        input: {
          text,
          voice: voiceName,
          format: 'wav',
          sample_rate: 24000,
          rate: 0.92,
          language_hints: ['en'],
          seed: 0,
        },
      }),
    },
  );

  const data = (await response.json().catch(() => null)) as {
    status_code?: number;
    code?: string;
    message?: string;
    output?: { audio?: { data?: string; url?: string } };
  } | null;

  if (!response.ok || !data || (data.status_code ?? 200) >= 400) {
    throw new Error(data?.message || data?.code || `语音合成失败（HTTP ${response.status}）`);
  }

  const audio = data.output?.audio;
  if (audio?.data) return Buffer.from(audio.data, 'base64');
  if (audio?.url) {
    const file = await fetch(audio.url);
    if (!file.ok) throw new Error(`下载合成音频失败（HTTP ${file.status}）`);
    return Buffer.from(await file.arrayBuffer());
  }
  throw new Error('语音合成成功，但没有返回音频');
}

async function synthesizeAny(
  text: string,
  accent: Accent,
): Promise<{ buffer: Buffer; contentType: string }> {
  const key = dashscopeKey();
  if (key) {
    return {
      buffer: await synthesizeDashscope(text, key, ACCENT_VOICES.dashscope[accent]),
      contentType: 'audio/wav',
    };
  }
  return { buffer: await synthesize(text, ACCENT_VOICES.nls[accent]), contentType: 'audio/mpeg' };
}

/**
 * 同一段文字 + 同一种口音只合成一次。
 * Qwen-Audio-TTS 是生成式模型，同一句话两次生成会有细微差别，
 * 缓存后重复点击听到的就是同一段音频。
 */
const ttsCache = new Map<string, { buffer: Buffer; contentType: string }>();
let ttsCacheBytes = 0;
const TTS_CACHE_MAX_ITEMS = 500;
const TTS_CACHE_MAX_BYTES = 48 * 1024 * 1024;

/** 磁盘缓存目录：服务重启后同一段文字仍然复用同一段音频。 */
const TTS_CACHE_DIR = process.env.TTS_CACHE_DIR || path.resolve(process.cwd(), 'tts-cache');

function ttsDiskBase(voiceName: string, text: string): string {
  const hash = crypto
    .createHash('sha1')
    .update(`${voiceName}\u0000${text}`)
    .digest('hex');
  return path.join(TTS_CACHE_DIR, hash);
}

function readDiskTts(voiceName: string, text: string) {
  const base = ttsDiskBase(voiceName, text);
  const candidates = [
    { ext: 'wav', contentType: 'audio/wav' },
    { ext: 'mp3', contentType: 'audio/mpeg' },
  ] as const;
  for (const candidate of candidates) {
    try {
      const buffer = fs.readFileSync(`${base}.${candidate.ext}`);
      if (buffer.length > 0) return { buffer, contentType: candidate.contentType };
    } catch {
      /* 没命中就试下一个 */
    }
  }
  return null;
}

function writeDiskTts(voiceName: string, text: string, value: { buffer: Buffer; contentType: string }) {
  const base = ttsDiskBase(voiceName, text);
  const ext = value.contentType.includes('wav') ? 'wav' : 'mp3';
  fs.promises
    .mkdir(TTS_CACHE_DIR, { recursive: true })
    .then(() => fs.promises.writeFile(`${base}.${ext}`, value.buffer))
    .catch(() => {
      /* 磁盘缓存失败不影响朗读 */
    });
}

function rememberTts(key: string, value: { buffer: Buffer; contentType: string }) {
  const existing = ttsCache.get(key);
  if (existing) {
    ttsCacheBytes -= existing.buffer.length;
    ttsCache.delete(key);
  }
  ttsCache.set(key, value);
  ttsCacheBytes += value.buffer.length;
  while (
    (ttsCache.size > TTS_CACHE_MAX_ITEMS || ttsCacheBytes > TTS_CACHE_MAX_BYTES) &&
    ttsCache.size > 1
  ) {
    const oldest = ttsCache.keys().next().value;
    if (oldest === undefined) break;
    const entry = ttsCache.get(oldest);
    if (entry) ttsCacheBytes -= entry.buffer.length;
    ttsCache.delete(oldest);
  }
}

const translationCache = new Map<string, string>();

function rememberTranslation(source: string, translation: string) {
  if (translationCache.size >= 600) {
    const oldest = translationCache.keys().next().value;
    if (oldest !== undefined) translationCache.delete(oldest);
  }
  translationCache.set(source, translation);
}

async function translateWithQwen(text: string): Promise<string> {
  const key = dashscopeKey();
  if (!key) throw new Error('还没有配置百炼 API Key');

  const call = async (body: unknown): Promise<string> => {
    const response = await fetch(
      'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    const data = (await response.json().catch(() => null)) as
      | {
          choices?: { message?: { content?: string } }[];
          error?: { message?: string };
          message?: string;
        }
      | null;

    if (!response.ok) {
      throw new Error(data?.error?.message || data?.message || `翻译失败（HTTP ${response.status}）`);
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('翻译接口没有返回内容');
    return content.trim();
  };

  try {
    return await call({
      model: 'qwen-mt-turbo',
      messages: [{ role: 'user', content: text }],
      translation_options: { source_lang: 'English', target_lang: 'Chinese' },
    });
  } catch {
    // 有些账号没开通 qwen-mt，退回通用模型。
    return await call({
      model: 'qwen-plus',
      messages: [
        {
          role: 'system',
          content:
            '你是英语教材翻译助手。把用户给的英文翻译成自然、准确的简体中文，只输出译文，不要解释，不要加引号。',
        },
        { role: 'user', content: text },
      ],
      temperature: 0.2,
    });
  }
}

const rateWindow = new Map<string, { count: number; resetAt: number }>();
const dailyUsage = { date: '', tts: 0, translate: 0 };
const DAILY_LIMIT = 2000;

function allowDaily(kind: 'tts' | 'translate'): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyUsage.date !== today) {
    dailyUsage.date = today;
    dailyUsage.tts = 0;
    dailyUsage.translate = 0;
  }
  if (dailyUsage[kind] >= DAILY_LIMIT) return false;
  dailyUsage[kind] += 1;
  return true;
}

function allowRequest(req: IncomingMessage): boolean {
  const key = clientIp(req);
  const now = Date.now();
  const entry = rateWindow.get(key);
  if (!entry || entry.resetAt < now) {
    rateWindow.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= 120;
}

export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/api/')) return false;

  const isCloud = Boolean(process.env.VERCEL);

  if (url.pathname === '/api/network' && req.method === 'GET') {
    const urls: string[] = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const info of list ?? []) {
        if (info.family === 'IPv4' && !info.internal) urls.push(info.address);
      }
    }
    json(res, 200, { urls });
    return true;
  }

  if (url.pathname === '/api/config' && req.method === 'GET') {
    json(res, 200, configPayload());
    return true;
  }

  if (url.pathname === '/api/config' && req.method === 'POST') {
    if (isCloud) {
      json(res, 403, { error: '云端部署请在 Vercel 的环境变量里配置 Key' });
      return true;
    }
    if (!isLoopback(req)) {
      json(res, 403, { error: '只允许在本机浏览器里保存配置' });
      return true;
    }
    try {
      const body = await readJson(req);
      const appkey = String(body.appkey ?? '').trim();
      const accessKeyId = String(body.accessKeyId ?? '').trim();
      const accessKeySecret = String(body.accessKeySecret ?? '').trim();
      const workspaceId = String(body.workspaceId ?? '').trim();
      const regionValue = String(body.region ?? '').trim() || 'cn-shanghai';
      const isDashscope = appkey.startsWith('sk-');

      if (!appkey) {
        json(res, 400, { error: '要填智能语音交互的 AppKey，或百炼的 sk- API Key' });
        return true;
      }
      if (!isDashscope && (!accessKeyId || !accessKeySecret)) {
        json(res, 400, { error: '走智能语音交互时，AccessKey ID 和 Secret 都要填' });
        return true;
      }
      if (isDashscope && !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
        json(res, 400, { error: '使用标准美音和英音需要填写百炼业务空间 ID' });
        return true;
      }
      if (!isDashscope && !/^cn-[a-z]+$/.test(regionValue)) {
        json(res, 400, { error: '区域格式不对，例如 cn-shanghai' });
        return true;
      }

      const existing = readEnvValues();
      const next: Record<string, string> = {
        ...existing,
        ALIYUN_NLS_REGION: regionValue,
      };
      if (isDashscope) {
        next.DASHSCOPE_API_KEY = appkey;
        next.DASHSCOPE_WORKSPACE_ID = workspaceId;
        delete next.ALIYUN_NLS_APPKEY;
        delete next.ALIYUN_ACCESS_KEY_ID;
        delete next.ALIYUN_ACCESS_KEY_SECRET;
      } else {
        next.ALIYUN_NLS_APPKEY = appkey;
        next.ALIYUN_ACCESS_KEY_ID = accessKeyId;
        next.ALIYUN_ACCESS_KEY_SECRET = accessKeySecret;
        delete next.DASHSCOPE_API_KEY;
        delete next.DASHSCOPE_WORKSPACE_ID;
      }
      const content = Object.entries(next)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
      fs.writeFileSync(ENV_PATH, `${content}\n`, 'utf8');

      for (const key of ENV_KEYS) {
        if (next[key]) process.env[key] = next[key];
        else delete process.env[key];
      }
      tokenCache = null;

      json(res, 200, configPayload());
    } catch (error) {
      json(res, 400, { error: describeError(error) });
    }
    return true;
  }

  if (url.pathname === '/api/config' && req.method === 'DELETE') {
    if (isCloud) {
      json(res, 403, { error: '云端部署请在 Vercel 的环境变量里管理 Key' });
      return true;
    }
    if (!isLoopback(req)) {
      json(res, 403, { error: '只允许在本机浏览器里修改配置' });
      return true;
    }
    try {
      const existing = readEnvValues();
      for (const key of ENV_KEYS) delete existing[key];
      const content = Object.entries(existing)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
      if (content) fs.writeFileSync(ENV_PATH, `${content}\n`, 'utf8');
      else if (fs.existsSync(ENV_PATH)) fs.unlinkSync(ENV_PATH);

      for (const key of ENV_KEYS) delete process.env[key];
      tokenCache = null;
      json(res, 200, configPayload());
    } catch (error) {
      json(res, 400, { error: describeError(error) });
    }
    return true;
  }

  if (url.pathname === '/api/tts' && req.method === 'POST') {
    if (!allowRequest(req)) {
      json(res, 429, { error: '请求太频繁，先歇一下' });
      return true;
    }
    if (!allowDaily('tts')) {
      json(res, 429, { error: '今天的朗读额度用完了，明天再试' });
      return true;
    }
    if (!ttsConfigured()) {
      json(res, 503, { error: '还没有配置阿里云语音合成' });
      return true;
    }
    try {
      const body = await readJson(req);
      const text = String(body.text ?? '').trim();
      const accent: Accent = body.accent === 'uk' ? 'uk' : 'us';
      if (!text) {
        json(res, 400, { error: '没有要朗读的文字' });
        return true;
      }
      if (text.length > 1200) {
        json(res, 400, { error: '一次最多朗读 1200 个字符' });
        return true;
      }

      const voiceName =
        provider() === 'dashscope' ? ACCENT_VOICES.dashscope[accent] : ACCENT_VOICES.nls[accent];
      const cacheKey = `${voiceName}\u0000${text}`;
      let audio = ttsCache.get(cacheKey) ?? readDiskTts(voiceName, text);
      if (audio) {
        // 命中缓存时移到队尾，保持 LRU 顺序。
        ttsCache.delete(cacheKey);
        ttsCache.set(cacheKey, audio);
      } else {
        audio = await synthesizeAny(text, accent);
        rememberTts(cacheKey, audio);
        writeDiskTts(voiceName, text, audio);
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', audio.contentType);
      res.setHeader('Content-Length', String(audio.buffer.length));
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.end(audio.buffer);
    } catch (error) {
      json(res, 502, { error: describeError(error) });
    }
    return true;
  }

  if (url.pathname === '/api/translate' && req.method === 'POST') {
    if (!allowRequest(req)) {
      json(res, 429, { error: '请求太频繁，先歇一下' });
      return true;
    }
    if (!allowDaily('translate')) {
      json(res, 429, { error: '今天的翻译额度用完了，明天再试' });
      return true;
    }
    if (!dashscopeKey()) {
      json(res, 503, { error: '还没有配置百炼 API Key' });
      return true;
    }
    try {
      const body = await readJson(req);
      const text = String(body.text ?? '').trim();
      if (!text) {
        json(res, 400, { error: '没有要翻译的文字' });
        return true;
      }
      if (text.length > 800) {
        json(res, 400, { error: '一次最多翻译 800 个字符' });
        return true;
      }

      const cached = translationCache.get(text);
      if (cached) {
        json(res, 200, { translation: cached, cached: true });
        return true;
      }

      const translation = await translateWithQwen(text);
      rememberTranslation(text, translation);
      json(res, 200, { translation });
    } catch (error) {
      json(res, 502, { error: describeError(error) });
    }
    return true;
  }

  json(res, 404, { error: 'not found' });
  return true;
}

export function devApi(): Plugin {
  return {
    name: 'pickword-dev-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        handleApi(req, res)
          .then((handled) => {
            if (!handled) next();
          })
          .catch((error: unknown) => {
            json(res, 500, { error: (error as Error).message });
          });
      });
    },
  };
}
