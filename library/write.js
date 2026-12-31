// Writing practice: one IELTS Task 2 style essay topic per day for a year, a 20-minute daily timer, a text box,
// and buttons that copy the essay for correction elsewhere. The timer belongs to the day, not to one topic,
// so more topics can be chosen and written about while it keeps running.
// The topics live in the owner's Firebase account (library/_writing), like the books — never in these public files.
// Drafts and progress are kept on the device and synced through the account (progress.js).

import { register } from './progress.js';
import { drawGoal, allDays, dur } from './goalcard.js';
import { dayKey } from './day.js';
import { keepRun, endRun, readRun, spans } from './run.js';

const LS = 'kais_write_v1';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const words = t => (t.trim().match(/[A-Za-z0-9'’-]+/g) || []).length;

const TYPE = {
  op: ['رأي: أوافق أم لا', 'قل رأيك بوضوح في المقدمة: هل توافق أم لا. ثم اكتب فقرتين، في كل فقرة سبب ومثال يدعمه. وفي الخاتمة أعد رأيك بكلمات أخرى.'],
  dis: ['نقاش رأيين', 'اشرح الرأي الأول في فقرة، والرأي الثاني في فقرة. وقل رأيك أنت بوضوح في المقدمة والخاتمة، ولا تنسَه، فهو جزء من السؤال.'],
  adv: ['مزايا وعيوب', 'اكتب فقرة للمزايا وفقرة للعيوب، مع مثال في كل منهما. وإن كان السؤال «هل تفوق المزايا العيوب؟» فقل رأيك بوضوح في المقدمة والخاتمة.'],
  prob: ['مشكلة وحل', 'اكتب فقرة للأسباب أو المشكلات، وفقرة للحلول. واجعل كل حل مرتبطًا بسبب ذكرته، فهذا ما يجعل المقالة مترابطة.'],
  two: ['سؤالان', 'في الموضوع سؤالان. أجب عن كل سؤال في فقرة مستقلة، ولا تترك أحدهما، فترك سؤال يخفض درجتك كثيرًا.'],
};
const PHASE = {
  1: 'المرحلة 1 من 4: مواضيع قريبة من الحياة اليومية',
  2: 'المرحلة 2 من 4: يدخل نقاش الرأيين',
  3: 'المرحلة 3 من 4: تدخل المشكلات والحلول، ومواضيع أعمق',
  4: 'المرحلة 4 من 4: مستوى الامتحان الحقيقي',
};

let DAYS = null, THEMES = {}, STATUS = 'loading';
let D = { done: {}, drafts: {}, used: {}, mins: 20 };
try { const r = JSON.parse(localStorage.getItem(LS)); if (r && typeof r === 'object') D = Object.assign(D, r); } catch (e) {}
D.off = D.off || {}; D.draftAt = D.draftAt || {}; D.usedAt = D.usedAt || {};
// work saved before syncing existed gets the oldest possible time stamp
Object.keys(D.drafts).forEach(i => { D.draftAt[i] = D.draftAt[i] || 1; });
Object.keys(D.used).forEach(i => { D.usedAt[i] = D.usedAt[i] || 1; });
if (!D.minsAt) D.minsAt = D.mins === 20 ? 0 : 1;
// days = seconds written on this device; others = the same for every other device, from the account
D.days = D.days || {}; D.others = D.others || {};
D.dev = D.dev || Math.random().toString(36).slice(2, 10);
// time counted by mistake, taken off once on the device that counted it: [device, day, seconds, topic]
// 30 Dec 2026: the timer was left running on topic 22 from 02:03 to 16:11 with nothing written
const FIX = [['bmy2lc77', '2026-12-30', 40262.02, '22']];
D.fixed = D.fixed || {};
for (const [dev, k, s, i] of FIX) {
  if (D.dev !== dev || D.fixed[dev + k]) continue;
  D.days[k] = Math.max(0, (D.days[k] || 0) - s);
  if (D.used[i]) { D.used[i] = Math.max(0, D.used[i] - s); D.usedAt[i] = Date.now(); }
  D.fixed[dev + k] = Date.now();
  try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {}
}
let saveT = 0, changed = () => {};
const save = now => { changed(); const w = () => { try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} }; clearTimeout(saveT); if (now) w(); else saveT = setTimeout(w, 600); };

let H = { toast: () => {}, chime: () => {} };
let view = null;          // the topic being written (kept while the list of topics is shown)
let listing = false;      // the list of all topics is on screen
let wake = null;

export function setWriteData(d, why) {
  if (d && d.all && Array.isArray(d.all.days) && d.all.days.length) {
    DAYS = d.all.days; THEMES = d.all.themes || {}; STATUS = 'ok';
    resumeRun();
  } else {
    DAYS = null; STATUS = why || (d ? 'empty' : 'error');
    if (!$('write').hidden) close();
  }
  renderCard();
}

/* ---------- timer: counts down from the set minutes, once a day, over all the topics written that day ---------- */
// counts real time: with the screen off or the app in the background it keeps counting, until you pause it or leave writing.
// It stops by itself when the day's minutes are done; extra time counts only after «تابع» is pressed (extra = true)
const T = { on: false, last: Date.now(), extra: false };
// each day (from 5 AM to 5 AM) has its own first topic, kept for the whole day: the next one not yet worked on after
// the previous day's first topic (so extra topics picked from the list don't make the days jump ahead)
const nextDay = () => {
  const k = dayKey();
  if (!D.cur || D.cur.k !== k) {
    const worked = [...Object.keys(D.done), ...Object.keys(D.drafts), ...Object.keys(D.used).filter(i => D.used[i] > 0)].map(Number);
    let i = D.cur ? D.cur.i : worked.length ? Math.max(...worked) + 1 : 0;
    while (worked.includes(i)) i++;
    D.cur = { k, i: Math.min(DAYS.length - 1, i) }; save(true);
  }
  return D.cur.i;
};
const todaySecs = () => allDays(D.days, D.others)[dayKey()] || 0;
const left = () => D.mins * 60 - todaySecs();
// the topics written about today, plus the one that is open
const todayTopics = () => Object.keys(D.drafts).map(Number).filter(i => DAYS[i] && D.draftAt[i] > 2 && dayKey(new Date(D.draftAt[i])) === dayKey())
  .concat(view == null ? [] : [view]).filter((i, k, a) => a.indexOf(i) === k).sort((a, b) => a - b);
function tick() {
  const now = Date.now(), from = T.last; T.last = now;
  if (view == null || $('write').hidden || !T.on || now <= from) return;
  // without «تابع», counting ends exactly where the day's minutes run out, even if that was while the screen was off
  const room = T.extra ? Infinity : D.mins * 60 - (allDays(D.days, D.others)[dayKey(new Date(from))] || 0);
  const to = Math.min(now, from + Math.max(0, room) * 1000);
  let dt = 0;
  for (const [k, s] of spans(from, to)) { D.days[k] = (D.days[k] || 0) + s; dt += s; }
  if (dt) { D.used[view] = (D.used[view] || 0) + dt; D.usedAt[view] = now; }
  if (to < now) {
    T.on = false; endRun('write'); save(true);
    H.chime(); H.toast('انتهت ' + D.mins + ' دقيقة وتوقف المؤقت. اضغط «تابع» إن أردت أن تكمل.');
  } else { keepRun('write', now, { view, extra: T.extra }); save(); }
  updateTimer();
}
setInterval(tick, 1000);
/* ---------- keep the line being typed on screen ---------- */
// the writing screen takes only the space above the phone keyboard
function fitScreen() {
  const el = $('write'), vv = window.visualViewport;
  if (!vv || el.hidden) return;
  const covered = window.innerHeight - vv.height > 80 && vv.scale < 1.05;
  el.style.top = covered ? vv.offsetTop + 'px' : '';
  el.style.height = covered ? vv.height + 'px' : '';
  el.style.bottom = covered ? 'auto' : '';
}
// where the cursor is inside the text box: measured with an invisible copy of the text up to it
function caretTop(ta) {
  const m = document.createElement('div'), cs = getComputedStyle(ta);
  ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'textAlign', 'direction'].forEach(k => { m.style[k] = cs[k]; });
  Object.assign(m.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '0', boxSizing: 'border-box', width: ta.offsetWidth + 'px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  m.textContent = ta.value.slice(0, ta.selectionEnd);
  const mark = document.createElement('span'); mark.textContent = '\u200b'; m.appendChild(mark);
  document.body.appendChild(m); const y = mark.offsetTop, h = mark.offsetHeight; m.remove();
  return [y, h];
}
function showCaret() {
  const ta = $('wText'), sc = $('wrscroll');
  if (!ta || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return;
  const [y, h] = caretTop(ta), line = ta.getBoundingClientRect().top + y, box = sc.getBoundingClientRect();
  const from = box.top + 64, to = box.bottom - 24;          // 64: room for the small timer
  if (line + h > to) sc.scrollTop += line + h - to;
  else if (line < from) sc.scrollTop -= from - line;
}

// a small copy of the timer that stays on screen when the big one is scrolled away (e.g. while typing)
const ICON_PAUSE = '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1"/><rect x="8.5" y="1" width="3.5" height="12" rx="1"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.5v11l9.5-5.5z"/></svg>';
function placePill() {
  const pill = $('wPill'), ring = $('wRing');
  if (view == null || $('write').hidden || (!listing && !ring)) { pill.hidden = true; return; }
  // the part of the screen that can really be seen: a phone keyboard pushes and shrinks it
  const vv = window.visualViewport, top = vv ? vv.offsetTop : 0, bottom = top + (vv ? vv.height : window.innerHeight);
  const bar = $('write').querySelector('.rbar').getBoundingClientRect().bottom, from = Math.max(top, bar);
  const r = !listing && ring.getBoundingClientRect(), mid = r && r.top + r.height / 2;
  pill.hidden = !!r && mid > from && mid < bottom;     // on the list there is no big timer, so the small one stays
  pill.style.top = (from + 8) + 'px';
}
function updateTimer() {
  if (view == null) { placePill(); return; }
  const today = todaySecs(), tot = D.mins * 60, l = tot - today, over = l <= 0;
  const time = over ? '+' + mmss(-l) : mmss(l), done = Math.min(1, Math.max(0, today / tot));
  if (!listing && $('wTime')) {
    $('wTime').textContent = time;
    $('wPr').style.strokeDashoffset = (326.7 * done).toFixed(1);
    $('wRing').classList.toggle('over', over);
    $('wTot').textContent = 'كتبت اليوم ' + dur(today) + ' · الإجمالي ' + dur(Object.values(allDays(D.days, D.others)).reduce((a, b) => a + b, 0));
    $('wSub').textContent = over ? (T.on ? 'وقت إضافي' : 'انتهى الوقت') : T.on ? 'الوقت المتبقي' : (today ? 'متوقف' : 'اضغط «ابدأ» ثم اكتب');
    const b = $('wGo');
    b.textContent = T.on ? 'إيقاف مؤقت' : today ? 'تابع' : 'ابدأ ' + D.mins + ' دقيقة';
    b.classList.toggle('ghost', T.on);
  }
  $('wpTime').textContent = time;
  $('wpPr').style.strokeDashoffset = (94.25 * (1 - done)).toFixed(2);
  $('wPill').classList.toggle('done', over);
  $('wPill').classList.toggle('paused', !T.on);
  $('wpPP').innerHTML = T.on ? ICON_PAUSE : ICON_PLAY;
  $('wpPP').setAttribute('aria-label', T.on ? 'أوقف المؤقت' : 'شغّل المؤقت');
  placePill();
}
function toggle() {
  if (T.on) { tick(); T.on = false; endRun('write'); }
  else { T.extra = left() <= 0; T.on = true; keepRun('write', Date.now(), { view, extra: T.extra }); }
  T.last = Date.now(); save(true); updateTimer();
}
// the topics written today, to move between them; the timer keeps running
function renderToday() {
  const box = $('wToday'); if (!box) return;
  const list = todayTopics();
  box.innerHTML = '<div class="wr-th">مواضيع اليوم</div><div class="wr-tabs">' +
    list.map(i => '<button class="wr-tab' + (i === view ? ' on' : '') + '" data-i="' + i + '"' + (i === view ? ' aria-current="true"' : '') + '>الموضوع ' + DAYS[i].n + ' <small class="num">' + words(D.drafts[i] || '') + ' كلمة</small></button>').join('') +
    '<button class="wr-tab add" id="wAdd">+ موضوع آخر</button></div>' +
    (list.filter(i => D.drafts[i]).length > 1 ? '<button class="btn ghost wide" id="wCopyAll">انسخ كل مقالات اليوم مع مواضيعها</button>' : '');
  box.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => { if (+b.dataset.i !== view) go(+b.dataset.i); }; });
  $('wAdd').onclick = showList;
  const all = $('wCopyAll');
  if (all) all.onclick = () => copy(todayTopics().filter(i => D.drafts[i]).map(i => 'Task: ' + DAYS[i].p + '\n\nMy essay:\n' + D.drafts[i]).join('\n\n----------\n\n'), 'نُسخت مقالات اليوم مع مواضيعها.');
}
function showList() { tick(); save(true); listing = true; renderList(); updateTimer(); }

/* ---------- open / close ---------- */
export function initWrite(helpers) {
  changed = register('write', { cloud, merge });
  $('wpPP').addEventListener('pointerdown', e => e.preventDefault());      // keeps the keyboard open
  $('wpPP').addEventListener('click', toggle);
  $('wrscroll').addEventListener('scroll', placePill, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => { fitScreen(); showCaret(); placePill(); });
    window.visualViewport.addEventListener('scroll', () => { fitScreen(); placePill(); });
  }
  H = Object.assign(H, helpers || {});
  $('wrOpen').addEventListener('click', () => open(nextDay()));
  $('wrBack').addEventListener('click', back);
  $('wrList').addEventListener('click', showList);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('write').hidden) back(); });
  // counts the time the screen was off, then goes on; a countdown that ended meanwhile shows as finished
  document.addEventListener('visibilitychange', () => { tick(); if (document.hidden) save(true); else { renderCard(); if (!$('write').hidden) askWake(); } });
  window.addEventListener('pagehide', () => { tick(); save(true); });
  renderCard();
}
const NOT_READY = {
  loading: 'جارٍ تحميل المواضيع…',
  out: 'سجّل الدخول لتظهر مواضيع الكتابة.',
  empty: 'لم تُضف مواضيع الكتابة إلى حسابك بعد.',
  error: 'تعذّر تحميل المواضيع. افتح التطبيق وأنت متصل بالإنترنت مرة واحدة.',
};
export function renderCard() {
  drawGoal($('wrGoal'), { days: allDays(D.days, D.others), goal: D.mins, what: 'كتابة', hint: 'افتح موضوع اليوم واضغط «ابدأ»، وأضف مواضيع أخرى متى شئت.' });
  if (STATUS !== 'ok') { $('wrCount').textContent = ''; $('wrTitle').textContent = 'تدرّب على كتابة المقالات'; $('wrSub').textContent = NOT_READY[STATUS]; $('wrBar').style.width = '0%'; return; }
  const n = Object.keys(D.done).length, k = nextDay(), d = DAYS[k];
  $('wrCount').textContent = n + ' من ' + DAYS.length;
  $('wrTitle').textContent = 'موضوع اليوم ' + d.n + ' من ' + DAYS.length;
  $('wrSub').textContent = TYPE[d.ty][0] + ' · ' + (THEMES[d.th] || d.th) + (D.drafts[k] ? ' · بدأت الكتابة' : '');
  $('wrBar').style.width = (n / DAYS.length * 100).toFixed(1) + '%';
}
function open(i) {
  if (STATUS !== 'ok') { H.toast(NOT_READY[STATUS], true); return; }
  $('write').hidden = false; document.body.style.overflow = 'hidden';
  fitScreen();
  renderDay(i); askWake();
}
function close() {
  leaveDay(); view = null; listing = false; $('wPill').hidden = true; $('write').hidden = true; $('write').removeAttribute('style'); document.body.style.overflow = '';
  releaseWake(); save(true); renderCard();
}
function back() { if (listing) { renderDay(view == null ? nextDay() : view); return; } close(); }
function leaveDay() { if (T.on) tick(); T.on = false; endRun('write'); save(true); }
// the timer was running when the phone closed the app: open that topic again, count the time since, and keep it running
let resumed = false;
function resumeRun() {
  if (resumed) return; resumed = true;
  const run = readRun('write'); if (!run) return;
  if (!DAYS[run.view]) { endRun('write'); return; }
  if ($('write').hidden || view !== run.view) open(run.view);
  T.extra = !!run.extra; T.on = true; T.last = run.at; tick(); updateTimer();
}

