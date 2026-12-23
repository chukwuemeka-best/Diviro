// Console extras: settings, team, referrals, requests, activity, library sources; plus comments, requests and ratings for schools.
import * as api from './api.js';
import { CFG } from './config.js';
import { addRoute, me, sel, rerender, isAdmin, refreshSel } from './core.js';
import { schoolSettings } from './settings.js';
import { shortName, esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtDate, ago, naira, deviceId, $ } from './ui.js';

// ---------- settings used everywhere ----------
export async function loadSettings() {
  try { const rows = await api.from('site_settings').select('*').limit(50); const m = Object.fromEntries(rows.map((r) => [r.key, r.value])); CFG.SUPPORT_PHONE = m.support_phone || CFG.SUPPORT_PHONE; CFG.SUPPORT_EMAIL = m.support_email || CFG.SUPPORT_EMAIL; CFG.SUPPORT_WHATSAPP = m.support_whatsapp || ''; } catch (_) { /* keep defaults */ }
}
addRoute('/owner/settings', async () => {
  const rows = await api.from('site_settings').select('*').limit(50); const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { title: 'Settings', wide: true, html: `<div class="hero"><small>DIVIRO owner</small><h2>Contact details</h2><p>Shown to everyone in the app. Change them here, no app update needed.</p></div>
  <div class="card"><form data-form="settings"><label class="fld">Phone number<input class="in" name="support_phone" value="${esc(m.support_phone || '')}" maxlength="40"></label><label class="fld">WhatsApp number<input class="in" name="support_whatsapp" value="${esc(m.support_whatsapp || '')}" maxlength="40"></label><label class="fld">Email<input class="in" name="support_email" type="email" value="${esc(m.support_email || '')}" maxlength="80"></label><button class="btn block" type="submit">Save</button></form></div>` };
}, { need: 'owner' });
forms.settings = async (f, d) => {
  for (const k of ['support_phone', 'support_whatsapp', 'support_email']) await api.from('site_settings').update({ value: (d[k] || '').trim(), updated_at: new Date().toISOString() }).eq('key', k);
  await loadSettings(); toast('Saved'); 
};

// ---------- team (workers) ----------
addRoute('/owner/team', async () => {
  const list = await api.from('platform_workers').select('*').order('created_at', false).limit(200);
  return { title: 'Team', wide: true, html: `<div class="hero"><small>DIVIRO owner</small><h2>Team</h2><p>People who help you. They can see schools, remove Showcase posts and add library items. They cannot change plans, and they see money only if you allow it. Everything they change is recorded.</p></div>
  <div class="card">${list.length ? list.map((w) => `<div class="li"><span class="ava">${esc((w.name || '?').slice(0, 2).toUpperCase())}</span><span class="grow"><b>${esc(w.name || 'Team member')}</b><br><small class="muted">${w.can_finance ? 'Can see payments' : 'No access to payments'} · ${w.active ? 'active' : 'switched off'}</small></span><button class="btn s ghost" data-act="wtoggle" data-id="${esc(w.user_id)}" data-a="${w.active ? 0 : 1}">${w.active ? 'Switch off' : 'Switch on'}</button><button class="btn s ghost" data-act="wfin" data-id="${esc(w.user_id)}" data-a="${w.can_finance ? 0 : 1}">${w.can_finance ? 'Hide payments' : 'Show payments'}</button></div>`).join('') : '<div class="empty">No team members yet.</div>'}<button class="btn block" data-act="wadd">${ic('plus', 18)} Add a team member</button></div>` };
}, { need: 'owner' });
acts.wadd = () => sheet(`<h3>Add a team member</h3><form data-form="wadd"><p class="muted small">They must first create a DIVIRO account with their email.</p><label class="fld">Their email<input class="in" name="email" type="email" required></label><label class="fld">Name<input class="in" name="name" required maxlength="60"></label><label class="row" style="gap:8px"><input type="checkbox" name="fin"> Allow them to see payments</label><button class="btn block" type="submit" style="margin-top:12px">Add</button></form>`);
forms.wadd = async (f, d) => { await api.rpc('owner_add_worker', { p_email: d.email, p_name: d.name, p_finance: !!f.elements.fin.checked }); closeSheet(); toast('Added'); rerender(); };
acts.wtoggle = async (el) => { await api.from('platform_workers').update({ active: el.dataset.a === '1' }).eq('user_id', el.dataset.id); rerender(); };
acts.wfin = async (el) => { await api.from('platform_workers').update({ can_finance: el.dataset.a === '1' }).eq('user_id', el.dataset.id); rerender(); };

