// DIVIRO owner console: schools, payments, alerts and the general library.
import * as api from './api.js';
import { addRoute, me, rerender } from './core.js';
import { storeCard } from './owner-store.js';
import { vbadge, esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtBytes, fmtDate, ago, naira, daysLeft, debounce, $ } from './ui.js';

const ST = { pending: 'warn', active: 'ok', suspended: 'bad', archived: 'gray' };
const iso = (d) => d.toISOString().slice(0, 10);
const addYear = (d) => { const x = new Date(d); x.setFullYear(x.getFullYear() + 1); return x; };
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };

addRoute('/owner', async () => {
  const [schools, pays, alerts] = await Promise.all([
    api.from('schools').select('id,status,plan_end,type,plan').limit(5000),
    api.from('payments').select('amount_kobo,status,paid_at').eq('status', 'success').limit(5000),
    api.from('alerts').select('*').eq('resolved', false).order('created_at', false).limit(10),
  ]);
  const by = (s) => schools.filter((x) => x.status === s).length;
  const total = pays.reduce((a, p) => a + Number(p.amount_kobo), 0) / 100;
  const m = new Date().toISOString().slice(0, 7); const month = pays.filter((p) => (p.paid_at || '').startsWith(m)).reduce((a, p) => a + Number(p.amount_kobo), 0) / 100;
  const soon = schools.filter((s) => s.status === 'active' && s.plan !== 'free' && s.plan_end && daysLeft(s.plan_end) <= 30).length;
  return {
    title: 'Console', wide: true,
    html: `<div class="hero"><small>DIVIRO owner</small><h2>Console</h2><p>Everything across all schools.</p></div>
    <div class="stats"><div class="stat"><b>${by('active')}</b><small>Active schools</small></div><div class="stat"><b>${by('pending')}</b><small>Waiting to pay</small></div><div class="stat"><b>${soon}</b><small>Ending in 30 days</small></div>${me.owner ? `<div class="stat"><b>${naira(month)}</b><small>This month</small></div><div class="stat"><b>${naira(total)}</b><small>All time</small></div>` : ''}</div>
    ${alerts.length ? `<div class="banner warn">${ic('alert')}<div><b>${alerts.length} thing${alerts.length === 1 ? '' : 's'} need your attention.</b> <a href="#/owner/alerts">Open alerts</a></div></div>` : `<div class="banner ok">${ic('check')}<div>All good. Nothing needs your attention.</div></div>`}
    <div class="tiles"><a class="tile" href="#/owner/schools">${ic('layers', 22)}Schools</a><a class="tile" href="#/owner/payments">${ic('cash', 22)}Payments</a><a class="tile" href="#/owner/alerts">${ic('alert', 22)}Alerts</a><a class="tile" href="#/owner/library">${ic('lib', 22)}Library</a><a class="tile" href="#/owner/requests">${ic('bell', 22)}Requests</a><a class="tile" href="#/owner/audit">${ic('clock', 22)}Activity</a>${me.owner ? `<a class="tile" href="#/owner/analytics">${ic('users', 22)}Users</a><a class="tile" href="#/owner/groups">${ic('layers', 22)}Groups</a><a class="tile" href="#/owner/products">${ic('cash', 22)}Products</a><a class="tile" href="#/owner/testpay">${ic('cash', 22)}Test payment</a><a class="tile" href="#/owner/ratings">${ic('star', 22)}Ratings</a><a class="tile" href="#/owner/referrals">${ic('users', 22)}Referrals</a><a class="tile" href="#/owner/team">${ic('user', 22)}Team</a><a class="tile" href="#/owner/ai">${ic('spk', 22)}AI</a><a class="tile" href="#/owner/settings">${ic('shield', 22)}Settings</a><a class="tile" href="#/owner/usage">${ic('database', 22)}Data usage</a>` : ''}</div>`,
  };
}, { need: 'console' });


