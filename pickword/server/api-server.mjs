// server/api-server.ts
import http from "node:http";

// server/dev-api.ts
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var ENV_PATH = path.resolve(process.cwd(), ".env.local");
var ENV_KEYS = [
  "ALIYUN_NLS_APPKEY",
  "ALIYUN_ACCESS_KEY_ID",
  "ALIYUN_ACCESS_KEY_SECRET",
  "ALIYUN_NLS_REGION",
  "DASHSCOPE_API_KEY",
  "DASHSCOPE_WORKSPACE_ID"
];
function loadEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return;
  const text = fs.readFileSync(ENV_PATH, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}
loadEnvFile();
function readEnvValues() {
  const values = {};
  if (!fs.existsSync(ENV_PATH)) return values;
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
}
function region() {
  return process.env.ALIYUN_NLS_REGION || "cn-shanghai";
}
var ACCENT_VOICES = {
  dashscope: { us: "Annie_v3.1", uk: "Emily_v3.1" },
  nls: { us: "annie", uk: "olivia" }
};
function dashscopeKey() {
  if (process.env.DASHSCOPE_API_KEY) return process.env.DASHSCOPE_API_KEY;
  const appkey = process.env.ALIYUN_NLS_APPKEY ?? "";
  return appkey.startsWith("sk-") ? appkey : "";
}
function dashscopeWorkspaceId() {
  return process.env.DASHSCOPE_WORKSPACE_ID ?? "";
}
function nlsConfigured() {
  const appkey = process.env.ALIYUN_NLS_APPKEY ?? "";
  return Boolean(
    appkey && !appkey.startsWith("sk-") && process.env.ALIYUN_ACCESS_KEY_ID && process.env.ALIYUN_ACCESS_KEY_SECRET
  );
}
function provider() {
  if (dashscopeKey()) return "dashscope";
  if (nlsConfigured()) return "nls";
  return null;
}
function configured() {
  return provider() !== null;
}
function ttsConfigured() {
  const current = provider();
  if (current === "dashscope") return Boolean(dashscopeWorkspaceId());
  return current === "nls";
}
function describeError(error) {
  const err = error;
  const cause = err.cause?.code || err.cause?.message;
  return cause ? `${err.message}\uFF08${cause}\uFF09` : err.message || String(error);
}
function configPayload() {
  return {
    available: true,
    configured: configured(),
    ttsConfigured: ttsConfigured(),
    provider: provider(),
    region: region()
  };
}
function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
function isProxied(req) {
  return Boolean(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]);
}
function clientIp(req) {
  const forwarded = req.headers["cf-connecting-ip"] ?? req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}
