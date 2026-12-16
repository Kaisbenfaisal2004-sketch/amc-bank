// Grammar lessons: the Arabic grammar teaching book (an introduction and 25 parts), laid out like the lessons app
// («شروح قيس»): the parts grouped by family and numbered in order, each with a progress ring and one bead per section,
// a "continue" card for the part opened last, and inside a part a "finished" toggle at the end of every section.
// The text lives in the owner's Firebase account (library/_grammar/parts/{NN}), like the books — never in these
// public files. Finished sections, reading place and reading look are kept on the device; finished sections and the
// reading place are synced through the account (progress.js → library/_progress/parts/grammar).

import { register } from './progress.js';

const LS = 'kais_grammar_v1', LS_READ = 'kais_grammar_read';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M9 7h7M9 11h5"/></svg>';

let PARTS = null, STATUS = 'loading';
let D = { items: {} };
try { const r = JSON.parse(localStorage.getItem(LS)); if (r && typeof r === 'object' && r.items) D = r; } catch (e) {}
// fs/fw 0 = the same size and weight as the novels' reader (his large-print setting); set only when changed here
let R = { fs: 0, fw: 0, rt: 'auto' };
try { Object.assign(R, JSON.parse(localStorage.getItem(LS_READ)) || {}); } catch (e) {}
if (!R.big) { R.big = 1; if (R.fs && R.fs < 26) R.fs = 0; if (R.fw && R.fw < 600) R.fw = 0; }   // the first small default (22, 500) was too small for him
const gfs = () => R.fs || ((H.bookPrefs && H.bookPrefs() || {}).fs) || 26;
const FONTS = [['plex', 'IBM Plex Sans Arabic', 'var(--ui)', 'الخط الحالي'], ['naskh', 'Noto Naskh Arabic', '"Naskh",var(--ui)', 'نسخ مثل خط الكتب'],
  ['tajawal', 'Tajawal', '"Tajawal",var(--ui)', 'حديث وخفيف'], ['amiri', 'Amiri', '"Amiri",var(--ui)', 'نسخ أدبي']];
const gff = () => (FONTS.find(f => f[0] === R.ff) || FONTS[0]);
const gfw = () => R.fw || ((H.bookPrefs && H.bookPrefs() || {}).fw) || 600;
let saveT = 0, changed = () => {};
const save = now => { changed(); const w = () => { try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} }; clearTimeout(saveT); if (now) w(); else saveT = setTimeout(w, 600); };
const saveRead = () => { try { localStorage.setItem(LS_READ, JSON.stringify(R)); } catch (e) {} };
const key = n => 'p' + n;
const item = n => D.items[key(n)] || (D.items[key(n)] = { done: {}, last: 0, pos: 0, at: 0 });

/* ---------- sync: each part's progress travels as one unit, the newer copy wins ---------- */
function cloud() { return { items: Object.fromEntries(Object.entries(D.items).filter(([, it]) => it && it.at)) }; }   // parts never touched stay out
function merge(r) {
  if (!r || !r.items) return;
  let any = false;
  for (const [k, it] of Object.entries(r.items)) {
    if (!it || typeof it !== 'object') continue;
    const mine = D.items[k];
    if (view != null && k === key(view)) continue;          // the part open on this device keeps its own copy
    if (!mine || (it.at || 0) > (mine.at || 0)) { D.items[k] = Object.assign({ done: {} }, it); any = true; }
  }
  if (any) { try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} if (view == null && !$('gram').hidden) renderList(); renderCard(); }
}

let H = { toast: () => {} };
let view = null;          // null = list of parts; else the part's number

export function setGrammarData(d, why) {
  const list = d && Object.values(d).filter(p => p && typeof p.n === 'number' && Array.isArray(p.secs));
  if (list && list.length) {
    // only the newest import counts, in case an older one left a part behind
    const ver = list.reduce((a, p) => (p.version || '') > a ? p.version : a, '');
    PARTS = list.filter(p => (p.version || '') === ver).sort((a, b) => a.n - b.n); STATUS = 'ok';
  } else {
    PARTS = null; STATUS = why || (d ? 'empty' : 'error');
    if (!$('gram').hidden) close();
  }
  if (STATUS === 'ok' && !$('gram').hidden) { if (view == null) renderList(); else if (!PARTS.some(p => p.n === view)) renderList(); }
  renderCard();
}

