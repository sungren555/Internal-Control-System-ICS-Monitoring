// Bump CACHE whenever any file in SHELL changes so phones pick up the new version.
const CACHE = 'ics-monitor-v67';
const SHELL = [
  './',
  './index.html',
  './ics.html',
  './field.html',
  './report.html',
  './rice.html',
  './report-core.js',
  './neon.css',
  './manifest.json'
];
const OPTIONAL = [   // nice to have, never blocks the install
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];
const WAIT_MS = 2000;   // on a slow network, open from the saved copy after this long

function addFresh(c, u) {
  return c.add(new Request(u, { cache: 'reload' }))
    .catch(function () { return c.add(new Request(u, { cache: 'reload' })); });   // one retry
}

self.addEventListener('install', function (e) {
  // If ANY core file cannot be saved (e.g. weak signal), the install FAILS on purpose:
  // the phone keeps the old version + old saved files and tries again on the next visit.
  // (Before, a failed save was ignored, the old cache was then deleted, and the app
  //  opened with nothing -> "This site can't be reached / ERR_FAILED".)
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all([
      Promise.all(SHELL.map(function (u) { return addFresh(c, u); })),
      Promise.all(OPTIONAL.map(function (u) { return addFresh(c, u).catch(function () {}); }))
    ]);
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.match('./index.html'); }).then(function (ok) {
      if (!ok) return;   // new cache is empty: keep the old one, never leave the phone with nothing
      return caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      });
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
      '<p style="color:#666">Open once while online to save this page for offline use.</p>' +
      '<button onclick="location.reload()" style="font:inherit;padding:10px 22px;border-radius:10px;border:0;background:#256b30;color:#fff">Retry</button></div></body>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (req.mode === 'navigate') {
    return caches.match('./').then(function (r) { return r || caches.match('./index.html'); })
      .then(function (r) { return r || Response.error(); });
  }
  return Response.error();
}

// Saved copy for this request; for page opens also ignore ?query parts (e.g. ?source=pwa).
function lookup(req) {
  return caches.match(req).then(function (r) {
    if (r || req.mode !== 'navigate') return r;
    return caches.match(req, { ignoreSearch: true });
  });
}

// A saved response flagged "redirected" makes Chrome refuse to open the page (ERR_FAILED).
function clean(r) {
  if (!r || !r.redirected) return r;
  return r.blob().then(function (b) { return new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers }); });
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

  e.respondWith(lookup(req).then(function (hit) {
    var out;
    if (!hit) {
      out = net.catch(function () { return offlineFallback(req); });
    } else if (Date.now() < slowUntil) {
      out = Promise.resolve(hit);
    } else {
      // use the live page only if it really loaded OK; otherwise the saved copy
      var live = net.then(function (r) { return (r && r.ok) ? r : hit; }, function () { return hit; });
      out = Promise.race([
        live,
        new Promise(function (ok) {
          setTimeout(function () { slowUntil = Date.now() + 60000; ok(hit); }, WAIT_MS);
        })
      ]);
    }
    return out.then(clean);
  }));
});
