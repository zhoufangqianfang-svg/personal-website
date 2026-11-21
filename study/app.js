const $ = (selector) => document.querySelector(selector);
let materials = [], category = '', admin = false;
let previewRun = 0;
let previewController;
let pdfDocument, pdfLoadTask, pdfRenderTask, pdfPage = 1, pdfZoom = 1, pdfRenderRun = 0;
function stopPdf() {
  pdfRenderRun++;
  pdfRenderTask?.cancel(); pdfRenderTask = null;
  pdfLoadTask?.destroy().catch(() => {}); pdfLoadTask = null;
  pdfDocument = null;
  const canvas = $('#pdf-canvas'); canvas.width = canvas.height = 1;
}
async function renderPdf() {
  const document = pdfDocument;
  if (!document) return;
  const run = ++pdfRenderRun;
  const previous = pdfRenderTask;
  previous?.cancel();
  if (previous) await previous.promise.catch(() => {});
  if (run !== pdfRenderRun || document !== pdfDocument) return;
  $('#pdf-prev').disabled = pdfPage <= 1;
  $('#pdf-next').disabled = pdfPage >= document.numPages;
  $('#pdf-page').textContent = `${pdfPage} / ${document.numPages} 页`;
  try {
    const page = await document.getPage(pdfPage);
    if (run !== pdfRenderRun || document !== pdfDocument) return;
    const base = page.getViewport({ scale: 1 });
    const available = Math.max(200, $('#pdf-page-wrap').clientWidth - 28);
    const scale = Math.min(available / base.width * pdfZoom, 4096 / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = $('#pdf-canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute('aria-label', `PDF 第 ${pdfPage} 页，共 ${document.numPages} 页`);
    pdfRenderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport });
    await pdfRenderTask.promise;
    return run === pdfRenderRun;
  } catch (e) { if (run === pdfRenderRun && e.name !== 'RenderingCancelledException') $('#preview-message').textContent = '这一页未能显示，请尝试新窗口查看或下载原文件。'; }
}
async function showPdf(url, run) {
  $('#preview-message').textContent = '正在加载 PDF 内容…';
  try {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    if (run !== previewRun) return;
    pdfjs.GlobalWorkerOptions.workerSrc = '/study/vendor/pdf.worker.min.mjs';
    pdfLoadTask = pdfjs.getDocument({ url, isEvalSupported: false, useWasm: false, disableFontFace: true });
    const document = await pdfLoadTask.promise;
    if (run !== previewRun) return;
    pdfDocument = document; pdfPage = 1; pdfZoom = 1;
    $('#pdf-reader').hidden = false;
    const rendered = await renderPdf();
    if (run === previewRun && rendered) $('#preview-message').textContent = '使用下方按钮翻页或缩放；下载按钮保存原文件。';
  } catch (e) { if (run === previewRun) $('#preview-message').textContent = 'PDF 暂时无法预览（文件可能损坏、已加密或网络中断）。请尝试新窗口查看或下载原文件。'; }
}
const formats = { '.ppt': 'PPT', '.pptx': 'PPT', '.pdf': 'PDF', '.doc': 'DOC', '.docx': 'DOC', '.xlsx': 'XLS', '.txt': 'TXT', '.zip': 'ZIP' };
const sizeLabel = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
async function api(url, options = {}) { const res = await fetch('/study/api/' + url, options); const data = await res.json(); if (!res.ok) throw Error(data.error || '操作失败'); return data; }
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
async function uploadPdf(id, file) {
  if (!file || !file.size || file.size > 20 * 1048576 || !file.name.toLowerCase().endsWith('.pdf')) throw Error('请选择不超过 20 MB 的 PDF 预览文件');
  await api('materials/' + id + '/preview', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file });
}
async function openPreview(item) {
  previewController?.abort();
  stopPdf();
  const run = ++previewRun;
  $('#preview-title').textContent = item.title;
  $('#preview-meta').textContent = `${item.category} · ${formats[item.ext]} · ${sizeLabel(item.size)} · ${new Date(item.createdAt).toLocaleDateString('zh-CN')}`;
  $('#preview-description').textContent = item.description || '暂时没有资料介绍。';
  $('#preview-download').href = '/study/files/' + item.id;
  $('#pdf-reader').hidden = true;
  $('#preview-text').hidden = true; $('#preview-text').textContent = '';
  $('#preview-message').textContent = '';
  $('#preview-open').hidden = true;
  if (!$('#preview').open) $('#preview').showModal();
  if (item.ext === '.pdf' || item.previewFile) {
    const url = '/study/files/' + item.id + '?preview=1';
    $('#preview-open').hidden = false; $('#preview-open').href = url;
    await showPdf(url, run);
  } else if (item.ext === '.txt') {
    $('#preview-message').textContent = '正在读取正文…';
    previewController = new AbortController();
    try {
      const response = await fetch('/study/api/materials/' + item.id + '/preview', { signal: previewController.signal });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || '预览加载失败');
      if (run !== previewRun) return;
      $('#preview-text').textContent = data.text; $('#preview-text').hidden = false;
      $('#preview-message').textContent = data.truncated ? '这里只展示前 128 KB 内容，完整内容请下载原文件。' : '以上为文本内容预览，下载可保存原文件。';
    } catch (e) { if (run === previewRun && e.name !== 'AbortError') $('#preview-message').textContent = '预览加载失败：' + e.message; }
  } else {
    $('#preview-message').textContent = '这份资料暂未提供内容预览。你可以先参考上方介绍，或下载原文件查看。管理员可为它补充一份 PDF 预览。';
  }
}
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
    const preview = element('button', 'preview-btn', '预览资料 ↗'); preview.onclick = () => openPreview(item); actions.prepend(preview);
    if (admin && item.ext !== '.pdf' && item.ext !== '.txt') {
      const attach = element('button', 'preview-btn', item.previewFile ? '更新 PDF 预览' : '添加 PDF 预览');
      const input = element('input'); input.type = 'file'; input.accept = '.pdf'; input.hidden = true;
      attach.onclick = () => input.click();
      input.onchange = async () => { const file = input.files[0]; if (!file) return; attach.disabled = true; $('#status').textContent = '正在上传预览 PDF…'; try { await uploadPdf(item.id, file); await refresh(); $('#status').textContent = '预览已更新，访客现在可以先看内容再下载原文件。'; } catch (e) { $('#status').textContent = e.message; attach.disabled = false; } finally { input.value = ''; } };
      actions.append(attach, input);
    }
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
$('#preview').addEventListener('close', () => { previewRun++; previewController?.abort(); stopPdf(); $('#preview-text').textContent = ''; });
$('#pdf-prev').onclick = () => { if (pdfDocument && pdfPage > 1) { pdfPage--; void renderPdf(); } };
$('#pdf-next').onclick = () => { if (pdfDocument && pdfPage < pdfDocument.numPages) { pdfPage++; void renderPdf(); } };
$('#pdf-smaller').onclick = () => { pdfZoom = Math.max(.5, pdfZoom - .25); void renderPdf(); };
$('#pdf-larger').onclick = () => { pdfZoom = Math.min(2.5, pdfZoom + .25); void renderPdf(); };
$('#login-form').onsubmit = async (event) => { event.preventDefault(); const button = event.target.querySelector('[type=submit]'); button.disabled = true; try { await api('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: event.target.password.value }) }); event.target.reset(); $('#login').close(); setAdmin(true); $('#editor').hidden = false; $('#editor').scrollIntoView({ behavior: 'smooth' }); } catch (e) { $('#login-status').textContent = e.message; } finally { button.disabled = false; } };
$('#logout').onclick = async () => { try { await api('logout', { method: 'POST' }); setAdmin(false); } catch (e) { $('#status').textContent = e.message; } };
$('#upload').onsubmit = async (event) => {
  event.preventDefault(); const form = event.target; const file = form.file.files[0];
  if (!file || file.size > 100 * 1048576 || !file.size) { $('#upload-status').textContent = '请选择非空文件，大小不超过 100 MB。'; return; }
  const params = new URLSearchParams({ title: form.elements.namedItem('title').value.trim(), category: form.elements.namedItem('category').value.trim(), description: form.elements.namedItem('description').value.trim(), filename: file.name });
  const button = form.querySelector('[type=submit]'); button.disabled = true; $('#upload-status').textContent = '正在上传，请保持页面打开…';
  try {
    const previewPdf = form.elements.namedItem('previewPdf').files[0];
    if (previewPdf && (previewPdf.size > 20 * 1048576 || !previewPdf.size || !previewPdf.name.toLowerCase().endsWith('.pdf'))) throw Error('预览文件需为不超过 20 MB 的 PDF');
    const item = await api('materials?' + params, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
    let message = '上传成功，已经放上书架。';
    if (previewPdf) { try { $('#upload-status').textContent = '原文件已上传，正在上传预览 PDF…'; await uploadPdf(item.id, previewPdf); } catch (e) { message = '原文件上传成功，但预览上传失败：' + e.message + '。可通过卡片上的“添加 PDF 预览”重试。'; } }
    category = ''; $('#search').value = ''; form.reset(); await refresh(); $('#upload-status').textContent = message;
  } catch (e) { $('#upload-status').textContent = e.message; } finally { button.disabled = false; }
};
try { if (localStorage.getItem('onlyme-theme') === 'dark') document.body.classList.add('dark'); } catch {}
$('#theme').onclick = () => { document.body.classList.toggle('dark'); try { localStorage.setItem('onlyme-theme', document.body.classList.contains('dark') ? 'dark' : 'light'); } catch {} };
Promise.all([refresh(), api('session')]).then(([, session]) => { setAdmin(session.admin); if (!session.loginEnabled) $('#manage').title = '部署时设置管理密码后即可上传'; }).catch(e => { $('#status').textContent = '资料暂时加载失败：' + e.message; });
