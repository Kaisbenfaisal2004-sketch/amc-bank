// Speaking practice (IELTS-style): pick a part and a topic and answer out loud, against a daily speaking-time goal.
// The questions live in the owner's Firebase account (library/_speaking), like the books — never in these public files.
// Progress and speaking time are kept on the device and synced through the account (progress.js).

import { register } from './progress.js';
import { drawGoal, allDays } from './goalcard.js';

const LS = 'kais_speak_v1';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad = n => String(n).padStart(2, '0');
const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + pad(s % 60); };
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const PREP = 60, TALK = 120, MIN_TALK = 60;
// talking needs no touching, so the idle stop is longer than the reader's; half of the untouched time is taken back
const IDLE_MS = 8 * 60 * 1000, IDLE_REFUND = 240;
const GROUP_AR = { 'People': 'أشخاص', 'Places': 'أماكن', 'Objects': 'أشياء', 'Events and experiences': 'أحداث وتجارب', 'Activities and hobbies': 'أنشطة وهوايات', 'Media and learning': 'كتب وإعلام وتعلّم', 'Plans and ideas': 'خطط وأفكار' };
const PART_TIP = {
  1: 'أسئلة قصيرة عنك وعن حياتك. أجب بجملتين أو ثلاث، وأضف سببًا أو مثالًا. نحو 20 إلى 30 ثانية لكل سؤال.',
  2: 'بطاقة فيها موضوع واحد. عندك دقيقة للتحضير، ثم تتكلم وحدك من دقيقة إلى دقيقتين، وتمرّ على النقاط الثلاث.',
  3: 'نقاش في أفكار عامة. قل رأيك، ثم السبب، ثم مثالًا. نحو دقيقة لكل سؤال.',
};
const HINT = { 1: 'أجب بصوت مسموع، بجملتين أو ثلاث (20 إلى 30 ثانية).', 3: 'أجب بصوت مسموع: رأيك، ثم السبب، ثم مثال (نحو دقيقة).' };
const ICON_PAUSE = '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1"/><rect x="8.5" y="1" width="3.5" height="12" rx="1"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.5v11l9.5-5.5z"/></svg>';

// topics as flat lists: { id, name, group?, items:[{id, q} | {id, cue, pts, end}] }
let TOPICS = null, ALL_IDS = [], STATUS = 'loading';   // loading | ok | empty | out | error
export function setSpeakData(d, why) {
  if (d && d.p1 && d.p2 && d.p3) {
    const qs = (k, list) => list.map(({ t, q }) => ({ id: k + '-' + slug(t), name: t, items: q.map((x, i) => ({ id: k + '-' + slug(t) + '-' + i, q: x })) }));
    TOPICS = {
      1: qs('p1', d.p1.topics || []),
      3: qs('p3', d.p3.topics || []),
      2: (d.p2.groups || []).flatMap(({ g, ar, cards }) => cards.map(({ c, p, e }) => {
        const id = 'p2-' + slug(c);
        return { id, name: c, group: g, groupAr: ar || GROUP_AR[g] || g, items: [{ id, cue: c, pts: p, end: e }] };
      })),
    };
    ALL_IDS = [1, 2, 3].flatMap(p => TOPICS[p].flatMap(t => t.items.map(x => x.id)));
    STATUS = 'ok';
  } else {
    TOPICS = null; ALL_IDS = [];
    STATUS = why || (d ? 'empty' : 'error');
    if (!$('speak').hidden) close();
  }
  renderCard();
}

let D = { done: {}, part: 1, goal: 30, days: {} };
try { const r = JSON.parse(localStorage.getItem(LS)); if (r && typeof r === 'object') D = Object.assign(D, r); } catch (e) {}
D.days = D.days || {}; D.goal = D.goal || 30;
// days = seconds spoken on this device; others = the same for every other device, from the account
D.off = D.off || {}; D.others = D.others || {};
D.dev = D.dev || Math.random().toString(36).slice(2, 10);
if (!D.goalAt) D.goalAt = D.goal === 30 ? 0 : 1;
let saveT = 0;
let changed = () => {};
const save = (now) => { changed(); const w = () => { try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} }; clearTimeout(saveT); if (now) w(); else saveT = setTimeout(w, 800); };

