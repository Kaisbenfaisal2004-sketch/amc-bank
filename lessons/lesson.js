// One lesson, opened as a full page of its own (so its contents menu, top bar and links behave like a normal page,
// also on iPhone). The page comes from Firestore's on-device copy, so it opens without internet once it was kept.
// Progress (finished sections, reading place) is saved on the device and synced to the account, like the home page.
import { createStore } from './store.js';
import { getPage as storedPage, putPage } from './pages.js';
import { THEMES, getTheme, setTheme, applyTheme } from './theme.js';

applyTheme();

const LS_STATE = 'kais_lessons_v1', LS_LIST = 'kais_lessons_list', LS_VER = 'kais_lessons_cached';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const id = new URLSearchParams(location.search).get('id');
const say = t => { const el = document.getElementById('kLoad'); if (el) el.innerHTML = '<span>' + t + '</span>'; };
const home = () => { location.href = './'; };

let S = Object.assign({ v: 1, items: {}, ui: {} }, lsGet(LS_STATE, {}));
S.items = S.items || {};
const item = () => S.items[id] || (S.items[id] = { done: {}, total: 0, last: 0, pos: 0, at: 0 });
let v2 = false, store = null, user = null, writing = false, again = false, pushT = 0, touched = false, boxes = [];

function reloadLocal() { const r = lsGet(LS_STATE, null); if (r && r.items) for (const [k, v] of Object.entries(r.items)) if (k !== id && (!S.items[k] || (v.at || 0) > (S.items[k].at || 0))) S.items[k] = v; }
function saveLocal() { reloadLocal(); lsSet(LS_STATE, S); }
// other lessons: the newer copy wins; this lesson: the account's copy only until you change something here
function merge(r) {
  if (!r || !r.items) return;
  for (const [k, it] of Object.entries(r.items)) {
    if (!it || typeof it !== 'object') continue;
    const mine = S.items[k];
    if (k === id) {
      if (!touched && (!mine || (it.at || 0) > (mine.at || 0))) { S.items[k] = Object.assign({ done: {} }, it); applyTicks(); }
    } else if (!mine || (it.at || 0) > (mine.at || 0)) S.items[k] = it;
  }
  saveLocal();
}
async function push() {
  if (!store || !user) return;
  if (writing) { again = true; return; }
  writing = true;
  try { saveLocal(); await store.writeState(JSON.parse(JSON.stringify({ v: 1, items: S.items }))); } catch (e) {}
  finally { writing = false; if (again) { again = false; push(); } }
}
const schedulePush = ms => { clearTimeout(pushT); pushT = setTimeout(push, ms); };

let applyTicks = function () {
  const it = item();
  boxes.forEach(cb => {
    cb.checked = !!(it.done || {})[cb.dataset.sec];
    const a = document.querySelector('#toc a[data-id="' + cb.dataset.sec + '"]'); if (a) a.classList.toggle('ok', cb.checked);
  });
};

async function getPage(meta) {
  const ver = lsGet(LS_VER, {});
  const html = await store.getPage(meta);
  ver[id] = meta.version; lsSet(LS_VER, ver);
  putPage(id, meta.version, html);
  return html;
}

