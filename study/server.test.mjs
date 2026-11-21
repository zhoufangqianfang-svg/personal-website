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
