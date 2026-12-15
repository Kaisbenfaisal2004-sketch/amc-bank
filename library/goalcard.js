// The daily-goal card used by reading, speaking and writing: today's ring, streak, last 7 days and the all-time total.
const AR_DAYS = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
import { appDate, ymd, dayKey, msLeftInDay } from './day.js';
const dur = s => { const m = Math.floor(s / 60); return m < 60 ? m + ' د' : Math.floor(m / 60) + ' س' + (m % 60 ? ' ' + (m % 60) + ' د' : ''); };
const dayCount = n => n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يومًا';

const HTML = '<div class="ring"><svg viewBox="0 0 120 120"><circle class="tr" cx="60" cy="60" r="52" fill="none" stroke-width="11"/><circle class="pr" cx="60" cy="60" r="52" fill="none" stroke-width="11" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg>' +
  '<div class="lbl"><b class="num"></b><span></span></div></div>' +
  '<div class="gtext"><div class="h"></div><div class="s"></div><div class="streak"></div><div class="dayleft"></div></div>' +
  '<div class="week"></div><div class="gtot"><span></span><b class="num"></b><small></small></div>';

// days: { 'YYYY-MM-DD': seconds }, goal: minutes a day, what: the noun, hint: shown before the goal is reached
export function drawGoal(card, args) {
  const { days, goal, what, hint } = args;
  if (!card.firstElementChild) card.innerHTML = HTML;
  card._goal = args; cards.add(card);
  const q = s => card.querySelector(s);
  q('.dayleft').textContent = leftText();
  const target = goal * 60, secs = days[ymd(appDate())] || 0, done = secs >= target;
  q('.ring .pr').style.strokeDashoffset = (326.7 * (1 - Math.min(1, secs / target))).toFixed(1);
  q('.ring').classList.toggle('done', done);
  q('.ring .lbl b').textContent = Math.floor(secs / 60);
  q('.ring .lbl span').textContent = 'من ' + goal + ' دقيقة';
  q('.gtext .h').textContent = done ? 'أتممت هدف اليوم' : secs > 0 ? 'باقي ' + Math.max(0, Math.ceil((target - secs) / 60)) + ' دقيقة لهدف اليوم' : 'هدف اليوم: ' + goal + ' دقيقة ' + what;
  q('.gtext .s').textContent = done ? 'أحسنت. كل دقيقة إضافية تُحسب لك أيضًا.' : hint;
  let streak = 0; const d = appDate();
  if ((days[ymd(d)] || 0) < target) d.setDate(d.getDate() - 1);
  while ((days[ymd(d)] || 0) >= target) { streak++; d.setDate(d.getDate() - 1); }
  q('.streak').textContent = streak ? 'سلسلة الأيام: ' + streak + (streak === 1 ? ' يوم' : streak <= 10 ? ' أيام' : ' يومًا') : 'ابدأ سلسلة أيامك اليوم';
  const wk = q('.week'); wk.innerHTML = '';
  const vals = Array.from({ length: 7 }, (_, i) => { const x = appDate(); x.setDate(x.getDate() - 6 + i); return [x, days[ymd(x)] || 0]; });
  const max = Math.max(target, ...vals.map(v => v[1]));
  vals.forEach(([x, s], i) => {
    const el = document.createElement('div'); el.className = 'wd' + (i === 6 ? ' today' : '');
    el.innerHTML = '<div class="bar" style="--gl:' + (target / max * 100).toFixed(1) + '"><u class="' + (s >= target ? 'ok' : '') + '" style="height:' + (s / max * 100).toFixed(1) + '%"></u></div><small>' + (i === 6 ? 'اليوم' : AR_DAYS[x.getDay()]) + '</small>';
    el.title = Math.floor(s / 60) + ' دقيقة'; wk.appendChild(el);
  });
  const total = Object.values(days).reduce((a, b) => a + b, 0), used = Object.values(days).filter(v => v >= 60).length;
  q('.gtot span').textContent = 'إجمالي ال' + what;
  q('.gtot b').textContent = dur(total);
  q('.gtot small').textContent = used ? 'على مدى ' + dayCount(used) : '';
}
// how long until the day ends (5:00 AM), kept up to date on every goal card
const cards = new Set();
function leftText() {
  const m = Math.ceil(msLeftInDay() / 60000), h = Math.floor(m / 60), r = m % 60;
  return 'باقي على نهاية اليوم: ' + (h ? h + ' س' + (r ? ' ' + r + ' د' : '') : r + ' د');
}
let shownDay = dayKey();
setInterval(() => {
  const k = dayKey(), rolled = k !== shownDay; shownDay = k;
  for (const c of cards) {
    if (!c.isConnected) { cards.delete(c); continue; }
    if (rolled) drawGoal(c, c._goal);           // a new day: ring, streak and week start fresh
    else c.querySelector('.dayleft').textContent = leftText();
  }
}, 15000);
// seconds per day from this device plus every other device
export function allDays(mine, others) {
  const out = Object.assign({}, mine);
  for (const d of Object.values(others || {})) for (const [k, v] of Object.entries(d)) out[k] = (out[k] || 0) + v;
  return out;
}
export { dur };
