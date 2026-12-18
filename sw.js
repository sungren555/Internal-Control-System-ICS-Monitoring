// Bump CACHE whenever any file in SHELL changes so phones pick up the new version.
const CACHE = 'ics-monitor-v65';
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
      var req = new Request(u, { cache: 'reload' });
      return c.add(req).catch(function () { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); });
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

// Not saved yet and no internet: show a message in the tab instead of the browser's sad-face page.
function offlineFallback(req) {
  if (req.mode === 'navigate' && req.destination === 'iframe') {
    return new Response(
      '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="font-family:system-ui,sans-serif;background:#dedede;color:#333;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">' +
      '<div style="padding:24px"><div style="font-size:48px">📡</div>' +
      '<p style="font-size:18px;font-weight:700">ទំព័រនេះមិនទាន់ត្រូវបានរក្សាទុកក្នុងឧបករណ៍</p>' +
      '<p>សូមភ្ជាប់ internet ម្តង ហើយបើកកម្មវិធីនេះឡើងវិញ។ បន្ទាប់ពីនោះអាចប្រើ offline បាន។</p>' +
      '<p style="color:#666">Open once while online to save this page for offline use.</p></div></body>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (req.mode === 'navigate') return caches.match('./index.html').then(function (r) { return r || Response.error(); });
  return Response.error();
}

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
    if (!hit) return net.catch(function () { return offlineFallback(req); });
    if (Date.now() < slowUntil) return hit;
    return Promise.race([
      net.catch(function () { return hit; }),
      new Promise(function (ok) {
        setTimeout(function () { slowUntil = Date.now() + 60000; ok(hit); }, WAIT_MS);
      })
    ]);
  }));
});
