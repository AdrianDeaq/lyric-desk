const $ = (s) => document.querySelector(s);
const langBtns = [...document.querySelectorAll('#langs button')];
const colorInputs = [...document.querySelectorAll('input[type="color"]')];
const DEFAULT_COLORS = {
  light: { colorNormal: '#1a1a1a', colorHighlight: '#000000', colorSeek: '#1a1a1a' },
  dark:  { colorNormal: '#cfcfcf', colorHighlight: '#ffffff', colorSeek: '#cfcfcf' },
};

let state = null;
let library = [];

const fmt = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––');
const LANG_LABEL = { en: 'EN', vi: 'VI', zh: '中文' };

function renderLibrary() {
  const ul = $('#library');
  ul.replaceChildren();
  $('#empty').hidden = library.length > 0;
  for (const song of library) {
    const isCur = state && state.currentId === song.id;
    const li = document.createElement('li');
    if (isCur) li.className = 'current';

    const info = document.createElement('div'); info.className = 'info';
    const title = document.createElement('div'); title.className = 'title'; title.textContent = song.title;
    const meta = document.createElement('div'); meta.className = 'meta';
    meta.textContent = `${fmt(song.duration)} · captions: ${song.langs.length ? song.langs.map((l) => LANG_LABEL[l]).join(' ') : 'none'}`;
    info.append(title, meta);

    const play = document.createElement('button');
    play.textContent = isCur && state.playing ? '❚❚' : '▶';
    play.setAttribute('aria-label', isCur && state.playing ? 'Pause' : 'Play');
    play.addEventListener('click', () => {
      if (isCur) window.widget.setSettings({ playing: !state.playing });
      else window.widget.setSettings({ currentId: song.id, playing: true });
    });

    const del = document.createElement('button');
    del.textContent = '✕'; del.setAttribute('aria-label', 'Delete');
    del.addEventListener('click', async () => { library = await window.widget.removeSong(song.id); renderLibrary(); });

    li.append(info, play, del);
    ul.append(li);
  }
}

// ---- font picker (font files live in ../fonts and are declared in ../fonts/fonts.css) ----
const fontCss = document.createElement('link');
fontCss.rel = 'stylesheet';
fontCss.href = '../fonts/fonts.css';
document.head.append(fontCss);

const FALLBACK = '"Segoe UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif';
const FONTS = [
  { family: '',                    label: 'Default',            note: 'English · Tiếng Việt · 中文' },
  { family: 'ld-geosans-light',    label: 'Geosans Light',      note: 'English · some Vietnamese letters' },
  { family: 'ld-happy-school',     label: 'Happy School',       note: 'English only' },
  { family: 'ld-hillos',           label: 'Hillos (Hollow Knight)', note: 'English · some Vietnamese · no numbers' },
  { family: 'ld-minecraft',        label: 'Minecraft',          note: 'English · few Vietnamese letters' },
  { family: 'ld-monday-feelings',  label: 'Monday Feelings',    note: 'English letters only' },
  { family: 'ld-bone',             label: 'Bone',               note: 'English letters only' },
  { family: 'ld-cheeky-rabbit',    label: 'Cheeky Rabbit',      note: 'English only' },
  { family: 'ld-chocolate-cookies', label: 'Chocolate Cookies', note: 'English · some Vietnamese letters' },
];

const fontBox = document.createElement('div');
fontBox.id = 'fonts';
fontBox.setAttribute('role', 'radiogroup');
fontBox.setAttribute('aria-label', 'Lyric font');
const fontBtns = FONTS.map((f) => {
  const b = document.createElement('button');
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-checked', 'false');
  b.dataset.font = f.family;
  const sample = document.createElement('span');
  sample.className = 'sample';
  sample.textContent = 'Oh, I leave quite an impression';
  sample.style.fontFamily = f.family ? `"${f.family}",${FALLBACK}` : FALLBACK;
  const meta = document.createElement('span');
  meta.className = 'fname';
  meta.textContent = `${f.label} · ${f.note}`;
  b.append(sample, meta);
  b.addEventListener('click', () => window.widget.setSettings({ font: f.family || null }));
  fontBox.append(b);
  return b;
});
const fontHint = document.createElement('p');
fontHint.className = 'hint';
fontHint.textContent = 'Letters a font does not have (most Vietnamese tone marks, all Chinese) are drawn in the default font.';
const fontTitle = document.createElement('h1');
fontTitle.textContent = 'Font';
const fontSection = document.createElement('section');
fontSection.className = 'block';
fontSection.append(fontTitle, fontBox, fontHint);
$('#reset-colors').closest('.block').before(fontSection);   // sits just above "Colours"

