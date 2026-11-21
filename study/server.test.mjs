import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStudyServer } from './server.mjs';
const testRoot = fileURLToPath(new URL('./data/', import.meta.url));
await fs.mkdir(testRoot, { recursive: true });

test('public downloads, administrator permissions, origin protection and durable uploads', async () => {
  const dataDir = await fs.mkdtemp(path.join(testRoot, 'study-library-test-'));
  const origin = 'http://127.0.0.1:8790';
  const options = { dataDir, origin, password: 'test-only-long-password' };
  let server;
  const open = async () => { server = await createStudyServer(options); await new Promise(r => server.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${server.address().port}`; };
  const close = () => new Promise(r => server.close(r));
  try {
    let base = await open();
    const call = (url, config) => fetch(base + '/study/' + url, config);
    assert.equal((await call('')).status, 200);
    assert.equal((await call('style.css')).status, 200);
    assert.deepEqual(await (await call('api/materials')).json(), []);
    assert.equal((await call('api/materials', { method: 'POST', headers: { origin }, body: 'abc' })).status, 401);
    assert.equal((await call('api/materials/123', { method: 'DELETE', headers: { origin } })).status, 401);
    assert.equal((await call('api/login', { method: 'POST', headers: { origin: 'https://attacker.invalid' }, body: JSON.stringify({ password: options.password }) })).status, 403);
    assert.equal((await call('api/login', { method: 'POST', headers: { origin }, body: JSON.stringify({ password: 'wrong' }) })).status, 401);
    const login = await call('api/login', { method: 'POST', headers: { origin }, body: JSON.stringify({ password: options.password }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const headers = { origin, cookie };
    const params = new URLSearchParams({ title: '数学课件', category: '数学', description: '函数入门', filename: '函数.pdf' });
    const contents = '%PDF-1.4\nexample bytes';
    const uploaded = await call('api/materials?' + params, { method: 'POST', headers, body: contents });
    const item = await uploaded.json();
    assert.equal(uploaded.status, 201, JSON.stringify(item));
    assert.equal(item.category, '数学');
    const downloaded = await call('files/' + item.id);
    assert.match(downloaded.headers.get('content-disposition'), /^attachment/);
    assert.equal(await downloaded.text(), contents);
    const preview = await call('files/' + item.id + '?preview=1');
    assert.match(preview.headers.get('content-disposition'), /^inline/);
    assert.equal(await preview.text(), contents);
    const badParams = new URLSearchParams({ title: '恶意脚本', category: '测试', filename: 'bad.html' });
    assert.equal((await call('api/materials?' + badParams, { method: 'POST', headers, body: '<script>' })).status, 400);
    assert.equal((await call('api/logout', { method: 'POST', headers })).status, 200);
    assert.equal((await call('api/materials/' + item.id, { method: 'DELETE', headers })).status, 401);
    await close(); base = await open();
    const list = await (await call('api/materials')).json();
    assert.equal(list[0].id, item.id);
    assert.equal((await (await call('api/session', { headers: { cookie } })).json()).admin, false);
    const again = await call('api/login', { method: 'POST', headers: { origin }, body: JSON.stringify({ password: options.password }) });
    const newCookie = again.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('api/materials/' + item.id, { method: 'DELETE', headers: { origin, cookie: newCookie } })).status, 200);
    assert.deepEqual(await (await call('api/materials')).json(), []);
    assert.equal((await call('files/' + item.id)).status, 404);
  } finally { if (server?.listening) await close(); await fs.rm(dataDir, { recursive: true, force: true }); }
});

test('no default administrator password', async () => {
  const dataDir = await fs.mkdtemp(path.join(testRoot, 'study-auth-test-'));
  const origin = 'http://localhost';
  const server = await createStudyServer({ dataDir, password: '', origin });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try { const res = await fetch(`http://127.0.0.1:${server.address().port}/study/api/login`, { method: 'POST', headers: { origin }, body: '{}' }); assert.equal(res.status, 503); }
  finally { await new Promise(r => server.close(r)); await fs.rm(dataDir, { recursive: true, force: true }); }
});

test('administrator password guessing is limited', async () => {
  const dataDir = await fs.mkdtemp(path.join(testRoot, 'study-limit-test-'));
  const origin = 'http://localhost';
  const server = await createStudyServer({ dataDir, password: 'test-only-long-password', origin });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const login = (password) => fetch(`http://127.0.0.1:${server.address().port}/study/api/login`, { method: 'POST', headers: { origin }, body: JSON.stringify({ password }) });
    for (let i = 0; i < 5; i++) assert.equal((await login('incorrect')).status, 401);
    assert.equal((await login('test-only-long-password')).status, 429);
  } finally { await new Promise(r => server.close(r)); await fs.rm(dataDir, { recursive: true, force: true }); }
});

test('PPT companion preview preserves original download, rejects unauthorized writes and survives restart', async () => {
  const dataDir = await fs.mkdtemp(path.join(testRoot, 'study-preview-test-'));
  const origin = 'http://localhost';
  const options = { dataDir, origin, password: 'test-only-long-password' };
  let server, base;
  const open = async () => { server = await createStudyServer(options); await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/study/`; };
  const call = (url, config) => fetch(base + url, config);
  const login = async () => { const res = await call('api/login', { method: 'POST', headers: { origin }, body: JSON.stringify({ password: options.password }) }); return { origin, cookie: res.headers.get('set-cookie').split(';')[0] }; };
  try {
    await open();
    assert.equal((await call('preview.css')).status, 200);
    const reader = await call('vendor/pdf.min.mjs');
    assert.equal(reader.status, 200);
    assert.match(reader.headers.get('content-type'), /javascript/);
    await reader.text();
    assert.equal((await call('vendor/server.mjs')).status, 404);
    let headers = await login();
    const params = new URLSearchParams({ title: '数学课件', category: '数学', filename: '函数.pptx' });
    const item = await (await call('api/materials?' + params, { method: 'POST', headers, body: 'original-pptx-bytes' })).json();
    const endpoint = 'api/materials/' + item.id + '/preview';
    assert.equal((await call('files/' + item.id + '?preview=1')).status, 404);
    assert.equal((await call(endpoint, { method: 'POST', headers: { origin }, body: '%PDF-preview' })).status, 401);
    assert.equal((await call(endpoint, { method: 'POST', headers: { ...headers, origin: 'https://attacker.invalid' }, body: '%PDF-preview' })).status, 403);
    assert.equal((await call(endpoint, { method: 'POST', headers, body: '<html>fake PDF</html>' })).status, 400);
    assert.equal((await call(endpoint, { method: 'POST', headers, body: '%PDF-version-one' })).status, 200);
    const first = (await (await call('api/materials')).json())[0];
    const preview = await call('files/' + item.id + '?preview=1');
    assert.equal(preview.headers.get('content-type'), 'application/pdf');
    assert.match(preview.headers.get('content-disposition'), /^inline/);
    assert.equal(await preview.text(), '%PDF-version-one');
    assert.equal(await (await call('files/' + item.id)).text(), 'original-pptx-bytes');
    assert.equal((await call(endpoint, { method: 'POST', headers, body: '%PDF-version-two' })).status, 200);
    await assert.rejects(fs.stat(path.join(dataDir, first.previewFile)), { code: 'ENOENT' });
    assert.equal((await call(endpoint, { method: 'POST', headers, body: 'bad replacement' })).status, 400);
    assert.equal(await (await call('files/' + item.id + '?preview=1')).text(), '%PDF-version-two');
    await new Promise(r => server.close(r)); await open(); headers = await login();
    assert.equal(await (await call('files/' + item.id + '?preview=1')).text(), '%PDF-version-two');
    assert.equal((await call('api/materials/' + item.id, { method: 'DELETE', headers })).status, 200);
    assert.deepEqual((await fs.readdir(dataDir)).filter(x => x.endsWith('.pdf') || x.endsWith('.pptx')), []);
    const txtParams = new URLSearchParams({ title: '文本笔记', category: '数学', filename: 'notes.txt' });
    const text = '<script>alert(1)</script>\n' + 'a'.repeat(140000);
    const note = await (await call('api/materials?' + txtParams, { method: 'POST', headers, body: text })).json();
    const result = await (await call('api/materials/' + note.id + '/preview')).json();
    assert.equal(result.truncated, true);
    assert.ok(result.text.startsWith('<script>'));
    assert.equal(result.text.length, 128 * 1024);
    assert.equal(await (await call('files/' + note.id)).text(), text);
  } finally { if (server?.listening) await new Promise(r => server.close(r)); await fs.rm(dataDir, { recursive: true, force: true }); }
});
