/**
 * 娣峰悎鎺掔増娴嬭瘯锛氳嫳鏂囨鏂?+ 涓枃璇存槑 + 闊虫爣 + 璇嶆€ф爣璁?+ 椤电爜銆? * 鏈熸湜锛氬彧鐣欎笅鑻辨枃鍙ュ瓙锛屾寜娈佃惤杩炴帓銆? */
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
  files: [join(OUT, 'ocr-tests', 'mixed.png')],
});

for (let i = 0; i < 160; i += 1) {
  if (await evaluate("!!document.querySelector('.reader')")) break;
  await sleep(250);
}
await sleep(600);

const state = await evaluate(`({
  meta: document.querySelector('.doc-meta')?.innerText ?? null,
  paragraphs: [...document.querySelectorAll('.para')].map((p) => ({
    sentences: [...p.querySelectorAll('.sentence')].map((s) => s.innerText.trim())
  })),
  text: document.querySelector('.para-text')?.innerText ?? null,
  hasCjk: /[\\u4e00-\\u9fff]/.test(document.querySelector('.reader')?.innerText ?? ''),
  hasIpa: /[藞藢蓹蕛蕭胃冒艐忙蕦蓲瑟蕣蓱蓽蓴蓻伞]/.test(document.querySelector('.reader')?.innerText ?? ''),
  hasPos: /\\b(n|v|adj|adv|prep)\\./.test(document.querySelector('.reader')?.innerText ?? '')
})`);

const { data } = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(OUT, '92-ocr-mixed.png'), Buffer.from(data, 'base64'));

console.log(JSON.stringify({ state, errors }, null, 2));
ws.close();
process.exit(0);


