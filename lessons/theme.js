// Light / dark / like the phone: one choice per device, for the list page and every lesson.
// Lessons carry their own colours behind "prefers-color-scheme" rules, so a fixed choice switches those rules on or off.
const KEY = 'kais-theme';
export const THEMES = [['light', 'فاتح'], ['cream', 'كريمي'], ['dark', 'داكن'], ['auto', 'مثل الهاتف']];
export function getTheme() {
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'cream' || t === 'dark') return t; } catch (e) {}
  return 'auto';
}
// cream is the light look with every white or very pale background warmed to the colour of old book paper
const PAPER = [244, 234, 211];
function warm(value) {
  const v = value.trim();
  let c = null, m;
  if ((m = v.match(/^#([0-9a-f]{3})$/i))) c = [...m[1]].map(h => parseInt(h + h, 16));
  else if ((m = v.match(/^#([0-9a-f]{6})$/i))) c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  else if ((m = v.match(/^rgb\((\d+), ?(\d+), ?(\d+)\)$/))) c = [+m[1], +m[2], +m[3]];
  else if (v === 'white') c = [255, 255, 255];
  if (!c || Math.min(...c) < 200) return null;
  // near-grey paper (also the slightly blue page colour) becomes true cream; coloured tints are only warmed
  const grey = Math.max(...c) - Math.min(...c) <= 12, light = Math.min(1, (c[0] + c[1] + c[2]) / 3 / 245);
  return 'rgb(' + c.map((x, i) => Math.round(grey ? PAPER[i] * light : x * PAPER[i] / 255)).join(', ') + ')';
}
function paint(rule, on) {
  const st = rule.style;
  if (rule.kWas) { for (const [n, v, p] of rule.kWas) st.setProperty(n, v, p); rule.kWas = null; }
  if (!on) return;
  const was = [];
  for (const n of Array.from(st)) {
    if (!n.startsWith('--') && n !== 'background-color') continue;
    const v = st.getPropertyValue(n), next = warm(v);
    if (!next) continue;
    const p = st.getPropertyPriority(n);
    was.push([n, v, p]);
    st.setProperty(n, next, p);
  }
  if (was.length) rule.kWas = was;
}
export function applyTheme() {
  const t = getTheme(), root = document.documentElement;
  if (t === 'auto') { root.removeAttribute('data-theme'); root.style.removeProperty('color-scheme'); }
  else { const base = t === 'cream' ? 'light' : t; root.setAttribute('data-theme', base); root.style.colorScheme = base; }
  root.style.backgroundColor = t === 'cream' ? 'rgb(' + PAPER.join(', ') + ')' : '';
  const scheme = t === 'cream' ? 'light' : t;
  const walk = rules => {
    for (const r of Array.from(rules || [])) {
      if (r.media && r.conditionText !== undefined) {
        if (r.kOrig === undefined) r.kOrig = r.media.mediaText;
        const next = t === 'auto' ? r.kOrig : r.kOrig.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi,
          (m, want) => want.toLowerCase() === scheme ? '(min-width: 0px)' : '(max-width: 0px)');
        if (r.media.mediaText !== next) r.media.mediaText = next;
      }
      if (r.style) paint(r, t === 'cream');
      if (r.cssRules) walk(r.cssRules);
    }
  };
  for (const s of Array.from(document.styleSheets)) { try { walk(s.cssRules); } catch (e) {} }
}
export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch (e) {}
  applyTheme();
}