// put the lesson's own page in place of this one, and run its scripts
function mount(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const a of doc.documentElement.attributes) if (a.name !== 'data-theme') document.documentElement.setAttribute(a.name, a.value);
  document.title = doc.title || document.title;
  document.querySelectorAll('link[rel="stylesheet"]').forEach(l => l.remove());
  doc.head.querySelectorAll('style').forEach(s => document.head.appendChild(document.importNode(s, true)));
  const extra = document.createElement('style');
  const f = n => 'url(../library/fonts/ibm-plex-sans-arabic-' + n + '.woff2) format("woff2")';
  const ar = 'unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC';
  // the app's look laid over every lesson: same palette and type as the home page, section ticks as big toggles
  const light = '--bg:#edf2f5;--card:#fff;--fg:#15283a;--muted:#5b6b7a;--line:#d3dde4;--accent:#1f6f7a;--accent-soft:#d6ecef;--blue:#2b5f8a;--blue-soft:#e3edf5;--gray-soft:#e2e9ee;--k-trace:#e0435a;--k-scrub:#1f7a86;--k-scrub-soft:#d6ecef';
  const dark = '--bg:#0e1923;--card:#16232f;--fg:#e6eef3;--muted:#93a4b3;--line:#243442;--accent:#4fb8c4;--accent-soft:#173640;--blue:#8cc0ea;--blue-soft:#162a3b;--gray-soft:#1d2c39;--k-trace:#ff5c73;--k-scrub:#4fb8c4;--k-scrub-soft:#173640';
  extra.textContent =
    '@font-face{font-family:"Plex Arabic";src:' + f('arabic-400-normal') + ';font-weight:400;' + ar + '}' +
    '@font-face{font-family:"Plex Arabic";src:' + f('arabic-600-normal') + ';font-weight:500 600;' + ar + '}' +
    '@font-face{font-family:"Plex Arabic";src:' + f('arabic-700-normal') + ';font-weight:700;' + ar + '}' +
    '@view-transition{navigation:auto}' +
    ':root{' + light + '}' +
    '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){' + dark + '}}' +
    ':root[data-theme="dark"]{' + dark + '}' +
    'body{font-family:"Plex Arabic","Geeza Pro","Noto Naskh Arabic",serif}' +
    'main h1,main h2{font-family:"Plex Arabic",sans-serif;font-weight:700;letter-spacing:0}' +
    'main h1{border-radius:20px;padding:.5em .8em}main>h1:first-child{margin-top:.5em}' +
    '#progress{height:3px;background:var(--k-trace);box-shadow:0 0 8px var(--k-trace)}' +
    '#kBack{font:inherit;font-size:.75em;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:10px;padding:4px 12px;cursor:pointer;white-space:nowrap}' +
    'header.top{padding-top:calc(8px + env(safe-area-inset-top,0px))}' +
    '#toc{padding-top:calc(16px + env(safe-area-inset-top,0px));padding-bottom:calc(16px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
    '#toc a{padding:.45em .5em}' +
    /* a finished-section toggle: a big pill; ticking it runs one heartbeat across it */
    'label.done{position:relative;overflow:hidden;display:flex;align-items:center;gap:14px;margin:1.8em 0;padding:14px 18px;border:2px dashed var(--line);border-radius:18px;color:var(--fg);font-weight:600;font-size:.9em;cursor:pointer;transition:background .3s,border-color .3s}' +
    'label.done input{appearance:none;-webkit-appearance:none;flex:none;width:32px;height:32px;margin:0;border-radius:50%;border:2px solid var(--muted);display:grid;place-items:center;transition:background .25s,border-color .25s;cursor:pointer}' +
    'label.done input::after{content:"";width:13px;height:7px;margin-top:-4px;border:3px solid #fff;border-top:0;border-right:0;transform:rotate(-45deg) scale(0);transition:transform .3s cubic-bezier(.3,1.7,.5,1)}' +
    'label.done input:checked{background:var(--k-scrub);border-color:var(--k-scrub)}' +
    'label.done input:checked::after{transform:rotate(-45deg) scale(1)}' +
    'label.done.on{border-style:solid;border-color:var(--k-scrub);background:var(--k-scrub-soft)}' +
    'label.done .kt{position:relative;z-index:1}' +
    'label.done svg.kecg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
    'label.done svg.kecg polyline{stroke:var(--k-trace);stroke-width:2.2;fill:none;stroke-linejoin:round;stroke-dasharray:1 1;stroke-dashoffset:1;opacity:0}' +
    'label.done.fire svg.kecg polyline{animation:kbeat 1.1s cubic-bezier(.3,.6,.2,1) forwards}' +
    '@keyframes kbeat{0%{stroke-dashoffset:1;opacity:1}75%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}' +
    '#kToast{position:fixed;left:50%;bottom:calc(22px + env(safe-area-inset-bottom,0px));transform:translate(-50%,30px);opacity:0;visibility:hidden;pointer-events:none;background:var(--fg);color:var(--bg);padding:11px 18px;border-radius:14px;font-size:.82em;font-weight:600;z-index:60;transition:transform .35s cubic-bezier(.2,.9,.3,1.2),opacity .25s,visibility 0s linear .35s;white-space:nowrap}' +
    '#kToast.show{transform:translate(-50%,0);opacity:1;visibility:visible;transition:transform .35s cubic-bezier(.2,.9,.3,1.2),opacity .25s,visibility 0s}' +
    'header.top button,#kBack{white-space:nowrap}' +
    '@media (max-width:560px){header.top .title{display:none}header.top{gap:6px;padding-left:10px;padding-right:10px}header.top button,#kBack{padding:4px 9px}}' +
    '@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}';
  if (doc.querySelector('meta[name="kais-design"][content="v2"]')) {
    extra.textContent = extra.textContent.split(':root{')[0] +
      '@font-face{font-family:"Plex Arabic";src:' + f('latin-400-normal') + ';font-weight:400;unicode-range:U+0000-024F,U+2000-206F}' +
      '@font-face{font-family:"Plex Arabic";src:' + f('latin-600-normal') + ';font-weight:500 600;unicode-range:U+0000-024F,U+2000-206F}' +
      '@font-face{font-family:"Plex Arabic";src:' + f('latin-700-normal') + ';font-weight:700;unicode-range:U+0000-024F,U+2000-206F}';
    v2 = true;
    window.KAIS = {
      getDone: () => Object.assign({}, item().done || {}),
      setTotal: n => { const i = item(); if (i.total !== n) { i.total = n; saveLocal(); } },
      setDone: (sec, on) => { touched = true; const i = item(); i.done = i.done || {}; if (on) i.done[sec] = true; else delete i.done[sec]; i.at = Date.now(); saveLocal(); schedulePush(800); },
      home: () => { saveLocal(); push(); home(); }
    };
  }
  document.head.appendChild(extra);
  const scripts = [];
  document.body.replaceChildren(...Array.from(doc.body.childNodes).map(n => {
    const m = document.importNode(n, true);
    if (m.nodeType === 1) (m.tagName === 'SCRIPT' ? [m] : m.querySelectorAll('script')).forEach(s => scripts.push(s));
    return m;
  }));
  for (const a of doc.body.attributes) document.body.setAttribute(a.name, a.value);
  if (v2) try { wireScreens(); } catch (e) {}   // before the lesson's scripts, so a saved reading place lands in the right layout
  for (const old of scripts) { const s = document.createElement('script'); for (const a of old.attributes) s.setAttribute(a.name, a.value); s.textContent = old.textContent; old.replaceWith(s); }
}

