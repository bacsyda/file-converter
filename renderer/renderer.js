// Bọc trong IIFE để không trùng tên với window.api do preload tạo ra.
(() => {
'use strict';
const api = window.api;
const $ = (s) => document.querySelector(s);
const listEl = $('#list');
const popup = $('#popup');
const cpop = $('#cpop');
const files = [];
let nextId = 1;
let outDir = '';
let running = false;
const pop = { fileId: null, cat: null };
const cp = { fileId: null };
const COMPRESSIBLE = ['jpg', 'png', 'webp'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function fmtSize(b) {
  if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
  if (b < 1024 ** 3) return (b / 1024 / 1024).toFixed(2) + ' MB';
  return (b / 1024 ** 3).toFixed(2) + ' GB';
}
const flat = (f) => new Set(f.groups.flatMap((g) => g.formats));
// Nén được khi nguồn là ảnh tĩnh và đích là JPG/PNG/WEBP
const canCompress = (f) => f.kind === 'image' && f.target && COMPRESSIBLE.includes(f.target);
const reset = (f) => { if (f.status === 'done' || f.status === 'error') { f.status = 'idle'; f.result = ''; } };

async function addPaths(paths) {
  const msgs = [];
  const added = [];
  for (const p of paths) {
    if (!p || files.some((f) => f.path === p)) continue;
    const info = await api.inspect(p);
    if (info.error) { msgs.push(`${p.split(/[\\/]/).pop()}: ${info.error}`); continue; }
    added.push({ id: nextId++, ...info, target: null, compress: null, status: 'idle', percent: null, outPath: '', error: '', result: '' });
  }
  if (added.length && $('#autoClean').checked) removeWhere((f) => f.status === 'done');
  files.push(...added);
  $('#notice').textContent = msgs.join(' · ');
  render();
}

function render() {
  listEl.textContent = '';
  for (const f of files) {
    const li = el('li', 'row row-grid');
    li.dataset.id = f.id;
    const name = el('span', 'name', f.name);
    name.title = f.path;

    const fmtBtn = el('button', 'fmt-btn', (f.target ? f.target.toUpperCase() : 'Chọn') + ' ▾');
    fmtBtn.type = 'button';
    fmtBtn.disabled = f.status === 'running';
    fmtBtn.setAttribute('aria-haspopup', 'dialog');
    if (!popup.hidden && pop.fileId === f.id) fmtBtn.classList.add('open');
    fmtBtn.addEventListener('click', (e) => { e.stopPropagation(); openPopup(f.id, fmtBtn); });

    const eligible = canCompress(f);
    const cmpBtn = el('button', 'cmp-btn', eligible && f.compress ? `Nén ${f.compress.quality}%` : 'Nén');
    cmpBtn.type = 'button';
    cmpBtn.disabled = !eligible || f.status === 'running';
    cmpBtn.title = eligible ? 'Nén ảnh khi chuyển đổi' : 'Chỉ nén được khi chuyển ảnh sang JPG, PNG hoặc WEBP';
    cmpBtn.setAttribute('aria-haspopup', 'dialog');
    if (eligible && f.compress) cmpBtn.classList.add('on');
    if (!cpop.hidden && cp.fileId === f.id) cmpBtn.classList.add('open');
    cmpBtn.addEventListener('click', (e) => { e.stopPropagation(); openCpop(f.id, cmpBtn); });

    const status = el('div', 'status');
    if (f.status === 'running') {
      const bar = el('div', 'bar');
      const fill = el('div', f.percent == null ? 'fill indet' : 'fill');
      if (f.percent != null) fill.style.width = f.percent + '%';
      bar.append(fill);
      status.append(bar, el('span', 'label', f.percent == null ? 'Đang chuyển...' : `Đang chuyển ${f.percent}%`));
    } else if (f.status === 'done') {
      status.append(el('span', 'ok', f.result || 'Xong'));
    } else if (f.status === 'error') {
      const s = el('span', 'err', 'Lỗi');
      s.title = f.error;
      status.append(s, document.createTextNode(' ' + f.error.slice(0, 40)));
    } else {
      status.append(document.createTextNode(f.target ? 'Sẵn sàng' : 'Chọn định dạng'));
    }

    const actions = el('div', 'actions');
    if (f.status === 'done') {
      const show = el('button', 'link', 'Hiện file');
      show.type = 'button';
      show.addEventListener('click', () => api.showInFolder(f.outPath));
      actions.append(show);
    }
    const del = el('button', 'link', f.status === 'running' ? 'Dừng' : 'Xóa');
    del.type = 'button';
    del.addEventListener('click', () => removeFile(f));
    actions.append(del);

    li.append(name, el('span', '', fmtSize(f.size)), fmtBtn, status, cmpBtn, actions);
    listEl.append(li);
  }
  renderListbar();
  updateButtons();
}

function removeWhere(test) {
  for (const f of [...files]) {
    if (!test(f)) continue;
    if (f.status === 'running') api.cancel(f.id);
    files.splice(files.indexOf(f), 1);
  }
  if (pop.fileId && !files.some((x) => x.id === pop.fileId)) { popup.hidden = true; pop.fileId = null; }
  if (cp.fileId && !files.some((x) => x.id === cp.fileId)) { cpop.hidden = true; cp.fileId = null; }
}

function renderListbar() {
  const bar = $('#listbar');
  bar.hidden = files.length === 0;
  const done = files.filter((f) => f.status === 'done').length;
  $('#count').textContent = `${files.length} tập tin · ${done} đã xong`;
  $('#clearDone').disabled = done === 0;
  $('#clearAll').disabled = files.length === 0;
}

function clearDone() { removeWhere((f) => f.status === 'done'); render(); }
function clearAll() {
  const pending = files.filter((f) => f.status !== 'done').length;
  if (pending && !confirm(`Còn ${pending} tập tin chưa chuyển xong. Xóa tất cả khỏi danh sách?\n(Tập tin gốc không bị xóa khỏi máy.)`)) return;
  removeWhere(() => true);
  render();
}

function removeFile(f) {
  if (f.status === 'running') api.cancel(f.id);
  if (pop.fileId === f.id || cp.fileId === f.id) closePopups();
  files.splice(files.indexOf(f), 1);
  render();
}

function updateButtons() {
  renderUpdate();
  $('#convertAll').disabled = running || !files.some((f) => f.target && (f.status === 'idle' || f.status === 'error'));
}

// ---------- Popup chọn định dạng ----------
function place(box, anchor) {
  const r = anchor.getBoundingClientRect();
  const left = Math.max(16, Math.min(r.left, innerWidth - box.offsetWidth - 16));
  let top = r.bottom + 6;
  if (top + box.offsetHeight > innerHeight - 16) top = Math.max(16, r.top - box.offsetHeight - 6);
  box.style.left = left + 'px';
  box.style.top = top + 'px';
}

async function openPopup(fileId, anchor) {
  const f = files.find((x) => x.id === fileId);
  if (!f) return;
  cpop.hidden = true; cp.fileId = null;
  f.groups = await api.getGroups(f.ext); // dò lại LibreOffice/Calibre mỗi lần mở
  pop.fileId = fileId;
  const withTarget = f.target && f.groups.find((g) => g.formats.includes(f.target));
  pop.cat = (withTarget || f.groups.find((g) => g.formats.length || g.needs.length) || f.groups[0]).id;
  $('#popSearch').value = '';
  popup.hidden = false;
  renderPopup();
  place(popup, anchor);
  render();
  $('#popSearch').focus();
}

function closePopups() {
  const was = !popup.hidden || !cpop.hidden;
  popup.hidden = true; pop.fileId = null;
  cpop.hidden = true; cp.fileId = null;
  if (was) render();
}

function renderPopup() {
  const f = files.find((x) => x.id === pop.fileId);
  if (!f) return;
  $('#popTitle').textContent = 'Chuyển ' + f.name + ' sang';
  const q = $('#popSearch').value.trim().toLowerCase();
  const cats = $('#popCats');
  cats.textContent = '';
  for (const g of f.groups) {
    const b = el('button', 'cat' + (g.id === pop.cat && !q ? ' active' : ''), g.label);
    b.type = 'button';
    if (!g.enabled) b.disabled = true;
    if (g.note) b.append(el('small', '', g.note));
    b.addEventListener('click', () => { pop.cat = g.id; $('#popSearch').value = ''; renderPopup(); });
    cats.append(b);
  }
  const chips = $('#popFormats');
  chips.textContent = '';
  const list = q
    ? f.groups.flatMap((g) => g.formats).filter((x) => x.includes(q))
    : (f.groups.find((g) => g.id === pop.cat) || { formats: [] }).formats;
  const curGroup = f.groups.find((g) => g.id === pop.cat);
  if (!q && curGroup && curGroup.needs.length) {
    const box = el('div', 'need');
    box.append(el('span', '', 'Nhóm này cần ' + curGroup.note.replace('Cần cài ', '') + ' (miễn phí). Cài xong là dùng được ngay, không cần mở lại app.'));
    const open = el('button', 'btn-outline', 'Mở trang tải ' + curGroup.note.replace('Cần cài ', '').split(' hoặc ')[0]);
    open.type = 'button';
    open.addEventListener('click', () => api.openTool(curGroup.needs[0]));
    box.append(open);
    chips.append(box);
  } else if (!list.length) chips.append(el('div', 'empty', q ? 'Không tìm thấy định dạng.' : 'Không có định dạng nào trong nhóm này cho tập tin này.'));
  for (const x of list) {
    const c = el('button', 'chip' + (x === f.target ? ' sel' : ''), x.toUpperCase());
    c.type = 'button';
    c.addEventListener('click', () => choose(f, x));
    chips.append(c);
  }
}

function choose(f, fmt) {
  f.target = fmt;
  reset(f);
  if ($('#applyAll').checked) {
    for (const o of files) {
      if (o === f || o.status === 'running' || !flat(o).has(fmt)) continue;
      o.target = fmt;
      reset(o);
    }
  }
  closePopups();
}

// ---------- Popup nén ảnh ----------
function openCpop(fileId, anchor) {
  const f = files.find((x) => x.id === fileId);
  if (!f || !canCompress(f)) return;
  popup.hidden = true; pop.fileId = null;
  cp.fileId = fileId;
  const c = f.compress || { quality: 75, maxSide: 0 };
  $('#cpTitle').textContent = 'Nén ảnh: ' + f.name;
  $('#cpOn').checked = !!f.compress;
  $('#cpQ').value = c.quality;
  $('#cpQOut').textContent = c.quality + '%';
  $('#cpMax').value = String(c.maxSide);
  cpop.hidden = false;
  place(cpop, anchor);
  render();
  $('#cpOn').focus();
}

function applyCompress() {
  const f = files.find((x) => x.id === cp.fileId);
  if (!f) return;
  const quality = Number($('#cpQ').value);
  $('#cpQOut').textContent = quality + '%';
  const value = $('#cpOn').checked ? { quality, maxSide: Number($('#cpMax').value) } : null;
  const targets = $('#cpAll').checked ? files.filter((o) => o.status !== 'running' && canCompress(o)) : [f];
  for (const o of targets) { o.compress = value ? { ...value } : null; reset(o); }
  render();
}

function resultText(f, r) {
  if (!f.compress || !canCompress(f)) return 'Xong';
  const ratio = r.outSize / r.inSize;
  const pct = ratio <= 1 ? '-' + Math.round((1 - ratio) * 100) + '%' : '+' + Math.round((ratio - 1) * 100) + '%';
  return `${fmtSize(r.inSize)} → ${fmtSize(r.outSize)} (${pct})`;
}

// ---------- Chuyển đổi ----------
async function convertAll() {
  if (running) return;
  running = true;
  updateButtons();
  for (const f of [...files]) {
    if (!files.includes(f) || !f.target || !(f.status === 'idle' || f.status === 'error')) continue;
    f.status = 'running'; f.percent = null; f.error = '';
    render();
    const compress = canCompress(f) ? f.compress : null;
    const r = await api.convert({ id: f.id, input: f.path, target: f.target, outDir, compress });
    if (!files.includes(f)) continue;
    if (r.ok) { f.status = 'done'; f.outPath = r.outPath; f.result = resultText(f, r); }
    else { f.status = 'error'; f.error = r.error; }
    render();
  }
  running = false;
  updateButtons();
}

api.onProgress(({ id, percent }) => {
  const f = files.find((x) => x.id === id);
  if (!f || f.status !== 'running') return;
  f.percent = percent;
  const row = listEl.querySelector(`[data-id="${id}"]`);
  if (!row) return;
  const fill = row.querySelector('.fill');
  fill.classList.remove('indet');
  fill.style.width = percent + '%';
  row.querySelector('.label').textContent = `Đang chuyển ${percent}%`;
});


// ---------- Cập nhật phiên bản ----------
const upd = { state: null, version: '', percent: 0, message: '' };
let noneTimer = null;
function renderUpdate() {
  const bar = $('#updateBar');
  if (!upd.state) { bar.hidden = true; return; }
  const act = $('#updateAct'), close = $('#updateClose'), prog = $('#updateProg'), msg = $('#updateMsg');
  bar.hidden = false; prog.hidden = true; act.hidden = true; act.disabled = false; act.title = '';
  close.hidden = false; close.textContent = 'Đóng';
  switch (upd.state) {
    case 'checking': msg.textContent = 'Đang kiểm tra cập nhật...'; break;
    case 'none': msg.textContent = 'Bạn đang dùng phiên bản mới nhất.'; break;
    case 'dev': msg.textContent = 'Chỉ kiểm tra cập nhật được trên bản đã cài đặt, không phải khi chạy bằng npm start.'; break;
    case 'error': msg.textContent = 'Không cập nhật được: ' + upd.message; break;
    case 'available':
      msg.textContent = `Có phiên bản mới ${upd.version}.`;
      act.hidden = false; act.textContent = 'Cập nhật ngay'; act.dataset.action = 'download'; close.textContent = 'Để sau';
      break;
    case 'downloading':
      msg.textContent = `Đang tải bản cập nhật... ${upd.percent}%`;
      prog.hidden = false; $('#updateFill').style.width = upd.percent + '%'; close.hidden = true;
      break;
    case 'ready':
      msg.textContent = `Đã tải xong phiên bản ${upd.version}. Khởi động lại để cài đặt.`;
      act.hidden = false; act.textContent = 'Khởi động lại để cập nhật'; act.dataset.action = 'install';
      act.disabled = running; act.title = running ? 'Đợi chuyển đổi xong' : ''; close.textContent = 'Để sau';
      break;
  }
}
function setUpdate(d) {
  // Không để kết quả kiểm tra muộn ghi đè trạng thái đang tải / đã tải xong
  if (d.state === 'available' && (upd.state === 'downloading' || upd.state === 'ready')) return;
  upd.state = d.state; upd.version = d.version || ''; upd.percent = d.percent || 0; upd.message = d.message || '';
  clearTimeout(noneTimer);
  if (d.state === 'none') noneTimer = setTimeout(() => { if (upd.state === 'none') { upd.state = null; renderUpdate(); } }, 5000);
  renderUpdate();
}
api.onUpdate(setUpdate);
$('#checkUpdate').addEventListener('click', () => {
  if (upd.state === 'downloading' || upd.state === 'ready') return;
  setUpdate({ state: 'checking' });
  api.checkUpdate();
});
$('#updateAct').addEventListener('click', () => {
  if ($('#updateAct').dataset.action === 'download') { setUpdate({ state: 'downloading', percent: 0 }); api.downloadUpdate(); }
  else api.installUpdate();
});
$('#updateClose').addEventListener('click', () => { upd.state = null; renderUpdate(); });
api.appVersion().then((v) => { $('#ver').textContent = 'Phiên bản ' + v; });

$('#clearDone').addEventListener('click', clearDone);
$('#clearAll').addEventListener('click', clearAll);
$('#autoClean').checked = localStorage.getItem('fc.autoClean') === '1';
$('#autoClean').addEventListener('change', (e) => localStorage.setItem('fc.autoClean', e.target.checked ? '1' : '0'));
$('#pick').addEventListener('click', async () => addPaths(await api.pickFiles()));
$('#changeDir').addEventListener('click', async () => { outDir = await api.pickOutDir(); $('#outDir').textContent = outDir; });
$('#convertAll').addEventListener('click', convertAll);
$('#popSearch').addEventListener('input', renderPopup);
for (const id of ['#cpOn', '#cpQ', '#cpMax', '#cpAll']) $(id).addEventListener('input', applyCompress);
popup.addEventListener('click', (e) => e.stopPropagation());
cpop.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', closePopups);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopups(); });

const drop = $('#drop');
window.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  addPaths([...e.dataTransfer.files].map((f) => api.pathForFile(f)));
});

(async () => { outDir = await api.getOutDir(); $('#outDir').textContent = outDir; })();
render();
})();
