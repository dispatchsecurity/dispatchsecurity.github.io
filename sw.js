/* NULL ITSM service worker (night candidate 19): installable shell.
   Static shell cache only. API requests are never cached and never
   served from cache; app HTML pages are network-first and are not
   stored, so no stale console or data is presented as current.
   Offline navigation falls back to offline.html, which states
   plainly that live data needs a connection. No push, no sync. */
'use strict';

var CACHE = 'null-itsm-shell-v1';
var SHELL = [
  'offline.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'css/null-fonts.css',
  'css/null-shell.css',
  'js/null-pwa.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isApiRequest(url) {
  return url.pathname.indexOf('/api/') !== -1;
}

function isStaticShellAsset(url) {
  return /\.(css|js|png|webmanifest)$/.test(url.pathname);
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isApiRequest(url)) return; // network only, never cached

  if (request.mode === 'navigate') {
    event.respondWith(
      // Revalidate so a heuristically cached HTML page is never
      // presented as current, and offline truly falls back below.
      fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
        .catch(function () { return caches.match('offline.html'); })
    );
    return;
  }

  if (isStaticShellAsset(url)) {
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(request).then(function (cached) {
          var network = fetch(request).then(function (response) {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          }).catch(function () { return cached; });
          return cached || network;
        });
      })
    );
  }
});
