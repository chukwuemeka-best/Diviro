// Starts the app.
import * as api from './api.js';
import { route, loadMe, go, me, homePath, needsName, addRoute, rerender } from './core.js';
import { applyPrefs } from './auth.js';
import './landing.js';
import './school.js';
import './school-analytics.js';
import './library.js';
import './staff.js';
import './school-website.js';
import './community.js';
import './results-admin.js';
import './owner.js';
import './owner-analytics.js';
import './owner-ai.js';
import { loadSettings } from './extras.js';
import './store.js';
import './owner-store.js';
import './tools.js';
import './settings.js';
import './gate.js';
import './prefs.js';
import { startLive } from './live.js';
window.__diviroBooted = true;
import { maybeAsk, syncPush } from './push.js';
import { startNotifications } from './notifications.js';
import { toast, $, deviceId } from './ui.js';

applyPrefs();
window.addEventListener('error', (e) => { console.error(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); });

async function start() {
  const hashRes = api.readAuthHash();
  if (hashRes && hashRes.error) toast(hashRes.error, 'err');
  await Promise.all([loadMe(), loadSettings()]);
  // Count one app open per launch; this never blocks app startup.
  api.fn('platform-analytics', { action: 'count', device_id: deviceId() }).catch(() => {});
  if (hashRes && hashRes.type === 'recovery') { location.hash = '#/newpass'; }
  else if (hashRes && !hashRes.error && me.user) { location.hash = '#' + (needsName() ? '/onboard' : homePath()); }
  window.addEventListener('hashchange', route);
  await route();
  startNotifications();
  startLive();
  setTimeout(() => { syncPush(); maybeAsk(); }, 2500);
  window.addEventListener('hashchange', () => setTimeout(maybeAsk, 2500));
  window.addEventListener('offline', () => toast('You are offline. Saved pages and notes still open.'));
  window.addEventListener('online', () => { toast('Back online'); api.flushQueue(); });
  // Offline: pages open from what was last read. Changes made offline wait on the phone, then are sent by themselves.
  window.addEventListener('diviro:stale', () => toast('You are offline. Showing what was saved on this phone.'));
  const bar = document.createElement('div'); bar.id = 'qbar'; bar.setAttribute('role', 'status'); bar.hidden = true; document.body.appendChild(bar);
  window.addEventListener('diviro:queue', (e) => { const n = e.detail || 0; bar.hidden = !n; bar.textContent = n + (n === 1 ? ' change is' : ' changes are') + ' saved on this phone. Sending when you are online.'; });
  window.addEventListener('diviro:synced', (e) => { const d = e.detail || {}; toast(d.dropped ? 'Some saved changes could not be sent.' : 'Your saved changes were sent.'); rerender(); });
  api.queuedCount().then((n) => { if (n) window.dispatchEvent(new CustomEvent('diviro:queue', { detail: n })); });
  api.flushQueue(); setInterval(() => api.flushQueue(), 30000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((reg) => {
      // Check immediately, then once a minute and whenever the app returns to the screen.
      const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      check();
      setInterval(check, 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    }).catch(() => {});
    // A new version took over: tell the person with one small tap, and refresh by itself when they come back to the app.
    let shown = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || shown) return; shown = true;
      const b = document.createElement('button'); b.type = 'button';
      b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:30000;background:#3F13A8;color:#fff;border:0;border-radius:999px;padding:12px 20px;font:700 .9rem system-ui,sans-serif;box-shadow:0 10px 26px -8px rgba(63,19,168,.7)';
      b.textContent = 'DIVIRO has a new version. Tap to update'; b.onclick = () => location.reload();
      document.body.appendChild(b);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) location.reload(); }, { once: true });
    });
  }
}
start().catch((e) => { document.getElementById('root').innerHTML = `<div style="padding:40px 20px;text-align:center;font-family:system-ui"><h2>Something went wrong</h2><p>${String(e.message || e).replace(/</g, '&lt;')}</p><button onclick="location.reload()">Reload</button></div>`; });