let H = { toast: () => {}, chime: () => {} };
let view = null;           // null = list; else { part, ti, qi }
let loop = 0, wake = null;

/* ---------- daily speaking timer ---------- */
const T = { on: false, started: false, idle: false, lastAct: Date.now(), lastTick: Date.now() };
const today = () => { const k = dayKey(); return Object.values(D.others).reduce((a, d) => a + (d[k] || 0), D.days[k] || 0); };
function tick() {
  const now = Date.now(), dt = Math.min(5, (now - T.lastTick) / 1000); T.lastTick = now;
  if ($('speak').hidden || document.hidden || !T.on || T.idle) return;
  if (now - T.lastAct > IDLE_MS) {
    T.idle = true; const k = dayKey(); D.days[k] = Math.max(0, (D.days[k] || 0) - IDLE_REFUND); save(true); updateTimer(); return;
  }
  const before = today(), k = dayKey(); D.days[k] = (D.days[k] || 0) + dt;
  const goal = D.goal * 60;
  if (before < goal && before + dt >= goal) { H.toast('أتممت هدف المحادثة اليوم: ' + D.goal + ' دقيقة. أحسنت!'); H.chime(); save(true); }
  else save();
  updateTimer();
}
setInterval(tick, 1000);
function activity() { T.lastAct = Date.now(); if (T.idle && T.on) { T.idle = false; T.lastTick = Date.now(); updateTimer(); } }
function startTimer() { if (T.on && !T.idle) return; T.on = true; T.started = true; T.idle = false; T.lastAct = T.lastTick = Date.now(); updateTimer(); }
function pauseTimer() { if (!T.on) return; T.on = false; save(true); updateTimer(); }
function updateTimer() {
  const secs = Math.floor(today()), goal = D.goal * 60, done = secs >= goal;
  $('sTime').textContent = mmss(secs);
  $('sPr').style.strokeDashoffset = (94.25 * (1 - Math.min(1, secs / goal))).toFixed(2);
  const t = $('sTimer'); t.classList.toggle('done', done);
  const isP = !T.on || T.idle; t.classList.toggle('paused', isP);
  $('sPP').innerHTML = isP ? ICON_PLAY : ICON_PAUSE;
  $('sPP').setAttribute('aria-label', isP ? 'شغّل مؤقت المحادثة' : 'أوقف مؤقت المحادثة مؤقتًا');
  $('sSub').textContent = T.idle ? 'متوقف · المس للمتابعة' : (!T.on && !T.started) ? 'اضغط للبدء' : !T.on ? 'متوقف' : done ? 'تم الهدف' : '/ ' + D.goal + ':00';
}

/* ---------- Part 2 phases ---------- */
const P = { phase: 'idle', t0: 0, warned: false, secs: 0 };   // idle | prep | talk | done

