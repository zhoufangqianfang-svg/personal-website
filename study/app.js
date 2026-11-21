const $ = (selector) => document.querySelector(selector);
let materials = [], category = '', admin = false;
const formats = { '.ppt': 'PPT', '.pptx': 'PPT', '.pdf': 'PDF', '.doc': 'DOC', '.docx': 'DOC', '.xlsx': 'XLS', '.txt': 'TXT', '.zip': 'ZIP' };
const sizeLabel = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
async function api(url, options = {}) { const res = await fetch('/study/api/' + url, options); const data = await res.json(); if (!res.ok) throw Error(data.error || '操作失败'); return data; }
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function setAdmin(next) { admin = next; $('#manage').textContent = admin ? '＋ 上传资料' : '管理资料'; $('#logout').hidden = !admin; if (!admin) $('#editor').hidden = true; render(); }
function render() {
  $('#count').textContent = materials.length + ' 份资料';
  const categories = [...new Set(materials.map(x => x.category))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  if (category && !categories.includes(category)) category = '';
  $('#categories').replaceChildren();
  for (const value of ['', ...categories]) { const button = element('button', category === value ? 'active' : '', value || '全部资料'); button.setAttribute('aria-pressed', String(category === value)); button.onclick = () => { category = value; render(); }; $('#categories').append(button); }
  $('#category-options').replaceChildren(...categories.map(x => { const option = element('option'); option.value = x; return option; }));
  const query = $('#search').value.trim().toLowerCase();
  const visible = materials.filter(x => (!category || x.category === category) && [x.title, x.category, x.description].join(' ').toLowerCase().includes(query));
  const grid = $('#materials'); grid.replaceChildren();
  if (!visible.length) { const empty = element('div', 'empty'); empty.append(element('b', '', materials.length ? '⌕' : '▤'), element('div', '', materials.length ? '没有找到这份资料，换个关键词试试。' : '书架已经准备好，等第一份学习资料住进来。')); grid.append(empty); }
  for (const item of visible) {
    const card = element('article', 'card');
    const top = element('div', 'card-top'); top.append(element('span', 'file-icon ' + item.ext.slice(1), formats[item.ext]), element('span', 'tag', item.category));
    card.append(top, element('h3', '', item.title), element('p', '', item.description || '一份值得慢慢学习的资料。'), element('div', 'meta', `${sizeLabel(item.size)} · ${new Date(item.createdAt).toLocaleDateString('zh-CN')} 上传`));
    const actions = element('div', 'actions'); const download = element('a', 'download', '下载资料 ↓'); download.href = '/study/files/' + item.id; actions.append(download);
    if (item.ext === '.pdf') { const preview = element('button', 'preview-btn', '在线预览 ↗'); preview.onclick = () => { $('#preview-title').textContent = item.title; $('#preview iframe').src = '/study/files/' + item.id + '?preview=1'; $('#preview').showModal(); }; actions.append(preview); }
    if (admin) { const remove = element('button', 'remove', '删除'); remove.onclick = async () => { if (!confirm(`确定删除「${item.title}」？文件也会从服务器删除。`)) return; remove.disabled = true; try { await api('materials/' + item.id, { method: 'DELETE' }); await refresh(); } catch (e) { $('#status').textContent = e.message; remove.disabled = false; } }; actions.append(remove); }
    card.append(actions); grid.append(card);
  }
}
async function refresh() { materials = await api('materials'); render(); }
$('#search').oninput = render;
$('#manage').onclick = () => { if (admin) { $('#editor').hidden = false; $('#editor').scrollIntoView({ behavior: 'smooth' }); $('#upload [name=title]').focus(); } else { $('#login-status').textContent = ''; $('#login').showModal(); } };
$('#close-editor').onclick = () => { $('#editor').hidden = true; };
$('#close-login').onclick = () => $('#login').close();
$('#close-preview').onclick = () => $('#preview').close();
$('#preview').addEventListener('close', () => $('#preview iframe').removeAttribute('src'));
$('#login-form').onsubmit = async (event) => { event.preventDefault(); const button = event.target.querySelector('[type=submit]'); button.disabled = true; try { await api('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: event.target.password.value }) }); event.target.reset(); $('#login').close(); setAdmin(true); $('#editor').hidden = false; $('#editor').scrollIntoView({ behavior: 'smooth' }); } catch (e) { $('#login-status').textContent = e.message; } finally { button.disabled = false; } };
$('#logout').onclick = async () => { try { await api('logout', { method: 'POST' }); setAdmin(false); } catch (e) { $('#status').textContent = e.message; } };
$('#upload').onsubmit = async (event) => {
  event.preventDefault(); const form = event.target; const file = form.file.files[0];
  if (!file || file.size > 100 * 1048576 || !file.size) { $('#upload-status').textContent = '请选择非空文件，大小不超过 100 MB。'; return; }
  const params = new URLSearchParams({ title: form.elements.namedItem('title').value.trim(), category: form.elements.namedItem('category').value.trim(), description: form.elements.namedItem('description').value.trim(), filename: file.name });
  const button = form.querySelector('[type=submit]'); button.disabled = true; $('#upload-status').textContent = '正在上传，请保持页面打开…';
  try { await api('materials?' + params, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file }); category = ''; $('#search').value = ''; form.reset(); await refresh(); $('#upload-status').textContent = '上传成功，已经放上书架。'; } catch (e) { $('#upload-status').textContent = e.message; } finally { button.disabled = false; }
};
try { if (localStorage.getItem('onlyme-theme') === 'dark') document.body.classList.add('dark'); } catch {}
$('#theme').onclick = () => { document.body.classList.toggle('dark'); try { localStorage.setItem('onlyme-theme', document.body.classList.contains('dark') ? 'dark' : 'light'); } catch {} };
Promise.all([refresh(), api('session')]).then(([, session]) => { setAdmin(session.admin); if (!session.loginEnabled) $('#manage').title = '部署时设置管理密码后即可上传'; }).catch(e => { $('#status').textContent = '资料暂时加载失败：' + e.message; });
