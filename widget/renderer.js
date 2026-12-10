const $ = (id) => document.getElementById(id);
const knob = $('knob'), track = $('track'), box = $('box'), lyricsEl = $('lyrics');
const root = document.documentElement;

// The three fixed lines are replaced by ONE scrolling stack of lines.
lyricsEl.replaceChildren();
const stage = document.createElement('div');
stage.id = 'stage';
lyricsEl.append(stage);

// bundled fonts (the picker in Settings chooses which one is used)
const fontCss = document.createElement('link');
fontCss.rel = 'stylesheet';
fontCss.href = '../fonts/fonts.css';
document.head.append(fontCss);

const audio = new Audio();
audio.preload = 'auto';
audio.loop = true;      // everything repeats: when a song ends it starts again by itself

let st = null;          // latest settings
let song = null;        // { id, title, duration, captions: {en:[],vi:[],zh:[]} }
let loadedId;           // which song id the audio element currently holds
let SEGMENTS = [];      // cleaned caption lines for the chosen language

const COLOR_VARS = { colorNormal: '--text-normal', colorHighlight: '--text-highlight', colorSeek: '--seek-colour' };

async function loadSong(id) {
  song = null; SEGMENTS = [];
  audio.pause();
  if (id) {
    const data = await window.widget.getSong(id);
    if (id !== loadedId) return;               // a newer selection arrived meanwhile
    if (data) { song = data; audio.src = `lyric://audio/${id}`; return; }
  }
  audio.removeAttribute('src'); audio.load();
}

function syncPlayback() {
  if (!song) return;
  if (st.playing && audio.paused) audio.play().catch(() => window.widget.setSettings({ playing: false }));
  else if (!st.playing && !audio.paused) audio.pause();
}

// removes the music-note symbols that YouTube puts inside captions
const clean = (t) => t.replace(/[♪♫♬♩🎵🎶]/gu, '').replace(/\s+/g, ' ').trim();

let builtKey = '';
let shownFont;
async function applySettings(s) {
  st = s;
  root.dataset.theme = s.theme;
  root.lang = s.lang;
  for (const [k, v] of Object.entries(COLOR_VARS)) {
    if (s[k]) root.style.setProperty(v, s[k]); else root.style.removeProperty(v);
  }
  audio.volume = Math.min(1, Math.max(0, s.volume ?? 1));   // 0 = silent, 1 = full
  if (s.font) root.style.setProperty('--lyric-font', `"${s.font}"`); else root.style.removeProperty('--lyric-font');
  if (s.font !== shownFont) {                  // font changed: line heights change, so re-centre once it has loaded
    shownFont = s.font;
    if (s.font && document.fonts) document.fonts.load(`40px "${s.font}"`).then(relayout, relayout);
    relayout();
  }
  if (s.currentId !== loadedId) { loadedId = s.currentId; await loadSong(loadedId); }
  SEGMENTS = (song?.captions?.[st.lang] || [])
    .map((x) => ({ ...x, text: clean(x.text) }))
    .filter((x) => x.text);                    // drop lines that were only music notes
  // only rebuild the lyric stack when the song or language really changed
  const key = [song ? song.id : '', st.lang, SEGMENTS.length].join('|');
  if (key !== builtKey) { builtKey = key; buildStage(); }
  syncPlayback();
}
window.widget.getSettings().then(applySettings);
window.widget.onSettings(applySettings);

// (no 'ended' handler needed: audio.loop = true means the song never "ends")

// ---- lyric stack (scrolling + fading) ----
// els[0] and els[last] are blank "padding" lines, so the very first line can wait as
// "next" before the song starts, and the last line can fade out to "ghost" at the end.
let els = [];            // one <p> per line
let fixedActive = null;  // placeholder screens always highlight this line
let curE = 0;            // which line is highlighted right now
let lastChange = 0;

function buildStage() {
  let texts;
  fixedActive = null;
  if (!song) { texts = ['', 'Lyric Desk', 'Import a song in settings', '']; fixedActive = 1; }
  else if (!SEGMENTS.length) { texts = ['', song.title, 'No captions in this language', '']; fixedActive = 1; }
  else texts = ['', ...SEGMENTS.map((x) => x.text), ''];

  els = texts.map((t) => {
    const p = document.createElement('p');
    p.className = 'line';
    p.textContent = t || '\u00A0';
    return p;
  });
  stage.replaceChildren(...els);
  curE = fixedActive ?? 0;
  showLine(curE, false);
}

