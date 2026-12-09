// Speaking practice (IELTS-style): pick a part and a topic, answer out loud, record yourself and listen back.
// The questions live in the owner's Firebase account (library/_speaking), like the books — never in these public files.
// Progress is kept on this device only (localStorage), so the synced reading state and its Firestore rules stay as they are.

const LS = 'kais_speak_v1';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const PREP = 60, TALK = 120, MIN_TALK = 60;
const GROUP_AR = { 'People': 'أشخاص', 'Places': 'أماكن', 'Objects': 'أشياء', 'Events and experiences': 'أحداث وتجارب', 'Activities and hobbies': 'أنشطة وهوايات', 'Media and learning': 'كتب وإعلام وتعلّم', 'Plans and ideas': 'خطط وأفكار' };
const PART_TIP = {
  1: 'أسئلة قصيرة عنك وعن حياتك. أجب بجملتين أو ثلاث، وأضف سببًا أو مثالًا. نحو 20 إلى 30 ثانية لكل سؤال.',
  2: 'بطاقة فيها موضوع واحد. عندك دقيقة للتحضير، ثم تتكلم وحدك من دقيقة إلى دقيقتين، وتمرّ على النقاط الثلاث.',
  3: 'نقاش في أفكار عامة. قل رأيك، ثم السبب، ثم مثالًا. نحو دقيقة لكل سؤال.',
};
const HINT = { 1: 'أجب بجملتين أو ثلاث (20 إلى 30 ثانية).', 3: 'رأيك، ثم السبب، ثم مثال (نحو دقيقة).' };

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

let D = { done: {}, part: 1 };
try { const r = JSON.parse(localStorage.getItem(LS)); if (r && typeof r === 'object') D = Object.assign(D, r); } catch (e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} };

let H = { toast: () => {}, chime: () => {} };
let view = null;           // null = list; else { part, ti, qi }
let loop = 0, wake = null;

/* ---------- recording ---------- */
const R = { stream: null, rec: null, chunks: [], url: null, t0: 0, on: false, err: '' };
function micOk() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); }
async function recStart() {
  recClear();
  if (!micOk()) { R.err = 'هذا المتصفح لا يدعم التسجيل. يمكنك التدرّب بالكلام دون تسجيل.'; return false; }
  try {
    R.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    R.err = 'لم يُسمح باستعمال الميكروفون. افتح إعدادات الهاتف واسمح للتطبيق باستعماله، أو تدرّب دون تسجيل.';
    return false;
  }
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
  try { R.rec = new MediaRecorder(R.stream, mime ? { mimeType: mime } : undefined); }
  catch (e) { R.rec = new MediaRecorder(R.stream); }
  R.chunks = [];
  R.rec.ondataavailable = e => { if (e.data && e.data.size) R.chunks.push(e.data); };
  R.rec.start(); R.t0 = Date.now(); R.on = true; R.err = '';
  return true;
}
function recStop() {
  return new Promise(res => {
    const secs = R.on ? (Date.now() - R.t0) / 1000 : 0;
    if (!R.rec || R.rec.state === 'inactive') { R.on = false; stopTracks(); res(secs); return; }
    R.rec.onstop = () => {
      const type = (R.rec && R.rec.mimeType) || 'audio/mp4';
      if (R.chunks.length) R.url = URL.createObjectURL(new Blob(R.chunks, { type }));
      stopTracks(); res(secs);
    };
    R.on = false;
    try { R.rec.stop(); } catch (e) { stopTracks(); res(secs); }
  });
}
function stopTracks() { if (R.stream) R.stream.getTracks().forEach(t => t.stop()); R.stream = null; }
function recClear() {
  if (R.rec && R.rec.state !== 'inactive') { R.rec.onstop = null; try { R.rec.stop(); } catch (e) {} }
  stopTracks(); R.rec = null; R.on = false; R.chunks = [];
  if (R.url) URL.revokeObjectURL(R.url); R.url = null; R.err = '';
}

/* ---------- Part 2 phases ---------- */
const P = { phase: 'idle', t0: 0, warned: false };   // idle | prep | talk | done

