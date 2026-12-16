/* KillerFiller service worker: the hosted game opens and single player works without internet.
   make_online.js copies this file next to index.html and fills in the build id, so each new build gets a fresh cache
   and the old one is removed.
   - The page itself: network first (so a new version arrives as before), the cached copy when offline or the network
     takes longer than 4 seconds.
   - Fonts (fonts.googleapis.com, fonts.gstatic.com): the cached copy at once, refreshed in the background.
   - Icons and the manifest: from the cache.
   - Everything else (Firebase, sign-in, the database) goes straight to the network: online play needs a connection. */
const BUILD = '699f86b452f5';
const CACHE = 'killerfiller-' + BUILD, FONTS = 'killerfiller-fonts';
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('killerfiller-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const scopePath = () => new URL(self.registration.scope).pathname;
function isPage(url) { const p = url.pathname, s = scopePath(); return p === s || p === s + 'index.html'; }
async function pageFirst(req) {
  const cache = await caches.open(CACHE), key = new Request(scopePath());
  const net = fetch(req).then(r => { if (r.ok && !new URL(req.url).search) cache.put(key, r.clone()); return r; });
  net.catch(() => {});   // handled below
  if (new URL(req.url).search && req.mode !== 'navigate') return net;   // the new-version check (?v=...) always asks the server
  const late = new Promise(res => setTimeout(res, 4000));
  try {
    const r = await Promise.race([net, late.then(() => null)]);
    if (r) return r;
  } catch (e) { /* offline */ }
  const hit = await cache.match(key);
  return hit || net;
}
async function fontFirst(req) {
  const cache = await caches.open(FONTS), hit = await cache.match(req);
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') cache.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (isPage(url)) { e.respondWith(pageFirst(req)); return; }
    if (req.mode === 'navigate') { e.respondWith(fetch(req).catch(() => caches.match(scopePath()))); return; }   // join.html and the like: from the server (offline: the game)
    e.respondWith(caches.match(req, { ignoreSearch: false }).then(hit => hit || fetch(req)));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') e.respondWith(fontFirst(req));
});