// highlighted = cur, one above = prev (ghost), one below = next, everything else hidden
function setClasses(e, from) {
  const lo = Math.max(0, Math.min(e, from) - 2);
  const hi = Math.min(els.length - 1, Math.max(e, from) + 2);
  for (let j = lo; j <= hi; j++) {
    const d = j - e;
    els[j].className = d === 0 ? 'line cur' : d === -1 ? 'line prev' : d === 1 ? 'line next' : 'line';
  }
}

// how far the stack must slide so line e sits in the vertical middle of the lyric area
function offsetFor(e) {
  const el = els[e];
  return lyricsEl.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2);
}

function showLine(e, animate) {
  const from = curE;
  curE = e;
  stage.classList.add('snap');                 // snap = no transitions
  setClasses(e, from);
  const y = offsetFor(e);                      // measure where things will END UP
  if (animate) {
    setClasses(from, e);                       // go back to how it looked...
    void stage.offsetHeight;                   // ...let the browser register that...
    stage.classList.remove('snap');
    setClasses(e, from);                       // ...then change to the new look WITH transitions
    stage.style.transform = `translateY(${y}px)`;
  } else {
    stage.style.transform = `translateY(${y}px)`;
    void stage.offsetHeight;
    stage.classList.remove('snap');
  }
}

// which line should be highlighted at time t
function activeIndex(t) {
  if (fixedActive != null) return fixedActive;
  const n = SEGMENTS.length;
  let i = -1;
  for (let k = n - 1; k >= 0; k--) if (SEGMENTS[k].start <= t) { i = k; break; }
  if (i === n - 1 && i >= 0 && t > SEGMENTS[i].end + 5) return n + 1;   // song is past the last line
  return i + 1;                                                       // 0 = before the first line
}

function duration() {
  return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (song?.duration || 0);
}

let dragging = false, scrub = 0;

(function tick() {
  const t = dragging ? scrub : audio.currentTime;
  if (els.length) {
    const e = activeIndex(t);
    if (e !== curE) {
      const now = performance.now();
      // animate normal line-by-line steps; jump instantly for seeks or very fast changes
      const smooth = Math.abs(e - curE) <= 2 && now - lastChange > 450;
      lastChange = now;
      showLine(e, smooth);
    }
  }
  const d = duration();
  knob.style.left = (d ? Math.min(1, t / d) * 100 : 0) + '%';
  requestAnimationFrame(tick);
})();

// widget resized or a font finished loading -> re-centre the current line
function relayout() { if (els.length) showLine(curE, false); }
window.addEventListener('resize', relayout);
if (document.fonts) document.fonts.addEventListener('loadingdone', relayout);

// ---- Seek bar: click or drag; audio jumps when you release ----
function scrubFromEvent(e) {
  const r = track.getBoundingClientRect();
  scrub = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration();
}
const seek = $('seek');
seek.addEventListener('pointerdown', (e) => {
  e.stopPropagation();            // don't start moving the window
  if (!song) return;
  dragging = true;
  seek.setPointerCapture(e.pointerId);
  scrubFromEvent(e);
});
seek.addEventListener('pointermove', (e) => { if (dragging) scrubFromEvent(e); });
const endSeek = () => { if (dragging) { dragging = false; audio.currentTime = scrub; } };
seek.addEventListener('pointerup', endSeek);
seek.addEventListener('pointercancel', endSeek);

// Double-click the box = play / pause
box.addEventListener('dblclick', (e) => {
  if (e.target.closest('#seek') || !song) return;
  window.widget.setSettings({ playing: !st.playing });
});

// ---- Window move + resize (own handles, because transparent windows
//      can't be resized natively on Windows) ----
let op = null; // { dir, startX, startY, bounds }

box.addEventListener('pointerdown', (e) => {
  box.classList.add('active');
  op = {
    dir: e.target.dataset.dir || 'move',
    startX: e.screenX, startY: e.screenY,
    bounds: { x: window.screenX, y: window.screenY, width: window.outerWidth, height: window.outerHeight },
  };
  box.setPointerCapture(e.pointerId);
});

box.addEventListener('pointermove', (e) => {
  if (!op) return;
  const dx = e.screenX - op.startX, dy = e.screenY - op.startY;
  const b = { ...op.bounds };
  if (op.dir === 'move') { b.x += dx; b.y += dy; }
  else {
    if (op.dir.includes('e')) b.width += dx;
    if (op.dir.includes('s')) b.height += dy;
    if (op.dir.includes('w')) { b.x += dx; b.width -= dx; }
    if (op.dir.includes('n')) { b.y += dy; b.height -= dy; }
  }
  window.widget.setBounds(b);
});

const end = () => { op = null; box.classList.remove('active'); };
box.addEventListener('pointerup', end);
box.addEventListener('pointercancel', end);

// Escape quits during development
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.widget.quit(); });
