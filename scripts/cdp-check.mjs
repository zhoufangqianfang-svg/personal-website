/**
 * 鐢?CDP 椹卞姩 headless Edge 鍋氱晫闈㈣嚜妫€骞舵埅鍥俱€? * 鐢ㄦ硶锛歯ode scripts/cdp-check.mjs [port] [baseUrl]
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
if (!page) throw new Error('no page target');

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
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
  }
});

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? 'evaluate failed');
  }
  return result.result.value;
}

async function waitReady() {
  for (let i = 0; i < 40; i += 1) {
    if ((await evaluate('document.readyState')) === 'complete') return;
    await sleep(100);
  }
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
  console.log('shot:', name);
}

async function viewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
}

async function fresh() {
  await send('Page.navigate', { url: BASE });
  await waitReady();
  await sleep(400);
}

async function openSample() {
  await evaluate("document.querySelector('.link').click()");
  await sleep(2600);
}

async function openSampleSlow() {
  await evaluate("document.querySelector('.link').click()");
  await sleep(500);
  await shot('02-scanning.png');
  await sleep(2200);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('DOM.enable');

// 鍥哄畾涓烘祬鑹蹭富棰橈紝閬垮厤涓婁竴娆¤繍琛屾畫鐣?await viewport(1440, 1000, false);
await fresh();
await evaluate("localStorage.removeItem('pickword.theme'); localStorage.removeItem('pickword.accent')");
await send('Page.reload');
await waitReady();
await sleep(600);

await shot('01-landing-desktop.png');
const landing = await evaluate(`({
  title: document.title,
  h1: document.querySelector('h1')?.innerText,
  theme: document.documentElement.dataset.theme
})`);

await openSampleSlow();
await shot('03-reader-desktop.png');

const reader = await evaluate(`({
  sentences: document.querySelectorAll('.sentence').length,
  words: document.querySelectorAll('.word').length,
  meta: document.querySelector('.doc-meta')?.innerText,
  asideTop: Math.round(document.querySelector('.read-side .word-card, .read-side .side-empty')?.getBoundingClientRect().top ?? 0),
  readerTop: Math.round(document.querySelector('.reader')?.getBoundingClientRect().top ?? 0)
})`);

// 鐐瑰彞瀛愶紝搴斿睍寮€璇戞枃
await evaluate("document.querySelectorAll('.sentence')[1].click()");
await sleep(600);
const sentenceState = await evaluate(`({
  active: document.querySelectorAll('.sentence.is-active').length,
  translation: document.querySelector('.sentence.is-active .trans')?.innerText ?? null,
  overlay: (() => {
    const words = [...document.querySelectorAll('.sentence.is-active .word')];
    const btn = document.querySelector('.sentence.is-active .sent-play');
    if (!btn || !words.length) return null;
    const b = btn.getBoundingClientRect();
    return words.some((w) => {
      const r = w.getBoundingClientRect();
      return r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    });
  })()
})`);
await shot('04-sentence-desktop.png');

// 鐐瑰崟璇嶏紝鍙虫爮搴斿嚭鐜板崱鐗?await evaluate(`(() => {
  const words = [...document.querySelectorAll('.word')];
  words.find((w) => w.textContent === 'window')?.click();
})()`);
await sleep(700);
const cardState = await evaluate(`({
  word: document.querySelector('.read-side .wc-word')?.innerText ?? null,
  ipa: document.querySelector('.read-side .wc-ipa')?.innerText ?? null,
  senses: document.querySelector('.read-side .wc-senses')?.innerText ?? null,
  example: document.querySelector('.read-side .wc-example .en')?.innerText ?? null,
  collocations: document.querySelectorAll('.read-side .chip').length,
  selected: document.querySelectorAll('.word.is-selected').length
})`);
await shot('05-word-desktop.png');

// 鍘熷浘瀵圭収寮瑰眰
await evaluate(
  `[...document.querySelectorAll('.doc-actions .btn')].find((b) => b.innerText.includes('鍘熷浘'))?.click()`,
);
await sleep(450);
const modalState = await evaluate(`({
  modal: !!document.querySelector('.modal-card'),
  image: !!document.querySelector('.modal-card img'),
  paper: !!document.querySelector('.modal-card .paper')
})`);
await shot('06-original-modal.png');
await evaluate("document.querySelector('.modal-close')?.click()");
await sleep(300);

// 缂栬緫鏂囧瓧锛屼慨鏀圭涓€鍙ワ紝瀹屾垚锛岃瘝鏁板簲鏇存柊
const editState = await (async () => {
  await evaluate(`[...document.querySelectorAll('.doc-actions .btn')].find((b) => b.innerText.includes('缂栬緫鏂囧瓧'))?.click()`);
  await sleep(400);
  const opened = await evaluate(`({
    textareas: document.querySelectorAll('.edit-row textarea').length
  })`);
  await evaluate(`(() => {
    const area = document.querySelectorAll('.edit-row textarea')[0];
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(area, 'Learning English is like opening a door on a new world.');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(250);
  await shot('07-edit-mode.png');
  await evaluate(`[...document.querySelectorAll('.doc-actions .btn')].find((b) => b.innerText.includes('瀹屾垚'))?.click()`);
  await sleep(500);
  return evaluate(`({
    opened: ${JSON.stringify(opened)},
    firstSentence: document.querySelector('.sentence .para-text')?.innerText,
    meta: document.querySelector('.doc-meta')?.innerText
  })`);
})();
await shot('08-edited-desktop.png');

// 娣辫壊妯″紡
await evaluate("document.querySelector('.topbar-actions .icon-btn').click()");
await sleep(500);
const themeState = await evaluate("document.documentElement.dataset.theme");
await shot('09-dark-desktop.png');
await evaluate("document.querySelector('.topbar-actions .icon-btn').click()");
await sleep(300);

// 涓婁紶鍥剧墖锛堢敤娴嬭瘯鍥句唬鏇跨湡瀹炴媿鎽勶級
await fresh();
const doc = await send('DOM.getDocument', { depth: -1 });
const { nodeId } = await send('DOM.querySelector', {
  nodeId: doc.root.nodeId,
  selector: 'input[type="file"]',
});
await send('DOM.setFileInputFiles', {
  nodeId,
  files: [join(OUT, 'test-page.png')],
});
await sleep(2800);
const uploadState = await evaluate(`({
  docName: document.querySelector('.doc-name')?.innerText ?? null,
  hasThumb: !!document.querySelector('.doc-thumb img'),
  meta: document.querySelector('.doc-meta')?.innerText ?? null
})`);
await shot('10-upload-reader.png');

// 鎵嬫満绔?await viewport(390, 844, true);
await fresh();
await evaluate("localStorage.setItem('pickword.theme', 'light')");
await send('Page.reload');
await waitReady();
await sleep(500);
await shot('11-landing-mobile.png');

const mobileHeader = await evaluate(`({
  labelVisible: getComputedStyle(document.querySelector('.topbar .btn-label')).display !== 'none',
  overflow: document.documentElement.scrollWidth > window.innerWidth
})`);

await openSample();
await shot('12-reader-mobile.png');

await evaluate(`(() => {
  const words = [...document.querySelectorAll('.word')];
  words.find((w) => w.textContent === 'window')?.click();
})()`);
await sleep(700);
const sheetState = await evaluate(`({
  sheet: !!document.querySelector('.sheet'),
  word: document.querySelector('.sheet .wc-word')?.innerText ?? null,
  side: getComputedStyle(document.querySelector('.read-side')).display,
  overlapClose: (() => {
    const close = document.querySelector('.sheet-close')?.getBoundingClientRect();
    const speak = document.querySelector('.sheet .speak-btn')?.getBoundingClientRect();
    if (!close || !speak) return null;
    return !(close.right < speak.left || close.left > speak.right || close.bottom < speak.top || close.top > speak.bottom);
  })()
})`);
await shot('13-sheet-mobile.png');

// 鐐归伄缃╁叧闂娊灞?await evaluate("document.querySelector('.sheet-backdrop')?.click()");
await sleep(400);
const sheetClosed = await evaluate("!document.querySelector('.sheet')");

console.log(
  JSON.stringify(
    {
      landing,
      reader,
      sentenceState,
      cardState,
      modalState,
      editState,
      themeState,
      uploadState,
      mobileHeader,
      sheetState,
      sheetClosed,
      errors,
    },
    null,
    2,
  ),
);

ws.close();
process.exit(0);

