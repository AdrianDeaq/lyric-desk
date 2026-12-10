// Downloads yt-dlp + deno and copies ffmpeg into ./bin for THIS machine's OS/CPU.
// Runs automatically after `npm install`; electron-builder then packs ./bin into the installer.
const fs = require('fs'), path = require('path'), https = require('https');
const bin = path.join(__dirname, '..', 'bin');
fs.mkdirSync(bin, { recursive: true });

const win = process.platform === 'win32', mac = process.platform === 'darwin', arm = process.arch === 'arm64';
const exe = (n) => (win ? n + '.exe' : n);
const force = process.argv.includes('--force');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'lyric-desk' } }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode)) { r.resume(); return download(r.headers.location, dest).then(resolve, reject); }
      if (r.statusCode !== 200) { r.resume(); return reject(new Error(`${url} -> HTTP ${r.statusCode}`)); }
      const f = fs.createWriteStream(dest);
      r.pipe(f); f.on('finish', () => f.close(resolve)); f.on('error', reject);
    }).on('error', reject);
  });
}
const have = (n) => fs.existsSync(path.join(bin, exe(n))) && !force;

async function ytdlp() {
  if (have('yt-dlp')) return;
  const file = win ? 'yt-dlp.exe' : mac ? 'yt-dlp_macos' : 'yt-dlp_linux';
  const dest = path.join(bin, exe('yt-dlp'));
  await download(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${file}`, dest);
  fs.chmodSync(dest, 0o755);
}
async function deno() {
  if (have('deno')) return;
  const AdmZip = require('adm-zip');
  const triple = win ? 'x86_64-pc-windows-msvc' : mac ? (arm ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin') : 'x86_64-unknown-linux-gnu';
  const zipPath = path.join(bin, 'deno.zip');
  await download(`https://github.com/denoland/deno/releases/latest/download/deno-${triple}.zip`, zipPath);
  new AdmZip(zipPath).extractAllTo(bin, true);
  fs.rmSync(zipPath, { force: true });
  fs.chmodSync(path.join(bin, exe('deno')), 0o755);
}
async function ffmpeg() {
  if (have('ffmpeg')) return;
  const src = require('ffmpeg-static');   // npm package that ships a ffmpeg binary for this OS
  if (!src || !fs.existsSync(src)) throw new Error('ffmpeg-static has no binary for this platform');
  const dest = path.join(bin, exe('ffmpeg'));
  fs.copyFileSync(src, dest); fs.chmodSync(dest, 0o755);
}

(async () => {
  for (const [name, fn] of [['yt-dlp', ytdlp], ['deno', deno], ['ffmpeg', ffmpeg]]) {
    try { await fn(); console.log(`[tools] ${name}: ok`); }
    catch (e) { console.warn(`[tools] ${name}: FAILED - ${e.message}  (retry with: npm run fetch-tools)`); }
  }
})();
