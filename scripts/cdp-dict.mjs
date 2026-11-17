/**
 * 完整词库自检：点一个不在精选词条里的词，验证词典加载与释义。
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
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
  console.log('shot:', name);
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE });
await sleep(1400);

const doc = await send('DOM.getDocument', { depth: -1 });
const { nodeId } = await send('DOM.querySelector', {
  nodeId: doc.root.nodeId,
  selector: 'input[type="file"]',
});
await send('DOM.setFileInputFiles', {
  nodeId,
  files: [join(OUT, 'ocr-tests', 'blurry.png')],
});

for (let i = 0; i < 120; i += 1) {
  if (await evaluate("!!document.querySelector('.reader')")) break;
  await sleep(250);
}
await sleep(400);

async function pick(word) {
  const started = Date.now();
  const found = await evaluate(`(() => {
    const words = [...document.querySelectorAll('.word')];
    const target = words.find((w) => w.textContent.toLowerCase() === ${JSON.stringify(word)});
    target?.click();
    return !!target;
  })()`);
  if (!found) return { word, found: false };
  for (let i = 0; i < 120; i += 1) {
    const ready = await evaluate(`(() => {
      const senses = document.querySelectorAll('.read-side .wc-senses li').length;
      const missing = document.querySelector('.read-side .wc-missing')?.innerText ?? '';
      return senses > 0 || (missing.length > 0 && !missing.includes('稍等'));
    })()`);
    if (ready) break;
    await sleep(150);
  }
  return {
    word,
    found: true,
    elapsed: Date.now() - started,
    headword: await evaluate("document.querySelector('.read-side .wc-word')?.innerText ?? null"),
    ipa: await evaluate("document.querySelector('.read-side .wc-ipa')?.innerText ?? null"),
    senses: await evaluate(
      "[...document.querySelectorAll('.read-side .wc-senses li')].map((el) => el.innerText.replace(/\\n/g, ' '))",
    ),
    missing: await evaluate("document.querySelector('.read-side .wc-missing')?.innerText ?? null"),
  };
}

const adventure = await pick('adventure');
await sleep(300);
await shot('80-dict-adventure.png');

const children = await pick('children');
await sleep(300);
await shot('81-dict-children.png');

console.log(JSON.stringify({ adventure, children, errors }, null, 2));
ws.close();
process.exit(0);
