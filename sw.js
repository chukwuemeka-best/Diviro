// DIVIRO service worker: keeps the app shell available offline. Data and files are never cached here
// (saved notes live in the separate "diviro-files" cache, which this file never deletes).
const V = 'diviro-shell-v132';
const SHELL = ['/app/', '/app/index.html', '/css/app.css', '/css/brand.css', '/css/showcase.css', '/css/library.css', '/css/compact.css', '/css/home.css', '/icons/logo.jpg', '/js/main.js', '/js/api.js', '/js/ui.js', '/js/core.js', '/js/config.js', '/js/landing.js', '/js/auth.js', '/js/school.js', '/js/staff.js', '/js/results-admin.js', '/js/owner.js', '/js/owner-ai.js', '/js/extras.js', '/js/live.js', '/js/push.js', '/js/notifications.js', '/js/ai.js', '/css/ai.css', '/css/prefs.css', '/css/tools.css', '/css/community.css', '/js/community.js', '/js/prefs.js', '/js/tools.js', '/js/settings.js', '/js/gate.js', '/js/logo.js', '/js/calc-engine.js', '/js/store.js', '/js/owner-store.js', '/js/library.js', '/js/school-website.js', '/js/ai-prep.js', '/js/google.js', '/js/xlsx-read.js', '/js/pdf-viewer.js', '/js/reader.js', '/css/pdf-viewer.css', '/css/design.css', '/css/design.css', '/js/school-analytics.js', '/js/owner-analytics.js', '/css/student-premium.css', '/manifest.webmanifest', '/icons/icon-192.png'];
const SHELL_SET = new Set(SHELL.map((u) => u.split('?')[0]));
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('diviro-shell-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // never touch the database, payments or file storage
  if (r.mode === 'navigate' && !u.pathname.startsWith('/app/')) return; // the website and its pages always come straight from the network
  // Fast path: the app's own files were saved together when this version installed, so open them straight from the device
  // and refresh them quietly in the background. If anything is missing or goes wrong, fall back to the normal way below.
  const key = r.mode === 'navigate' && u.pathname.startsWith('/app') ? '/app/' : u.pathname;
  const normal = () => new Promise((resolve) => {
    const net = fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); } return res; });
    const cached = () => caches.match(r).then((m) => m || (r.mode === 'navigate' ? caches.match('/app/index.html') : null));
    e.waitUntil(net.catch(() => {}));
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const t = setTimeout(() => cached().then((m) => { if (m) fin(m); }), 4000);
    net.then((res) => { clearTimeout(t); fin(res); }).catch(() => { clearTimeout(t); cached().then((m) => fin(m || Response.error())).catch(() => fin(Response.error())); });
  });
  if (!SHELL_SET.has(key)) { e.respondWith(normal()); return; }
  e.respondWith(caches.open(V).then((c) => c.match(key === '/app/' ? '/app/index.html' : r)).then((m) => {
    if (m && !m.redirected && m.status === 200) {
      e.waitUntil(fetch(r).then((res) => { if (res.ok) return caches.open(V).then((c) => c.put(r, res)); }).catch(() => {}));
      return m;
    }
    return normal();
  }).catch(() => normal()));
});

// ----- notifications -----
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'DIVIRO', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'DIVIRO', { body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'diviro', renotify: true, vibrate: [120, 60, 120], data: { url: d.url || '#/home' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL((e.notification.data && e.notification.data.url) || '#/home', self.location.origin + '/app/').href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => { for (const c of list) { if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); } } return self.clients.openWindow(url); }));
});