/* ---------- open / close ---------- */
export function initSpeak(helpers) {
  changed = register('speak', { cloud, merge });
  H = Object.assign(H, helpers || {});
  $('spkOpen').addEventListener('click', open);
  $('spBack').addEventListener('click', back);
  $('sPP').addEventListener('click', e => { e.stopPropagation(); if (!T.on || T.idle) startTimer(); else pauseTimer(); });
  ['touchstart', 'pointerdown', 'keydown'].forEach(ev => $('speak').addEventListener(ev, activity, { passive: true }));
  $('spscroll').addEventListener('scroll', activity, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('speak').hidden) back(); });
  document.addEventListener('visibilitychange', () => {
    T.lastTick = Date.now();
    if (document.hidden) { save(true); if (!$('speak').hidden) leaveAppMidCard(); }
    else { T.lastAct = Date.now(); renderCard(); if (!$('speak').hidden) askWake(); }
  });
  window.addEventListener('pagehide', () => save(true));
  renderCard();
}
const NOT_READY = {
  loading: 'جارٍ تحميل الأسئلة…',
  out: 'سجّل الدخول لتظهر أسئلة المحادثة.',
  empty: 'لم تُضف الأسئلة إلى حسابك بعد. أضف ملفها من «إضافة رواية أو أسئلة» في الأسفل.',
  error: 'تعذّر تحميل الأسئلة. افتح التطبيق وأنت متصل بالإنترنت مرة واحدة.',
};
export function renderCard() {
  drawGoal($('spkGoal'), { days: allDays(D.days, D.others), goal: D.goal, what: 'محادثة', hint: 'اضغط زر المؤقت حين تبدأ الكلام.' });
  if (STATUS !== 'ok') { $('spkCount').textContent = ''; $('spkSub').textContent = NOT_READY[STATUS]; $('spkBar').style.width = '0%'; return; }
  const n = ALL_IDS.filter(id => D.done[id]).length, tot = ALL_IDS.length;
  $('spkCount').textContent = n ? 'تدرّبت على ' + n + ' من ' + tot : tot + ' سؤالًا';
  $('spkSub').textContent = 'اختر جزءًا وموضوعًا، وأجب بصوت مسموع.';
  $('spkBar').style.width = (n / tot * 100).toFixed(1) + '%';
}
function open() {
  if (STATUS !== 'ok') { H.toast(NOT_READY[STATUS], true); return; }
  $('speak').hidden = false; document.body.style.overflow = 'hidden';
  // straight back to the last question; the back arrow leads to the list of topics
  const at = lastPlace();
  if (at) { D.part = at[0]; go(...at); } else { view = null; renderList(); }
  updateTimer(); askWake();
}
// the last question shown on any device; before that was recorded, the last one marked as practised
function lastPlace() {
  const done = Object.keys(D.done).sort((a, b) => D.done[b] - D.done[a])[0];
  const id = (D.last && D.last.id) || done;
  if (!id) return null;
  for (const part of [1, 2, 3]) for (let ti = 0; ti < TOPICS[part].length; ti++) {
    const qi = TOPICS[part][ti].items.findIndex(x => x.id === id);
    if (qi >= 0) return [part, ti, qi];
  }
  return null;
}
function close() {
  leaveItem(); pauseTimer(); $('speak').hidden = true; document.body.style.overflow = '';
  releaseWake(); save(true); renderCard();
}
function back() { if (view) { leaveItem(); view = null; renderList(); } else close(); }
function leaveItem() { clearInterval(loop); loop = 0; P.phase = 'idle'; }
// leaving the app in the middle of a Part 2 card: stop its clock where it is
function leaveAppMidCard() {
  if (!view || view.part !== 2) return;
  const it = TOPICS[2][view.ti].items[0];
  if (P.phase === 'talk') endTalk(it);
  else if (P.phase === 'prep') { clearInterval(loop); loop = 0; P.phase = 'idle'; renderP2(it); }
}