const usageBytes = (n) => {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1024) return v + ' B';
  const units = ['KB', 'MB', 'GB', 'TB']; let x = v / 1024; let i = 0;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i++; }
  return x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2) + ' ' + units[i];
};
const usageMeter = (label, used, limit, note) => {
  const pct = limit > 0 ? Math.min(100, Math.max(0, used / limit * 100)) : 0;
  const tone = pct >= 90 ? 'bad' : pct >= 75 ? 'warn' : 'ok';
  const color = tone === 'bad' ? '#dc2626' : tone === 'warn' ? '#d97706' : '#16a34a';
  return `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px"><div><b>${label}</b><div class="muted small">${usageBytes(used)} used of ${usageBytes(limit)}</div></div><b>${pct.toFixed(1)}%</b></div><div role="progressbar" aria-label="${label} usage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(1)}" style="height:9px;background:var(--line,#e5e7eb);border-radius:99px;overflow:hidden;margin:12px 0"><div style="height:100%;width:${pct}%;background:${color};border-radius:99px"></div></div><div class="row" style="justify-content:space-between"><small class="muted">${note}</small><span class="pill ${tone}">${pct >= 90 ? 'Near limit' : pct >= 75 ? 'Watch usage' : 'Healthy'}</span></div></div>`;
};

addRoute('/owner/usage', async () => {
  let u;
  try { u = await api.rpc('owner_platform_usage', {}); }
  catch (e) { return { title: 'Data usage', wide: true, html: `<a class="small" href="#/owner">← Console</a><div class="card" style="margin-top:12px"><h3>Usage data unavailable</h3><p class="muted">${esc(e.message || 'Could not load Supabase usage.')}</p><button class="btn" data-act="refreshusage">Try again</button></div>` }; }
  const db = Number(u.database_bytes || 0);
  const storage = Number(u.storage_bytes || 0);
  const dbLimit = 500 * 1024 * 1024;
  const storageLimit = 1024 * 1024 * 1024;
  const when = u.measured_at ? new Date(u.measured_at).toLocaleString() : 'Just now';
  return {
    title: 'Data usage', wide: true,
    html: `<a class="small" href="#/owner">← Console</a>
      <div class="hero" style="margin-top:10px"><small>DIVIRO PLATFORM</small><h2>Supabase data usage</h2><p>Monitor database and Supabase file storage capacity before you reach your plan limits.</p></div>
      <div class="banner ok"><div><b>Current plan: Free</b><br><span class="small">These are the included Free-plan quotas for this project.</span></div></div>
      ${usageMeter('Postgres database', db, dbLimit, '500 MB included · Actual database size')}
      ${usageMeter('Supabase Storage', storage, storageLimit, '1 GB included · Stored object files')}
      <div class="card"><h4>Storage details</h4><div class="li"><span class="grow">Files stored in Supabase</span><b>${Number(u.storage_objects || 0).toLocaleString()}</b></div><div class="li"><span class="grow">Database used</span><b>${usageBytes(db)}</b></div><div class="li"><span class="grow">Supabase Storage used</span><b>${usageBytes(storage)}</b></div><small class="muted">Last measured: ${esc(when)}</small></div>
      <div class="banner warn"><div><b>Important</b><br><span class="small">This monitor reports Postgres database size and Supabase Storage objects. It does not include Backblaze B2 files, network egress, bandwidth, compute, or provisioned disk usage. Those are separate usage and billing measurements.</span></div></div>
      <div class="row" style="justify-content:space-between"><a class="btn ghost" target="_blank" rel="noopener noreferrer" href="https://supabase.com/dashboard/org/pudbbsaeulgkxxllvblf/usage">Open Supabase usage & billing</a><button class="btn" data-act="refreshusage">${ic('refresh-cw',16)} Refresh</button></div>`,
  };
}, { need: 'owner' });
acts.refreshusage = () => rerender();

