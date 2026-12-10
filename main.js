const { app, BrowserWindow, ipcMain, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { pinToDesktopLevel } = require('./desktopLevel');

// lyric://audio/<id> serves the mp3 from the library (with Range support so seeking works)
protocol.registerSchemesAsPrivileged([
  { scheme: 'lyric', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
]);

let widgetWin, settingsWin;
const ID_RE = /^[a-z0-9]+$/;
// Bundled tools (yt-dlp, ffmpeg, deno) live in <app>/bin (dev) or <resources>/bin (installed app)
const BIN_DIR = app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, 'bin');
const userBin = () => path.join(app.getPath('userData'), 'bin');   // writable copy of yt-dlp that self-updates
const exe = (n) => (process.platform === 'win32' ? n + '.exe' : n);
const toolPath = (n) => {
  const cands = n === 'yt-dlp' ? [path.join(userBin(), exe(n)), path.join(BIN_DIR, exe(n))] : [path.join(BIN_DIR, exe(n))];
  return cands.find((p) => fs.existsSync(p)) || n;   // last resort: whatever is on PATH
};
const toolEnv = () => ({ ...process.env, PATH: BIN_DIR + path.delimiter + (process.env.PATH || '') });

// yt-dlp breaks whenever YouTube changes, so keep a writable copy and self-update it once a day
let updating = Promise.resolve();
function prepareTools() {
  return new Promise((resolve) => {
    try {
      const src = path.join(BIN_DIR, exe('yt-dlp'));
      const dst = path.join(userBin(), exe('yt-dlp'));
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.mkdirSync(userBin(), { recursive: true });
        fs.copyFileSync(src, dst); fs.chmodSync(dst, 0o755);
      }
      if (!fs.existsSync(dst) || Date.now() - (settings.ytdlpCheckedAt || 0) < 864e5) return resolve();
      const p = spawn(dst, ['-U'], { windowsHide: true, env: toolEnv() });
      p.on('error', () => resolve());
      p.on('close', () => { settings.ytdlpCheckedAt = Date.now(); saveSettings(); resolve(); });
      setTimeout(resolve, 30000);   // never block an import for long
    } catch (e) { console.error(e); resolve(); }
  });
}

// ---------- settings store ----------
const DEFAULTS = {
  lang: 'en', enabled: true, theme: 'light',
  currentId: null, playing: false,
  colorNormal: null, colorHighlight: null, colorSeek: null,   // null = theme default
  ytdlpCheckedAt: 0,
};
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULTS };

function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; }
  catch { settings = { ...DEFAULTS }; }
  settings.playing = false; // never auto-start
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error(e); }
}
function broadcast() {
  for (const w of [widgetWin, settingsWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('settings:changed', settings);
  }
  applyEnabled();
}
function applyEnabled() {
  if (!widgetWin || widgetWin.isDestroyed()) return;
  if (settings.enabled) { if (!widgetWin.isVisible()) widgetWin.showInactive(); pinToDesktopLevel(widgetWin); }
  else widgetWin.hide();
}

// ---------- library ----------
const libDir = () => { const d = path.join(app.getPath('userData'), 'library'); fs.mkdirSync(d, { recursive: true }); return d; };
const libIndex = () => path.join(libDir(), 'library.json');
const readLib = () => { try { return JSON.parse(fs.readFileSync(libIndex(), 'utf8')); } catch { return []; } };
const writeLib = (l) => fs.writeFileSync(libIndex(), JSON.stringify(l, null, 2));

function parseTime(s) {
  const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s);
  if (!m) return null;
  return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +('0.' + m[4]);
}
// .vtt / .srt -> [{start,end,text}]  (also collapses YouTube's rolling auto-captions)
function parseVtt(text) {
  const cues = [];
  for (const block of text.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, b] = lines[ti].split('-->');
    const start = parseTime(a), end = parseTime(b);
    if (start == null || end == null) continue;
    const t = lines.slice(ti + 1)
      .map((l) => l.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim())
      .filter(Boolean);
    if (t.length) cues.push({ start, end, lines: t });
  }
  const out = []; let prev = [];
  for (const c of cues) {
    const fresh = c.lines.filter((l) => !prev.includes(l));
    prev = c.lines;
    if (fresh.length) out.push({ start: c.start, end: c.end, text: fresh.join(' ') });
  }
  return out;
}