// ---- volume ----
const volTitle = document.createElement('h1');
volTitle.textContent = 'Volume';
const volRow = document.createElement('div');
volRow.className = 'volume';
const volIcon = document.createElement('span');
volIcon.className = 'vol-icon';
volIcon.textContent = ' ';
const volSlider = document.createElement('input');
volSlider.type = 'range'; volSlider.min = '0'; volSlider.max = '100'; volSlider.step = '1'; volSlider.value = '100';
volSlider.setAttribute('aria-label', 'Volume');
const volNum = document.createElement('span');
volNum.className = 'vol-num';
volNum.textContent = '100%';
volRow.append(volIcon, volSlider, volNum);
const volHint = document.createElement('p');
volHint.className = 'hint';
volHint.textContent = 'Everything you play repeats: when a song ends it starts again until you pause it.';
const volSection = document.createElement('section');
volSection.className = 'block';
volSection.append(volTitle, volRow, volHint);
$('#import').closest('.block').before(volSection);          // sits just above "Import"

let volDragging = false;     // don't let incoming settings move the slider under your finger
const showVol = (v) => {
  volNum.textContent = v + '%';
  volIcon.textContent = v === 0 ? ' ' : v < 50 ? ' ' : ' ';
};
volSlider.addEventListener('pointerdown', () => { volDragging = true; });
window.addEventListener('pointerup', () => { volDragging = false; });
volSlider.addEventListener('input', () => {
  const v = +volSlider.value;
  showVol(v);
  window.widget.setSettings({ volume: v / 100 });
});

function render(s) {
  state = s;
  if (!volDragging) {
    const v = Math.round((s.volume ?? 1) * 100);
    volSlider.value = String(v);
    showVol(v);
  }
  document.documentElement.dataset.theme = s.theme;
  langBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === s.lang)));
  fontBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.font === (s.font || ''))));
  $('#enabled').setAttribute('aria-checked', String(s.enabled));
  $('#theme').setAttribute('aria-checked', String(s.theme === 'dark'));
  for (const inp of colorInputs) inp.value = s[inp.dataset.key] || DEFAULT_COLORS[s.theme][inp.dataset.key];
  renderLibrary();
}

langBtns.forEach((b) => b.addEventListener('click', () => window.widget.setSettings({ lang: b.dataset.lang })));
$('#enabled').addEventListener('click', () => window.widget.setSettings({ enabled: !state.enabled }));
$('#theme').addEventListener('click', () => window.widget.setSettings({ theme: state.theme === 'dark' ? 'light' : 'dark' }));
colorInputs.forEach((inp) => inp.addEventListener('input', () => window.widget.setSettings({ [inp.dataset.key]: inp.value })));
$('#reset-colors').addEventListener('click', () =>
  window.widget.setSettings({ colorNormal: null, colorHighlight: null, colorSeek: null }));

// ---- import ----
const importBtn = $('#import'), urlInput = $('#url'), prog = $('#prog'), status = $('#status');
window.widget.onImportProgress((p) => {
  status.textContent = p.stage;
  prog.hidden = false;
  if (p.percent == null) prog.removeAttribute('value'); else prog.value = p.percent;
});
async function doImport() {
  const url = urlInput.value.trim();
  if (!url) return;
  importBtn.disabled = true; urlInput.disabled = true;
  status.textContent = 'Starting…'; prog.hidden = false; prog.removeAttribute('value');
  try {
    const song = await window.widget.importUrl(url);
    library = await window.widget.listLibrary();
    urlInput.value = '';
    status.textContent = `Imported: ${song.title}`;
    window.widget.setSettings({ currentId: song.id, playing: false });
  } catch (err) {
    status.textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  } finally {
    importBtn.disabled = false; urlInput.disabled = false; prog.hidden = true;
    renderLibrary();
  }
}
importBtn.addEventListener('click', doImport);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doImport(); });

// ---- startup ----
window.widget.getSettings().then(render);
window.widget.onSettings(render);
window.widget.listLibrary().then((l) => { library = l; renderLibrary(); });
window.widget.toolsStatus().then((t) => {
  const missing = [!t.ytdlp && 'yt-dlp', !t.ffmpeg && 'ffmpeg'].filter(Boolean);
  if (!missing.length) return;
  const el = $('#tools');
  el.hidden = false;
  el.textContent = `Import tools missing (${missing.join(', ')}). In development run "npm run fetch-tools"; for an installed app, please reinstall.`;
});
