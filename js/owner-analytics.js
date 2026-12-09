// Owner-only platform usage totals. Kept separate from existing console pages.
import * as api from './api.js';
import { addRoute, go } from './core.js';
import { acts } from './ui.js';

addRoute('/owner/analytics', async () => {
  const stats = await api.fn('platform-analytics', { action: 'summary' });
  const n = (v) => Number(v || 0).toLocaleString('en-NG');
  const tile = (value, label) => `<div class="stat"><b>${n(value)}</b><small>${label}</small></div>`;
  return {
    title: 'Platform users', wide: true,
    html: `<div class="hero"><small>DIVIRO PLATFORM</small><h2>Total users</h2><p>Registered accounts and anonymous devices that have opened Diviro.</p></div>
      <div class="stats">${tile(stats.total_users, 'Total users')}</div>
      <div class="sec">User breakdown</div><div class="stats">
        ${tile(stats.registered_accounts, 'Registered accounts')}
        ${tile(stats.anonymous_devices, 'Anonymous devices')}
        ${tile(stats.device_opens, 'All-time app opens')}
        ${tile(stats.opens_today, 'App opens today')}
        ${tile(stats.devices_today, 'Devices active today')}
        ${tile(stats.devices_seen, 'Devices recorded')}
      </div>
      <div class="sec">Schools and accounts</div><div class="stats">
        ${tile(stats.schools, 'Schools')}
        ${tile(stats.students, 'Student profiles')}
        ${tile(stats.teachers, 'Teacher profiles')}
        ${tile(stats.school_admins, 'School admin profiles')}
      </div>
      <p class="muted small">An anonymous device is counted once until it signs in. When it signs in, it is counted as a registered account instead. App opens are a separate activity count.</p>
      <button class="btn ghost" data-act="refreshPlatformAnalytics">Refresh totals</button>`,
  };
}, { need: 'owner' });
acts.refreshPlatformAnalytics = () => go('/owner/analytics');