// videos and sounds play more reliably (especially on iPhone) from a file kept in memory than from a long data: text
function mediaToBlobs() {
  document.querySelectorAll('video[src^="data:"], audio[src^="data:"]').forEach(el => {
    try {
      const src = el.getAttribute('src'), comma = src.indexOf(','), mime = src.slice(5, src.indexOf(';'));
      const bin = atob(src.slice(comma + 1)), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      el.src = URL.createObjectURL(new Blob([u8], { type: mime }));
    } catch (e) {}
  });
}

// reading size and weight for v2 lessons: one setting for every lesson on this device
// The Mac (a wide window) has its own size setting, because there the whole lesson is already drawn larger.
const READ_KEY = 'kais-read', READ_WIDE = 'kais-read-wide', ZOOMS = [1, 1.08, 1.16, 1.25, 1.35, 1.45, 1.6];
const readKey = () => (matchMedia(WIDE_Q).matches ? READ_WIDE : READ_KEY);
function readPrefs() {
  const key = readKey();
  let r = { z: 2, bold: true };
  try {
    const base = JSON.parse(localStorage.getItem(READ_KEY)) || {};
    if (key !== READ_KEY && typeof base.bold === 'boolean') r.bold = base.bold;
    Object.assign(r, JSON.parse(localStorage.getItem(key)) || {});
  } catch (e) {}
  r.z = Math.max(0, Math.min(ZOOMS.length - 1, r.z | 0));
  return r;
}

