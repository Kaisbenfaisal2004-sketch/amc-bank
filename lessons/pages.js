// A ready-to-open copy of each lesson page, kept on this device (the browser's Cache Storage, never on any server).
// Opening a lesson reads one stored page instead of starting Firebase and gathering the page's pieces and pictures
// from its on-device database, which was slow on some computers and could hang there.
// Filled by the home page (after sign-in) and by a lesson the first time it opens; emptied on sign-out.
const NAME = 'kais-lesson-pages';
const key = id => new URL('./__page/' + encodeURIComponent(id), location.href).href;
const limit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const ok = () => typeof caches !== 'undefined';

// the stored page for this lesson; with a version, only that version (null otherwise)
export async function getPage(id, version) {
  if (!ok()) return null;
  try {
    return await limit((async () => {
      const r = await (await caches.open(NAME)).match(key(id));
      if (!r || (version && r.headers.get('x-lesson-version') !== version)) return null;
      return r.text();
    })(), 6000);
  } catch (e) { return null; }
}
export async function hasPage(id, version) {
  if (!ok()) return false;
  try {
    const r = await (await caches.open(NAME)).match(key(id));
    return !!r && r.headers.get('x-lesson-version') === version;
  } catch (e) { return false; }
}
export async function putPage(id, version, html) {
  if (!ok() || !html) return;
  try {
    await (await caches.open(NAME)).put(key(id), new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-lesson-version': String(version) } }));
  } catch (e) {}
}
export async function deletePage(id) {
  if (!ok()) return;
  try { await (await caches.open(NAME)).delete(key(id)); } catch (e) {}
}
// drop pages of lessons that no longer exist
export async function prunePages(ids) {
  if (!ok()) return;
  try {
    const c = await caches.open(NAME), keep = new Set(ids.map(key));
    for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  } catch (e) {}
}
export async function clearPages() {
  if (!ok()) return;
  try { await caches.delete(NAME); } catch (e) {}
}