/* ---------- one day ---------- */
function renderDay(i) {
  if (T.on) { tick(); if (T.on) keepRun('write', Date.now(), { view: i, extra: T.extra }); }     // changing topic does not stop the timer
  view = i; listing = false; const d = DAYS[i], done = !!D.done[i];
  $('wrHead').textContent = 'الموضوع ' + d.n;
  const ty = TYPE[d.ty];
  $('wrbody').innerHTML =
    '<div class="sp-meta">' + PHASE[d.ph] + '</div>' +
    '<div class="wr-chips"><span class="chip">' + ty[0] + '</span><span class="chip">' + esc(THEMES[d.th] || d.th) + '</span></div>' +
    '<div class="card wr-task ltr">' + esc(d.p) + '</div>' +
    '<div id="wToday"></div>' +
    '<details class="wr-how"><summary>كيف أكتب هذا النوع؟</summary><p>' + ty[1] + '</p><p>في الامتحان الحقيقي عندك 40 دقيقة و250 كلمة على الأقل. في ' + D.mins + ' دقيقة اجعل هدفك 150 كلمة أولًا، ثم زِد مع الأيام.</p></details>' +
    '<div class="card wr-timer"><div class="sp-ring" id="wRing"><svg viewBox="0 0 120 120"><circle class="tr" cx="60" cy="60" r="52" fill="none" stroke-width="10"/><circle class="pr" id="wPr" cx="60" cy="60" r="52" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="0"/></svg><div class="lbl"><b class="num" id="wTime"></b><span id="wSub"></span></div></div>' +
    '<button class="btn wide" id="wGo"></button><div class="wr-tot num" id="wTot"></div></div>' +
    '<textarea id="wText" class="wr-text ltr" dir="ltr" spellcheck="false" autocorrect="off" autocomplete="off" autocapitalize="sentences" placeholder="Write your essay here…"></textarea>' +
    '<div class="wr-count"><span id="wWords" class="num"></span></div>' +
    '<div class="wr-copy"><button class="btn" id="wCopy">انسخ ما كتبت</button><button class="btn ghost" id="wCopyT">انسخ مع الموضوع</button></div>' +
    '<button class="sp-done" id="wDone" aria-pressed="' + done + '">' + (done ? '✓ أنهيت هذا الموضوع' : 'أنهيت هذا الموضوع') + '</button>' +
    '<div class="sp-nav">' + (i > 0 ? '<button id="wPrev">الموضوع السابق</button>' : '<span></span>') + (i < DAYS.length - 1 ? '<button class="pri" id="wNext">الموضوع التالي</button>' : '<span></span>') + '</div>';
  const ta = $('wText');
  ta.value = D.drafts[i] || '';
  const count = () => { const n = words(ta.value); $('wWords').textContent = n + (n === 1 ? ' كلمة' : ' كلمة') + (n >= 250 ? ' · وصلت إلى طول الامتحان' : n >= 150 ? ' · تجاوزت 150' : ''); };
  // measuring needs the box to shrink for a moment, so the screen's place is put back after it
  const fit = () => { const sc = $('wrscroll'), y = sc.scrollTop; ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, 260) + 'px'; sc.scrollTop = y; };
  count(); requestAnimationFrame(fit);
  ta.addEventListener('wr-sync', () => { count(); fit(); });
  ta.addEventListener('input', () => { if (ta.value) D.drafts[i] = ta.value; else delete D.drafts[i]; D.draftAt[i] = Date.now(); save(); count(); fit(); renderToday(); showCaret(); });
  ['focus', 'click', 'keyup'].forEach(ev => ta.addEventListener(ev, () => setTimeout(showCaret, ev === 'focus' ? 350 : 0)));
  $('wGo').onclick = () => { toggle(); if (T.on) ta.focus({ preventScroll: document.activeElement === ta }); };
  $('wCopy').onclick = () => copy(ta.value, 'نُسخ ما كتبته. الصقه في تطبيق التصحيح.');
  $('wCopyT').onclick = () => copy('Task: ' + d.p + '\n\nMy essay:\n' + ta.value, 'نُسخ الموضوع مع مقالتك. الصقهما في تطبيق التصحيح.');
  $('wDone').onclick = () => {
    if (D.done[i]) { delete D.done[i]; D.off[i] = Date.now(); } else { D.done[i] = Date.now(); delete D.off[i]; }
    save(true); const b = $('wDone'); b.setAttribute('aria-pressed', !!D.done[i]); b.textContent = D.done[i] ? '✓ أنهيت هذا الموضوع' : 'أنهيت هذا الموضوع';
    if (D.done[i]) H.toast('أحسنت! سُجّل الموضوع ' + d.n + ' منتهيًا.');
  };
  const prev = $('wPrev'), next = $('wNext');
  if (prev) prev.onclick = () => go(i - 1);
  if (next) next.onclick = () => go(i + 1);
  $('wrscroll').scrollTop = 0;
  renderToday();
  updateTimer();
}
function go(i) { renderDay(i); }
async function copy(text, ok) {
  if (!text.trim()) { H.toast('لم تكتب شيئًا بعد.', true); return; }
  try { await navigator.clipboard.writeText(text); H.toast(ok); }
  catch (e) {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); let done = false; try { done = document.execCommand('copy'); } catch (x) {}
    t.remove(); H.toast(done ? ok : 'تعذّر النسخ. حدّد النص بإصبعك وانسخه.', !done);
  }
}

