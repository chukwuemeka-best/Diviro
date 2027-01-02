// The public website: what a visitor sees first.
import { addRoute, go, me, sel, homePath, needsName } from './core.js';
import { ic, logoMark, acts, esc, toast, sheet, copyText } from './ui.js';
import { CFG } from './config.js';

let deferred = null;
let onDeferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (onDeferred) onDeferred(); });
// The browser can offer the install box a moment after the page opens. Wait a little for it before giving up.
const waitForPrompt = (ms) => new Promise((res) => { if (deferred) return res(); const t = setTimeout(() => { onDeferred = null; res(); }, ms); onDeferred = () => { clearTimeout(t); onDeferred = null; res(); }; });
window.addEventListener('appinstalled', () => { deferred = null; toast('DIVIRO is on your home screen'); });
const UA = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(UA);
const inApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|Twitter|GSA\/|Telegram|WhatsApp/i.test(UA) || (/; wv\)/.test(UA) && !/Chrome\/\d+\.\d+\.\d+\.\d+ Mobile Safari/.test(UA));
const linkBtn = `<button class="btn block" style="margin-top:12px" data-act="copyhere">Copy the link</button>`;
acts.copyhere = () => copyText(location.href.split('#')[0]);
acts.install = async () => {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) { toast('DIVIRO is already installed'); return; }
  if (!deferred) await waitForPrompt(3000);
  if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch (_) { /* ignore */ } deferred = null; return; }
  const steps = (items) => `<ol class="inst">${items.map((t) => `<li><span>${t}</span></li>`).join('')}</ol>`;
  if (inApp) { sheet(`<h3>Open DIVIRO in your browser</h3><p class="muted">WhatsApp, Facebook and TikTok open links in a small browser that cannot install apps.</p>${steps(['Tap the <b>three dots</b> at the top.', 'Choose <b>Open in Chrome</b> (iPhone: <b>Open in Safari</b>).', 'Tap <b>Install app</b> again.'])}`); return; }
  if (isIOS) { sheet(`<h3>Add DIVIRO to your home screen</h3><p class="muted">On iPhone, use Safari.</p>${steps(['Tap the <b>Share</b> button, the square with an arrow.', 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>.'])}`); return; }
  sheet(`<h3>Add DIVIRO to your phone</h3><p class="muted">Your browser did not open the install box. Do this in Chrome:</p>${steps(['Tap the <b>three dots</b> at the top right.', 'Tap <b>Install app</b>, or <b>Add to Home screen</b>.', 'Tap <b>Install</b> or <b>Add</b>.'])}<p class="muted small inst-note">Already did this once? Look for DIVIRO in your app list, or remove it in Settings, Apps, DIVIRO, then try again.</p>`);
};

addRoute('/about', async () => ({ redirect: '/' }), { full: true });
addRoute('/', async () => {
  return { redirect: me.user ? (me.profile ? (me.profile.role === 'admin' ? '/admin' : me.profile.role === 'teacher' ? '/mine' : '/home') : me.owner ? '/owner' : needsName() ? '/onboard' : sel ? '/home' : '/schools') : sel ? '/home' : '/schools' };
}, { full: true });

// Coming from the website's "Install app" button: offer the install box right away (a tap is needed for the browser to allow it).
if (/[?&]install=1/.test(location.search) && !(matchMedia('(display-mode: standalone)').matches || navigator.standalone)) {
  history.replaceState(null, '', location.pathname + location.hash);
  setTimeout(() => sheet(`<h3>Install DIVIRO</h3><p class="muted">Put DIVIRO on your home screen. It opens like any other app and works with little data.</p><button class="btn block" style="margin-top:12px" data-act="install">Install app</button><button class="btn ghost block" style="margin-top:8px" data-act="closesheet">Continue in browser</button>`), 900);
}