/* ---------- progress ---------- */
function progressOf(p) {
  const it = D.items[key(p.n)], total = p.secs.length;
  const done = it ? p.secs.filter(s => (it.done || {})[s.id]).length : 0;
  return { done, total, pct: total ? Math.round(100 * done / total) : 0, last: it ? it.last || 0 : 0 };
}
function ago(t) {
  if (!t) return '';
  const m = (Date.now() - t) / 60000; if (m < 60) return 'قبل قليل';
  const h = m / 60; if (h < 24) return 'اليوم';
  const d = Math.floor(h / 24); return d === 1 ? 'أمس' : d === 2 ? 'قبل يومين' : d <= 10 ? 'قبل ' + d + ' أيام' : 'قبل ' + d + ' يومًا';
}
const secCount = n => n === 1 ? 'قسم واحد' : n === 2 ? 'قسمان' : n <= 10 ? n + ' أقسام' : n + ' قسمًا';
const partName = p => p.n ? 'الجزء ' + p.n : 'المقدمة';
const recentPart = () => PARTS.filter(p => (D.items[key(p.n)] || {}).last).sort((a, b) => item(b.n).last - item(a.n).last)[0];

const NOT_READY = {
  loading: 'جارٍ تحميل الدروس…',
  out: 'سجّل الدخول لتظهر دروس القواعد.',
  empty: 'لم تُضف دروس القواعد إلى حسابك بعد.',
  error: 'تعذّر تحميل الدروس. افتح التطبيق وأنت متصل بالإنترنت مرة واحدة.',
};
export function renderCard() {
  if (STATUS !== 'ok') { $('grCount').textContent = ''; $('grSub').textContent = NOT_READY[STATUS]; $('grBar').style.width = '0%'; return; }
  let done = 0, total = 0; PARTS.forEach(p => { const q = progressOf(p); done += q.done; total += q.total; });
  const r = recentPart();
  $('grCount').textContent = (PARTS.length - 1) + ' جزءًا';
  $('grSub').textContent = r ? 'آخر ما فتحته: ' + partName(r) + ' · أنهيت ' + done + ' من ' + total + ' قسمًا' : 'ابدأ من المقدمة · ' + total + ' قسمًا';
  $('grBar').style.width = (total ? done / total * 100 : 0).toFixed(1) + '%';
}

/* ---------- open and close ---------- */
function open() {
  if (STATUS !== 'ok') { H.toast(NOT_READY[STATUS], true); return; }
  $('gram').hidden = false; document.body.style.overflow = 'hidden';
  renderList();
}
function close() {
  leavePart(); view = null; $('gram').hidden = true; document.body.style.overflow = ''; save(true); renderCard();
}
function back() { if (view != null) { leavePart(); renderList(); return; } close(); }

