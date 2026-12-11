// Bump CACHE whenever any file in SHELL changes so phones pick up the new version.
const CACHE = 'ics-monitor-v63';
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
const WAIT_MS = 2000;   // on a slow network, open from the saved copy after this long

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Cache one file at a time: a single missing file must not fail the whole install.
    return Promise.all(SHELL.map(function (u) {
      return c.add(u).catch(function () {});
    }));
  }));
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

let slowUntil = 0;   // once the network has been seen to hang, stop waiting for it for a while

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;   // Google Apps Script goes straight to network

  const net = fetch(req, { cache: 'no-cache' });

  // waitUntil must be called synchronously inside the listener (not inside .then)
  e.waitUntil(net.then(function (res) {
    if (res && res.ok) {
      return caches.open(CACHE).then(function (c) { return c.put(req, res.clone()); });
    }
  }).catch(function () {}));

  e.respondWith(caches.match(req).then(function (hit) {
    if (!hit) return net.catch(function () { return caches.match('./index.html'); });
    if (Date.now() < slowUntil) return hit;
    return Promise.race([
      net.catch(function () { return hit; }),
      new Promise(function (ok) {
        setTimeout(function () { slowUntil = Date.now() + 60000; ok(hit); }, WAIT_MS);
      })
    ]);
  }));
});