addRoute('/owner/schools', async () => {
  const list = await api.from('schools').select('*').order('created_at', false).limit(2000);
  const row = (s) => `<a class="li" href="#/owner/school/${esc(s.id)}" style="text-decoration:none;color:inherit"><span class="ava">${esc(s.code)}</span><span class="grow" style="min-width:0"><b>${esc(s.name)}</b><br><small class="muted">${esc([s.town, s.state].filter(Boolean).join(', '))} · ${s.type}${s.phone ? ' · Contact/WhatsApp: ' + esc(s.phone) : ''}${s.status === 'pending' ? ' · Pending for ' + esc(ago(s.created_at)) : s.plan === 'free' ? ' · Free plan' : s.plan_end ? ' · ends ' + fmtDate(s.plan_end) : ''}</small></span><span class="pill ${ST[s.status]}">${s.status === 'active' ? 'Activated' : esc(s.status)}</span></a>`;
  return {
    title: 'Schools', wide: true,
    html: `<input class="in" id="oq" placeholder="Search schools" style="margin-bottom:12px" autocomplete="off"><div class="card" id="ol"></div>`,
    after() { const d = () => { const q = $('#oq').value.toLowerCase(); const r = list.filter((s) => !q || (s.name + s.code + (s.town || '') + s.status).toLowerCase().includes(q)); $('#ol').innerHTML = r.length ? r.map(row).join('') : '<div class="empty">No schools yet.</div>'; }; d(); $('#oq').addEventListener('input', debounce(d, 120)); },
  };
}, { need: 'console' });