/* ---------- the list of parts ---------- */
function ringHtml(label, pct) {
  const C = 138.2;
  return '<span class="gr-ring" aria-hidden="true"><svg viewBox="0 0 52 52"><circle class="tr" cx="26" cy="26" r="22" fill="none" stroke-width="5"/>' +
    '<circle class="pr" cx="26" cy="26" r="22" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '" data-to="' + (C * (1 - pct / 100)).toFixed(1) + '"/></svg>' +
    '<b>' + label + '</b></span>';
}
function renderList() {
  view = null;
  const g = $('gram'); g.classList.remove('reading'); g.removeAttribute('data-rt');
  $('grHead').textContent = 'القواعد'; $('grToc').hidden = true; $('grAa').hidden = true; $('grProg').style.width = '0%';
  const body = $('grbody'); body.innerHTML = '';
  // the part opened last, to carry on from it
  const r = recentPart(), m = r || PARTS[0], mp = progressOf(m);
  const cont = document.createElement('div'); cont.className = 'card gr-cont';
  cont.innerHTML = '<div class="lb">' + (r ? 'آخر ما فتحته' : 'لم تبدأ بعد') + '</div>' +
    '<div class="tt">' + (m.n ? '<small>' + partName(m) + '</small>' : '') + m.th + '</div>' +
    '<div class="mt">' + (r ? (mp.done === mp.total ? 'أنهيت كل الأقسام' : 'أنهيت ' + mp.done + ' من ' + mp.total + ' أقسام') + '، آخر فتح ' + ago(mp.last) : secCount(mp.total) + ' تنتظرك') + '</div>' +
    '<div class="pbar"><u style="width:' + mp.pct + '%"></u></div><button class="btn" type="button">' + (r ? 'تابع' : 'ابدأ') + '</button>';
  cont.querySelector('.btn').addEventListener('click', () => openPart(m.n));
  body.appendChild(cont);
  // the parts, grouped by family, in the book's order
  const groups = [];
  for (const p of PARTS) { let gr = groups[groups.length - 1]; if (!gr || gr.fam !== p.fam) groups.push(gr = { fam: p.fam, items: [] }); gr.items.push(p); }
  for (const gr of groups) {
    const sec = document.createElement('section'); sec.className = 'gr-fam';
    const parts = String(gr.fam).split(/:\s*/);
    sec.innerHTML = '<h3>' + (parts.length > 1 ? '<small>' + esc(parts[0]) + '</small>' + esc(parts.slice(1).join(': ')) : esc(gr.fam)) + '</h3>';
    const rows = document.createElement('div'); rows.className = 'gr-rows card';
    for (const p of gr.items) {
      const q = progressOf(p);
      const el = document.createElement('button'); el.type = 'button'; el.className = 'gr-row' + (q.total && q.done === q.total ? ' done' : '');
      el.innerHTML = ringHtml(p.n ? p.n : '•', q.pct) +
        '<span><span class="t">' + p.th + '</span>' +
        '<span class="beads" aria-hidden="true">' + p.secs.map(s => '<i' + ((item(p.n).done || {})[s.id] ? ' class="on"' : '') + '></i>').join('') + '</span>' +
        '<span class="meta">' + (!q.last ? secCount(q.total) + '، لم تفتحه بعد' : q.done === q.total ? 'أنهيت كل الأقسام' : 'أنهيت ' + q.done + ' من ' + q.total + '، آخر فتح ' + ago(q.last)) + '</span></span>';
      el.setAttribute('aria-label', partName(p) + ': ' + p.title + '، أنهيت ' + q.done + ' من ' + q.total + ' أقسام');
      el.addEventListener('click', () => openPart(p.n));
      rows.appendChild(el);
    }
    sec.appendChild(rows); body.appendChild(sec);
  }
  $('grscroll').scrollTop = listScroll;
  requestAnimationFrame(() => requestAnimationFrame(() => body.querySelectorAll('.gr-ring .pr').forEach(c => { c.style.strokeDashoffset = c.dataset.to; })));
}
let listScroll = 0;