// ---------- referrals ----------
addRoute('/owner/referrals', async () => {
  const [ag, codes, com, schools, acc] = await Promise.all([api.from('referral_agencies').select('*').order('created_at', false).limit(500), api.from('referral_codes').select('*').limit(1000), api.from('referral_commissions').select('*').order('created_at', false).limit(2000), api.from('schools').select('id,name,code,referral_code,status,created_at').limit(5000), api.from('access_codes').select('*').order('created_at', false).limit(200)]);
  const byCode = (c) => schools.filter((s) => s.referral_code === c);
  const card = (a) => {
    const cs = codes.filter((c) => c.agency_id === a.id); const cm = com.filter((x) => x.agency_id === a.id); const tot = cm.reduce((n, x) => n + Number(x.amount_kobo), 0) / 100; const due = cm.filter((x) => !x.paid_out).reduce((n, x) => n + Number(x.amount_kobo), 0) / 100;
    return `<div class="card"><div class="row" style="justify-content:space-between"><h4 style="margin:0">${esc(a.name)}</h4><span class="pill ${a.active ? 'ok' : 'gray'}">${a.active ? 'active' : 'off'}</span></div><p class="muted small">${esc(a.phone)} ${esc(a.note)}</p>
    ${cs.map((c) => `<div class="li"><span class="grow"><b>${esc(c.code)}</b> · ${c.percent}%<br><small class="muted">${fmtDate(c.starts_on)} to ${fmtDate(c.ends_on)} · ${byCode(c.code).length} school(s)${c.paused ? ' · paused' : ''}</small></span><button class="btn s ghost" data-act="codepause" data-id="${esc(c.code)}" data-a="${c.paused ? 0 : 1}">${c.paused ? 'Resume' : 'Pause'}</button></div>`).join('') || '<p class="muted small">No codes yet.</p>'}
    <p class="small"><b>Earned:</b> ${naira(tot)} · <b>Not yet paid out:</b> ${naira(due)}</p>
    <div class="row"><button class="btn s" data-act="codeadd" data-id="${esc(a.id)}">Add a code</button><button class="btn s ghost" data-act="refstate" data-id="${esc(a.id)}">Copy statement</button>${due ? `<button class="btn s ghost" data-act="refpaid" data-id="${esc(a.id)}">Mark all paid out</button>` : ''}</div></div>`;
  };
  window._ref = { ag, codes, com, schools };
  return { title: 'Referrals', wide: true, html: `<div class="hero"><small>DIVIRO owner</small><h2>Referrals</h2><p>Each code earns its percentage once, on a school's first payment, only inside its dates.</p></div><div class="row" style="margin-bottom:12px"><button class="btn" data-act="agadd">${ic('plus', 18)} Add an agency</button><button class="btn ghost" data-act="acadd">${ic('plus', 18)} Add an access code</button></div>${accHtml(acc)}${ag.length ? ag.map(card).join('') : '<div class="empty">No agencies yet.</div>'}` };
}, { need: 'owner' });
const accHtml = (acc) => `<div class="card"><h4 style="margin:0 0 4px">Access codes</h4><p class="muted small">A code opens a school's plan for the number of months you choose, counted from the day the school uses it. It stops working after its number of schools or its last day. No agent earns anything from these.</p>${acc.length ? acc.map((c) => `<div class="li"><span class="grow"><b>${esc(c.code)}</b> · ${c.months} months<br><small class="muted">Used by ${c.uses} of ${c.max_uses} schools${c.expires_on ? ' · last day ' + fmtDate(c.expires_on) : ''}${c.paused ? ' · paused' : ''}${c.note ? ' · ' + esc(c.note) : ''}</small></span><button class="btn s ghost" data-act="acpause" data-id="${esc(c.code)}" data-a="${c.paused ? 0 : 1}">${c.paused ? 'Resume' : 'Pause'}</button></div>`).join('') : '<p class="muted small">No access codes yet.</p>'}</div>`;
acts.acadd = () => sheet(`<h3>Add an access code</h3><form data-form="acadd"><label class="fld">Code (3 to 20 letters or numbers)<input class="in" name="code" required maxlength="20" style="text-transform:uppercase" autocomplete="off"></label><label class="fld">Months of plan<input class="in" name="months" type="number" min="1" max="12" value="4" required></label><label class="fld">How many schools can use it<input class="in" name="max" type="number" min="1" max="1000" value="3" required></label><label class="fld">Last day it works (optional)<input class="in" name="ends" type="date"></label><label class="fld">Note for yourself (optional)<input class="in" name="note" maxlength="120"></label><button class="btn block" type="submit">Save code</button></form>`);
forms.acadd = async (f, d) => {
  const code = d.code.trim().toUpperCase(); if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new Error('The code must be 3 to 20 letters or numbers.');
  await api.from('access_codes').insert({ code, months: Number(d.months), max_uses: Number(d.max), expires_on: d.ends || null, note: (d.note || '').trim() }); closeSheet(); toast('Saved'); rerender();
};
acts.acpause = async (el) => { await api.from('access_codes').update({ paused: el.dataset.a === '1' }).eq('code', el.dataset.id); rerender(); };
acts.agadd = () => sheet(`<h3>Add an agency</h3><form data-form="agadd"><label class="fld">Name<input class="in" name="name" required maxlength="80"></label><label class="fld">Phone<input class="in" name="phone" maxlength="40"></label><label class="fld">Note<input class="in" name="note" maxlength="200"></label><button class="btn block" type="submit">Add</button></form>`);
forms.agadd = async (f, d) => { await api.from('referral_agencies').insert({ name: d.name.trim(), phone: d.phone || '', note: d.note || '' }); closeSheet(); rerender(); };
acts.codeadd = (el) => { const t = new Date().toISOString().slice(0, 10); sheet(`<h3>Add a code</h3><form data-form="codeadd"><input type="hidden" name="agency" value="${esc(el.dataset.id)}"><label class="fld">Code (3 to 20 letters or numbers)<input class="in" name="code" required maxlength="20" style="text-transform:uppercase"></label><label class="fld">Percentage (once, first payment)<input class="in" name="pct" type="number" step="0.5" min="0" max="50" value="10" required></label><label class="fld">Starts<input class="in" name="from" type="date" value="${t}" required></label><label class="fld">Ends<input class="in" name="to" type="date" required></label><button class="btn block" type="submit">Save</button></form>`); };
forms.codeadd = async (f, d) => { await api.from('referral_codes').insert({ code: d.code.trim().toUpperCase(), agency_id: d.agency, percent: Number(d.pct), starts_on: d.from, ends_on: d.to }); closeSheet(); toast('Saved'); rerender(); };
acts.codepause = async (el) => { await api.from('referral_codes').update({ paused: el.dataset.a === '1' }).eq('code', el.dataset.id); rerender(); };
acts.refpaid = async (el) => { if (!(await confirmBox({ title: 'Mark everything as paid out?', msg: 'Do this after you have paid the agency.', ok: 'Yes, paid' }))) return; await api.from('referral_commissions').update({ paid_out: true }).eq('agency_id', el.dataset.id).eq('paid_out', false); rerender(); };
acts.refstate = async (el) => {
  const R = window._ref; const a = R.ag.find((x) => x.id === el.dataset.id); if (!a) return;
  const lines = [`DIVIRO referral statement for ${a.name}`, `Printed ${new Date().toLocaleString('en-NG')}`, ''];
  for (const c of R.codes.filter((x) => x.agency_id === a.id)) lines.push(`Code ${c.code}: ${c.percent}% once on a school's first payment. Valid ${fmtDate(c.starts_on)} to ${fmtDate(c.ends_on)}${c.paused ? ' (paused)' : ''}.`);
  lines.push('', 'Earned so far:');
  const cm = R.com.filter((x) => x.agency_id === a.id); if (!cm.length) lines.push('Nothing yet.');
  for (const x of cm) { const s = R.schools.find((y) => y.id === x.school_id); lines.push(`${new Date(x.created_at).toLocaleString('en-NG')} | ${s ? s.name : 'School'} | first payment ${naira(x.base_kobo / 100)} | ${x.percent}% = ${naira(x.amount_kobo / 100)} | ${x.paid_out ? 'paid out' : 'not yet paid'}`); }
  lines.push('', `Total earned: ${naira(cm.reduce((n, x) => n + Number(x.amount_kobo), 0) / 100)}`, 'Conditions: one commission per school, on its first payment only. Codes outside their dates or paused earn nothing.');
  const t = lines.join('\n'); try { await navigator.clipboard.writeText(t); toast('Copied. Paste it in WhatsApp or email.'); } catch (_) { sheet(`<h3>Statement</h3><textarea class="in" rows="14" readonly>${esc(t)}</textarea>`); }
};
// school admin enters a code
export const referralBox = (s) => (s.referral_code ? `<div class="card"><h4>Referral code</h4><p class="muted small">Code <b>${esc(s.referral_code)}</b> is saved for this school.</p></div>` : s.status === 'active' && s.free_first_year ? '' : `<div class="card"><h4>Have a referral or access code?</h4><p class="muted small">Enter it here before your first payment. You can only add one.</p><form class="row" data-form="refcode"><input class="in" name="code" placeholder="Code" maxlength="20" style="max-width:180px;text-transform:uppercase" required><button class="btn" type="submit">Save</button></form></div>`);
forms.refcode = async (f, d) => { const c = await api.rpc('apply_referral', { p_code: String(d.code || '').trim().toUpperCase() }); if (c === 'access') { await refreshSel(); toast('Code accepted. Your school plan is active.'); } else toast('Code ' + c + ' saved'); rerender(); };