/* ---------- open / close ---------- */
export function initSpeak(helpers) {
  H = Object.assign(H, helpers || {});
  $('spkOpen').addEventListener('click', open);
  $('spBack').addEventListener('click', back);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('speak').hidden) back(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !$('speak').hidden && (R.on || P.phase === 'prep')) pauseAll(); });
  renderCard();
}
const NOT_READY = {
  loading: 'جارٍ تحميل الأسئلة…',
  out: 'سجّل الدخول لتظهر أسئلة المحادثة.',
  empty: 'لم تُضف الأسئلة إلى حسابك بعد. أضف ملفها من «إضافة رواية أو أسئلة» في الأسفل.',
  error: 'تعذّر تحميل الأسئلة. افتح التطبيق وأنت متصل بالإنترنت مرة واحدة.',
};
export function renderCard() {
  if (STATUS !== 'ok') { $('spkCount').textContent = ''; $('spkSub').textContent = NOT_READY[STATUS]; $('spkBar').style.width = '0%'; return; }
  const n = ALL_IDS.filter(id => D.done[id]).length, tot = ALL_IDS.length;
  $('spkCount').textContent = n ? n + ' من ' + tot : tot + ' سؤالًا';
  $('spkSub').textContent = n ? 'تدرّبت على ' + n + ' من ' + tot + '. تابع.' : 'الأجزاء الثلاثة. أجب بصوتك، وسجّل، ثم استمع لنفسك.';
  $('spkBar').style.width = (n / tot * 100).toFixed(1) + '%';
}
function open() {
  if (STATUS !== 'ok') { H.toast(NOT_READY[STATUS], true); return; }
  $('speak').hidden = false; document.body.style.overflow = 'hidden';
  view = null; renderList(); askWake();
}
function close() {
  leaveItem(); $('speak').hidden = true; document.body.style.overflow = '';
  releaseWake(); renderCard();
}
function back() { if (view) { leaveItem(); view = null; renderList(); } else close(); }
function leaveItem() { clearInterval(loop); loop = 0; recClear(); P.phase = 'idle'; }
// leaving the app mid-answer: stop the clock and keep what was recorded so far
async function pauseAll() {
  if (!view) return;
  const it = TOPICS[view.part][view.ti].items[view.qi];
  if (view.part === 2) {
    if (P.phase === 'talk') return endTalk(it);
    if (P.phase === 'prep') { clearInterval(loop); loop = 0; P.phase = 'idle'; renderP2(it); }
    return;
  }
  if (R.on) { clearInterval(loop); loop = 0; const secs = await recStop(); if (secs >= 3) mark(it.id, true); renderItem(); }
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
  $('spbody').innerHTML = h;
  $('spscroll').scrollTop = 0;
  $('spParts').onclick = e => { const b = e.target.closest('button'); if (!b) return; D.part = +b.dataset.p; save(); renderList(); };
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
function go(part, ti, qi) { leaveItem(); view = { part, ti, qi }; renderItem(); $('spscroll').scrollTop = 0; }

/* ---------- practice ---------- */
function mark(id, on) { if (on) D.done[id] = Date.now(); else delete D.done[id]; save(); }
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
    h += '<div class="card sp-rec" id="spRec"></div>';
  }
  const done = !!D.done[it.id];
  h += '<button class="sp-done" id="spDone" aria-pressed="' + done + '">' + (done ? '✓ تدرّبت عليه' : 'علّمه: تدرّبت عليه') + '</button>';
  const last = qi === t.items.length - 1, lastT = ti === TOPICS[part].length - 1;
  const firstAll = qi === 0 && ti === 0;
  h += '<div class="sp-nav">' + (firstAll ? '<span></span>' : '<button id="spPrev">السابق</button>') +
    (last && lastT ? '<button class="pri" id="spList">كل المواضيع</button>' : '<button class="pri" id="spNext">' + (part === 2 ? 'البطاقة التالية' : last ? 'الموضوع التالي' : 'السؤال التالي') + '</button>') + '</div>';
  $('spbody').innerHTML = h;
  $('spDone').onclick = () => { mark(it.id, !D.done[it.id]); renderDone(it.id); };
  const prev = $('spPrev'), next = $('spNext'), list = $('spList');
  if (prev) prev.onclick = () => qi > 0 ? go(part, ti, qi - 1) : go(part, ti - 1, TOPICS[part][ti - 1].items.length - 1);
  if (next) next.onclick = () => last ? go(part, ti + 1, 0) : go(part, ti, qi + 1);
  if (list) list.onclick = back;
  if (part === 2) renderP2(it); else renderRec(it);
}
function renderDone(id) {
  const b = $('spDone'); if (!b) return; const on = !!D.done[id];
  b.setAttribute('aria-pressed', on); b.textContent = on ? '✓ تدرّبت عليه' : 'علّمه: تدرّبت عليه';
}
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const STOP = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
const audioEl = () => R.url ? '<audio controls preload="metadata" src="' + R.url + '"></audio>' : '';

