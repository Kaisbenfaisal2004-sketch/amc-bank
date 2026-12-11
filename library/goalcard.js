// The daily-goal card used by reading, speaking and writing: today's ring, streak, last 7 days and the all-time total.
const AR_DAYS = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const pad = n => String(n).padStart(2, '0');
const dayKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dur = s => { const m = Math.floor(s / 60); return m < 60 ? m + ' د' : Math.floor(m / 60) + ' س' + (m % 60 ? ' ' + (m % 60) + ' د' : ''); };
const dayCount = n => n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يومًا';

const HTML = '<div class="ring"><svg viewBox="0 0 120 120"><circle class="tr" cx="60" cy="60" r="52" fill="none" stroke-width="11"/><circle class="pr" cx="60" cy="60" r="52" fill="none" stroke-width="11" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg>' +
  '<div class="lbl"><b class="num"></b><span></span></div></div>' +
  '<div class="gtext"><div class="h"></div><div class="s"></div><div class="streak"></div></div>' +
  '<div class="week"></div><div class="gtot"><span></span><b class="num"></b><small></small></div>';

// days: { 'YYYY-MM-DD': seconds }, goal: minutes a day, what: the noun, hint: shown before the goal is reached
export function drawGoal(card, { days, goal, what, hint }) {
  if (!card.firstElementChild) card.innerHTML = HTML;
  const q = s => card.querySelector(s);
  const target = goal * 60, secs = days[dayKey(new Date())] || 0, done = secs >= target;
  q('.ring .pr').style.strokeDashoffset = (326.7 * (1 - Math.min(1, secs / target))).toFixed(1);
  q('.ring').classList.toggle('done', done);
  q('.ring .lbl b').textContent = Math.floor(secs / 60);
  q('.ring .lbl span').textContent = 'من ' + goal + ' دقيقة';
  q('.gtext .h').textContent = done ? 'أتممت هدف اليوم' : secs > 0 ? 'باقي ' + Math.max(0, Math.ceil((target - secs) / 60)) + ' دقيقة لهدف اليوم' : 'هدف اليوم: ' + goal + ' دقيقة ' + what;
  q('.gtext .s').textContent = done ? 'أحسنت. كل دقيقة إضافية تُحسب لك أيضًا.' : hint;
  let streak = 0; const d = new Date();
  if ((days[dayKey(d)] || 0) < target) d.setDate(d.getDate() - 1);
  while ((days[dayKey(d)] || 0) >= target) { streak++; d.setDate(d.getDate() - 1); }
  q('.streak').textContent = streak ? 'سلسلة الأيام: ' + streak + (streak === 1 ? ' يوم' : streak <= 10 ? ' أيام' : ' يومًا') : 'ابدأ سلسلة أيامك اليوم';
  const wk = q('.week'); wk.innerHTML = '';
  const vals = Array.from({ length: 7 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - 6 + i); return [x, days[dayKey(x)] || 0]; });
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
// seconds per day from this device plus every other device
export function allDays(mine, others) {
  const out = Object.assign({}, mine);
  for (const d of Object.values(others || {})) for (const [k, v] of Object.entries(d)) out[k] = (out[k] || 0) + v;
  return out;
}
export { dur };