// Screen modes, switched by the screen itself (no setting):
// - phone held upright: the lesson exactly as designed;
// - computer with a mouse or trackpad (the Mac): the whole lesson drawn larger, the reading column using most of the window,
//   and the text heavier. The size follows the window width, so it still works with the browser's own zoom turned up;
// - phone turned sideways: the reading column uses the full width, text the same size as upright.
const WIDE_Q = '(min-width:700px) and (hover:hover) and (pointer:fine)';
const LAND_Q = '(orientation:landscape) and (max-height:540px)';
function deskSize() {
  const w = innerWidth, kz = Math.min(1.75, Math.max(1, w / 860)), st = document.documentElement.style;
  st.setProperty('--kz', kz.toFixed(3));
  st.setProperty('--kcol', Math.round(Math.min(w * 0.9, w - 80)) + 'px');
}
function wireScreens() {
  const sheet = !!document.querySelector('.sheet-in');   // the larger lesson design (its own contents sheet inside the page)
  const css = document.createElement('style'); css.id = 'kScreens';
  const side = 'padding-left:max(16px,env(safe-area-inset-left,0px))!important;padding-right:max(16px,env(safe-area-inset-right,0px))!important';
  css.textContent =
    '@media ' + WIDE_Q + '{' +
      '.app{zoom:var(--kz,1.3);max-width:calc(var(--kcol,900px) / var(--kz,1.3))!important}' +
      (sheet ? '.sheet-in{max-height:calc(82vh / var(--kz,1.3))}'
             : '#toc{zoom:var(--kz,1.3);width:min(calc(88vw / var(--kz,1.3)),380px)}#wToast,#kToast{zoom:var(--kz,1.3)}') +
      '#pages img{max-height:calc(78vh / var(--kz,1.3));object-fit:contain}' +
      'html,body{-webkit-font-smoothing:auto!important;-moz-osx-font-smoothing:auto!important}' +
    '}' +
    '@media ' + LAND_Q + '{' +
      '.app{max-width:none!important;' + side + '}' +
      (sheet ? '' : '.bar{margin-left:calc(-1 * max(16px,env(safe-area-inset-left,0px)));margin-right:calc(-1 * max(16px,env(safe-area-inset-right,0px)));' + side + '}') +
      '#pages img{max-height:78vh;object-fit:contain}' +
    '}';
  document.head.appendChild(css);
  deskSize(); addEventListener('resize', deskSize);
}
function wireReading() {
  let r = readPrefs();
  const css = document.createElement('style'); css.id = 'kRead'; document.head.appendChild(css);
  const apply = () => {
    css.textContent =
      ':root{--fs:18px!important}' +
      '#pages{zoom:' + ZOOMS[r.z] + '}' +
      (r.bold ? (w => '#pages{font-weight:' + w + '}#pages .qa p,#pages figcaption,#pages .wid{font-weight:' + w + '}')(matchMedia(WIDE_Q).matches ? 600 : 500) : '') +
      '.tools{flex-wrap:wrap}.tools .kz{min-width:3.2em;text-align:center;font-weight:700}' +
      '.tools #kBold[aria-pressed="true"],.tools [data-ktheme][aria-pressed="true"]{background:var(--ink,#15283a);color:var(--bg,#fff);border-color:var(--ink,#15283a)}' +
      '#kAa{font-weight:700;font-size:15px;letter-spacing:0}';
    const z = document.getElementById('kZ'); if (z) z.textContent = Math.round(ZOOMS[r.z] * 100) + '%';
    const b = document.getElementById('kBold'); if (b) b.setAttribute('aria-pressed', r.bold ? 'true' : 'false');
  };
  const save = () => { try { localStorage.setItem(readKey(), JSON.stringify(r)); } catch (e) {} };
  // moving between the Mac's size and the phone's size (window made narrower or wider): take that screen's setting
  try { matchMedia(WIDE_Q).addEventListener('change', () => keep(() => { r = readPrefs(); apply(); })); } catch (e) {}
  // keep the reading place while the text grows or shrinks
  const keep = fn => {
    const ps = Array.from(document.querySelectorAll('#pages p, #pages h3, #pages figure, #pages .wid'));
    const a = ps.find(el => el.getBoundingClientRect().top > 90);
    const before = a ? a.getBoundingClientRect().top : 0;
    fn();
    if (a) scrollBy(0, a.getBoundingClientRect().top - before);
  };
  const tools = document.querySelector('.tools');
  if (tools) {
    tools.innerHTML = '<span>حجم الخط</span><button id="fsm" aria-label="تصغير الخط">أ-</button><span class="kz" id="kZ"></span><button id="fsp" aria-label="تكبير الخط">أ+</button><button id="kBold" aria-pressed="true" aria-label="خط أسمك">أسمك</button>';
  }
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('#fsm,#fsp,#kBold');
    if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    keep(() => {
      if (t.id === 'fsp') r.z = Math.min(ZOOMS.length - 1, r.z + 1);
      else if (t.id === 'fsm') r.z = Math.max(0, r.z - 1);
      else r.bold = !r.bold;
      apply();
    });
    save();
  }, true);
  // light / dark / like the phone, on its own row under the size controls
  if (tools && !document.getElementById('kTheme')) {
    const row = document.createElement('div');
    row.className = tools.className; row.id = 'kTheme';
    row.innerHTML = '<span>الشكل</span>' + THEMES.map(([v, t]) => '<button type="button" data-ktheme="' + v + '">' + t + '</button>').join('');
    tools.after(row);
  }
  const marks = () => document.querySelectorAll('[data-ktheme]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ktheme === getTheme() ? 'true' : 'false'));
  marks();
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-ktheme]');
    if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    setTheme(t.dataset.ktheme); marks();
  }, true);
  // a direct button in the top bar that opens the menu at the size controls
  const toc = document.getElementById('tocB');
  if (toc && !document.getElementById('kAa')) {
    const aa = document.createElement('button');
    aa.className = 'icon'; aa.id = 'kAa'; aa.textContent = 'أأ'; aa.setAttribute('aria-label', 'حجم الخط وسُمكه والشكل');
    aa.addEventListener('click', () => { toc.click(); setTimeout(() => { const tl = document.querySelector('.tools'); if (tl) tl.scrollIntoView({ block: 'nearest' }); }, 250); });
    toc.parentNode.insertBefore(aa, toc);
  }
  apply();
}

