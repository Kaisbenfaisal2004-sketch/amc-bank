// Grammar lessons: the Arabic grammar teaching book (an introduction and 25 parts), laid out like the lessons app
// («شروح قيس»): the parts grouped by family and numbered in order, each with a progress ring and one bead per page,
// a "continue" card for the part opened last; a part opens like a lesson there (design v2): a cover with a ring of
// its pages and the pages in order, then one page at a time with pills, a "finished" button and "next".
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

/* ---------- the pages of a part, split like the lessons app (design v2): a «قبل أن نبدأ» page for the part's opening
   words, then one page per section; each page has its own "finished" tick ---------- */
const plainOf = h => String(h).replace(/<[^>]+>/g, ' ');
const wordsOf = bl => bl.reduce((n, b) => n + plainOf(b.h).split(/\s+/).filter(Boolean).length, 0);
const PG = new WeakMap();
function pagesOf(p) {
  if (PG.has(p)) return PG.get(p);
  const out = [], lead = p.lead || [];
  if (lead.length && p.n) out.push({ id: 'lead', label: 'قبل أن نبدأ', name: 'خريطة الطريق', blocks: lead });
  p.secs.forEach((s, i) => out.push({ id: s.id, label: 'القسم ' + (i + 1), name: s.t, blocks: (!p.n && !i ? lead : []).concat(s.blocks) }));
  out.forEach(g => { g.mins = Math.max(2, Math.round(wordsOf(g.blocks) / 110)); });
  PG.set(p, out); return out;
}

