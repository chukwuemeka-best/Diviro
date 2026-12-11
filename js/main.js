// Starts the app.
import * as api from './api.js';
import { route, loadMe, go, me, homePath, addRoute } from './core.js';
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
  else if (hashRes && !hashRes.error && me.user) { location.hash = me.profile || me.owner ? '#' + homePath() : '#/onboard'; }
  window.addEventListener('hashchange', route);
  await route();
  startNotifications();
  startLive();
  setTimeout(() => { syncPush(); maybeAsk(); }, 2500);
  window.addEventListener('hashchange', () => setTimeout(maybeAsk, 2500));
  window.addEventListener('offline', () => toast('You are offline. Saved notes still open.'));
  window.addEventListener('online', () => toast('Back online'));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
start().catch((e) => { document.getElementById('root').innerHTML = `<div style="padding:40px 20px;text-align:center;font-family:system-ui"><h2>Something went wrong</h2><p>${String(e.message || e).replace(/</g, '&lt;')}</p><button onclick="location.reload()">Reload</button></div>`; });