/* ---------- sync with the account ---------- */
function cloud() {
  return { v: 1, cur: D.cur || null, done: D.done, off: D.off, drafts: D.drafts, draftAt: D.draftAt, used: D.used, usedAt: D.usedAt, mins: D.mins, minsAt: D.minsAt, days: Object.assign({}, D.others, { [D.dev]: D.days }) };
}
function merge(r) {
  if (r.cur && (!D.cur || r.cur.k > D.cur.k)) D.cur = r.cur;
  for (const i of new Set([...Object.keys(r.done || {}), ...Object.keys(r.off || {})])) {
    const on = Math.max(D.done[i] || 0, (r.done || {})[i] || 0), off = Math.max(D.off[i] || 0, (r.off || {})[i] || 0);
    if (on > off) { D.done[i] = on; delete D.off[i]; } else { D.off[i] = off; delete D.done[i]; }
  }
  for (const [i, at] of Object.entries(r.draftAt || {})) {
    const mine = D.drafts[i] || '', theirs = (r.drafts || {})[i] || '', myAt = D.draftAt[i] || 0;
    // time stamp 1 = old work never yet matched with the account; 2 or more = already shared
    if (mine === theirs) { D.draftAt[i] = Math.max(myAt, at, 2); continue; }
    if ((at === 1 || myAt === 1) && mine && theirs) {          // two different drafts of one topic: keep both
      D.drafts[i] = mine.includes(theirs) ? mine : theirs.includes(mine) ? theirs : theirs + '\n\n----------\n\n' + mine;
      D.draftAt[i] = Date.now();
    } else if (at > myAt) {
      if (theirs) D.drafts[i] = theirs; else delete D.drafts[i];
      D.draftAt[i] = at;
    }
  }
  for (const [i, at] of Object.entries(r.usedAt || {})) if (at > (D.usedAt[i] || 0) || (at === 1 && D.usedAt[i] === 1 && (r.used || {})[i] > D.used[i])) { D.used[i] = (r.used || {})[i] || 0; D.usedAt[i] = at; }
  if ((r.minsAt || 0) > D.minsAt || ((r.minsAt || 0) === D.minsAt && r.mins > D.mins && D.minsAt)) { D.mins = r.mins; D.minsAt = r.minsAt; }
  for (const [dev, days] of Object.entries(r.days || {})) {
    if (dev === D.dev) { for (const [k, v] of Object.entries(days)) if (D.days[k] === undefined) D.days[k] = v; }
    else D.others[dev] = Object.assign({}, D.others[dev], days);
  }
  try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {}
  renderCard();
  if ($('write').hidden || STATUS !== 'ok') return;
  if (listing) { const y = $('wrscroll').scrollTop; renderList(); requestAnimationFrame(() => { $('wrscroll').scrollTop = y; }); return; }
  const ta = $('wText'), text = D.drafts[view] || '';
  if (ta && ta.value !== text) { ta.value = text; ta.dispatchEvent(new Event('wr-sync')); }
  const b = $('wDone'); if (b) { b.setAttribute('aria-pressed', !!D.done[view]); b.textContent = D.done[view] ? '✓ أنهيت هذا الموضوع' : 'أنهيت هذا الموضوع'; }
  renderToday();
  updateTimer();
}