/* ---------- progress ---------- */
function progressOf(p) {
  const it = D.items[key(p.n)], pg = pagesOf(p), total = pg.length;
  const done = it ? pg.filter(s => (it.done || {})[s.id]).length : 0;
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
function back() { if (view != null && vp >= 0) { savePos(); showPage(-1); return; } if (view != null) { leavePart(); renderList(); return; } close(); }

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
  $('grHead').textContent = 'القواعد'; $('grToc').hidden = true; $('grAa').hidden = true; $('grProg').style.width = '0%'; $('grPills').hidden = true; $('grbody').className = '';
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
        '<span class="beads" aria-hidden="true">' + pagesOf(p).map(s => '<i' + ((item(p.n).done || {})[s.id] ? ' class="on"' : '') + '></i>').join('') + '</span>' +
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

/* ---------- one part: a cover (ring of its pages, the pages listed in order) and a reader that shows one page at a
   time, with a bar of pills, a "finished" button and a "next" button, the same as the lessons app's lesson pages ---------- */
let vp = -1, blockEls = [];
function applyRead() {
  const g = $('gram');
  if (R.rt === 'auto') g.removeAttribute('data-rt'); else g.setAttribute('data-rt', R.rt);
  const t = $('grbody'); t.style.setProperty('--gff', gff()[2]); t.style.setProperty('--gfs', gfs() + 'px'); t.style.setProperty('--gfw', gfw());
  // dark page → the lessons app's dark accent colours
  const m = /(\d+)[^\d]+(\d+)[^\d]+(\d+)/.exec(getComputedStyle(g).backgroundColor || '');
  g.toggleAttribute('data-dk', !!m && (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) < 110);
}
const minsTxt = m => 'نحو ' + m + (m <= 10 ? ' دقائق' : ' دقيقة');
function arc(a0, a1) {
  const r = 48, f = a => [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)];
  const p = f(a0), q = f(a1), big = (a1 - a0) > Math.PI ? 1 : 0;
  return 'M' + p[0] + ' ' + p[1] + ' A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + q[0] + ' ' + q[1];
}
// one sentence to a line, as in the lessons app; a split that would cut a tag is joined back
function spans(h) {
  const parts = String(h).split(/(?<=[.؟!?])\s+/), out = [];
  const open = x => ['b', 'span', 'i'].some(t => (x.match(new RegExp('<' + t + '[\\s>]', 'g')) || []).length !== (x.match(new RegExp('</' + t + '>', 'g')) || []).length);
  for (const p of parts) { if (out.length && open(out[out.length - 1])) out[out.length - 1] += ' ' + p; else out.push(p); }
  const ok = out.filter(x => x.trim());
  return ok.length > 1 ? ok.map(x => '<span class="s">' + x + '</span>').join('') : h;
}
function blockHtml(b) {
  if (b.k === 'h3') return '<h4>' + b.h + '</h4>';
  if (b.k === 'en') return '<p class="en" dir="ltr">' + b.h + '</p>';
  if (/^<b>[^<]*<\/b>:?$/.test(b.h)) return '<h4>' + b.h.replace(/<\/?b>/g, '').replace(/:$/, '') + '</h4>';
  if (b.h.startsWith('أي باختصار')) return '<p class="key">' + spans(b.h) + '</p>';
  if (/^تخيّ?ل/.test(b.h)) return '<p class="img-like">' + spans(b.h) + '</p>';
  return '<p>' + spans(b.h) + '</p>';
}
function curPart() { return PARTS.find(x => x.n === view); }
const isDone = (n, id) => !!(item(n).done || {})[id];
function firstOpen(p) {
  const pg = pagesOf(p), it = item(p.n);
  if (it.pg != null && it.pg < pg.length && !isDone(p.n, pg[it.pg].id)) return it.pg;
  const i = pg.findIndex(g => !isDone(p.n, g.id)); return i < 0 ? 0 : i;
}
function rowHtml(p, i, cls) {
  const g = pagesOf(p)[i], d = isDone(p.n, g.id);
  return '<button type="button" class="gt' + (d ? ' ok' : '') + (cls || '') + '" data-g="' + i + '"><span class="n">' + (d ? '✓' : (i + 1)) + '</span>' +
    '<span class="gx"><b>' + g.name + '</b><small>' + esc(g.label) + '، ' + minsTxt(g.mins) + '</small></span><span class="ar" aria-hidden="true">‹</span></button>';
}
function openPart(n, page) {
  const p = PARTS.find(x => x.n === n); if (!p) return;
  if (view == null) listScroll = $('grscroll').scrollTop;
  leavePart(); view = n;
  const it = item(n); it.last = Date.now(); it.at = Date.now(); save();
  $('gram').classList.add('reading'); applyRead();
  $('grHead').textContent = partName(p); $('grAa').hidden = false;
  showPage(page == null ? -1 : page);
}
function showPage(i) {
  const p = curPart(); if (!p) return;
  const pg = pagesOf(p), N = pg.length, body = $('grbody'), it = item(p.n);
  vp = i; blockEls = [];
  if (i < 0) {
    // the cover
    $('grToc').hidden = true; $('grPills').hidden = true; $('grProg').style.width = '0%';
    $('grHead').textContent = partName(p);
    const cnt = pg.filter(g => isDone(p.n, g.id)).length, f = firstOpen(p), started = cnt > 0 || it.pg != null;
    const gap = N > 1 ? 0.07 : 0, step = 2 * Math.PI / N;
    let ring = '';
    for (let k = 0; k < N; k++) ring += '<path d="' + arc(k * step + gap, (k + 1) * step - gap - (N === 1 ? 0.0001 : 0)) + '" fill="none" stroke="' + (isDone(p.n, pg[k].id) ? 'var(--g-done)' : 'rgba(255,255,255,.14)') + '" stroke-width="10" stroke-linecap="round"/>';
    const k = PARTS.indexOf(p), prev = PARTS[k - 1], next = PARTS[k + 1];
    body.className = 'gv2';
    body.innerHTML = '<div class="g-console"><div class="c-top"><b dir="ltr">GRAMMAR</b><span>' + (p.n ? 'الجزء ' + p.n + ' من ' + (PARTS.length - 1) + (p.fam ? ' · ' + esc(String(p.fam).split(/:\s*/).pop()) : '') : 'المقدمة') + '</span></div>' +
      '<div class="c-mid"><div class="g-ring"><svg viewBox="-60 -60 120 120" aria-hidden="true">' + ring + '</svg><div class="rc"><b>' + cnt + '/' + N + '</b><small>أنهيت</small></div></div><h2 class="c-title">' + p.th + '</h2></div>' +
      '<button type="button" class="g-go" id="gGo"><span><small>' + (cnt === N ? 'أنهيت هذا الجزء كله، راجعه من البداية' : started ? 'تابع من حيث توقفت' : 'ابدأ الشرح') + '</small><b>' + pg[cnt === N ? 0 : f].name + '</b></span><i aria-hidden="true">‹</i></button></div>' +
      '<div class="g-groups">' + pg.map((g, j) => rowHtml(p, j)).join('') + '</div>' +
      '<div class="g-parts">' + (prev ? '<button type="button" id="gPrev"><small>السابق</small>' + partName(prev) + '</button>' : '<span></span>') +
      (next ? '<button type="button" id="gNext"><small>التالي</small>' + partName(next) + '</button>' : '<button type="button" id="gList"><small>انتهت الأجزاء</small>كل الأجزاء</button>') + '</div>' +
      '<p class="g-foot">تقدّمك محفوظ في حسابك.</p>';
    $('gGo').onclick = () => showPage(cnt === N ? 0 : f);
    body.querySelectorAll('.g-groups .gt').forEach(b => { b.onclick = () => showPage(+b.dataset.g); });
    if (prev) $('gPrev').onclick = () => openPart(prev.n);
    if (next) $('gNext').onclick = () => openPart(next.n);
    if ($('gList')) $('gList').onclick = () => { leavePart(); renderList(); };
    $('grscroll').scrollTop = 0;
    return;
  }
  // one page
  const g = pg[i], same = it.pg === i;
  it.pg = i; it.at = Date.now(); if (!same) it.pp = 0; save();
  $('grToc').hidden = false; $('grPills').hidden = false;
  $('grHead').textContent = plainOf(g.name).replace(/\s+/g, ' ').trim();
  body.className = 'gv2 rd';
  body.innerHTML = '<article id="grtext"><h2><small>' + esc(g.label) + '، ' + minsTxt(g.mins) + '</small>' + g.name + '</h2>' + g.blocks.map(blockHtml).join('') + '</article>' +
    '<button type="button" class="g-finish" id="gFin"></button><button type="button" class="g-next" id="gNx"></button>';
  blockEls = Array.from(body.querySelectorAll('#grtext > *'));
  $('gFin').onclick = () => {
    const d = item(p.n); d.done = d.done || {};
    const on = !d.done[g.id]; if (on) d.done[g.id] = true; else delete d.done[g.id];
    d.at = Date.now(); save(); paintPage();
    if (on) {
      if (navigator.vibrate) navigator.vibrate(12);
      const n = pg.filter(x => isDone(p.n, x.id)).length;
      H.toast(n >= N ? 'أنهيت ' + (p.n ? partName(p) : 'المقدمة') + ' كله' : 'أنهيت ' + n + ' من ' + N + ' أقسام');
    }
  };
  $('gNx').onclick = () => { savePos(); showPage(i < N - 1 ? i + 1 : -1); };
  paintPage();
  const sc = $('grscroll');
  requestAnimationFrame(() => {
    const at = blockEls[Math.min(it.pp || 0, blockEls.length - 1)];
    sc.scrollTop = same && it.pp > 0 && at ? at.offsetTop - 12 : 0;
    updateProg();
  });
}
function paintPage() {
  const p = curPart(); if (!p || vp < 0) return;
  const pg = pagesOf(p), N = pg.length, d = isDone(p.n, pg[vp].id);
  $('grPills').innerHTML = pg.map((g, k) => '<i class="' + (isDone(p.n, g.id) ? 'd' : k === vp ? 'c' : '') + '"></i>').join('');
  const f = $('gFin'); f.classList.toggle('on', d); f.textContent = d ? 'أنهيت هذا القسم' : 'اضغط هنا حين تنهي هذا القسم';
  $('gNx').innerHTML = vp < N - 1 ? '<small>التالي</small>' + pg[vp + 1].name : 'رجوع إلى غلاف ' + (p.n ? partName(p) : 'المقدمة');
}
function currentBlock() {
  const top = $('grscroll').scrollTop; let cur = 0;
  for (let i = 0; i < blockEls.length; i++) { const el = blockEls[i]; cur = i; if (el.offsetTop + el.offsetHeight > top + 8) break; }
  return cur;
}
function updateProg() {
  if (vp < 0) return;
  const sc = $('grscroll'), h = sc.scrollHeight - sc.clientHeight;
  $('grProg').style.width = (h > 0 ? Math.min(100, sc.scrollTop / h * 100) : 100).toFixed(1) + '%';
}
function savePos() {
  if (view == null || vp < 0 || !blockEls.length) return;
  const it = item(view), b = currentBlock();
  if (it.pp !== b) { it.pp = b; it.at = Date.now(); save(); }
}
function leavePart() { if (view != null) savePos(); blockEls = []; vp = -1; closeSheet(); }

/* ---------- sheets: sections of the part, reading look ---------- */
function openSheet(html) { $('sheet').innerHTML = html; $('sheet').hidden = false; $('scrim').hidden = false; }
function closeSheet() { $('sheet').hidden = true; $('scrim').hidden = true; }
function tocSheet() {
  const p = curPart(); if (!p) return;
  openSheet('<h3>أقسام ' + (p.n ? partName(p) : 'المقدمة') + '</h3><div class="gv2 g-tocl">' + pagesOf(p).map((g, i) => rowHtml(p, i, i === vp ? ' cur' : '')).join('') + '</div>');
  $('sheet').querySelectorAll('.gt').forEach(b => { b.onclick = () => { closeSheet(); savePos(); showPage(+b.dataset.g); }; });
}
function keepPlace(fn) {
  const b = currentBlock(); fn(); if (vp < 0) return;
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
