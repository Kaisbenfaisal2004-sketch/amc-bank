// شروح قيس — lessons app. Local-first: every lesson is kept on the device (Firestore's on-device cache),
// progress is kept in localStorage and synced to the owner's Firebase account whenever the internet is available.
import { createStore } from './store.js';
import { applyTheme } from './theme.js';
import { hasPage, putPage, deletePage, prunePages, clearPages } from './pages.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS_STATE = 'kais_lessons_v1', LS_LIST = 'kais_lessons_list', LS_VER = 'kais_lessons_cached', LS_OPEN = 'kais_lessons_lastopen';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const byName = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

/* ---------- state ---------- */
const blank = () => ({ v: 1, items: {}, ui: { open: null } });
let S = Object.assign(blank(), lsGet(LS_STATE, {}));
S.items = S.items || {}; S.ui = S.ui || { open: null };
let localT = 0;
function saveLocal(now) {
  const w = () => lsSet(LS_STATE, S);
  clearTimeout(localT); if (now) w(); else localT = setTimeout(w, 600);
}
const item = id => S.items[id] || (S.items[id] = { done: {}, total: 0, last: 0, pos: 0, at: 0 });

/* ---------- account + sync ---------- */
let store = null, user = null, writing = false, again = false, pushT = 0, firstServer = false;
function setSync(mode) {
  const el = $('sync');
  el.classList.toggle('on', mode === 'on');
  el.querySelector('span').textContent = mode === 'on' ? 'محفوظ في حسابك' : mode === 'wait' ? 'سيُرفع حين يعود الإنترنت' : mode === 'off' ? 'بدون إنترنت · تقدّمك محفوظ على هذا الجهاز' : 'محفوظ على هذا الجهاز';
}
// each lesson's progress travels as one unit: the newer copy wins
function merge(r) {
  if (!r || typeof r !== 'object') return false;
  let changed = false;
  for (const [id, it] of Object.entries(r.items || {})) {
    if (!it || typeof it !== 'object') continue;
    const mine = S.items[id];
    if (!mine || (it.at || 0) > (mine.at || 0)) { S.items[id] = Object.assign({ done: {} }, it); changed = true; }
  }
  return changed;
}
async function push() {
  if (!store || !user) return;
  if (writing) { again = true; return; }
  writing = true;
  try {
    const p = store.writeState(JSON.parse(JSON.stringify({ v: 1, items: S.items })));
    if (!navigator.onLine) setSync('wait');
    await p; setSync('on');
  } catch (e) { setSync('local'); }
  finally { writing = false; if (again) { again = false; push(); } }
}
function schedulePush(ms = 2000) { clearTimeout(pushT); pushT = setTimeout(push, ms); }