function sendProgress(p) {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('import:progress', p);
}

function checkTool(name, arg) {
  return new Promise((res) => {
    try {
      const c = spawn(toolPath(name), [arg], { windowsHide: true, env: toolEnv() });
      c.on('error', () => res(false));
      c.on('close', (code) => res(code === 0));
    } catch { res(false); }
  });
}

async function importSong(url) {
  if (!/^https?:\/\/\S+$/i.test(url)) throw new Error('Paste a full link starting with http:// or https://');
  sendProgress({ stage: 'Checking for yt-dlp updates…', percent: null });
  await updating;
  const id = Date.now().toString(36);
  const dir = path.join(libDir(), id);
  fs.mkdirSync(dir, { recursive: true });

  const common = ['--no-playlist', '--newline'];
  if (fs.existsSync(path.join(BIN_DIR, exe('ffmpeg')))) common.push('--ffmpeg-location', BIN_DIR);
  if (fs.existsSync(path.join(BIN_DIR, exe('deno')))) common.push('--js-runtimes', 'deno:' + path.join(BIN_DIR, exe('deno')));
  const out = path.join(dir, 'audio.%(ext)s');

  let tail = '';
  const run = (args) => new Promise((resolve) => {
    const p = spawn(toolPath('yt-dlp'), args, { windowsHide: true, env: toolEnv() });
    const onData = (d) => {
      const s = d.toString();
      tail = (tail + s).slice(-1500);
      for (const line of s.split(/\r?\n/)) {
        const m = /\[download\]\s+([\d.]+)%/.exec(line);
        if (m) sendProgress({ stage: 'Downloading…', percent: parseFloat(m[1]) });
        else if (line.includes('[ExtractAudio]')) sendProgress({ stage: 'Converting to mp3…', percent: null });
      }
    };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    p.on('error', (e) => { tail = 'Could not start yt-dlp: ' + e.message; resolve(); });
    p.on('close', resolve);
  });

  // 1) audio first - this is the part that must succeed
  sendProgress({ stage: 'Starting…', percent: null });
  await run([...common, '-x', '--audio-format', 'mp3', '--audio-quality', '0', '--write-info-json', '-o', out, url]);

  if (!fs.existsSync(path.join(dir, 'audio.mp3'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error('Import failed. ' + tail.trim().split('\n').slice(-3).join(' '));
  }

  // 2) captions second - best effort, a failure here (e.g. HTTP 429) no longer kills the import
  sendProgress({ stage: 'Getting captions…', percent: null });
  await run([...common, '--skip-download', '--write-subs', '--write-auto-subs',
    '--sub-langs', 'en,en-US,en-GB,en-orig,vi,vi-orig,zh-Hans,zh-Hant,zh-CN,zh-TW,zh',
    '--convert-subs', 'vtt', '--sleep-subtitles', '3', '--ignore-errors', '-o', out, url]);

  let title = 'Untitled', duration = 0;
  try {
    const info = JSON.parse(fs.readFileSync(path.join(dir, 'audio.info.json'), 'utf8'));
    title = info.title || title; duration = info.duration || 0;
  } catch {}

  const captions = { en: [], vi: [], zh: [] };
  const vtts = fs.readdirSync(dir).filter((f) => f.endsWith('.vtt'));
  for (const code of Object.keys(captions)) {
    let best = null;
    for (const f of vtts) {
      const lang = f.replace(/^audio\./, '').replace(/\.vtt$/, '');
      const exact = lang === code;
      if (!exact && !lang.startsWith(code + '-')) continue;
      const segs = parseVtt(fs.readFileSync(path.join(dir, f), 'utf8'));
      const score = segs.length + (exact ? 1e6 : 0);
      if (!best || score > best.score) best = { score, segs };
    }
    if (best) captions[code] = best.segs;
  }
  for (const f of fs.readdirSync(dir)) if (f !== 'audio.mp3') fs.rmSync(path.join(dir, f), { force: true });
  fs.writeFileSync(path.join(dir, 'captions.json'), JSON.stringify(captions));

  const entry = { id, title, duration, url, addedAt: Date.now(), langs: Object.keys(captions).filter((k) => captions[k].length) };
  writeLib([entry, ...readLib()]);
  return entry;
}

// ---------- windows ----------
function createWidget() {
  widgetWin = new BrowserWindow({
    width: 420, height: 340, minWidth: 220, minHeight: 160,
    frame: false, transparent: true, hasShadow: false, skipTaskbar: true,
    resizable: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  widgetWin.loadFile(path.join(__dirname, 'widget', 'index.html'));
  widgetWin.once('ready-to-show', () => { if (settings.enabled) { widgetWin.show(); pinToDesktopLevel(widgetWin); } });
  for (const evt of ['focus', 'show', 'restore']) widgetWin.on(evt, () => pinToDesktopLevel(widgetWin));
}

function createSettings() {
  settingsWin = new BrowserWindow({
    width: 480, height: 760, minWidth: 420, minHeight: 500, title: 'Lyric Desk',
    icon: path.join(__dirname, 'build', 'icon.png'),   // window / taskbar icon
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  settingsWin.loadFile(path.join(__dirname, 'settings', 'index.html'));
  settingsWin.on('closed', () => app.quit()); // dev behaviour: closing settings quits everything
}

// ---------- IPC ----------
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  saveSettings();
  broadcast();
  return settings;
});

ipcMain.handle('library:list', () => readLib());
ipcMain.handle('library:get', (_e, id) => {
  if (!ID_RE.test(id)) return null;
  const meta = readLib().find((s) => s.id === id);
  if (!meta) return null;
  try { return { ...meta, captions: JSON.parse(fs.readFileSync(path.join(libDir(), id, 'captions.json'), 'utf8')) }; }
  catch { return { ...meta, captions: {} }; }
});
ipcMain.handle('library:remove', (_e, id) => {
  if (ID_RE.test(id)) {
    fs.rmSync(path.join(libDir(), id), { recursive: true, force: true });
    writeLib(readLib().filter((s) => s.id !== id));
    if (settings.currentId === id) { settings = { ...settings, currentId: null, playing: false }; saveSettings(); broadcast(); }
  }
  return readLib();
});
let importing = false;
ipcMain.handle('library:import', async (_e, url) => {
  if (importing) throw new Error('Another import is still running.');
  importing = true;
  try { return await importSong(String(url).trim()); } finally { importing = false; }
});
ipcMain.handle('tools:status', async () => ({
  ytdlp: await checkTool('yt-dlp', '--version'),
  ffmpeg: await checkTool('ffmpeg', '-version'),
}));

ipcMain.on('widget:set-bounds', (_e, b) => {
  if (!widgetWin || widgetWin.isDestroyed()) return;
  widgetWin.setBounds({
    x: Math.round(b.x), y: Math.round(b.y),
    width: Math.max(220, Math.round(b.width)), height: Math.max(160, Math.round(b.height)),
  });
});
ipcMain.on('widget:quit', () => app.quit());

app.whenReady().then(() => {
  loadSettings();
  updating = prepareTools();
  protocol.handle('lyric', async (req) => {
    const id = new URL(req.url).pathname.replace(/^\//, '');
    if (!ID_RE.test(id)) return new Response('bad id', { status: 400 });
    const file = path.join(libDir(), id, 'audio.mp3');
    let size;
    try { size = (await fs.promises.stat(file)).size; } catch { return new Response('not found', { status: 404 }); }
    const base = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = Math.min(m[2] ? parseInt(m[2], 10) : size - 1, size - 1);
      return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), {
        status: 206, headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
      });
    }
    return new Response(Readable.toWeb(fs.createReadStream(file)), { headers: { ...base, 'Content-Length': String(size) } });
  });
  createWidget(); createSettings();
});
app.on('window-all-closed', () => app.quit());
