// A ready copy of everything in the library (the list of novels with their covers, each novel with its pictures, the
// speaking questions, the writing topics and the grammar lessons), kept on this device in the browser's Cache Storage, never on any server.
// The app opens from this copy at once and without internet; Firebase is only asked when something changed.
// Emptied on sign-out.
const NAME = 'kais-library-kept';
const key = k => new URL('./__kept/' + encodeURIComponent(k), location.href).href;
const limit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const ok = () => typeof caches !== 'undefined';

// the stored copy; with a version, only that version (null otherwise)
export async function getKept(k, version) {
  if (!ok()) return null;
  try {
    return await limit((async () => {
      const r = await (await caches.open(NAME)).match(key(k));
      if (!r || (version != null && r.headers.get('x-kept-version') !== String(version))) return null;
      return await r.json();
    })(), 8000);
  } catch (e) { return null; }
}
export async function hasKept(k, version) {
  if (!ok()) return false;
  try {
    const r = await (await caches.open(NAME)).match(key(k));
    return !!r && (version == null || r.headers.get('x-kept-version') === String(version));
  } catch (e) { return false; }
}
export async function putKept(k, version, data) {
  if (!ok() || data == null) return false;
  try {
    await (await caches.open(NAME)).put(key(k), new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'x-kept-version': String(version) } }));
    return true;
  } catch (e) { return false; }
}
// drop novels that no longer exist (the speaking, writing and grammar copies stay)
export async function pruneBooks(ids) {
  if (!ok()) return;
  try {
    const c = await caches.open(NAME), keep = new Set(ids.map(id => key('book/' + id)));
    for (const r of await c.keys()) if (r.url.indexOf(encodeURIComponent('book/')) >= 0 && !keep.has(r.url)) await c.delete(r);
  } catch (e) {}
}
export async function clearKept() {
  if (!ok()) return;
  try { await caches.delete(NAME); } catch (e) {}
}
