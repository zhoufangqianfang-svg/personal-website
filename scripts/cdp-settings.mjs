/**
 * 设置弹层的 CDP 自检：打开、填 Key、保存、截图。
 * 用法：node scripts/cdp-settings.mjs [port] [baseUrl]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.argv[2] ?? 9333);
const BASE = process.argv[3] ?? 'http://127.0.0.1:5180/';
const OUT = join(process.cwd(), 'shots');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((target) => target.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'eval failed');
  return result.result.value;
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
  console.log('shot:', name);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE });
await sleep(1800);

const gear = await evaluate("!!document.querySelector('[aria-label=\"朗读设置\"]')");
await evaluate("document.querySelector('[aria-label=\"朗读设置\"]')?.click()");
await sleep(500);
await shot('20-settings-modal.png');

await evaluate(`(() => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const values = ['test-appkey-123', 'LTAI_FAKE_TEST_0001', 'FakeSecret1234567890'];
  const inputs = [...document.querySelectorAll('.settings-field input')];
  inputs.forEach((input, index) => {
    setter.call(input, values[index]);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
})()`);
await sleep(200);
await evaluate("document.querySelector('.settings-actions .btn-primary')?.click()");
await sleep(1600);

const state = await evaluate(`({
  gear: ${JSON.stringify(gear)},
  modal: !!document.querySelector('.settings'),
  status: document.querySelector('.settings-status')?.innerText ?? null,
  statusKind: document.querySelector('.settings-status')?.className ?? null,
  current: document.querySelector('.settings-current')?.innerText ?? null
})`);
await shot('21-settings-saved.png');
console.log(JSON.stringify(state, null, 2));
ws.close();
process.exit(0);