/* ---------- all days ---------- */
function renderList() {
  $('wrHead').textContent = 'كل المواضيع';
  let h = '<div class="card sp-goal"><span>مدة الكتابة في اليوم</span><div class="step"><button id="wmM" aria-label="أنقص المدة">−</button><b class="num" id="wmV">' + D.mins + ' د</b><button id="wmP" aria-label="زد المدة">+</button></div></div>';
  h += '<p class="sp-tip">رتّبت المواضيع على أربع مراحل تزداد صعوبة. وفي كل مرحلة يتغيّر نوع المقالة كل يوم، ولا يتكرّر المجال نفسه قبل أسبوع.</p>';
  let ph = 0;
  h += '<div class="sp-list">';
  DAYS.forEach((d, i) => {
    if (d.ph !== ph) { ph = d.ph; h += '<div class="sp-grp">' + PHASE[ph] + '</div>'; }
    h += '<button class="sp-row wr-row' + (i === nextDay() ? ' cur' : '') + '" data-i="' + i + '"><span class="dn num">' + d.n + '</span><span class="nm ltr">' + esc(d.p) + '</span>' + (D.done[i] ? '<span class="ck">✓</span>' : D.drafts[i] ? '<span class="ct">بدأت</span>' : '') + '</button>';
  });
  h += '</div>';
  $('wrbody').innerHTML = h;
  const setM = x => { D.mins = Math.min(60, Math.max(5, D.mins + x)); D.minsAt = Date.now(); save(); $('wmV').textContent = D.mins + ' د'; renderCard(); updateTimer(); };
  $('wmM').onclick = () => setM(-5); $('wmP').onclick = () => setM(5);
  $('wrbody').querySelectorAll('.wr-row').forEach(b => { b.onclick = () => go(+b.dataset.i); });
  const cur = $('wrbody').querySelector('.wr-row.cur');
  requestAnimationFrame(() => { $('wrscroll').scrollTop = cur ? cur.offsetTop - 120 : 0; });
}

async function askWake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { wake = null; } }
function releaseWake() { try { if (wake) wake.release(); } catch (e) {} wake = null; }