/* ---------- one part ---------- */
let blockEls = [], boxes = [];
function applyRead() {
  const g = $('gram');
  if (R.rt === 'auto') g.removeAttribute('data-rt'); else g.setAttribute('data-rt', R.rt);
  const t = $('grbody'); t.style.setProperty('--gff', gff()[2]); t.style.setProperty('--gfs', gfs() + 'px'); t.style.setProperty('--gfw', gfw());
}
function openPart(n) {
  const p = PARTS.find(x => x.n === n); if (!p) return;
  if (view == null) listScroll = $('grscroll').scrollTop;
  leavePart(); view = n;
  const it = item(n); it.last = Date.now(); it.at = Date.now(); save();
  const g = $('gram'); g.classList.add('reading'); applyRead();
  $('grHead').textContent = partName(p); $('grToc').hidden = false; $('grAa').hidden = false;
  const blk = b => b.k === 'h3' ? '<h4>' + b.h + '</h4>' : b.k === 'en' ? '<p class="en" dir="ltr">' + b.h + '</p>' : '<p>' + b.h + '</p>';
  const out = ['<header class="gr-ph"><div class="no">' + (p.n ? partName(p) + ' من ' + (PARTS.length - 1) : esc(p.book || 'المقدمة')) + '</div><h2>' + p.th + '</h2></header>'];
  p.lead.forEach(b => out.push(blk(b)));
  p.secs.forEach(s => {
    out.push('<h3 id="gs-' + s.id + '">' + s.t + '</h3>');
    s.blocks.forEach(b => out.push(blk(b)));
    out.push('<label class="gr-done"><input type="checkbox" data-sec="' + s.id + '"><span class="kt"></span></label>');
  });
  const i = PARTS.indexOf(p), prev = PARTS[i - 1], next = PARTS[i + 1];
  out.push('<div class="cend">' + (prev ? '<button type="button" id="gPrev">' + partName(prev) + '</button>' : '<span></span>') +
    (next ? '<button type="button" class="pri" id="gNext">' + partName(next) + ': التالي</button>' : '<button type="button" class="pri" id="gList">كل الأجزاء</button>') + '</div>');
  const body = $('grbody'); body.innerHTML = '<article id="grtext">' + out.join('') + '</article>';
  blockEls = Array.from(body.querySelectorAll('#grtext > *'));
  if (prev) $('gPrev').addEventListener('click', () => openPart(prev.n));
  if (next) $('gNext').addEventListener('click', () => openPart(next.n));
  if ($('gList')) $('gList').addEventListener('click', () => { leavePart(); renderList(); });
  boxes = Array.from(body.querySelectorAll('.gr-done input'));
  paintBoxes();
  boxes.forEach(cb => cb.addEventListener('change', () => {
    const it = item(n); it.done = it.done || {};
    if (cb.checked) it.done[cb.dataset.sec] = true; else delete it.done[cb.dataset.sec];
    it.at = Date.now(); paintBoxes(); save();
    if (cb.checked) {
      if (navigator.vibrate) navigator.vibrate(12);
      const d = p.secs.filter(s => it.done[s.id]).length;
      H.toast(d >= p.secs.length ? 'أنهيت ' + (p.n ? partName(p) : 'المقدمة') + ' كله' : 'أنهيت ' + d + ' من ' + p.secs.length + ' أقسام');
    }
  }));
  // the reading place, back where it was left
  const sc = $('grscroll');
  requestAnimationFrame(() => {
    const at = blockEls[Math.min(it.pos || 0, blockEls.length - 1)];
    sc.scrollTop = it.pos > 0 && at ? at.offsetTop - 12 : 0;
    updateProg();
  });
}
function paintBoxes() {
  if (view == null) return;
  const done = item(view).done || {};
  boxes.forEach(cb => {
    cb.checked = !!done[cb.dataset.sec];
    const lab = cb.closest('label'); lab.classList.toggle('on', cb.checked);
    lab.querySelector('.kt').textContent = cb.checked ? 'أنهيت هذا القسم' : 'اضغط هنا حين تنهي هذا القسم';
  });
}
function currentBlock() {
  const top = $('grscroll').scrollTop; let cur = 0;
  for (let i = 0; i < blockEls.length; i++) { const el = blockEls[i]; cur = i; if (el.offsetTop + el.offsetHeight > top + 8) break; }
  return cur;
}
function updateProg() {
  const sc = $('grscroll'), h = sc.scrollHeight - sc.clientHeight;
  $('grProg').style.width = (h > 0 ? Math.min(100, sc.scrollTop / h * 100) : 100).toFixed(1) + '%';
}
function savePos() {
  if (view == null || !blockEls.length) return;
  const it = item(view), b = currentBlock();
  if (it.pos !== b) { it.pos = b; it.at = Date.now(); save(); }
}
function leavePart() { if (view != null) savePos(); blockEls = []; boxes = []; closeSheet(); }

