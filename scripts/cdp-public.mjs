/**
 * 鍏綉鍦板潃鑷锛氭爣棰樸€佽缃叆鍙ｆ槸鍚﹂殣钘忋€佺ず渚嬫湕璇讳笌缈昏瘧鏄惁鍙敤銆? */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.argv[2] ?? 9333);
const BASE = process.argv[3];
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
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
  console.log('shot:', name);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE });
await sleep(8000);

const landing = await evaluate(`({
  title: document.title,
  h1: document.querySelector('h1')?.innerText ?? null,
  settingsGear: !!document.querySelector('[aria-label="鏈楄璁剧疆"]'),
  lanHint: document.querySelector('.lan-hint')?.innerText ?? null,
  theme: document.documentElement.dataset.theme
})`);
await shot('90-public-landing.png');

await evaluate("document.querySelector('.link')?.click()");
await sleep(2600);
await evaluate("document.querySelectorAll('.sent-block')[0]?.click()");
await sleep(3500);

const reader = await evaluate(`({
  sentences: document.querySelectorAll('.sent-block').length,
  translation: document.querySelector('.sent-block.is-active .trans')?.innerText ?? null,
  errors: null
})`);
await shot('91-public-reader.png');

console.log(JSON.stringify({ landing, reader, errors }, null, 2));
ws.close();
process.exit(0);