async function start() {
  LIST = lsGet(LS_LIST, null); renderHome();
  try { store = await createStore(); } catch (e) { store = null; }
  if (!store) { showSignedOut('تعذّر تشغيل الحفظ في الحساب. أعد فتح التطبيق وأنت متصل بالإنترنت مرة واحدة.'); return; }
  store.onUser(async u => {
    user = u;
    if (!u) { clearPages(); showSignedOut(); return; }
    $('signin').hidden = true; $('accIn').hidden = false; $('accWho').textContent = u.email || '';
    watchState();
    if (!navigator.onLine) setSync('off');
    // ask the browser to keep this app's saved lessons (Safari may otherwise clear a site's data after days without a visit)
    keepForGood().then(() => { if (lastKept) showKept(lastKept[0], lastKept[1]); });
    await refreshList();
  });
}
function watchState() {
  firstServer = false;
  store.watchState((data, meta) => {
    if (meta.error) { setSync('local'); return; }
    if (data && merge(data)) { saveLocal(); renderHome(); }
    if (!meta.fromCache) { setSync(meta.pending ? 'wait' : 'on'); if (!firstServer) { firstServer = true; push(); } }
  });
}
function showSignedOut(msg) {
  user = null; LIST = null;
  $('signin').hidden = false; $('accIn').hidden = true; setSync('local');
  $('monitor').hidden = true; monitorKey = '';
  $('list').innerHTML = '<div class="empty">' + esc(msg || 'سجّل الدخول لتظهر شروحك.') + '</div>';
}
$('sForm').addEventListener('submit', async e => {
  e.preventDefault();
  const em = $('sEmail').value.trim(), pw = $('sPass').value, err = $('sErr');
  err.hidden = true;
  if (!em || pw.length < 6) { err.textContent = 'اكتب البريد وكلمة المرور (6 أحرف على الأقل).'; err.hidden = false; return; }
  $('sBtn').disabled = true; $('sBtn').textContent = 'جارٍ الدخول…';
  try { await store.signIn(em, pw); $('sPass').value = ''; }
  catch (x) {
    const c = (x && x.code) || '';
    err.textContent = /network/.test(c) ? 'لا يوجد اتصال بالإنترنت. الدخول أول مرة يحتاج إنترنت.'
      : /invalid|wrong-password|user-not-found/.test(c) ? 'البريد أو كلمة المرور غير صحيحة.'
      : /too-many/.test(c) ? 'محاولات كثيرة. انتظر قليلًا ثم جرّب.' : 'تعذّر الدخول (' + c + ').';
    err.hidden = false;
  } finally { $('sBtn').disabled = false; $('sBtn').textContent = 'دخول'; }
});
$('sReset').addEventListener('click', async () => {
  const em = $('sEmail').value.trim(), err = $('sErr');
  if (!em) { err.textContent = 'اكتب بريدك أولًا، ثم اضغط «نسيت كلمة المرور».'; err.hidden = false; return; }
  try { await store.resetPassword(em); err.textContent = 'أرسلنا رابط تغيير كلمة المرور إلى بريدك.'; }
  catch (x) { err.textContent = 'تعذّر الإرسال. تأكد من البريد والاتصال.'; }
  err.hidden = false;
});
$('sOut').addEventListener('click', async () => { await push(); try { await store.signOut(); } catch (e) {} clearPages(); });