// the top bar (title + progress): hidden while reading down, back as soon as you scroll up a little
function wireBar() {
  const bar = document.querySelector('#reader .bar');
  if (!bar) return;
  const css = document.createElement('style');
  css.textContent = '.app{overflow-x:clip!important}' +
    '#reader .bar{transition:transform .28s cubic-bezier(.2,.8,.2,1),box-shadow .28s}' +
    '#reader .bar.kHide{transform:translateY(calc(-100% - 12px))}' +
    '#reader .bar.kFloat{box-shadow:0 8px 18px -12px rgba(0,0,0,.45)}';
  document.head.appendChild(css);
  let last = scrollY, acc = 0, tick = false;
  const run = () => {
    tick = false;
    const y = scrollY, d = y - last; last = y;
    if (document.querySelector('#reader')?.hidden) return;
    if (y < 80) { bar.classList.remove('kHide', 'kFloat'); acc = 0; return; }
    bar.classList.add('kFloat');
    if ((acc > 0) !== (d > 0)) acc = 0;
    acc += d;
    if (acc > 24) bar.classList.add('kHide');
    else if (acc < -12) bar.classList.remove('kHide');
  };
  addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(run); } }, { passive: true });
  // opening a chapter or jumping to a topic shows the bar again
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.gt,.go,.jump button,#next,#toc button,#toc a')) setTimeout(() => bar.classList.remove('kHide'), 50); });
}

