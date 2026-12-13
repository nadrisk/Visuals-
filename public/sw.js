// Offline support: cache the app after first visit. Hashed assets are cache-first; the page itself is
// always checked with the server first (bypassing the browser cache) so updates show up right away.
const CACHE = 'nv-studio-3';
self.addEventListener('install', (e) => self.skipWaiting());
// After the app is running, quietly cache every part of it so it also works offline.
async function precacheAll() {
  try {
    const cache = await caches.open(CACHE), list = await (await fetch('./precache.json', { cache: 'no-cache' })).json();
    for (const f of list) { const url = new URL(f, self.registration.scope).href; if (!(await cache.match(url))) { const r = await fetch(url); if (r.ok) await cache.put(url, r); } }
  } catch {}
}
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
  precacheAll();
})()));
self.addEventListener('message', (e) => { if (e.data === 'precache') e.waitUntil(precacheAll()); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const hashed = /\/assets\//.test(req.url);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (hashed) {
      const hit = await cache.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return res;
    }
    try { const res = await fetch(req, { cache: 'no-cache' }); if (res.ok) cache.put(req, res.clone()); return res; }
    catch { return (await cache.match(req)) || Response.error(); }
  })());
});
