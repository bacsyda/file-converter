'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const heicConvert = require('heic-convert');
const { autoUpdater } = require('electron-updater');
const { getGroups, buildArgs, kindOf, normalize, compressArgs, COMPRESSIBLE } = require('./converters');

let ffmpegPath = require('ffmpeg-static');
if (app.isPackaged) ffmpegPath = ffmpegPath.replace('app.asar', 'app.asar.unpacked');

const running = new Map(); // id -> child process
const cancelled = new Set();

function settingsFile() { return path.join(app.getPath('userData'), 'settings.json'); }
function loadSettings() { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function saveSettings(s) { try { fs.writeFileSync(settingsFile(), JSON.stringify(s)); } catch { /* bỏ qua */ } }
function defaultOutDir() { return path.join(app.getPath('documents'), 'Converted'); }

function uniquePath(dir, base, ext) {
  let p = path.join(dir, `${base}.${ext}`);
  for (let i = 1; fs.existsSync(p); i++) p = path.join(dir, `${base} (${i}).${ext}`);
  return p;
}

function runFfmpeg(id, src, out, extraArgs, sender) {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats',
      '-i', src, ...extraArgs, out];
    const p = spawn(ffmpegPath, args, { windowsHide: true });
    running.set(id, p);
    let duration = 0;
    let errTail = '';
    p.stderr.on('data', (d) => {
      const s = d.toString();
      errTail = (errTail + s).slice(-3000);
      if (!duration) {
        const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
        if (m) duration = +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]);
      }
    });
    p.stdout.on('data', (d) => {
      const all = [...d.toString().matchAll(/out_time_us=(\d+)/g)];
      if (duration && all.length && !sender.isDestroyed()) {
        const sec = Number(all[all.length - 1][1]) / 1e6;
        sender.send('progress', { id, percent: Math.min(99, Math.round((sec / duration) * 100)) });
      }
    });
    p.on('error', (e) => reject(new Error('Không chạy được FFmpeg: ' + e.message)));
    p.on('close', (code) => {
      running.delete(id);
      if (cancelled.has(id)) return reject(new Error('Đã hủy'));
      if (code === 0) return resolve();
      const lines = errTail.trim().split(/\r?\n/).filter(Boolean);
      reject(new Error(lines.slice(-2).join(' | ') || `FFmpeg thoát với mã ${code}`));
    });
  });
}

ipcMain.handle('inspect', (_e, p) => {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return { error: 'Không phải tập tin' };
    const ext = normalize(path.extname(p));
    const kind = kindOf(ext);
    if (!kind) return { error: `Chưa hỗ trợ định dạng .${ext || '?'}` };
    return { path: p, name: path.basename(p), size: st.size, ext, kind, groups: getGroups(ext) };
  } catch (e) { return { error: e.message }; }
});

ipcMain.handle('convert', async (e, { id, input, target, outDir, compress }) => {
  const inExt = normalize(path.extname(input));
  // Chỉ nén khi nguồn là ảnh tĩnh và đích là JPG/PNG/WEBP
  const doCompress = !!compress && kindOf(inExt) === 'image' && COMPRESSIBLE.has(target);
  let tmp = null;
  let out = null;
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const base = path.basename(input, path.extname(input)) + (doCompress ? '-nen' : '');
    out = uniquePath(outDir, base, target);
    let src = input;
    if (inExt === 'heic') {
      const fmt = target === 'jpg' && !doCompress ? 'JPEG' : 'PNG';
      const buf = Buffer.from(await heicConvert({ buffer: fs.readFileSync(input), format: fmt, quality: 0.92 }));
      if (!doCompress && (target === 'jpg' || target === 'png')) {
        fs.writeFileSync(out, buf);
        return { ok: true, outPath: out, inSize: fs.statSync(input).size, outSize: fs.statSync(out).size };
      }
      tmp = path.join(app.getPath('temp'), `conv-${id}-${Date.now()}.png`);
      fs.writeFileSync(tmp, buf);
      src = tmp;
    }
    const args = doCompress ? compressArgs(target, compress.quality, compress.maxSide) : buildArgs(target, inExt);
    await runFfmpeg(id, src, out, args, e.sender);
    return { ok: true, outPath: out, inSize: fs.statSync(input).size, outSize: fs.statSync(out).size };
  } catch (err) {
    if (out) { try { fs.unlinkSync(out); } catch { /* chưa tạo */ } }
    return { ok: false, error: err.message };
  } finally {
    cancelled.delete(id);
    running.delete(id);
    if (tmp) { try { fs.unlinkSync(tmp); } catch { /* bỏ qua */ } }
  }
});

ipcMain.handle('cancel', (_e, id) => {
  const p = running.get(id);
  if (p) { cancelled.add(id); p.kill(); }
});

ipcMain.handle('pick-files', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.handle('get-out-dir', () => loadSettings().outDir || defaultOutDir());
ipcMain.handle('pick-out-dir', async () => {
  const cur = loadSettings();
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], defaultPath: cur.outDir || defaultOutDir() });
  if (r.canceled) return cur.outDir || defaultOutDir();
  saveSettings({ ...cur, outDir: r.filePaths[0] });
  return r.filePaths[0];
});
ipcMain.handle('show-in-folder', (_e, p) => shell.showItemInFolder(p));

// ---------- Cập nhật online (GitHub Releases) ----------
let mainWin = null;
let manualCheck = false;
let downloading = false;
const sendUpdate = (payload) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update-status', payload); };
const shortErr = (err) => String((err && err.message) || err).split('\n')[0].slice(0, 160);

function setupUpdater() {
  autoUpdater.autoDownload = false;        // hỏi người dùng trước khi tải
  autoUpdater.autoInstallOnAppQuit = true; // đã tải xong thì tự cài khi thoát app
  autoUpdater.on('checking-for-update', () => { if (manualCheck) sendUpdate({ state: 'checking' }); });
  autoUpdater.on('update-available', (i) => { manualCheck = false; sendUpdate({ state: 'available', version: i.version }); });
  autoUpdater.on('update-not-available', () => { if (manualCheck) sendUpdate({ state: 'none' }); manualCheck = false; });
  autoUpdater.on('download-progress', (p) => sendUpdate({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => { downloading = false; sendUpdate({ state: 'ready', version: i.version }); });
  autoUpdater.on('error', (err) => {
    if (manualCheck || downloading) sendUpdate({ state: 'error', message: shortErr(err) });
    manualCheck = false; downloading = false;
  });
}

function checkUpdates(manual) {
  manualCheck = manual;
  if (!app.isPackaged) { if (manual) sendUpdate({ state: 'dev' }); return; }
  autoUpdater.checkForUpdates().catch(() => { /* lỗi đã báo qua sự kiện 'error' */ });
}

ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('update-check', () => checkUpdates(true));
ipcMain.handle('update-download', () => {
  downloading = true;
  autoUpdater.downloadUpdate().catch((err) => { downloading = false; sendUpdate({ state: 'error', message: shortErr(err) }); });
});
ipcMain.handle('update-install', () => { autoUpdater.quitAndInstall(false, true); });

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 900, minHeight: 560,
    autoHideMenuBar: true, backgroundColor: '#F7F4F0', title: 'File Converter',
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  mainWin = win;
  win.webContents.once('did-finish-load', () => setTimeout(() => checkUpdates(false), 4000));
  win.webContents.on('preload-error', (_e, p, err) => console.error('Preload lỗi:', p, err));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  setupUpdater();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { for (const p of running.values()) p.kill(); app.quit(); });
