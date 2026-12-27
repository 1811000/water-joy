// Water Joy service worker: keeps the app on the phone so it opens at once, with or without internet,
// and shows the water reminders that arrive while the app is closed.
// Raise VERSION with every change, so phones fetch the new files.
var VERSION = 'water-v20';
var PUSH_SERVER = 'https://dailyjoy-push.asser1811.workers.dev';   // the same address is in app.js
var FILES = ['./', 'index.html', 'styles.css', 'core.js', 'pal.js', 'app.js', 'manifest.webmanifest',
             'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

// All files or none: a half-downloaded version is never used.
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

// Daily Joy and Basket Joy live at the same address, so only clear Water Joy's own old copies.
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('water-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// The saved copy first, so opening never waits for the network. A new version arrives as a new service worker.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
  }).then(function (r) { return r || fetch(e.request); }));
});

// The server sends an empty ping; telling it "seen" (/due) keeps its list tidy.
// iPhone requires every ping to show a notification. One tag: a new reminder replaces the last one.
self.addEventListener('push', function (e) {
  e.waitUntil(Promise.all([
    self.registration.showNotification('Time for some water 💧', { body: 'Tap to log a drink.', tag: 'water', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }),
    self.registration.pushManager.getSubscription().then(function (sub) {
      return sub && fetch(PUSH_SERVER + '/due', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    }).catch(function () {})
  ]));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    return list.length ? list[0].focus() : self.clients.openWindow('./');
  }));
});