// Parts 1 and 3: free recording with a running clock
function renderRec(it) {
  const box = $('spRec'); if (!box) return;
  if (R.on) {
    box.innerHTML = '<div class="sp-big num" id="spClock">' + mmss((Date.now() - R.t0) / 1000) + '</div><div class="sp-st rec">يسجّل الآن… أجب بصوت واضح</div>' +
      '<button class="sp-mic on" id="spMic" aria-label="أوقف التسجيل">' + STOP + '</button>';
    $('spMic').onclick = async () => {
      const secs = await recStop(); clearInterval(loop); loop = 0;
      if (secs >= 3) { mark(it.id, true); renderDone(it.id); }
      renderRec(it);
    };
    clearInterval(loop); loop = setInterval(() => { const c = $('spClock'); if (c && R.on) c.textContent = mmss((Date.now() - R.t0) / 1000); }, 250);
    return;
  }
  box.innerHTML = (R.url ? '<div class="sp-st">استمع لإجابتك. انتبه للتوقفات والكلمات التي تكررها.</div>' + audioEl() : '<div class="sp-st">اضغط الميكروفون وأجب بصوتك.</div>') +
    (R.err ? '<p class="sp-err">' + esc(R.err) + '</p>' : '') +
    '<button class="sp-mic" id="spMic" aria-label="سجّل إجابتك">' + MIC + '</button><div class="sp-st small">' + (R.url ? 'سجّل من جديد' : 'سجّل') + '</div>';
  $('spMic').onclick = async () => { const ok = await recStart(); if (!ok) { renderRec(it); return; } renderRec(it); };
}

// Part 2: one minute to prepare, then up to two minutes of talking (recorded)
function renderP2(it) {
  const box = $('spRec'); if (!box) return;
  clearInterval(loop); loop = 0;
  if (P.phase === 'idle') {
    box.innerHTML = '<div class="sp-st">اقرأ البطاقة. حين تضغط «ابدأ» تبدأ دقيقة التحضير، ثم يبدأ التسجيل وحده.</div>' +
      (R.err ? '<p class="sp-err">' + esc(R.err) + '</p>' : '') +
      '<button class="btn wide" id="spGo">ابدأ: دقيقة للتحضير</button>';
    $('spGo').onclick = () => { P.phase = 'prep'; P.t0 = Date.now(); renderP2(it); };
    return;
  }
  if (P.phase === 'prep') {
    box.innerHTML = '<div class="sp-st">حضّر أفكارك. اكتب كلمات قليلة على ورقة إن أردت.</div>' + ring('spRing', 'prep') +
      '<button class="btn wide ghost" id="spSkip">جاهز، ابدأ الكلام الآن</button>';
    const tick = () => {
      const left = PREP - (Date.now() - P.t0) / 1000;
      setRing('spRing', left / PREP, mmss(Math.ceil(left)), 'باقي للتحضير');
      if (left <= 0) startTalk(it);
    };
    tick(); loop = setInterval(tick, 250);
    $('spSkip').onclick = () => startTalk(it);
    return;
  }
  if (P.phase === 'talk') {
    box.innerHTML = '<div class="sp-st rec" id="spSt">' + (R.on ? 'يسجّل الآن… تكلّم حتى دقيقتين' : 'تكلّم الآن حتى دقيقتين') + '</div>' + ring('spRing', 'talk') +
      '<button class="btn wide" id="spEnd">أنهيت الكلام</button>';
    const tick = () => {
      const el = (Date.now() - P.t0) / 1000;
      setRing('spRing', Math.min(1, el / TALK), mmss(el), 'من 2:00');
      if (el >= MIN_TALK && !P.warned) { P.warned = true; const s = $('spSt'); if (s) s.textContent = 'تجاوزت دقيقة. أكمل حتى الدقيقتين إن استطعت.'; }
      if (el >= TALK) { H.chime(); endTalk(it); }
    };
    tick(); loop = setInterval(tick, 250);
    $('spEnd').onclick = () => endTalk(it);
    return;
  }
  // done
  const secs = P.secs || 0;
  box.innerHTML = '<div class="sp-st">تكلّمت <b class="num">' + mmss(secs) + '</b>' + (secs < MIN_TALK ? '. حاول في المرة القادمة أن تصل إلى دقيقة على الأقل.' : secs >= TALK - 1 ? '. ممتاز، وصلت إلى الدقيقتين.' : '. جيد. حاول أن تصل إلى الدقيقتين.') + '</div>' +
    (R.url ? audioEl() : '') + (R.err ? '<p class="sp-err">' + esc(R.err) + '</p>' : '') +
    '<button class="btn wide ghost" id="spAgain">أعد المحاولة</button>';
  $('spAgain').onclick = () => { recClear(); P.phase = 'idle'; renderP2(it); };
}
async function startTalk(it) {
  clearInterval(loop); loop = 0; H.chime();
  P.phase = 'talk'; P.warned = false;
  await recStart();
  P.t0 = Date.now();
  if (view && view.part === 2) renderP2(it);
}
async function endTalk(it) {
  clearInterval(loop); loop = 0;
  P.secs = (Date.now() - P.t0) / 1000;
  await recStop();
  P.phase = 'done';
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