/* ---------- list ---------- */
function topicDone(t) { return t.items.filter(x => D.done[x.id]).length; }
function renderList() {
  const part = D.part;
  $('spTitle').textContent = 'المحادثة';
  let h = '<div class="seg three sp-parts" id="spParts">' + [1, 2, 3].map(p => '<button data-p="' + p + '" aria-pressed="' + (p === part) + '">الجزء ' + p + '</button>').join('') + '</div>';
  const ids = TOPICS[part].flatMap(t => t.items.map(x => x.id)), dn = ids.filter(id => D.done[id]).length;
  h += '<p class="sp-tip">' + PART_TIP[part] + '</p>';
  h += '<div class="sp-prog"><div class="pbar"><u style="width:' + (dn / ids.length * 100).toFixed(1) + '%"></u></div><span>' + dn + ' من ' + ids.length + '</span></div>';
  h += '<button class="btn wide" id="spRand">' + (part === 2 ? 'بطاقة عشوائية' : 'سؤال عشوائي') + ' لم تتدرّب عليه</button>';
  let group = null;
  h += '<div class="sp-list">';
  TOPICS[part].forEach((t, ti) => {
    if (part === 2 && t.group !== group) { group = t.group; h += '<div class="sp-grp">' + esc(t.groupAr) + '</div>'; }
    const d = topicDone(t), all = d === t.items.length;
    h += '<button class="sp-row" data-t="' + ti + '"><span class="nm ltr">' + esc(t.name) + '</span>' +
      (part === 2 ? (all ? '<span class="ck">✓</span>' : '') : '<span class="ct num' + (all ? ' all' : '') + '">' + (all ? '✓ ' : '') + d + '/' + t.items.length + '</span>') + '</button>';
  });
  h += '</div>';
  h += '<div class="card sp-goal"><span>هدفي اليومي في المحادثة</span><div class="step"><button id="sgM" aria-label="أنقص الهدف">−</button><b class="num" id="sgV">' + D.goal + ' د</b><button id="sgP" aria-label="زد الهدف">+</button></div></div>';
  h += '<p class="sp-tip">اضغط زر المؤقت في الأسفل حين تبدأ الكلام، وأوقفه حين تتوقف. وإذا لم تلمس الشاشة 8 دقائق يتوقف وحده، ولا يحسب نصف تلك المدة، ثم يكمل حين تلمس الشاشة.</p>';
  $('spbody').innerHTML = h;
  $('spscroll').scrollTop = 0;
  $('spParts').onclick = e => { const b = e.target.closest('button'); if (!b) return; D.part = +b.dataset.p; save(); renderList(); };
  const setGoal = d => { D.goal = Math.min(120, Math.max(5, D.goal + d)); D.goalAt = Date.now(); save(); $('sgV').textContent = D.goal + ' د'; updateTimer(); renderCard(); };
  $('sgM').onclick = () => setGoal(-5); $('sgP').onclick = () => setGoal(5);
  $('spRand').onclick = () => {
    const pool = [];
    TOPICS[part].forEach((t, ti) => t.items.forEach((x, qi) => { if (!D.done[x.id]) pool.push([ti, qi]); }));
    if (!pool.length) { H.toast('تدرّبت على كل أسئلة هذا الجزء. أحسنت!'); return; }
    const [ti, qi] = pool[Math.floor(Math.random() * pool.length)];
    go(part, ti, qi);
  };
  $('spbody').querySelectorAll('.sp-row').forEach(b => {
    b.onclick = () => {
      const t = TOPICS[part][+b.dataset.t];
      const first = t.items.findIndex(x => !D.done[x.id]);
      go(part, +b.dataset.t, first < 0 ? 0 : first);
    };
  });
}
function go(part, ti, qi) {
  leaveItem(); view = { part, ti, qi }; renderItem(); $('spscroll').scrollTop = 0;
  D.last = { id: TOPICS[part][ti].items[qi].id, at: Date.now() }; save(true);
}

/* ---------- practice ---------- */
function mark(id, on) {
  if (on) { D.done[id] = Date.now(); delete D.off[id]; } else { delete D.done[id]; D.off[id] = Date.now(); }
  save();
}

