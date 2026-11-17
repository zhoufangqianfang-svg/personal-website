/**
 * 公网页面诊断：抓取控制台错误与网络失败。
 */
const PORT = Number(process.argv[2] ?? 9333);
const BASE = process.argv[3];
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
const events = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.consoleAPICalled') {
    events.push({
      type: 'console',
      level: message.params.type,
      text: message.params.args.map((arg) => String(arg.value ?? arg.description ?? '')).join(' '),
    });
  }
  if (message.method === 'Runtime.exceptionThrown') {
    events.push({
      type: 'exception',
      text: message.params.exceptionDetails?.exception?.description ?? 'exception',
    });
  }
  if (message.method === 'Log.entryAdded') {
    events.push({ type: 'log', level: message.params.entry.level, text: message.params.entry.text });
  }
  if (message.method === 'Network.loadingFailed') {
    events.push({ type: 'netfail', text: `${message.params.errorText} ${message.params.blockedReason ?? ''}` });
  }
  if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
    events.push({
      type: 'http',
      text: `${message.params.response.status} ${message.params.response.url}`,
    });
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
await send('Log.enable');
await send('Network.enable');
await send('Page.navigate', { url: BASE });
await sleep(9000);

console.log(
  JSON.stringify(
    {
      state: await evaluate(`({
        ready: document.readyState,
        title: document.title,
        root: document.getElementById('root')?.innerHTML.length ?? -1,
        bodyText: document.body.innerText.slice(0, 120),
        react: !!window.React,
        vite: !!window.__vite_plugin_react_preamble_installed__
      })`),
      events: events.slice(0, 40),
    },
    null,
    2,
  ),
);
ws.close();
process.exit(0);
