/**
 * 云端朗读自检：点句子后确认请求了 /api/tts、拿到音频、开始播放、高亮推进。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.argv[2] ?? 9333);
const BASE = process.argv[3] ?? 'http://127.0.0.1:5180/';
const OUT = join(process.cwd(), 'shots');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails?.exception?.description ?? 'exception');
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'eval');
  return result.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE });
await sleep(1800);
await evaluate("document.querySelector('.link').click()");
await sleep(2600);

await evaluate("document.querySelectorAll('.sent-block')[0].click()");
await sleep(4500);

const state = await evaluate(`({
  ttsRequests: performance.getEntriesByType('resource')
    .filter(e => e.name.includes('/api/tts'))
    .map(e => ({ name: e.name.split('/').pop(), size: e.transferSize, duration: Math.round(e.duration) })),
  toast: document.querySelector('.toast')?.innerText ?? null,
  speaking: !!document.querySelector('.sent-block.is-active .word.is-speaking'),
  speakerIcon: document.querySelector('.sent-block.is-active .sent-play')?.innerHTML.length ?? 0
})`);
const { data } = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(OUT, '30-cloud-speaking.png'), Buffer.from(data, 'base64'));
console.log(JSON.stringify({ state, errors }, null, 2));
ws.close();
process.exit(0);