/* ---------- sync with the account ---------- */
function cloud() {
  return { v: 1, last: D.last || null, done: D.done, off: D.off, goal: D.goal, goalAt: D.goalAt, days: Object.assign({}, D.others, { [D.dev]: D.days }) };
}
function merge(r) {
  if (r.last && r.last.at > ((D.last && D.last.at) || 0)) D.last = r.last;
  for (const id of new Set([...Object.keys(r.done || {}), ...Object.keys(r.off || {})])) {
    const on = Math.max(D.done[id] || 0, (r.done || {})[id] || 0), off = Math.max(D.off[id] || 0, (r.off || {})[id] || 0);
    if (on > off) { D.done[id] = on; delete D.off[id]; } else { D.off[id] = off; delete D.done[id]; }
  }
  if ((r.goalAt || 0) > D.goalAt || ((r.goalAt || 0) === D.goalAt && r.goal > D.goal && D.goalAt)) { D.goal = r.goal; D.goalAt = r.goalAt; }
  for (const [dev, days] of Object.entries(r.days || {})) {
    if (dev === D.dev) { for (const [k, v] of Object.entries(days)) if (D.days[k] === undefined) D.days[k] = v; }
    else D.others[dev] = Object.assign({}, D.others[dev], days);
  }
  try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {}
  renderCard();
  if ($('speak').hidden || STATUS !== 'ok') return;
  updateTimer();
  if (view) renderDone(TOPICS[view.part][view.ti].items[view.qi].id);
  else { const y = $('spscroll').scrollTop; renderList(); $('spscroll').scrollTop = y; }
}
function renderItem() {
  const { part, ti, qi } = view, t = TOPICS[part][ti], it = t.items[qi];
  $('spTitle').textContent = 'الجزء ' + part;
  let h = '';
  if (part === 2) {
    h += '<div class="sp-meta">' + esc(t.groupAr) + ' · البطاقة ' + (ti + 1) + ' من ' + TOPICS[2].length + '</div>';
    h += '<div class="card sp-cue ltr"><p class="c">' + esc(it.cue) + '</p><p class="s">You should say:</p><ul>' + it.pts.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul><p class="e">' + esc(it.end) + '</p></div>';
    h += '<div class="card sp-rec" id="spRec"></div>';
  } else {
    h += '<div class="sp-meta"><span class="ltr">' + esc(t.name) + '</span> · السؤال ' + (qi + 1) + ' من ' + t.items.length + '</div>';
    h += '<div class="card sp-q ltr">' + esc(it.q) + '</div>';
    h += '<p class="sp-tip">' + HINT[part] + '</p>';
  }
  const done = !!D.done[it.id];
  h += '<button class="sp-done" id="spDone" aria-pressed="' + done + '">' + (done ? '✓ تدرّبت عليه' : 'علّمه: تدرّبت عليه') + '</button>';
  const last = qi === t.items.length - 1, lastT = ti === TOPICS[part].length - 1;
  const firstAll = qi === 0 && ti === 0;
  h += '<div class="sp-nav">' + (firstAll ? '<span></span>' : '<button id="spPrev">السابق</button>') +
    (last && lastT ? '<button class="pri" id="spList">كل المواضيع</button>' : '<button class="pri" id="spNext">' + (part === 2 ? 'البطاقة التالية' : last ? 'الموضوع التالي' : 'السؤال التالي') + '</button>') + '</div>';
  $('spbody').innerHTML = h;
  $('spDone').onclick = () => { mark(it.id, !D.done[it.id]); renderDone(it.id); };
  // moving on while the timer runs means the question was answered
  const answered = () => { if (part !== 2 && T.on && !T.idle && !D.done[it.id]) mark(it.id, true); };
  const prev = $('spPrev'), next = $('spNext'), list = $('spList');
  if (prev) prev.onclick = () => qi > 0 ? go(part, ti, qi - 1) : go(part, ti - 1, TOPICS[part][ti - 1].items.length - 1);
  if (next) next.onclick = () => { answered(); last ? go(part, ti + 1, 0) : go(part, ti, qi + 1); };
  if (list) list.onclick = () => { answered(); back(); };
  if (part === 2) renderP2(it);
}
function renderDone(id) {
  const b = $('spDone'); if (!b) return; const on = !!D.done[id];
  b.setAttribute('aria-pressed', on); b.textContent = on ? '✓ تدرّبت عليه' : 'علّمه: تدرّبت عليه';
}