// «أنهيت هذه المجموعة» ticks a small hidden switch (for the phone's tap feel); the browser then scrolled
// to that switch, up and, in Safari, sideways. Keep the switch at the screen's corner, outside the lesson's
// boxes, and put the reading place back (both ways) if the page still moves.
function keepPlace() {
  const css = document.createElement('style');
  css.textContent = '#hap,#hapLbl{position:fixed!important;top:0!important;left:0!important;right:auto!important;bottom:auto!important;margin:0!important;transform:none!important}html,body{overflow-x:clip}';
  document.head.appendChild(css);
  ['hap', 'hapLbl'].forEach(i => { const el = document.getElementById(i); if (el && el.parentNode !== document.body) document.body.appendChild(el); });
  document.addEventListener('click', e => {
    if (!(e.target.closest && e.target.closest('#finish'))) return;
    const boxes = Array.from(document.querySelectorAll('.app, #reader, #pages')).map(el => [el, el.scrollLeft, el.scrollTop]);
    const x = scrollX, y = scrollY;
    const back = () => {
      if (Math.abs(scrollX - x) > 2 || Math.abs(scrollY - y) > 2) scrollTo(x, y);
      boxes.forEach(([el, l, t]) => { if (el.scrollLeft !== l) el.scrollLeft = l; if (el.scrollTop !== t) el.scrollTop = t; });
    };
    back(); requestAnimationFrame(back); setTimeout(back, 80); setTimeout(back, 250); setTimeout(back, 600);
  }, true);
}
function wireV2() {
  try { keepPlace(); } catch (e) {}
  try { wireReading(); } catch (e) {}
  try { wireBar(); } catch (e) {}
  const it = item(); it.last = Date.now(); it.at = Date.now(); saveLocal(); schedulePush(1500);
  const flush = () => { saveLocal(); push(); };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('online', push);
}
function wire() {
  if (v2) return wireV2();
  const it = item();
  const bar = document.querySelector('header.top');
  if (bar) {
    const b = document.createElement('button'); b.id = 'kBack'; b.textContent = '→ الشروح'; b.setAttribute('aria-label', 'رجوع إلى قائمة الشروح');
    b.addEventListener('click', () => { saveLocal(); push(); home(); });
    bar.insertBefore(b, bar.firstChild);
  }
  // the contents menu: jump to the section without leaving the page or adding to the back history
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#toc a[href^="#"]'); if (!a) return;
    const t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
    e.preventDefault();
    const top = t.getBoundingClientRect().top + scrollY - ((bar && bar.offsetHeight) || 0) - 8;
    scrollTo({ top, behavior: 'smooth' });
  });
  boxes = Array.from(document.querySelectorAll('.done input[data-sec]'));
  it.total = boxes.length;
  const ECG = 'M0,50 L28,50 L31,44 L34,50 L40,50 L42,56 L45,12 L48,74 L51,50 L58,50 L62,42 L66,50 L100,50';
  const pts = ECG.replace(/M|L/g, ' ').trim().split(/\s+/).join(' ');
  const toast = document.createElement('div'); toast.id = 'kToast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  let toastT = 0;
  const showToast = t => { toast.textContent = t; toast.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('show'), 2200); };
  boxes.forEach(cb => {
    const lab = cb.closest('label.done'); if (!lab) return;
    // the label's words: what the toggle does now, and what it says once done
    Array.from(lab.childNodes).forEach(n => { if (n.nodeType === 3) n.remove(); });
    const kt = document.createElement('span'); kt.className = 'kt'; lab.appendChild(kt);
    lab.insertAdjacentHTML('afterbegin', '<svg class="kecg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" pathLength="1" vector-effect="non-scaling-stroke"/></svg>');
  });
  const paint = () => boxes.forEach(cb => {
    const lab = cb.closest('label.done'); if (!lab) return;
    lab.classList.toggle('on', cb.checked);
    lab.querySelector('.kt').textContent = cb.checked ? 'أنهيت هذا القسم' : 'اضغط هنا حين تنهي هذا القسم';
  });
  const applyTicks0 = applyTicks; applyTicks = () => { applyTicks0(); paint(); };
  applyTicks();
  boxes.forEach(cb => cb.addEventListener('change', () => {
    touched = true;
    const i = item(); i.done = i.done || {};
    if (cb.checked) i.done[cb.dataset.sec] = true; else delete i.done[cb.dataset.sec];
    i.at = Date.now(); applyTicks(); saveLocal(); schedulePush(800);
    if (cb.checked) {
      const lab = cb.closest('label.done');
      if (lab) { lab.classList.remove('fire'); void lab.offsetWidth; lab.classList.add('fire'); setTimeout(() => lab.classList.remove('fire'), 1200); }
      if (navigator.vibrate) navigator.vibrate(12);
      const n = Object.keys(i.done).length;
      showToast(n >= boxes.length ? 'أنهيت الشرح كله' : 'أنهيت ' + n + ' من ' + boxes.length + ' أقسام');
    }
  }));
  it.last = Date.now(); it.at = Date.now(); saveLocal(); schedulePush(1500);
  // reading place, put back a few times while the page settles (font, pictures) unless you start moving first
  const H = () => document.documentElement.scrollHeight - innerHeight;
  let moved = false; ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(ev => addEventListener(ev, () => { moved = true; }, { passive: true, once: true }));
  const target = it.pos;
  if (target > 0) [60, 350, 900, 1800].forEach(ms => setTimeout(() => { if (!moved) scrollTo(0, target * H()); }, ms));
  let posT = 0;
  addEventListener('scroll', () => {
    clearTimeout(posT);
    posT = setTimeout(() => { const h = H(); if (h > 0) { const i = item(); i.pos = +(scrollY / h).toFixed(4); i.at = Date.now(); saveLocal(); schedulePush(4000); } }, 400);
  }, { passive: true });
  const flush = () => { saveLocal(); push(); };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('online', push);
}