// ---------- requests and activity ----------
const KIND = { register: 'Register a school', report: 'Report', language: 'Language request', feedback: 'Feedback', other: 'Other' };
addRoute('/owner/requests', async () => {
  const list = await api.from('support_requests').select('*').order('status').order('created_at', false).limit(200);
  return { title: 'Requests', wide: true, html: list.length ? `<div class="card">${list.map((r) => `<div class="li" style="align-items:flex-start"><span class="ava">${ic(r.status === 'done' ? 'check' : 'bell', 18)}</span><div class="grow" style="min-width:0"><b>${esc(KIND[r.kind] || r.kind)}</b> <small class="muted">${ago(r.created_at)}</small><p class="small" style="margin:4px 0;overflow-wrap:anywhere">${esc(r.message)}</p><small class="muted">${esc(r.from_name)} ${esc(r.contact)}</small></div>${r.status === 'open' ? `<button class="btn s" data-act="reqdone" data-id="${esc(r.id)}">Done</button>` : ''}</div>`).join('')}</div>` : `<div class="empty">${ic('check', 34)}<h3>No requests</h3></div>` };
}, { need: 'console' });
acts.reqdone = async (el) => { await api.from('support_requests').update({ status: 'done' }).eq('id', el.dataset.id); rerender(); };
addRoute('/owner/audit', async () => {
  const list = await api.from('audit_log').select('*').order('created_at', false).limit(200);
  const txt = (a) => { const d = a.detail || {}; if (a.action === 'school_changed') return `${d.name || 'School'}: ` + [d.status && d.status[0] !== d.status[1] ? `status ${d.status[0]} to ${d.status[1]}` : '', d.plan_end && d.plan_end[0] !== d.plan_end[1] ? `plan end ${d.plan_end[0] || '-'} to ${d.plan_end[1] || '-'}` : '', d.extra_mb && d.extra_mb[0] !== d.extra_mb[1] ? `extra storage ${d.extra_mb[0]} to ${d.extra_mb[1]} MB` : ''].filter(Boolean).join(', '); if (a.action === 'account_blocked') return `blocked ${d.name || 'an account'}${d.reason ? ' (' + d.reason + ')' : ''}`; if (a.action === 'account_unblocked') return `unblocked ${d.name || 'an account'}`; return a.action === 'school_deleted' ? `deleted ${d.name} (${d.members} accounts)` : a.action.replace(/_/g, ' ') + (d.email ? ' ' + d.email : ''); };
  return { title: 'Activity', wide: true, html: list.length ? `<div class="card">${list.map((a) => `<div class="li" style="align-items:flex-start"><span class="grow" style="min-width:0"><b>${esc(a.actor_name)}</b> <small class="muted">${fmtDate(a.created_at)} ${new Date(a.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</small><br><span class="small" style="overflow-wrap:anywhere">${esc(txt(a))}</span></span></div>`).join('')}</div>` : `<div class="empty">Nothing recorded yet.</div>` };
}, { need: 'console' });

// ---------- send a request / report ----------
export function reqSheet(kind, title, hint) { sheet(`<h3>${esc(title)}</h3><form data-form="sendreq"><input type="hidden" name="kind" value="${esc(kind)}"><p class="muted small">${esc(hint || '')}</p><label class="fld">Your message<textarea class="in" name="message" rows="4" required maxlength="1000"></textarea></label><label class="fld">Your name<input class="in" name="name" maxlength="80" value="${esc(me.profile ? me.profile.full_name : '')}"></label><label class="fld">Phone or email so we can reply<input class="in" name="contact" maxlength="80"></label><button class="btn block" type="submit">Send</button></form>`); }
acts.reqopen = (el) => reqSheet(el.dataset.k, el.dataset.t, el.dataset.h);
forms.sendreq = async (f, d) => { await api.rpc('submit_request', { p_kind: d.kind, p_name: d.name || '', p_contact: d.contact || '', p_message: d.message, p_school: sel ? sel.id : null }); closeSheet(); toast('Sent. Thank you.'); };

// Legacy provider-source manager removed. The public-books catalogue is fixed and stateless.

// ---------- showcase comments ----------
acts.comments = async (el) => {
  const id = el.dataset.id; const ssx = await schoolSettings(sel.id); const canPost = !!me.profile && sel && me.profile.school_id === sel.id && ssx.showcase_on && ssx.showcase_comments;
  sheet(`<h3>Comments</h3><div id="cmlist"><p class="muted">Loading…</p></div>${canPost ? `<form data-form="cmadd" style="margin-top:12px"><input type="hidden" name="pid" value="${esc(id)}"><div class="row"><input class="in grow" name="body" maxlength="500" placeholder="Write a kind comment" required><button class="btn" type="submit">Send</button></div></form>` : '<p class="muted small">Members of this school can comment. Everyone can read.</p>'}`);
  await drawComments(id);
};
async function drawComments(id) {
  const out = $('#cmlist'); if (!out) return;
  const rows = await api.from('project_comments').select('*').eq('project_id', id).order('created_at').limit(200);
  out.innerHTML = rows.length ? rows.map((c) => `<div class="li" style="align-items:flex-start"><span class="grow" style="min-width:0"><b>${esc(shortName(c.author_name))}</b> <small class="muted">${ago(c.created_at)}</small><br><span class="small" style="overflow-wrap:anywhere">${esc(c.body)}</span></span>${me.user && (c.author_id === me.user.id || isAdmin()) ? `<button class="btn s ghost" data-act="cmdel" data-id="${esc(c.id)}" data-p="${esc(id)}">${ic('trash', 14)}</button>` : ''}</div>`).join('') : '<p class="muted">No comments yet.</p>';
}
forms.cmadd = async (f, d) => { await api.from('project_comments').insert({ project_id: d.pid, school_id: sel.id, author_name: me.profile.full_name, body: d.body.trim() }); f.reset(); await drawComments(d.pid); };
acts.cmdel = async (el) => { await api.from('project_comments').del().eq('id', el.dataset.id); await drawComments(el.dataset.p); };

// ---------- ratings ----------
export const rateBox = () => (me.profile && sel && me.profile.school_id === sel.id ? `<div class="sec">Your school</div><div class="card"><b>Rate ${esc(sel.name)}</b><div class="chips" style="margin-top:8px">${[1, 2, 3, 4, 5].map((n) => `<button class="chip" data-act="rate" data-n="${n}">${n} ★</button>`).join('')}</div></div>` : '');
acts.rate = async (el) => { await api.from('school_ratings').upsert({ school_id: sel.id, stars: Number(el.dataset.n) }, 'school_id,rater'); toast('Thank you'); };


// ---------- owner: 100-naira payment test ----------
const stText = { success: ['Paid. Paystack and the webhook are working.', 'ok'], pending: ['Waiting for payment…', 'warn'], failed: ['Failed', 'warn'], abandoned: ['Not completed', 'warn'] };
addRoute('/owner/testpay', async () => {
  if (!me.owner) return { title: 'Test payment', html: '<div class="empty">Only the DIVIRO owner can open this.</div>' };
  let d = { payments: [], amount_kobo: 10000 };
  try { d = await api.fn('paystack-test', { action: 'recent' }); } catch (e) { d.err = e.message; }
  const rows = (d.payments || []).map((p) => { const t = stText[p.status] || [p.status, 'warn']; return `<div class="card"><div class="row" style="justify-content:space-between;gap:10px"><b>${naira(p.amount_kobo / 100)}</b><span class="muted small">${esc(ago(p.created_at))}</span></div><div class="banner ${t[1]}" style="margin:8px 0 0"><div>${esc(t[0])}</div></div></div>`; }).join('');
  return {
    title: 'Test payment', wide: true,
    html: `<div class="hero"><small>DIVIRO owner</small><h2>Test payment</h2><p>Pay ${naira((d.amount_kobo || 10000) / 100)} to check that Paystack works. No school and no plan is changed.</p></div>
    ${d.err ? `<div class="banner warn"><div>${esc(d.err)}</div></div>` : ''}
    <div class="card"><button class="btn block" data-act="testpay">Pay ${naira((d.amount_kobo || 10000) / 100)} now</button><p class="muted small" style="margin:10px 0 0">After you pay, you come back here and the result shows below. If it still says waiting, open this page again after a minute.</p></div>
    <h3>Recent tests</h3>${rows || '<div class="empty">No test payments yet.</div>'}`,
  };
}, { need: 'console' });
acts.testpay = async (el) => { el.disabled = true; try { const r = await api.fn('paystack-test', { action: 'start' }); location.href = r.url; } catch (e) { el.disabled = false; throw e; } };
