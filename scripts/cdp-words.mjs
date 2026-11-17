/**
 * 词卡「词性变化」自检：有派生词要显示，没有则不显示。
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
await sleep(1600);
await evaluate("document.querySelector('.link').click()");
await sleep(2600);

const pick = async (word) => {
  await evaluate(`(() => {
    const words = [...document.querySelectorAll('.word')];
    words.find((w) => w.textContent.toLowerCase() === ${JSON.stringify(word)})?.click();
  })()`);
  await sleep(600);
};

await pick('learning');
const learn = await evaluate(`({
  headword: document.querySelector('.read-side .wc-word')?.innerText,
  labels: [...document.querySelectorAll('.read-side .wc-label')].map((el) => el.innerText),
  chips: [...document.querySelectorAll('.read-side .chip')].map((el) => el.innerText.replace(/\\n/g, ' '))
})`);
await shot('50-word-derivatives.png');

await pick('window');
const windowState = await evaluate(`({
  headword: document.querySelector('.read-side .wc-word')?.innerText,
  labels: [...document.querySelectorAll('.read-side .wc-label')].map((el) => el.innerText)
})`);
await shot('51-word-no-derivatives.png');

console.log(JSON.stringify({ learn, windowState }, null, 2));
ws.close();
process.exit(0);