function show(html, ready) {
  mount(html);
  mediaToBlobs();
  wire();
  applyTheme();
  // how long this lesson took to appear, shown on the home page
  lsSet('kais_lessons_lastopen', { ms: Math.round(performance.now()), ready: !!ready, at: Date.now() });
}

async function start() {
  if (!id) { home(); return; }
  // the ready copy kept on this device opens at once, without waiting for Firebase
  let list = lsGet(LS_LIST, null), meta = list && list.find(l => l.id === id), shown = false;
  if (meta) { const ready = await storedPage(id, meta.version); if (ready) { show(ready, true); shown = true; } }
  try { store = await createStore(); } catch (e) { store = null; }
  if (!store) { if (!shown) say('تعذّر فتح الشرح. أعد فتح التطبيق وأنت متصل بالإنترنت مرة واحدة.<br><a href="./">رجوع</a>'); return; }
  let opened = false;
  store.onUser(async u => {
    user = u;
    if (!u) { if (!shown) say('سجّل الدخول أولًا من الصفحة الرئيسية.<br><a href="./">رجوع</a>'); return; }
    if (opened) return; opened = true;
    // push once when the account first answers; pushing on every server snapshot made each write trigger the next one
    let firstServer = false;
    store.watchState((data, meta) => { if (data) merge(data); if (meta && !meta.fromCache && !meta.error && !firstServer) { firstServer = true; push(); } });
    if (shown) return;
    if (!meta) { try { list = await store.listLessons(); lsSet(LS_LIST, list); meta = list.find(l => l.id === id); } catch (e) {} }
    if (!meta) { say('لم أجد هذا الشرح.<br><a href="./">رجوع</a>'); return; }
    let html;
    try { html = await getPage(meta); }
    catch (e) {
      // an older copy kept on this device is better than nothing
      html = await storedPage(id, null);
      if (!html) { say((navigator.onLine ? 'تعذّر فتح الشرح. أعد المحاولة بعد قليل.' : 'هذا الشرح لم يُحفظ على هذا الجهاز بعد. افتحه مرة وأنت متصل بالإنترنت.') + '<br><a href="./">رجوع</a>'); return; }
    }
    show(html);
  });
}
start();

// pick up a new version of the app as soon as it arrives: check each time the app comes back to the front,
// and swap to the new version at once if it lands right after opening, otherwise on the next return to the app
function swUpdates() {
  const sw = navigator.serviceWorker, t0 = Date.now(), had = !!sw.controller; let due = false;
  sw.addEventListener('controllerchange', () => { if (!had || due) return; if (Date.now() - t0 < 15000) location.reload(); else due = true; });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (due) { location.reload(); return; }
    sw.getRegistration().then(r => r && r.update()).catch(() => {});
  });
}
if ('serviceWorker' in navigator) { swUpdates(); navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); }