addRoute('/owner/school/:id', async ({ params }) => {
  const s = await api.from('schools').select('*').eq('id', params.id).first();
  if (!s) return { title: 'School', html: '<div class="empty"><h3>School not found</h3></div>' };
  const [mem, blk] = me.owner ? await Promise.all([api.from('profiles').select('id,full_name,phone,role').eq('school_id', s.id).order('role').limit(300), api.from('blocked_accounts').select('user_id,reason').eq('school_id', s.id).limit(300)]).catch(() => [[], []]) : [[], []];
  const bmap = Object.fromEntries(blk.map((b) => [b.user_id, b.reason]));
  const [u, admins, pays] = await Promise.all([api.rpc('school_usage', { p_school: s.id }).catch(() => ({ used_bytes: 0, limit_bytes: 0 })), api.from('profiles').select('full_name,phone,role').eq('school_id', s.id).eq('role', 'admin').limit(10), api.from('payments').select('*').eq('school_id', s.id).order('created_at', false).limit(20)]);
  const d = daysLeft(s.plan_end);
  const store = me.owner ? await storeCard(s).catch(() => '') : '';
  return {
    title: s.name, wide: true,
    html: `<a class="small" href="#/owner/schools">← All schools</a><div class="card" style="margin-top:10px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(s.name)}</h2><span class="pill ${ST[s.status]}">${esc(s.status)}</span></div>
    ${s.verified ? `<div style="margin:8px 0">${vbadge()}</div>` : ''}<p class="muted">${esc(s.code)} · ${s.type} · ${esc([s.town, s.state].filter(Boolean).join(', '))}<br>School contact / WhatsApp: <b>${esc(s.phone || 'Not provided')}</b>${s.email ? ' · ' + esc(s.email) : ''}${s.status === 'pending' ? '<br>Pending for ' + esc(ago(s.created_at)) : ''}</p>
    <div class="stats"><div class="stat"><b style="font-size:1rem">${s.plan === 'free' ? 'Free' : s.plan_end ? fmtDate(s.plan_end) : '-'}</b><small>${s.plan === 'free' ? 'Plan (no end date)' : 'Plan ends' + (d !== null && d >= 0 ? ' (' + d + 'd)' : '')}</small></div><div class="stat"><b style="font-size:1rem">${fmtBytes(u.used_bytes)}</b><small>of ${fmtBytes(u.limit_bytes)}</small></div><div class="stat"><b style="font-size:1rem">${s.free_first_year ? 'Yes' : 'No'}</b><small>Free first year</small></div></div>
    ${admins.length ? `<p class="small"><b>Admin${admins.length > 1 ? 's' : ''}:</b> ${admins.map((a) => esc(a.full_name) + ' (' + esc(a.phone) + ')').join(', ')}</p>` : ''}</div>
    ${me.owner ? `<div class="card"><h4>Actions</h4><div class="row">
    ${s.status !== 'active' ? `<button class="btn" data-act="grantfree" data-id="${esc(s.id)}">Activate for 1 term</button>` : ''}
    ${s.status === 'active' ? `<button class="btn ghost" data-act="extend" data-id="${esc(s.id)}">Extend plan…</button>` : ''}
    <button class="btn ${s.verified ? 'ghost' : ''}" data-act="toggleverify" data-id="${esc(s.id)}" data-v="${s.verified ? '0' : '1'}">${s.verified ? 'Remove Verified badge' : 'Give Verified badge'}</button>
    <button class="btn ghost" data-act="addgb" data-id="${esc(s.id)}">Add storage…</button>
    ${s.status === 'suspended' ? `<button class="btn" data-act="setstatus" data-id="${esc(s.id)}" data-s="active">Reopen school</button>` : s.status !== 'archived' ? `<button class="btn danger" data-act="setstatus" data-id="${esc(s.id)}" data-s="suspended">Suspend</button>` : `<button class="btn" data-act="setstatus" data-id="${esc(s.id)}" data-s="active">Restore from archive</button>`}
    ${s.status !== 'archived' ? `<button class="btn ghost" data-act="setstatus" data-id="${esc(s.id)}" data-s="archived">Archive</button>` : ''}<button class="btn danger" data-act="delschool" data-id="${esc(s.id)}" data-n="${esc(s.name)}">Delete school</button></div></div>` : ''}
    ${me.owner && mem.length ? `<div class="sec">Accounts (${mem.length})</div><div class="card">${mem.map((a) => `<div class="li"><span class="grow" style="min-width:0"><b>${esc(a.full_name)}</b> <small class="muted">${esc(a.role)} · ${esc(a.phone || '')}</small>${bmap[a.id] !== undefined ? `<br><span class="pill bad">Blocked</span> <small class="muted">${esc(bmap[a.id] || 'No reason given')}</small>` : ''}</span>${bmap[a.id] !== undefined ? `<button class="btn ghost s" data-act="unblockacct" data-id="${esc(a.id)}" data-n="${esc(a.full_name)}">Unblock</button>` : `<button class="btn danger s" data-act="blockacct" data-id="${esc(a.id)}" data-n="${esc(a.full_name)}">Block</button>`}</div>`).join('')}</div>` : ''}
    ${store}
    ${pays.length ? `<div class="sec">Payments</div><div class="card" style="overflow-x:auto"><table class="t"><tr><th>Date</th><th>For</th><th>Amount</th><th>Status</th></tr>${pays.map((p) => `<tr><td>${fmtDate(p.created_at)}</td><td>${esc(p.purpose)}</td><td>${naira(p.amount_kobo / 100)}</td><td><span class="pill ${p.status === 'success' ? 'ok' : p.status === 'pending' ? 'warn' : 'bad'}">${esc(p.status)}</span></td></tr>`).join('')}</table></div>` : ''}`,
  };
}, { need: 'console' });
acts.blockacct = (el) => sheet(`<h3>Block ${esc(el.dataset.n)}?</h3><p class="muted small">This person is signed out now and cannot sign in again. Their school work stays. You can unblock them any time.</p><form data-form="blockacct"><input type="hidden" name="id" value="${esc(el.dataset.id)}"><label class="fld">Reason (for your records)<input class="in" name="reason" maxlength="300" placeholder="e.g. posted illegal content" required></label><button class="btn danger block" type="submit">Block this account</button></form>`);
forms.blockacct = async (f, d) => { await api.rpc('owner_block_account', { p_user: d.id, p_block: true, p_reason: d.reason }); closeSheet(); toast('Account blocked'); rerender(); };
acts.unblockacct = async (el) => {
  if (!(await confirmBox({ title: `Unblock ${el.dataset.n}?`, msg: 'They can sign in again.', ok: 'Unblock' }))) return;
  await api.rpc('owner_block_account', { p_user: el.dataset.id, p_block: false, p_reason: '' }); toast('Account unblocked'); rerender();
};
acts.toggleverify = async (el) => {
  const on = el.dataset.v === '1';
  if (!(await confirmBox({ title: on ? 'Give this school the Verified badge?' : 'Remove the Verified badge?', msg: on ? 'Everyone will see a green Verified badge on this school.' : 'The badge disappears from this school.', ok: on ? 'Give badge' : 'Remove' }))) return;
  await api.from('schools').update({ verified: on }).eq('id', el.dataset.id); toast(on ? 'School is now Verified' : 'Badge removed'); rerender();
};
acts.grantfree = async (el) => {
  if (!(await confirmBox({ title: 'Activate this school for 1 term?', msg: 'The school becomes active for 4 months from today.', ok: 'Activate' }))) return;
  const t = new Date(); await api.from('schools').update({ status: 'active', plan_start: iso(t), plan_end: iso(addMonths(t, 4)) }).eq('id', el.dataset.id); toast('School activated'); rerender();
};
acts.extend = (el) => sheet(`<h3>Extend plan</h3><form data-form="extend"><input type="hidden" name="id" value="${esc(el.dataset.id)}"><label class="fld">Add how many months?<select class="in" name="m"><option>1</option><option>3</option><option>4</option><option selected>12</option></select></label><button class="btn block" type="submit">Extend</button></form>`);
forms.extend = async (f, d) => {
  const s = await api.from('schools').select('plan_end').eq('id', d.id).first(); const base = s.plan_end && new Date(s.plan_end) > new Date() ? new Date(s.plan_end) : new Date(); base.setMonth(base.getMonth() + Number(d.m));
  await api.from('schools').update({ plan_end: iso(base) }).eq('id', d.id); closeSheet(); toast('Plan extended'); rerender();
};
acts.addgb = (el) => sheet(`<h3>Add storage</h3><form data-form="addgb"><input type="hidden" name="id" value="${esc(el.dataset.id)}"><label class="fld">Gigabytes to add<input class="in" name="gb" type="number" min="1" max="1000" value="1" required></label><button class="btn block" type="submit">Add</button></form>`);
forms.addgb = async (f, d) => { const s = await api.from('schools').select('extra_storage_mb').eq('id', d.id).first(); await api.from('schools').update({ extra_storage_mb: s.extra_storage_mb + Math.round(Number(d.gb) * 1024) }).eq('id', d.id); closeSheet(); toast('Storage added'); rerender(); };
acts.setstatus = async (el) => {
  const s = el.dataset.s; if (!(await confirmBox({ title: `Set this school to "${s}"?`, ok: 'Yes, do it', danger: s !== 'active' }))) return;
  await api.from('schools').update({ status: s }).eq('id', el.dataset.id); toast('Done'); rerender();
};

