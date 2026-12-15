/* PokerMania offline support. The page is the source of truth: online it always gets the newest files; offline it falls back to what was cached.
   - pm-core-<build>: the exact css/js/font/dialog files of one build (their URLs carry the build hash), replaced on every new build
   - pm-assets: pictures and sounds; served from the cache instantly and refreshed in the background
   Dealer voice packs are large and optional: they are cached only after they have been used once. */
const BUILD = new URL(self.location.href).searchParams.get('v') || 'dev', CORE = 'pm-core-' + BUILD, ASSETS = 'pm-assets';
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const list = await (await fetch('precache.json', { cache: 'no-store' })).json(), core = await caches.open(CORE);
    await core.addAll(list.core.map(u => new Request(u, { cache: 'reload' })));          // all-or-nothing: a half-cached build would be worse than none
    self.skipWaiting();
    const as = await caches.open(ASSETS);                                                  // best effort, never blocks the update
    for (const u of list.assets) { try { if (!(await as.match(u))) await as.add(u); } catch (err) { /* offline now, try next time */ } }
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('pm-core-') && k !== CORE) await caches.delete(k); await self.clients.claim(); })());
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || r.headers.has('range')) return;
  if (u.pathname.endsWith('/version.json') || u.pathname.endsWith('/sw.js') || u.pathname.endsWith('/precache.json')) return;   // freshness checks must see the network
  if (r.mode === 'navigate') {                                                           // the page itself: newest when online, last good copy offline
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CORE).then(k => k.put(u.origin + u.pathname, c)); } return res; })
      .catch(async () => (await caches.match(u.origin + u.pathname, { ignoreSearch: true })) || (u.pathname.endsWith('/') && (await caches.match(u.origin + u.pathname + 'index.html', { ignoreSearch: true }))) || Response.error()));
    return;
  }
  if (/\/assets\/(?!lines\/)/.test(u.pathname)) {                                         // art and sound: cache first, refresh quietly (the dialog banks carry the build hash, so they are core files)
    e.respondWith((async () => {
      const k = await caches.open(ASSETS), hit = await k.match(r.url, { ignoreSearch: true });
      const net = fetch(r).then(res => { if (res.ok) k.put(u.origin + u.pathname, res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || Response.error();
    })());
    return;
  }
  e.respondWith((async () => {                                                           // css, js, fonts: exact URL (includes the build hash)
    const hit = await caches.match(r, { cacheName: CORE }); if (hit) return hit;
    try { const res = await fetch(r); if (res.ok) { const c = res.clone(); caches.open(CORE).then(k => k.put(r, c)); } return res; }
    catch (err) { return (await caches.match(r, { ignoreSearch: true })) || Response.error(); }
  })());
});