function isLoopback(req) {
  if (isProxied(req)) return false;
  const address = req.socket.remoteAddress ?? "";
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk;
    size += buffer.length;
    if (size > 32 * 1024) throw new Error("\u8BF7\u6C42\u4F53\u592A\u5927");
    chunks.push(buffer);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function percentEncode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, "%20");
}
var tokenCache = null;
async function getToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 6e4) return tokenCache.id;
  const params = {
    AccessKeyId: process.env.ALIYUN_ACCESS_KEY_ID ?? "",
    Action: "CreateToken",
    Format: "JSON",
    RegionId: region(),
    SignatureMethod: "HMAC-SHA1",
    SignatureNonce: crypto.randomUUID(),
    SignatureVersion: "1.0",
    Timestamp: (/* @__PURE__ */ new Date()).toISOString().replace(/\.\d{3}Z$/, "Z"),
    Version: "2019-02-28"
  };
  const canonical = Object.keys(params).sort().map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`).join("&");
  const stringToSign = `GET&%2F&${percentEncode(canonical)}`;
  const signature = crypto.createHmac("sha1", `${process.env.ALIYUN_ACCESS_KEY_SECRET ?? ""}&`).update(stringToSign).digest("base64");
  const url = `https://nls-meta.${region()}.aliyuncs.com/?${canonical}&Signature=${percentEncode(signature)}`;
  const response = await fetch(url);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.Token?.Id) {
    throw new Error(data?.Message || data?.Code || `\u83B7\u53D6 token \u5931\u8D25\uFF08HTTP ${response.status}\uFF09`);
  }
  tokenCache = {
    id: data.Token.Id,
    expiresAt: (data.Token.ExpireTime ?? Math.floor(Date.now() / 1e3) + 86e3) * 1e3
  };
  return tokenCache.id;
}
async function synthesizeChunk(text, voiceName) {
  const token = await getToken();
  const body = JSON.stringify({
    appkey: process.env.ALIYUN_NLS_APPKEY,
    token,
    text,
    format: "mp3",
    sample_rate: 16e3,
    voice: voiceName,
    volume: 60,
    speech_rate: 0,
    pitch_rate: 0
  });
  const response = await fetch(`https://nls-gateway-${region()}.aliyuncs.com/stream/v1/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("audio") || contentType.includes("mpeg")) {
    return Buffer.from(await response.arrayBuffer());
  }
  const data = await response.json().catch(() => null);
  throw new Error(data?.message || data?.Message || `\u8BED\u97F3\u5408\u6210\u5931\u8D25\uFF08HTTP ${response.status}\uFF09`);
}
async function synthesize(text, voiceName) {
  const chunks = [];
  let rest = text.trim();
  while (rest.length > 280) {
    let cut = rest.lastIndexOf(" ", 280);
    if (cut < 120) cut = 280;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  const buffers = [];
  for (const chunk of chunks) {
    buffers.push(await synthesizeChunk(chunk, voiceName));
  }
  return Buffer.concat(buffers);
}
async function synthesizeDashscope(text, apiKey, voiceName) {
  const workspaceId = dashscopeWorkspaceId();
  const response = await fetch(
    `https://${workspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "qwen-audio-3.1-tts-flash",
        input: {
          text,
          voice: voiceName,
          format: "wav",
          sample_rate: 24e3,
          rate: 0.92,
          language_hints: ["en"],
          seed: 0
        }
      })
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || (data.status_code ?? 200) >= 400) {
    throw new Error(data?.message || data?.code || `\u8BED\u97F3\u5408\u6210\u5931\u8D25\uFF08HTTP ${response.status}\uFF09`);
  }
  const audio = data.output?.audio;
  if (audio?.data) return Buffer.from(audio.data, "base64");
  if (audio?.url) {
    const file = await fetch(audio.url);
    if (!file.ok) throw new Error(`\u4E0B\u8F7D\u5408\u6210\u97F3\u9891\u5931\u8D25\uFF08HTTP ${file.status}\uFF09`);
    return Buffer.from(await file.arrayBuffer());
  }
  throw new Error("\u8BED\u97F3\u5408\u6210\u6210\u529F\uFF0C\u4F46\u6CA1\u6709\u8FD4\u56DE\u97F3\u9891");
}
async function synthesizeAny(text, accent) {
  const key = dashscopeKey();
  if (key) {
    return {
      buffer: await synthesizeDashscope(text, key, ACCENT_VOICES.dashscope[accent]),
      contentType: "audio/wav"
    };
  }
  return { buffer: await synthesize(text, ACCENT_VOICES.nls[accent]), contentType: "audio/mpeg" };
}
var ttsCache = /* @__PURE__ */ new Map();
var ttsCacheBytes = 0;
var TTS_CACHE_MAX_ITEMS = 500;
var TTS_CACHE_MAX_BYTES = 48 * 1024 * 1024;
var TTS_CACHE_DIR = process.env.TTS_CACHE_DIR || path.resolve(process.cwd(), "tts-cache");
function ttsDiskBase(voiceName, text) {
  const hash = crypto.createHash("sha1").update(`${voiceName}\0${text}`).digest("hex");
  return path.join(TTS_CACHE_DIR, hash);
}
function readDiskTts(voiceName, text) {
  const base = ttsDiskBase(voiceName, text);
  const candidates = [
    { ext: "wav", contentType: "audio/wav" },
    { ext: "mp3", contentType: "audio/mpeg" }
  ];
  for (const candidate of candidates) {
    try {
      const buffer = fs.readFileSync(`${base}.${candidate.ext}`);
      if (buffer.length > 0) return { buffer, contentType: candidate.contentType };
    } catch {
    }
  }
  return null;
}
function writeDiskTts(voiceName, text, value) {
  const base = ttsDiskBase(voiceName, text);
  const ext = value.contentType.includes("wav") ? "wav" : "mp3";
  fs.promises.mkdir(TTS_CACHE_DIR, { recursive: true }).then(() => fs.promises.writeFile(`${base}.${ext}`, value.buffer)).catch(() => {
  });
}
function rememberTts(key, value) {
  const existing = ttsCache.get(key);
  if (existing) {
    ttsCacheBytes -= existing.buffer.length;
    ttsCache.delete(key);
  }
  ttsCache.set(key, value);
  ttsCacheBytes += value.buffer.length;
  while ((ttsCache.size > TTS_CACHE_MAX_ITEMS || ttsCacheBytes > TTS_CACHE_MAX_BYTES) && ttsCache.size > 1) {
    const oldest = ttsCache.keys().next().value;
    if (oldest === void 0) break;
    const entry = ttsCache.get(oldest);
    if (entry) ttsCacheBytes -= entry.buffer.length;
    ttsCache.delete(oldest);
  }
}
var translationCache = /* @__PURE__ */ new Map();
function rememberTranslation(source, translation) {
  if (translationCache.size >= 600) {
    const oldest = translationCache.keys().next().value;
    if (oldest !== void 0) translationCache.delete(oldest);
  }
  translationCache.set(source, translation);
}
async function translateWithQwen(text) {
  const key = dashscopeKey();
  if (!key) throw new Error("\u8FD8\u6CA1\u6709\u914D\u7F6E\u767E\u70BC API Key");
  const call = async (body) => {
    const response = await fetch(
      "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      }
    );
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.error?.message || data?.message || `\u7FFB\u8BD1\u5931\u8D25\uFF08HTTP ${response.status}\uFF09`);
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error("\u7FFB\u8BD1\u63A5\u53E3\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9");
    return content.trim();
  };
  try {
    return await call({
      model: "qwen-mt-turbo",
      messages: [{ role: "user", content: text }],
      translation_options: { source_lang: "English", target_lang: "Chinese" }
    });
  } catch {
    return await call({
      model: "qwen-plus",
      messages: [
        {
          role: "system",
          content: "\u4F60\u662F\u82F1\u8BED\u6559\u6750\u7FFB\u8BD1\u52A9\u624B\u3002\u628A\u7528\u6237\u7ED9\u7684\u82F1\u6587\u7FFB\u8BD1\u6210\u81EA\u7136\u3001\u51C6\u786E\u7684\u7B80\u4F53\u4E2D\u6587\uFF0C\u53EA\u8F93\u51FA\u8BD1\u6587\uFF0C\u4E0D\u8981\u89E3\u91CA\uFF0C\u4E0D\u8981\u52A0\u5F15\u53F7\u3002"
        },
        { role: "user", content: text }
      ],
      temperature: 0.2
    });
  }
}
var rateWindow = /* @__PURE__ */ new Map();
var dailyUsage = { date: "", tts: 0, translate: 0 };
var DAILY_LIMIT = 2e3;
function allowDaily(kind) {
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  if (dailyUsage.date !== today) {
    dailyUsage.date = today;
    dailyUsage.tts = 0;
    dailyUsage.translate = 0;
  }
  if (dailyUsage[kind] >= DAILY_LIMIT) return false;
  dailyUsage[kind] += 1;
  return true;
}
function allowRequest(req) {
  const key = clientIp(req);
  const now = Date.now();
  const entry = rateWindow.get(key);
  if (!entry || entry.resetAt < now) {
    rateWindow.set(key, { count: 1, resetAt: now + 6e4 });
    return true;
  }
  entry.count += 1;
  return entry.count <= 120;
}
async function handleApi(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;
  const isCloud = Boolean(process.env.VERCEL);
  if (url.pathname === "/api/network" && req.method === "GET") {
    const urls = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const info of list ?? []) {
        if (info.family === "IPv4" && !info.internal) urls.push(info.address);
      }
    }
    json(res, 200, { urls });
    return true;
  }
  if (url.pathname === "/api/config" && req.method === "GET") {
    json(res, 200, configPayload());
    return true;
  }
  if (url.pathname === "/api/config" && req.method === "POST") {
    if (isCloud) {
      json(res, 403, { error: "\u4E91\u7AEF\u90E8\u7F72\u8BF7\u5728 Vercel \u7684\u73AF\u5883\u53D8\u91CF\u91CC\u914D\u7F6E Key" });
      return true;
    }
    if (!isLoopback(req)) {
      json(res, 403, { error: "\u53EA\u5141\u8BB8\u5728\u672C\u673A\u6D4F\u89C8\u5668\u91CC\u4FDD\u5B58\u914D\u7F6E" });
      return true;
    }
    try {
      const body = await readJson(req);
      const appkey = String(body.appkey ?? "").trim();
      const accessKeyId = String(body.accessKeyId ?? "").trim();
      const accessKeySecret = String(body.accessKeySecret ?? "").trim();
      const workspaceId = String(body.workspaceId ?? "").trim();
      const regionValue = String(body.region ?? "").trim() || "cn-shanghai";
      const isDashscope = appkey.startsWith("sk-");
      if (!appkey) {
        json(res, 400, { error: "\u8981\u586B\u667A\u80FD\u8BED\u97F3\u4EA4\u4E92\u7684 AppKey\uFF0C\u6216\u767E\u70BC\u7684 sk- API Key" });
        return true;
      }
      if (!isDashscope && (!accessKeyId || !accessKeySecret)) {
        json(res, 400, { error: "\u8D70\u667A\u80FD\u8BED\u97F3\u4EA4\u4E92\u65F6\uFF0CAccessKey ID \u548C Secret \u90FD\u8981\u586B" });
        return true;
      }
      if (isDashscope && !/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
        json(res, 400, { error: "\u4F7F\u7528\u6807\u51C6\u7F8E\u97F3\u548C\u82F1\u97F3\u9700\u8981\u586B\u5199\u767E\u70BC\u4E1A\u52A1\u7A7A\u95F4 ID" });
        return true;
      }
      if (!isDashscope && !/^cn-[a-z]+$/.test(regionValue)) {
        json(res, 400, { error: "\u533A\u57DF\u683C\u5F0F\u4E0D\u5BF9\uFF0C\u4F8B\u5982 cn-shanghai" });
        return true;
      }
      const existing = readEnvValues();
      const next = {
        ...existing,
        ALIYUN_NLS_REGION: regionValue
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
      const content = Object.entries(next).map(([key, value]) => `${key}=${value}`).join("\n");
      fs.writeFileSync(ENV_PATH, `${content}
`, "utf8");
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
  if (url.pathname === "/api/config" && req.method === "DELETE") {
    if (isCloud) {
      json(res, 403, { error: "\u4E91\u7AEF\u90E8\u7F72\u8BF7\u5728 Vercel \u7684\u73AF\u5883\u53D8\u91CF\u91CC\u7BA1\u7406 Key" });
      return true;
    }
    if (!isLoopback(req)) {
      json(res, 403, { error: "\u53EA\u5141\u8BB8\u5728\u672C\u673A\u6D4F\u89C8\u5668\u91CC\u4FEE\u6539\u914D\u7F6E" });
      return true;
    }
    try {
      const existing = readEnvValues();
      for (const key of ENV_KEYS) delete existing[key];
      const content = Object.entries(existing).map(([key, value]) => `${key}=${value}`).join("\n");
      if (content) fs.writeFileSync(ENV_PATH, `${content}
`, "utf8");
      else if (fs.existsSync(ENV_PATH)) fs.unlinkSync(ENV_PATH);
      for (const key of ENV_KEYS) delete process.env[key];
      tokenCache = null;
      json(res, 200, configPayload());
    } catch (error) {
      json(res, 400, { error: describeError(error) });
    }
    return true;
  }
  if (url.pathname === "/api/tts" && req.method === "POST") {
    if (!allowRequest(req)) {
      json(res, 429, { error: "\u8BF7\u6C42\u592A\u9891\u7E41\uFF0C\u5148\u6B47\u4E00\u4E0B" });
      return true;
    }
    if (!allowDaily("tts")) {
      json(res, 429, { error: "\u4ECA\u5929\u7684\u6717\u8BFB\u989D\u5EA6\u7528\u5B8C\u4E86\uFF0C\u660E\u5929\u518D\u8BD5" });
      return true;
    }
    if (!ttsConfigured()) {
      json(res, 503, { error: "\u8FD8\u6CA1\u6709\u914D\u7F6E\u963F\u91CC\u4E91\u8BED\u97F3\u5408\u6210" });
      return true;
    }
    try {
      const body = await readJson(req);
      const text = String(body.text ?? "").trim();
      const accent = body.accent === "uk" ? "uk" : "us";
      if (!text) {
        json(res, 400, { error: "\u6CA1\u6709\u8981\u6717\u8BFB\u7684\u6587\u5B57" });
        return true;
      }
      if (text.length > 1200) {
        json(res, 400, { error: "\u4E00\u6B21\u6700\u591A\u6717\u8BFB 1200 \u4E2A\u5B57\u7B26" });
        return true;
      }
      const voiceName = provider() === "dashscope" ? ACCENT_VOICES.dashscope[accent] : ACCENT_VOICES.nls[accent];
      const cacheKey = `${voiceName}\0${text}`;
      let audio = ttsCache.get(cacheKey) ?? readDiskTts(voiceName, text);
      if (audio) {
        ttsCache.delete(cacheKey);
        ttsCache.set(cacheKey, audio);
      } else {
        audio = await synthesizeAny(text, accent);
        rememberTts(cacheKey, audio);
        writeDiskTts(voiceName, text, audio);
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", audio.contentType);
      res.setHeader("Content-Length", String(audio.buffer.length));
      res.setHeader("Cache-Control", "public, max-age=604800");
      res.end(audio.buffer);
    } catch (error) {
      json(res, 502, { error: describeError(error) });
    }
    return true;
  }
  if (url.pathname === "/api/translate" && req.method === "POST") {
    if (!allowRequest(req)) {
      json(res, 429, { error: "\u8BF7\u6C42\u592A\u9891\u7E41\uFF0C\u5148\u6B47\u4E00\u4E0B" });
      return true;
    }
    if (!allowDaily("translate")) {
      json(res, 429, { error: "\u4ECA\u5929\u7684\u7FFB\u8BD1\u989D\u5EA6\u7528\u5B8C\u4E86\uFF0C\u660E\u5929\u518D\u8BD5" });
      return true;
    }
    if (!dashscopeKey()) {
      json(res, 503, { error: "\u8FD8\u6CA1\u6709\u914D\u7F6E\u767E\u70BC API Key" });
      return true;
    }
    try {
      const body = await readJson(req);
      const text = String(body.text ?? "").trim();
      if (!text) {
        json(res, 400, { error: "\u6CA1\u6709\u8981\u7FFB\u8BD1\u7684\u6587\u5B57" });
        return true;
      }
      if (text.length > 800) {
        json(res, 400, { error: "\u4E00\u6B21\u6700\u591A\u7FFB\u8BD1 800 \u4E2A\u5B57\u7B26" });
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
  json(res, 404, { error: "not found" });
  return true;
}

// server/api-server.ts
var port = Number(process.env.PORT ?? 8787);
var host = process.env.HOST ?? "127.0.0.1";
var server = http.createServer((req, res) => {
  handleApi(req, res).catch((error) => {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify({ error: error.message }));
  });
});
server.listen(port, host, () => {
  console.log(`[pickword] api listening on http://${host}:${port}`);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