/* ---------- list of lessons ---------- */
let LIST = null; const PAGES = {};
async function refreshList() {
  try {
    LIST = await store.listLessons();
    lsSet(LS_LIST, LIST);
  } catch (e) {
    const deniedErr = e && /permission-denied/.test(e.code || '');
    if (!LIST) {
      $('list').innerHTML = '<div class="empty">' + (deniedErr
        ? 'رفض Firebase فتح الشروح، لأن قواعد Firestore لم تُحدَّث بعد. الصق القواعد الجديدة في Firebase واضغط Publish، ثم ارجع إلى هنا.'
        : 'تعذّر تحميل الشروح. افتح التطبيق وأنت متصل بالإنترنت مرة واحدة.') + '</div>';
      return;
    }
  }
  renderHome();
  prefetch();
}
// keep every lesson on the device as one ready page (pages.js), so it opens at once and without internet
let prefetching = false;
// ask the browser to keep this app's saved content for good: without this, the device may clear a site's data
// when storage runs low (or Safari after days without a visit). Asked again on every start, since the browser may agree later.
let durable = null;
async function keepForGood() {
  try {
    if (!navigator.storage || !navigator.storage.persist) { durable = false; return; }
    durable = (navigator.storage.persisted && await navigator.storage.persisted()) || await navigator.storage.persist();
  } catch (e) { durable = false; }
}
function guardText() {
  if (durable === true) return ' وهو محمي: لن يحذفه الجهاز ليوفّر مساحة.';
  if (durable === false) return ' لكنه غير محمي بعد: قد يحذفه الجهاز إن امتلأت ذاكرته. افتح التطبيق من أيقونته في الشاشة الرئيسية أو Dock ليصير محميًا.';
  return '';
}
let lastKept = null;
function showKept(n, total) {
  const el = $('kept'); if (!el) return;
  lastKept = [n, total];
  const last = lsGet(LS_OPEN, null);
  el.textContent = (n === total ? 'كل الشروح (' + total + ') محفوظة على هذا الجهاز بصورها، وتفتح بدون إنترنت.'
    : 'محفوظ على هذا الجهاز ويفتح بدون إنترنت: ' + n + ' من ' + total + ' شرحًا. يكمل الباقي حين يتوفر الإنترنت.') +
    (last && last.ms ? ' آخر شرح فُتح في ' + (last.ms / 1000).toFixed(1) + ' ثانية' + (last.ready ? '.' : '، من الإنترنت.') : '') + guardText();
  el.hidden = false;
}
async function prefetch() {
  if (prefetching || !LIST || !store || !user) return;
  prefetching = true;
  const ver = lsGet(LS_VER, {}), list = LIST.slice(), todo = [];
  let ready = 0;
  for (const m of list) { if (await hasPage(m.id, m.version)) ready++; else todo.push(m); }
  showKept(ready, list.length);
  // three at a time
  const worker = async () => {
    while (todo.length && user && navigator.onLine) {
      const m = todo.shift();
      try {
        const html = await store.getPage(m);
        if (!user) return;
        await putPage(m.id, m.version, html);
        ver[m.id] = m.version; lsSet(LS_VER, ver); delete PAGES[m.id];
        ready++; showKept(ready, list.length);
      } catch (e) {}
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (user && LIST && navigator.onLine) await prunePages(LIST.map(m => m.id));
  prefetching = false;
  // patchy internet: lessons that failed are tried again in a minute (a few times), and whenever the internet comes back
  if (user && ready < list.length && navigator.onLine && prefetchTry < 5) { prefetchTry++; clearTimeout(prefetchT); prefetchT = setTimeout(prefetch, 60000); }
  else if (ready === list.length) prefetchTry = 0;
}
let prefetchTry = 0, prefetchT = 0;
window.addEventListener('online', () => { prefetchTry = 0; prefetch(); push(); });
window.addEventListener('offline', () => { if (user) setSync('off'); });

function progressOf(m) {
  const it = S.items[m.id], total = (it && it.total) || m.sections || 0;
  const done = it ? Object.values(it.done || {}).filter(Boolean).length : 0;
  return { done, total, pct: total ? Math.round(100 * done / total) : 0, last: it ? it.last : 0 };
}
function ago(t) {
  if (!t) return '';
  const m = (Date.now() - t) / 60000; if (m < 60) return 'قبل قليل';
  const h = m / 60; if (h < 24) return 'اليوم';
  const d = Math.floor(h / 24); return d === 1 ? 'أمس' : d === 2 ? 'قبل يومين' : d <= 10 ? 'قبل ' + d + ' أيام' : 'قبل ' + d + ' يومًا';
}
// the heartbeat trace: drawn from the right (where reading starts) to how far you are in the lesson
function ecgPoints(xEnd) {
  const pts = [];
  for (let x = 400; x >= xEnd; x--) {
    const t = (400 - x) % 80; let y = 60;
    if (t >= 24 && t < 34) y = 60 - 5 * Math.sin(Math.PI * (t - 24) / 10);
    else if (t >= 40 && t < 42) y = 60 + 3 * (t - 40);
    else if (t >= 42 && t < 46) y = 66 - 13 * (t - 42);
    else if (t >= 46 && t < 50) y = 14 + 15.5 * (t - 46);
    else if (t >= 50 && t < 54) y = 76 - 4 * (t - 50);
    else if (t >= 54 && t < 68) y = 60 - 9 * Math.sin(Math.PI * (t - 54) / 14);
    pts.push(x + ',' + y.toFixed(1));
  }
  return pts;
}
function ecgSvg(frac) {
  const xEnd = Math.round(400 - (0.2 + 0.8 * Math.max(0, Math.min(1, frac))) * 400);   // always at least one beat
  const live = ecgPoints(xEnd), endY = live[live.length - 1].split(',')[1];
  return '<svg class="ecg" viewBox="0 0 400 96" preserveAspectRatio="none" aria-hidden="true">' +
    (xEnd > 0 ? '<line class="flat" x1="0" y1="60" x2="' + xEnd + '" y2="60" stroke-width="1.5" vector-effect="non-scaling-stroke"/>' : '') +
    '<polyline class="live" points="' + live.join(' ') + '" fill="none" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">' +
    '<animate attributeName="stroke-dashoffset" from="1" to="0" dur="1.3s" begin="0.15s" fill="freeze" calcMode="spline" keySplines="0.3 0.7 0.2 1" keyTimes="0;1"/></polyline>' +
    '<circle class="halo" cx="' + xEnd + '" cy="' + endY + '" r="5"/><circle class="dot" cx="' + xEnd + '" cy="' + endY + '" r="3.6"/></svg>';
}
const partNo = t => { const m = /Part\s*(\d+)/i.exec(t || ''); return m ? m[1] : ''; };
const shortTitle = t => String(t || '').replace(/^\s*Part\s*\d+\s*[:\-–]?\s*/i, '');
const nLessons = n => n === 1 ? 'شرح واحد' : n === 2 ? 'شرحان' : n <= 10 ? n + ' شروح' : n + ' شرحًا';
let monitorKey = '';
function renderMonitor(all, q) {
  const mon = $('monitor');
  if (!all.length || q) { mon.hidden = true; return; }
  const recent = all.filter(m => S.items[m.id] && S.items[m.id].last).sort((a, b) => S.items[b.id].last - S.items[a.id].last)[0];
  const m = recent || all[0], p = progressOf(m);
  const key = m.id + ':' + p.done + '/' + p.total + ':' + !!recent;
  mon.hidden = false;
  if (key === monitorKey) return;          // draw the trace once, not on every refresh
  monitorKey = key;
  mon.classList.toggle('empty', !recent);
  mon.innerHTML =
    '<div class="lbl">' + (recent ? 'آخر ما فتحته في ' + subjHTML(m.subject) : 'لم تبدأ بعد') + '</div>' +
    '<div class="ttl">' + esc(m.title) + '</div>' +
    '<div class="sub">' + (recent ? (p.done === p.total && p.total ? 'أنهيت كل الأقسام' : 'أنهيت <b>' + p.done + '</b> من ' + p.total + ' أقسام') + '، آخر فتح ' + ago(p.last) : (p.total ? p.total + ' أقسام تنتظرك' : '')) + '</div>' +
    '<a class="go" href="lesson.html?id=' + encodeURIComponent(m.id) + '">' + (recent ? 'تابع' : 'ابدأ') + '</a>' +
    ecgSvg(p.total ? p.done / p.total : 0);
  mon.querySelector('.go').addEventListener('click', e => { e.preventDefault(); openLesson(m.id); });
}
function lessonRow(m) {
  const p = progressOf(m), C = 138.2;
  const el = document.createElement('button'); el.className = 'row' + (p.total && p.done === p.total ? ' done' : '');
  const beads = p.total ? '<div class="beads" aria-hidden="true">' + Array.from({ length: p.total }, (_, i) => '<i' + (i < p.done ? ' class="on"' : '') + '></i>').join('') + '</div>' : '';
  el.innerHTML = '<span class="ring" aria-hidden="true"><svg viewBox="0 0 52 52"><circle class="tr" cx="26" cy="26" r="22" fill="none" stroke-width="5"/>' +
    '<circle class="pr" cx="26" cy="26" r="22" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '" data-to="' + (C * (1 - p.pct / 100)).toFixed(1) + '"/></svg>' +
    '<b>' + esc(partNo(m.title) || '•') + '</b></span>' +
    '<span><div class="t">' + esc(shortTitle(m.title) || m.title) + '</div>' + beads +
    '<div class="meta">' + (!p.last ? 'لم تفتحه بعد' : p.total && p.done === p.total ? 'أنهيت كل الأقسام' : 'أنهيت ' + p.done + ' من ' + p.total + '، آخر فتح ' + ago(p.last)) + '</div></span>';
  el.setAttribute('aria-label', m.title + '، ' + (p.total ? 'أنهيت ' + p.done + ' من ' + p.total + ' أقسام' : ''));
  el.addEventListener('click', () => openLesson(m.id));
  return el;
}
// subjects as tiles on the home page; a tile opens that subject's lessons in order.
// Subjects show by English names (NAMES); the 20 lessons first added under «OBGYN» are Women's Health (Old), and the current set («صحة المرأة الجديد») shows as Women's Health and leads the list.
const NAMES = { 'صحة المرأة الجديد': "Women's Health", OBGYN: "Women's Health (Old)", 'طب الأطفال': 'Paediatrics' };
const FIRST = ['صحة المرأة الجديد', 'OBGYN'];
const subjName = s => NAMES[s] || s || 'شروح';
const subjHTML = s => '<bdi>' + esc(subjName(s)) + '</bdi>';   // an English name keeps its own direction inside the Arabic page
const subjRank = s => { const i = FIRST.indexOf(s); return i < 0 ? FIRST.length : i; };
let openSubj = null;
// remembered for this visit, so coming back from a lesson lands in the same subject's list
const setSubj = v => { openSubj = v; try { v === null ? sessionStorage.removeItem('kais-open-subj') : sessionStorage.setItem('kais-open-subj', v); } catch (e) {} };
function sorted() {
  return LIST.slice().sort((a, b) => subjRank(a.subject) - subjRank(b.subject) || byName(subjName(a.subject), subjName(b.subject)) || byName(a.group || '', b.group || '') || (a.order || 0) - (b.order || 0) || byName(a.title, b.title));
}
function lessonRows(items) {
  const rows = document.createElement('div'); rows.className = 'rows';
  items.forEach(m => rows.appendChild(lessonRow(m)));
  return rows;
}
// a subject's lessons may sit in a named section inside it (lesson field «group», e.g. «إضافي»):
// lessons with no section come first, then each section under its own heading, each numbered on its own
function subjBody(sec, items) {
  const plain = items.filter(m => !m.group), named = [];
  for (const m of items) if (m.group) { let g = named.find(x => x.name === m.group); if (!g) named.push(g = { name: m.group, items: [] }); g.items.push(m); }
  if (plain.length) sec.appendChild(lessonRows(plain));
  for (const g of named) {
    const h = document.createElement('h3'); h.className = 'subsec';
    h.innerHTML = '<bdi>' + esc(g.name) + '</bdi><small>' + nLessons(g.items.length) + '</small>';
    sec.appendChild(h); sec.appendChild(lessonRows(g.items));
  }
}
function subjTile(subject, items) {
  const done = items.filter(m => { const p = progressOf(m); return p.total && p.done === p.total; }).length;
  let d = 0, t = 0; items.forEach(m => { const p = progressOf(m); d += p.done; t += p.total; });
  const pct = t ? Math.round(100 * d / t) : 0, C = 138.2;
  const el = document.createElement('button'); el.className = 'row tile';
  el.innerHTML = '<span class="ring" aria-hidden="true"><svg viewBox="0 0 52 52"><circle class="tr" cx="26" cy="26" r="22" fill="none" stroke-width="5"/>' +
    '<circle class="pr" cx="26" cy="26" r="22" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '" data-to="' + (C * (1 - pct / 100)).toFixed(1) + '"/></svg>' +
    '<b>' + pct + '%</b></span>' +
    '<span><div class="t">' + subjHTML(subject) + '</div>' +
    '<div class="meta">' + nLessons(items.length) + (done ? '، أنهيت ' + done : '') + '</div></span>';
  el.setAttribute('aria-label', subjName(subject) + '، ' + nLessons(items.length));
  el.addEventListener('click', () => { setSubj(subject); history.pushState({ subj: subject }, ''); renderHome(); scrollTo(0, 0); });
  return el;
}
function renderHome() {
  try { fillDelete(); } catch (e) {}
  if (!LIST) return;
  const q = ($('q').value || '').trim().toLowerCase();
  const all = sorted();
  renderMonitor(all, q);
  const L = $('list'); L.innerHTML = '';
  const groups = [];
  for (const m of all) { let g = groups[groups.length - 1]; if (!g || g.subject !== m.subject) groups.push(g = { subject: m.subject, items: [] }); g.items.push(m); }
  const cur = openSubj === null ? null : groups.find(x => x.subject === openSubj);
  if (!all.length) { L.innerHTML = '<div class="empty">لا توجد شروح بعد. أضف شرحًا من «إضافة شرح أو تحديثه» في الأسفل.</div>'; return; }
  if (q) {
    // searching looks through every subject at once
    const shown = groups.map(g => ({ subject: g.subject, items: g.items.filter(m => (m.title + ' ' + m.subject + ' ' + subjName(m.subject) + ' ' + (m.group || '')).toLowerCase().includes(q)) })).filter(g => g.items.length);
    if (!shown.length) { L.innerHTML = '<div class="empty">لا شيء يطابق البحث.</div>'; return; }
    for (const g of shown) {
      const sec = document.createElement('section'); sec.className = 'subj';
      sec.innerHTML = '<h2><small>' + nLessons(g.items.length) + '</small>' + subjHTML(g.subject) + '</h2>';
      sec.appendChild(lessonRows(g.items)); L.appendChild(sec);
    }
  } else if (!cur) {
    const sec = document.createElement('section'); sec.className = 'subj';
    sec.innerHTML = '<h2><small>' + (groups.length === 1 ? 'مادة واحدة' : groups.length === 2 ? 'مادتان' : groups.length + ' مواد') + '</small>المواد</h2>';
    const rows = document.createElement('div'); rows.className = 'rows';
    groups.forEach(g => rows.appendChild(subjTile(g.subject, g.items)));
    sec.appendChild(rows); L.appendChild(sec);
  } else {
    const g = cur;
    const sec = document.createElement('section'); sec.className = 'subj';
    sec.innerHTML = '<div class="subj-top"><button type="button" class="link" id="subjBack">→ كل المواد</button></div><h2><small>' + nLessons(g.items.length) + '</small>' + subjHTML(g.subject) + '</h2>';
    subjBody(sec, g.items); L.appendChild(sec);
    sec.querySelector('#subjBack').addEventListener('click', () => history.back());
  }
  requestAnimationFrame(() => requestAnimationFrame(() => L.querySelectorAll('.ring .pr').forEach(c => { c.style.strokeDashoffset = c.dataset.to; })));
}
// the phone's back gesture closes an open subject; coming back from a lesson keeps it open
addEventListener('popstate', e => { setSubj(e.state && e.state.subj != null ? e.state.subj : null); renderHome(); });
if (history.state && history.state.subj != null) openSubj = history.state.subj;
else { let v = null; try { v = sessionStorage.getItem('kais-open-subj'); } catch (e) {}
  if (v !== null) { openSubj = v; history.replaceState({ subj: null }, ''); history.pushState({ subj: v }, ''); } }
$('q').addEventListener('input', renderHome);

/* ---------- delete a lesson (two taps, no pop-up) ---------- */
function fillDelete() {
  const sel = $('delSel'); if (!sel || !LIST) return;
  const keep = sel.value;
  sel.innerHTML = '<option value="">اختر الشرح</option>' + sorted()
    .map(m => '<option value="' + m.id + '">' + (m.subject ? '\u2068' + subjName(m.subject) + '\u2069 · ' : '') + String(m.title || m.id).replace(/</g, '&lt;') + '</option>').join('');
  sel.value = keep;
}
let delArmed = null;
$('delSel').addEventListener('change', () => { delArmed = null; $('delBtn').textContent = 'احذف'; });
$('delBtn').addEventListener('click', async () => {
  const id = $('delSel').value, msg = $('delMsg'); msg.hidden = false;
  if (!id) { msg.textContent = 'اختر الشرح أولًا.'; return; }
  if (!navigator.onLine) { msg.textContent = 'الحذف يحتاج إنترنت.'; return; }
  const m = (LIST || []).find(x => x.id === id), name = m ? m.title : id;
  if (delArmed !== id) { delArmed = id; $('delBtn').textContent = 'اضغط مرة أخرى للتأكيد'; msg.textContent = 'سيُحذف «' + name + '» من كل أجهزتك، ولا يمكن إرجاعه.'; return; }
  delArmed = null; $('delBtn').textContent = 'احذف';
  try {
    msg.textContent = 'جارٍ حذف «' + name + '»…';
    await store.deleteLesson(id, step => { msg.textContent = 'جارٍ حذف «' + name + '»: ' + step; });
    const ver = lsGet(LS_VER, {}); delete ver[id]; lsSet(LS_VER, ver); delete PAGES[id]; deletePage(id);
    msg.textContent = 'حُذف «' + name + '».';
  } catch (x) { msg.textContent = 'تعذّر الحذف (' + ((x && x.code) || 'خطأ') + '). أعد المحاولة.'; }
  await refreshList();
});

/* ---------- import a lesson file ---------- */
$('impFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (f) importText(await f.text());
});
async function importText(text) {
  const msg = $('impMsg'); msg.hidden = false;
  const say = t => { msg.textContent = t; };
  if (!navigator.onLine) { say('الإضافة تحتاج إنترنت. جرّب حين يعود الاتصال.'); return; }
  let data;
  try { data = JSON.parse(text); } catch (x) { say('هذا الملف ليس ملف شرح صالحًا.'); return; }
  const list = data && data.type === 'kais-lessons-bundle' && Array.isArray(data.lessons) ? data.lessons : [data];
  const ok = L => L && L.type === 'kais-lesson' && L.id && L.meta && Array.isArray(L.parts) && L.parts.length === L.meta.parts;
  if (!list.length || !list.every(ok)) { say('هذا الملف ليس ملف شرح صالحًا.'); return; }
  const done = [];
  for (let i = 0; i < list.length; i++) {
    const L = list[i], pre = list.length > 1 ? '(' + (i + 1) + '/' + list.length + ') ' : '';
    try {
      say(pre + 'جارٍ رفع «' + L.meta.title + '»…');
      await store.importLesson(L, step => say(pre + 'جارٍ رفع «' + L.meta.title + '»: ' + step));
      const ver = lsGet(LS_VER, {}); delete ver[L.id]; lsSet(LS_VER, ver); delete PAGES[L.id]; deletePage(L.id);
      done.push(L.meta.title);
    } catch (x) {
      say(pre + 'تعذّر رفع «' + L.meta.title + '» (' + ((x && x.code) || 'خطأ') + '). أُضيف قبله ' + done.length + '. أعد المحاولة والاتصال جيد.');
      await refreshList(); return;
    }
  }
  say(done.length === 1 ? 'أُضيف «' + done[0] + '». سيُحفظ على هذا الجهاز ويظهر في أجهزتك الأخرى.' : 'أُضيف ' + done.length + ' شروح.');
  await refreshList();
}

/* ---------- open a lesson ---------- */
// each lesson opens as a full page of its own (lesson.html), so its contents menu and links behave normally on phones
function openLesson(id) {
  if (!LIST || !LIST.some(l => l.id === id)) return;
  saveLocal(true); push();
  location.href = 'lesson.html?id=' + encodeURIComponent(id);
}
// coming back from a lesson: pick up the progress it saved on this device
window.addEventListener('pageshow', () => { const r = lsGet(LS_STATE, null); if (r && r.items && merge(r)) renderHome(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveLocal(true); push(); } });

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
if ('serviceWorker' in navigator) {
  swUpdates();
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); });
}

// list page on the Mac: larger with the window width
const homeSize = () => document.documentElement.style.setProperty('--kh', Math.min(1.6, Math.max(1, innerWidth / 900)).toFixed(3));
homeSize(); addEventListener('resize', homeSize);

applyTheme();
// the same choice may have been changed inside a lesson before coming back
addEventListener('pageshow', applyTheme);
