// DIVIRO service worker: keeps the app shell available offline. Data and files are never cached here
// (saved notes live in the separate "diviro-files" cache, which this file never deletes).
const V = 'diviro-shell-v4';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/main.js', 'js/api.js', 'js/ui.js', 'js/core.js', 'js/config.js', 'js/landing.js', 'js/auth.js', 'js/school.js', 'js/staff.js', 'js/results-admin.js', 'js/owner.js', 'js/owner-ai.js', 'js/extras.js', 'js/live.js', 'js/ai.js', 'css/ai.css', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('diviro-shell-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // never touch the database, payments or file storage
  e.respondWith(fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); } return res; }).catch(() => caches.match(r).then((m) => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