/* ---------- sheets: sections of the part, reading look ---------- */
function openSheet(html) { $('sheet').innerHTML = html; $('sheet').hidden = false; $('scrim').hidden = false; }
function closeSheet() { $('sheet').hidden = true; $('scrim').hidden = true; }
function tocSheet() {
  const p = PARTS.find(x => x.n === view); if (!p) return;
  const done = item(view).done || {};
  openSheet('<h3>أقسام ' + (p.n ? partName(p) : 'المقدمة') + '</h3><ul class="toc gr-toc">' + p.secs.map((s, i) =>
    '<li><button type="button" data-s="' + s.id + '"><span class="n num">' + (i + 1) + '</span><span class="tt">' + s.t + '</span>' + (done[s.id] ? '<span class="ck">✓</span>' : '') + '</button></li>').join('') + '</ul>');
  $('sheet').querySelectorAll('.gr-toc button').forEach(b => { b.onclick = () => {
    closeSheet(); const el = document.getElementById('gs-' + b.dataset.s); if (el) $('grscroll').scrollTop = el.offsetTop - 12;
  }; });
}
function keepPlace(fn) {
  const b = currentBlock(); fn();
  requestAnimationFrame(() => { const el = blockEls[b]; if (el) $('grscroll').scrollTop = el.offsetTop - 12; });
}
function lookSheet() {
  const themes = [['auto', 'تلقائي', 'var(--surface)'], ['light', 'أبيض', '#ffffff'], ['sepia', 'بيج', '#f2e8d5'], ['dark', 'داكن', '#0e1012']];
  openSheet('<h3>شكل القراءة</h3>' +
    '<div class="lblrow">نوع الخط</div><div class="gr-fonts" id="gffS">' + FONTS.map(([v, , fam, note]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (gff()[0] === v) + '"><span style="font-family:' + fam.replace(/"/g, '&quot;') + '">القاعدة سهلة حين تفهم سببها</span><small>' + note + '</small></button>').join('') + '</div>' +
    '<div class="lblrow">حجم الخط</div><div class="row"><div class="step"><button type="button" id="gfM" aria-label="أصغر">−</button><b class="num" id="gfV">' + gfs() + '</b><button type="button" id="gfP" aria-label="أكبر">+</button></div><span id="gfS" style="font-size:' + gfs() + 'px">أب Ab</span></div>' +
    '<div class="lblrow">سُمك الخط</div><div class="seg three" id="gwS">' + [[400, 'عادي'], [600, 'سميك'], [700, 'أسمك']].map(([v, l]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (gfw() == v) + '" style="font-weight:' + v + '">' + l + '</button>').join('') + '</div>' +
    '<div class="lblrow">لون الصفحة</div><div class="seg" id="grtS">' + themes.map(([v, l, c]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (R.rt === v) + '"><span class="sw" style="background:' + c + '"></span>' + l + '</button>').join('') + '</div>');
  const setFs = d => keepPlace(() => { R.fs = Math.min(48, Math.max(18, gfs() + d)); $('gfV').textContent = R.fs; $('gfS').style.fontSize = R.fs + 'px'; applyRead(); saveRead(); });
  $('gfM').onclick = () => setFs(-1); $('gfP').onclick = () => setFs(1);
  $('gwS').onclick = e => { const b = e.target.closest('button'); if (!b) return; R.fw = +b.dataset.v; $('gwS').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); applyRead(); saveRead(); };
  $('gffS').onclick = e => { const b = e.target.closest('button'); if (!b) return; keepPlace(() => { R.ff = b.dataset.v; $('gffS').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); applyRead(); saveRead(); }); };
  $('grtS').onclick = e => { const b = e.target.closest('button'); if (!b) return; R.rt = b.dataset.v; $('grtS').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); applyRead(); saveRead(); };
}

export function initGrammar(helpers) {
  changed = register('grammar', { cloud, merge });
  H = Object.assign(H, helpers || {});
  $('grIc').innerHTML = ICON_BOOK;
  $('grOpen').addEventListener('click', open);
  $('grBack').addEventListener('click', back);
  $('grToc').addEventListener('click', tocSheet);
  $('grAa').addEventListener('click', lookSheet);
  let raf = 0, posT = 0;
  $('grscroll').addEventListener('scroll', () => {
    if (view == null || raf) return;
    raf = requestAnimationFrame(() => { raf = 0; updateProg(); clearTimeout(posT); posT = setTimeout(savePos, 600); });
  }, { passive: true });
  // Escape: the open sheet closes first (app.js), then this view steps back; read before app.js closes the sheet
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('gram').hidden && $('sheet').hidden) back(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { savePos(); save(true); } else renderCard(); });
  window.addEventListener('pagehide', () => { savePos(); save(true); });
  renderCard();
}
export const grammarOpen = () => !$('gram').hidden;
