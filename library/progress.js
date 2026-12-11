// Keeps the speaking and writing progress the same on every device: one document per section in the owner's
// account (library/_progress/parts/{speak,write}, under the owner-only library rule).
// A section gives: cloud() → what to upload, merge(remote) → fold the account's copy into this device.
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  : JSON.stringify(v === undefined ? null : v);

const parts = {};
let store = null;
export function register(name, section) {
  const p = parts[name] = Object.assign({ remote: null, ready: false, timer: 0 }, section);
  return () => schedule(name, p, 5000);          // call after every local change
}
function schedule(name, p, ms) { if (!p.timer) p.timer = setTimeout(() => upload(name, p), ms); }
function upload(name, p) {
  clearTimeout(p.timer); p.timer = 0;
  // never upload before the account's copy has been seen, or a new device would wipe it
  if (!store || !p.ready) return;
  const data = p.cloud(), s = stable(data);
  if (s === p.remote) return;
  p.remote = s;
  store.writeProgress(name, JSON.parse(JSON.stringify(data))).catch(() => { p.remote = null; });
}
export function startSync(s) {
  store = s;
  for (const [name, p] of Object.entries(parts)) {
    p.ready = false; p.remote = null;
    store.watchProgress(name, (data, fromCache) => {
      if (data) p.merge(data);
      if (!fromCache) p.ready = true;
      p.remote = data ? stable(data) : null;
      schedule(name, p, 1500);
    });
  }
}
export function stopSync() { for (const p of Object.values(parts)) { clearTimeout(p.timer); p.timer = 0; p.ready = false; } store = null; }
export function flushSync() { for (const [name, p] of Object.entries(parts)) upload(name, p); }
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSync(); });
window.addEventListener('pagehide', flushSync);
