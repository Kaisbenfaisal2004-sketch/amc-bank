// A ready copy of each question bank (all chapters, questions and pictures), kept on this device in the browser's
// Cache Storage, never on any server. A subject opens from this copy at once and without internet; Firebase is only
// asked when the subject changed or is not on the device yet. Emptied on sign-out.
const NAME = 'kais-qbank-banks';
const key = id => new URL('./__bank/' + encodeURIComponent(id), location.href).href;
const limit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const ok = () => typeof caches !== 'undefined';

// the stored subject; with a version, only that version (null otherwise)
export async function getBank(id, version) {
  if (!ok()) return null;
  try {
    return await limit((async () => {
      const r = await (await caches.open(NAME)).match(key(id));
      if (!r || (version != null && r.headers.get('x-bank-version') !== String(version))) return null;
      const b = await r.json();
      return b && Array.isArray(b.chapters) ? b : null;
    })(), 8000);
  } catch (e) { return null; }
}
export async function hasBank(id, version) {
  if (!ok()) return false;
  try {
    const r = await (await caches.open(NAME)).match(key(id));
    return !!r && r.headers.get('x-bank-version') === String(version);
  } catch (e) { return false; }
}
export async function putBank(b) {
  if (!ok() || !b || !b.id) return false;
  try {
    await (await caches.open(NAME)).put(key(b.id), new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json', 'x-bank-version': String(b.version) } }));
    return true;
  } catch (e) { return false; }
}
// drop subjects that no longer exist
export async function pruneBanks(ids) {
  if (!ok()) return;
  try {
    const c = await caches.open(NAME), keep = new Set(ids.map(key));
    for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  } catch (e) {}
}
export async function clearBanks() {
  if (!ok()) return;
  try { await caches.delete(NAME); } catch (e) {}
}