// Part 2: one minute to prepare, then up to two minutes of talking
function renderP2(it) {
  const box = $('spRec'); if (!box) return;
  clearInterval(loop); loop = 0;
  if (P.phase === 'idle') {
    box.innerHTML = '<div class="sp-st">اقرأ البطاقة. حين تضغط «ابدأ» تبدأ دقيقة التحضير، ثم دقيقتا الكلام.</div>' +
      '<button class="btn wide" id="spGo">ابدأ: دقيقة للتحضير</button>';
    $('spGo').onclick = () => { startTimer(); P.phase = 'prep'; P.t0 = Date.now(); renderP2(it); };
    return;
  }
  if (P.phase === 'prep') {
    box.innerHTML = '<div class="sp-st">حضّر أفكارك. اكتب كلمات قليلة على ورقة إن أردت.</div>' + ring('spRing', 'prep') +
      '<button class="btn wide ghost" id="spSkip">جاهز، ابدأ الكلام الآن</button>';
    const step = () => {
      const left = PREP - (Date.now() - P.t0) / 1000;
      setRing('spRing', left / PREP, mmss(Math.ceil(left)), 'باقي للتحضير');
      if (left <= 0) startTalk(it);
    };
    step(); loop = setInterval(step, 250);
    $('spSkip').onclick = () => startTalk(it);
    return;
  }
  if (P.phase === 'talk') {
    box.innerHTML = '<div class="sp-st talk" id="spSt">تكلّم الآن بصوت مسموع، حتى دقيقتين</div>' + ring('spRing', 'talk') +
      '<button class="btn wide" id="spEnd">أنهيت الكلام</button>';
    const step = () => {
      const el = (Date.now() - P.t0) / 1000;
      setRing('spRing', Math.min(1, el / TALK), mmss(el), 'من 2:00');
      if (el >= MIN_TALK && !P.warned) { P.warned = true; const s = $('spSt'); if (s) s.textContent = 'تجاوزت دقيقة. أكمل حتى الدقيقتين إن استطعت.'; }
      if (el >= TALK) { H.chime(); endTalk(it); }
    };
    step(); loop = setInterval(step, 250);
    $('spEnd').onclick = () => endTalk(it);
    return;
  }
  const secs = P.secs;
  box.innerHTML = '<div class="sp-st">تكلّمت <b class="num">' + mmss(secs) + '</b>' + (secs < MIN_TALK ? '. حاول في المرة القادمة أن تصل إلى دقيقة على الأقل.' : secs >= TALK - 1 ? '. ممتاز، وصلت إلى الدقيقتين.' : '. جيد. حاول أن تصل إلى الدقيقتين.') + '</div>' +
    '<button class="btn wide ghost" id="spAgain">أعد المحاولة</button>';
  $('spAgain').onclick = () => { P.phase = 'idle'; renderP2(it); };
}
function startTalk(it) {
  clearInterval(loop); loop = 0; H.chime(); startTimer();
  P.phase = 'talk'; P.warned = false; P.t0 = Date.now();
  if (view && view.part === 2) renderP2(it);
}
function endTalk(it) {
  clearInterval(loop); loop = 0;
  P.secs = (Date.now() - P.t0) / 1000; P.phase = 'done';
  if (P.secs >= 30) { mark(it.id, true); renderDone(it.id); }
  if (view && view.part === 2) renderP2(it);
}
function ring(id, kind) {
  return '<div class="sp-ring ' + kind + '" id="' + id + '"><svg viewBox="0 0 120 120"><circle class="tr" cx="60" cy="60" r="52" fill="none" stroke-width="10"/><circle class="pr" cx="60" cy="60" r="52" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg><div class="lbl"><b class="num"></b><span></span></div></div>';
}
function setRing(id, frac, big, small) {
  const r = $(id); if (!r) return;
  r.querySelector('.pr').style.strokeDashoffset = (326.7 * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1);
  r.querySelector('b').textContent = big; r.querySelector('span').textContent = small;
}

async function askWake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { wake = null; } }
function releaseWake() { try { if (wake) wake.release(); } catch (e) {} wake = null; }
