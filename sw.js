// Bump CACHE when you change index.html / ics.html / field.html so phones pick up the new version.
const CACHE = 'ics-monitor-v62';
const SHELL = [
  './',
  './index.html',
  './ics.html',
  './field.html',
  './report.html',
  './rice.html',
  './report-core.js',
  './neon.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];
const WAIT_MS = 2000;   // on a slow / half-dead mobile network, open from the saved copy after this long

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

let slowUntil = 0;   // once the network has been seen to hang, stop waiting for it for a while (every file used to wait in turn)

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // Google Apps Script calls go straight to network

  e.respondWith(caches.open(CACHE).then(function (cache) {
    // Always ask the network too (no-cache = GitHub Pages updates arrive) and keep the answer for next time.
    const net = fetch(req, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    });
    e.waitUntil(net.catch(function () {}));   // let the update finish in the background even after we answered from the cache
    return cache.match(req).then(function (hit) {
      if (!hit) return net.catch(function () { return cache.match('./index.html'); });   // never seen: must wait for the network
      if (Date.now() < slowUntil) return hit;                                             // network known to be slow: open at once
      // Seen before: use the network answer if it comes quickly, otherwise open the saved copy now.
      // (Offline fails at once; a weak mobile connection used to hang for a minute before falling back.)
      return Promise.race([
        net.catch(function () { return hit; }),
        new Promise(function (ok) { setTimeout(function () { slowUntil = Date.now() + 60000; ok(hit); }, WAIT_MS); })
      ]);
    });
  }));
});