addRoute('/owner/payments', async () => {
  const [pays, schools] = await Promise.all([api.from('payments').select('*').order('created_at', false).limit(300), api.from('schools').select('id,name,code').limit(5000)]);
  const nm = Object.fromEntries(schools.map((s) => [s.id, s.name]));
  return { title: 'Payments', wide: true, html: pays.length ? `<div class="card" style="overflow-x:auto"><table class="t"><tr><th>Date</th><th>School</th><th>For</th><th>Amount</th><th>Status</th><th>Reference</th></tr>${pays.map((p) => `<tr><td>${fmtDate(p.created_at)}</td><td>${esc(nm[p.school_id] || '')}</td><td>${esc(p.purpose)}</td><td>${naira(p.amount_kobo / 100)}</td><td><span class="pill ${p.status === 'success' ? 'ok' : p.status === 'pending' ? 'warn' : 'bad'}">${esc(p.status)}</span></td><td><small>${esc(p.reference)}</small></td></tr>`).join('')}</table></div>` : `<div class="empty">${ic('cash', 34)}<h3>No payments yet</h3></div>` };
}, { need: 'owner' });

addRoute('/owner/alerts', async () => {
  const list = await api.from('alerts').select('*').order('resolved').order('created_at', false).limit(100);
  return { title: 'Alerts', wide: true, html: list.length ? `<div class="card">${list.map((a) => `<div class="li" style="align-items:flex-start"><span class="ava">${ic(a.resolved ? 'check' : 'alert', 18)}</span><div class="grow"><b>${esc(a.kind.replace(/_/g, ' '))}</b><br><small class="muted">${ago(a.created_at)}</small><p class="small" style="margin:4px 0 0;overflow-wrap:anywhere">${esc(a.detail || '')}</p></div>${a.resolved ? '' : `<button class="btn s" data-act="resolve" data-id="${esc(a.id)}">Done</button>`}</div>`).join('')}</div>` : `<div class="empty">${ic('check', 34)}<h3>No alerts</h3><p class="muted">You are only told when something goes wrong.</p></div>` };
}, { need: 'console' });
acts.resolve = async (el) => { await api.from('alerts').update({ resolved: true }).eq('id', el.dataset.id); rerender(); };

