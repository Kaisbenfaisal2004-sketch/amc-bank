// Light / dark / like the phone: one choice per device, for the list page and every lesson.
// Lessons carry their own colours behind "prefers-color-scheme" rules, so a fixed choice switches those rules on or off.
const KEY = 'kais-theme';
export const THEMES = [['light', 'فاتح'], ['dark', 'داكن'], ['auto', 'مثل الهاتف']];
export function getTheme() {
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') return t; } catch (e) {}
  return 'auto';
}
export function applyTheme() {
  const t = getTheme(), root = document.documentElement;
  if (t === 'auto') { root.removeAttribute('data-theme'); root.style.removeProperty('color-scheme'); }
  else { root.setAttribute('data-theme', t); root.style.colorScheme = t; }
  const walk = rules => {
    for (const r of Array.from(rules || [])) {
      if (r.media && r.conditionText !== undefined) {
        if (r.kOrig === undefined) r.kOrig = r.media.mediaText;
        const next = t === 'auto' ? r.kOrig : r.kOrig.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi,
          (m, want) => want.toLowerCase() === t ? '(min-width: 0px)' : '(max-width: 0px)');
        if (r.media.mediaText !== next) r.media.mediaText = next;
      }
      if (r.cssRules) walk(r.cssRules);
    }
  };
  for (const s of Array.from(document.styleSheets)) { try { walk(s.cssRules); } catch (e) {} }
}
export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch (e) {}
  applyTheme();
}
