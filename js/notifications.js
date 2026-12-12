// School notification inbox, unread badge, and per-user read tracking.
import * as api from './api.js';
import { addRoute, me, sel, rerender } from './core.js';
import { esc, ic, ago, toast, acts, lsGet, lsSet, deviceId } from './ui.js';
import { pushState, enablePush } from './push.js';

const localKey = () => 'noticeReads:' + (sel ? sel.id : 'none') + ':' + (me.user ? me.user.id : deviceId());
const localIds = () => {
  const v = lsGet(localKey(), []);
  return new Set(Array.isArray(v) ? v.map(String) : []);
};
function saveLocal(ids) { lsSet(localKey(), [...new Set([...localIds(), ...ids.map(String)])]); }

async function readIds(notices) {
  const ids = notices.map((n) => n.id).filter(Boolean);
  if (me.user && ids.length) {
    try {
      const rows = await api.from('notice_reads').select('notice_id').eq('user_id', me.user.id).in('notice_id', ids).limit(1000);
      return new Set(rows.map((r) => r.notice_id));
    } catch (_) { /* older cached app or offline: use this device's read state */ }
  }
  return localIds();
}

async function persistRead(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return true;
  if (me.user) {
    try {
      await api.from('notice_reads').insert(unique.map((notice_id) => ({ user_id: me.user.id, notice_id })));
      return true;
    } catch (e) {
      if (e.status === 409) return true;
    }
  }
  saveLocal(unique);
  return false;
}

export async function unreadNotices() {
  if (!sel) return 0;
  const notices = await api.from('notices').select('id').eq('school_id', sel.id).order('created_at', false).limit(500);
  const reads = await readIds(notices);
  return notices.reduce((n, item) => n + (reads.has(item.id) ? 0 : 1), 0);
}

export async function refreshNotificationBell() {
  const badge = document.getElementById('notification-badge');
  const link = document.getElementById('notification-bell');
  if (!badge || !link) return;
  if (!sel) { badge.hidden = true; return; }
  try {
    const notices = await api.from('notices').select('id').eq('school_id', sel.id).order('created_at', false).limit(500);
    const reads = await readIds(notices);
    const count = notices.reduce((n, item) => n + (reads.has(item.id) ? 0 : 1), 0);
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
    link.setAttribute('aria-label', count ? 'Notifications, ' + count + ' unread' : 'Notifications');
    link.title = count ? count + ' unread notification' + (count === 1 ? '' : 's') : 'Notifications';
  } catch (_) { badge.hidden = true; }
}

addRoute('/notifications', async () => {
  if (!sel) return {
    title: 'Notifications',
    html: `<div class="card empty">${ic('bell', 36)}<h3>Choose your school first</h3><p class="muted">School announcements will appear here.</p><a class="btn" href="#/schools">Find my school</a></div>`,
  };
  const [notices, push] = await Promise.all([
    api.from('notices').select('*').eq('school_id', sel.id).order('created_at', false).limit(100),
    pushState().catch(() => 'unsupported'),
  ]);
  const reads = await readIds(notices);
  const unread = notices.filter((n) => !reads.has(n.id));
  const pushHtml = push === 'on'
    ? `<div class="notification-push-status"><div><b>${ic('bell', 16)} Phone alerts are on</b><small>New school announcements can appear on this device.</small></div><span class="pill ok">Enabled</span></div>`
    : push === 'denied'
      ? `<div class="notification-push-status"><div><b>Phone alerts are blocked</b><small>Allow notifications for DIVIRO in your phone or browser settings.</small></div></div>`
      : push === 'unsupported'
        ? `<div class="notification-push-status"><div><b>Phone alerts unavailable</b><small>This browser cannot receive push notifications. You can still read announcements here.</small></div></div>`
        : `<div class="notification-push-status"><div><b>Get school updates on your phone</b><small>Turn on alerts to be notified when your school posts an announcement.</small></div><button class="btn s" data-act="notifenable">Turn on alerts</button></div>`;
  return {
    title: 'Notifications', wide: true,
    html: `<div class="notifications-page">
      <header class="notifications-heading"><div><h1>Notifications</h1><p>School announcements and important updates from ${esc(sel.name)}.</p></div>${unread.length ? `<button class="btn s ghost" data-act="readallnotices">Mark all as read</button>` : `<span class="pill ok">All caught up</span>`}</header>
      ${pushHtml}
      ${notices.length ? `<div class="notification-list">${notices.map((n) => {
        const isRead = reads.has(n.id);
        return `<article class="notification-item ${isRead ? 'read' : 'unread'}">
          <span class="notification-symbol">${ic('bell', 20)}</span>
          <div class="grow"><div class="row" style="justify-content:space-between;align-items:flex-start"><h3>${!isRead ? '<span class="notification-unread-dot"></span>' : ''}${esc(n.title)}</h3><small class="notification-time">${ago(n.created_at)}</small></div>
          ${n.body ? `<p>${esc(n.body)}</p>` : ''}
          ${n.image_path ? '<small class="muted">Picture attached to this announcement</small>' : ''}
          ${!isRead ? `<div style="margin-top:10px"><button class="btn s ghost" data-act="readnotice" data-id="${esc(n.id)}">Mark as read</button></div>` : ''}
          </div>
        </article>`;
      }).join('')}</div>` : `<div class="card empty">${ic('bell', 36)}<h3>No announcements yet</h3><p class="muted">When your school posts an announcement, it will appear here.</p></div>`}
    </div>`,
    after() { refreshNotificationBell(); },
  };
});

acts.readnotice = async (el) => {
  const ok = await persistRead([el.dataset.id]);
  if (!ok) toast('Marked as read on this device. Sign in to sync read status across devices.');
  await rerender(); refreshNotificationBell();
};
acts.readallnotices = async () => {
  if (!sel) return;
  const notices = await api.from('notices').select('id').eq('school_id', sel.id).limit(500);
  const reads = await readIds(notices);
  const ids = notices.filter((n) => !reads.has(n.id)).map((n) => n.id);
  const ok = await persistRead(ids);
  if (!ok && ids.length) toast('Read status saved on this device only.');
  await rerender(); refreshNotificationBell();
};
acts.notifenable = async () => {
  try {
    if (await enablePush()) { toast('Phone alerts are enabled on this device.'); await rerender(); }
  } catch (e) { toast(e.message || 'Could not enable notifications.', 'err'); }
};

let started = false;
export function startNotifications() {
  if (started) return;
  started = true;
  refreshNotificationBell();
  window.addEventListener('hashchange', () => setTimeout(refreshNotificationBell, 250));
  window.addEventListener('focus', refreshNotificationBell);
  window.addEventListener('diviro:notifications-changed', () => setTimeout(refreshNotificationBell, 250));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNotificationBell(); });
  setInterval(refreshNotificationBell, 30000);
}
