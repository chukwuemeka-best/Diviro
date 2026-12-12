// Notifications: anyone who opens a school's Library can turn them on or off. No account needed.
import * as api from './api.js';
import { CFG } from './config.js';
import { sel } from './core.js';
import { esc, ic, acts, sheet, closeSheet, toast, lsGet, lsSet, $ } from './ui.js';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!CFG.VAPID_PUBLIC && location.protocol !== 'file:';
const key = (b64) => { const p = '='.repeat((4 - (b64.length % 4)) % 4); const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); };
async function current() { try { const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription(); } catch (_) { return null; } }

export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return (Notification.permission === 'granted' && (await current())) && lsGet('push', 'on') !== 'off' ? 'on' : 'off';
}
async function save(sub) {
  const j = sub.toJSON(); await api.rpc('save_push', { p_school: sel.id, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
}
export async function enablePush() {
  if (!pushSupported()) { toast('This phone or browser cannot show notifications.', 'err'); return false; }
  if (!sel) { toast('Choose your school first.', 'err'); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Notifications are blocked. Allow them in your phone settings for this app.', 'err'); return false; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(CFG.VAPID_PUBLIC) });
  await save(sub); lsSet('push', 'on'); return true;
}
export async function disablePush() {
  const sub = await current(); lsSet('push', 'off');
  if (sub) { try { await api.rpc('drop_push', { p_endpoint: sub.endpoint }); } catch (_) { /* ignore */ } await sub.unsubscribe().catch(() => {}); }
}
// keep the saved school right if the person changes school
export async function syncPush() { try { if (sel && (await pushState()) === 'on') await save(await current()); } catch (_) { /* ignore */ } }

// first time: ask nicely, once
export function maybeAsk() {
  if (!pushSupported() || !sel || lsGet('pushAsked', false) || Notification.permission !== 'default' || document.getElementById('sheet')) return;
  lsSet('pushAsked', true);
  sheet(`<h3>${ic('bell', 20)} Get school news instantly</h3><p class="muted">Allow notifications and ${esc(sel.name)} can tell you at once about new Library uploads, notices and results. You can turn this off any time in Account.</p><div class="row"><button class="btn" data-act="pushyes">Allow notifications</button><button class="btn ghost" data-act="pushno">Not now</button></div>`);
}
acts.pushyes = async () => { closeSheet(); if (await enablePush()) toast('Notifications are on'); };
acts.pushno = () => closeSheet();

export async function fillPushBox() {
  const box = $('#pushbox'); if (!box) return;
  const st = await pushState();
  box.innerHTML = st === 'unsupported' ? '<p class="muted small">This phone or browser cannot show notifications. On iPhone, add DIVIRO to the home screen first.</p>'
    : st === 'denied' ? '<p class="muted small">Notifications are blocked for this app. Allow them in your phone settings, then come back here.</p>'
    : `<label class="sw"><span><b>School notifications</b><br><small class="muted">New Library uploads, notices and results from ${esc(sel ? sel.name : 'your school')}.</small></span><input type="checkbox" id="pushsw" data-act="pushtoggle" ${st === 'on' ? 'checked' : ''}></label>`;
}
acts.pushtoggle = async (el) => {
  if (el.checked) { const ok = await enablePush().catch((e) => { toast(e.message, 'err'); return false; }); if (!ok) el.checked = false; else toast('Notifications are on'); }
  else { await disablePush(); toast('Notifications are off'); }
};

// teachers and admins
export async function sendPush(title, body, url) {
  if (!sel) throw new Error('No school');
  return api.fn('push-send', { school_id: sel.id, title, body: body || '', url: url || '#/home' });
}