addRoute('/owner/library', async () => ({
  title: 'Public Books Library', wide: true,
  html: `<div class="hero"><small>DIVIRO PLATFORM OWNER</small><h2>Public Books Library</h2><p>Public online catalogue for books that can be opened directly without a separate reader account.</p></div>
  <div class="card">
    <h4>Active catalogue</h4>
    <div class="li"><span class="ava">${ic('book',18)}</span><span class="grow"><b>Project Gutenberg via Gutendex</b><br><small class="muted">Public-domain books with direct HTML reading links</small></span><span class="pill ok">Enabled</span></div>
  </div>
  <div class="card">
    <h4>Access policy</h4>
    <ul class="small">
      <li>No Diviro or provider account is required to search.</li>
      <li>Books open at the provider's direct HTML reading URL.</li>
      <li>Diviro does not save book files, catalogue data or search history in Supabase.</li>
      <li>Only titles passing the current conservative public-domain metadata filter are returned.</li>
    </ul>
  </div>
  <div class="card">
    <h4>Test public-book search</h4>
    <form data-form="ownerlibtest">
      <label class="fld">Search term<input class="in" name="q" required minlength="2" maxlength="80" placeholder="e.g. mathematics, Shakespeare"></label>
      <button class="btn" type="submit">${ic('search',16)} Test search</button>
    </form>
    <div id="owner-library-test" aria-live="polite"></div>
  </div>`
}), { need: 'console' });
forms.ownerlibtest = async (_f, d) => {
  const out = $('#owner-library-test'); const query = String(d.q || '').trim();
  if (!out || !query) return;
  out.innerHTML = '<p class="muted small">Testing public catalogue…</p>';
  try {
    const result = await api.http('/functions/v1/library-search', { method: 'POST', auth: false, body: { query } });
    const rows = Array.isArray(result && result.results) ? result.results : [];
    out.innerHTML = rows.length
      ? `<p class="muted small">${rows.length} result(s) returned.</p><div>${rows.map((x) => `<div class="li"><span class="grow"><b>${esc(x.title)}</b><br><small class="muted">${esc(x.author || '')}</small></span><a class="btn s" target="_blank" rel="noopener noreferrer" href="${esc(x.url)}">Read book</a></div>`).join('')}</div>`
      : '<p class="muted small">No eligible books matched. Try another search.</p>';
  } catch (e) { out.innerHTML = `<p class="muted small">${esc(e && e.message ? e.message : 'The catalogue test failed.')}</p>`; }
};;
