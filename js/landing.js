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
  if (inApp) { sheet(`<h3>Open DIVIRO in your browser first</h3><p class="muted">Apps like WhatsApp, Facebook and Instagram open links in their own small browser, which cannot install apps.</p><ol class="small" style="line-height:1.8"><li>Tap the <b>three dots</b> (or the Share button) at the top.</li><li>Choose <b>Open in Chrome</b> (on iPhone: <b>Open in Safari</b>).</li><li>Press <b>Install app</b> again.</li></ol>${linkBtn}`); return; }
  if (isIOS) { sheet(`<h3>Add DIVIRO to your home screen</h3><p class="muted">On iPhone, open this page in <b>Safari</b>, tap the <b>Share</b> button (the square with an arrow), scroll down and tap <b>Add to Home Screen</b>.</p>${linkBtn}`); return; }
  sheet(`<h3>Install DIVIRO</h3><p class="muted">Your browser did not offer the install box yet. Try this:</p><ol class="small" style="line-height:1.8"><li>Use <b>Google Chrome</b> (or Samsung Internet).</li><li>Tap the <b>three dots</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.</li><li>No install option? DIVIRO may still be installed. Removing the icon from the home screen does not uninstall it. Look for DIVIRO in your app list and open it, or remove it completely in <b>Settings, Apps, DIVIRO, Uninstall</b>, then come back and press Install again.</li></ol>${linkBtn}`);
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
