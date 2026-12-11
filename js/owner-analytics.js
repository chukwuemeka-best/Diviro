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
    html: `<div class="hero"><small>DIVIRO PLATFORM</small><h2>Registered accounts</h2><p>Only confirmed Supabase accounts are counted as users.</p></div>
      <div class="stats">${tile(stats.registered_accounts, 'Registered users')}</div>
      <div class="sec">User breakdown</div><div class="stats">
        ${tile(stats.registered_accounts, 'Registered accounts')}
        ${tile(stats.anonymous_devices, 'Unlinked device IDs (not users)')}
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
      <p class="muted small">Anonymous device IDs are diagnostic browser identifiers, not verified people or users. They are excluded from the registered-user total. Reinstalling, private browsing or blocked browser storage can create extra IDs.</p>
      <button class="btn ghost" data-act="refreshPlatformAnalytics">Refresh totals</button>`,
  };
}, { need: 'owner' });
acts.refreshPlatformAnalytics = () => go('/owner/analytics');