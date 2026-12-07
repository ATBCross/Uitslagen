// ATB Opgaan en afzakken - service worker: de app zelf (deze map) netwerk-eerst, met een kopie voor gebruik zonder bereik.
// Uitslagen en Dropbox gaan altijd rechtstreeks over het netwerk (nooit uit de kopie: altijd de laatste beslissingen).
const KAST = 'opaf-1.0';
const BESTANDEN = ['./', 'index.html', 'style.css', 'config.js', 'opaf.js', 'dropbox.js', 'app.js', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(KAST).then(c => c.addAll(BESTANDEN)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('opaf-') && n !== KAST).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !u.search) { const k = r.clone(); caches.open(KAST).then(c => c.put(e.request, k)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
