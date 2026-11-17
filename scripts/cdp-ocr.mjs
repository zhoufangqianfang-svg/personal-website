/**
 * OCR 绔埌绔嚜妫€锛氫笂浼犱笁寮犳祴璇曞浘锛岀瓑寰呰瘑鍒畬鎴愶紝璁板綍缁撴灉涓庤€楁椂銆? */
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

async function waitFor(selector, timeout = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) {
      return Date.now() - start;
    }
    await sleep(250);
  }
  throw new Error(`timeout waiting for ${selector}`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

const cases = [
  { file: 'clear.png', shot: '60-ocr-clear.png' },
  { file: 'photo.jpg', shot: '61-ocr-photo.png' },
  { file: 'blurry.png', shot: '62-ocr-blurry.png' },
];

const results = [];

for (const [index, item] of cases.entries()) {
  await send('Page.navigate', { url: BASE });
  await sleep(1400);

  const doc = await send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: 'input[type="file"]',
  });
  await send('DOM.setFileInputFiles', {
    nodeId,
    files: [join(OUT, 'ocr-tests', item.file)],
  });

  if (index === 0) {
    await sleep(600);
    await shot('59-ocr-scanning.png');
  }

  let elapsed = 0;
  let state = null;
  try {
    elapsed = await waitFor('.reader');
    await sleep(400);
    state = await evaluate(`({
      meta: document.querySelector('.doc-meta')?.innerText ?? null,
      notice: document.querySelector('.reader-notice')?.innerText ?? null,
      paragraphs: document.querySelectorAll('.para').length,
      sentences: [...document.querySelectorAll('.sentence')].map((el) => el.innerText).slice(0, 6),
      error: document.querySelector('.scan-error')?.innerText ?? null
    })`);
    await shot(item.shot);
  } catch (error) {
    state = await evaluate(`({ error: document.querySelector('.scan-error')?.innerText ?? null })`);
    await shot(`error-${item.file}.png`);
    elapsed = -1;
  }

  results.push({ file: item.file, elapsed, state });
}

console.log(JSON.stringify({ results, errors }, null, 2));
ws.close();
process.exit(0);


