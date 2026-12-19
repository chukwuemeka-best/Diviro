// Teacher and school-admin screens (everything except results, which live in results-admin.js).
import * as api from './api.js';
import { referralBox } from './extras.js';
import { sendPush } from './push.js';
import { addRoute, go, me, sel, isAdmin, rerender, refreshSel, loadMe } from './core.js';
import { esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtBytes, fmtDate, fmtDateTime, ago, daysLeft, naira, copyText, $, $$ } from './ui.js';
import { nextYearCard } from './store.js';
import { schoolSettings, schoolIdCard } from './settings.js';
import { prepareOne, prepCard } from './ai-prep.js';
import { TERMS, sessionSelect, readSession, classesFor, SUBJECTS, noteRow, planBanner, loadPostImages } from './school.js';

const usage = async () => api.rpc('school_usage', { p_school: sel.id });
const meter = (u) => { const pct = Math.min(100, Math.round((u.used_bytes / Math.max(1, u.limit_bytes)) * 100)); return `<div class="meter ${pct > 90 ? 'hot' : ''}"><i style="width:${pct}%"></i></div><div class="row" style="justify-content:space-between"><small class="muted">${fmtBytes(u.used_bytes)} used</small><small class="muted">${fmtBytes(u.limit_bytes)} total · ${pct}%</small></div>`; };
const download = (name, text, type = 'application/json') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };

// ----- teacher home -----
addRoute('/mine', async () => {
  const notes = await api.from('notes').select('*').eq('school_id', sel.id).eq('author_id', me.user.id).order('created_at', false).limit(500);
  const u = await usage().catch(() => null);
  const views = {};
  if (notes.length) { try { const st = await api.from('note_stats').select('note_id,views').in('note_id', notes.map((n) => n.id)).limit(5000); st.forEach((r) => { views[r.note_id] = (views[r.note_id] || 0) + r.views; }); } catch (_) { /* optional */ } }
  const total = Object.values(views).reduce((a, b) => a + b, 0);
  return {
    title: 'My uploads', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>Hello, ${esc(me.profile.full_name.split(' ')[0])}</small><h2>My uploads</h2><p>${esc(sel.name)}</p><a class="btn s soft" href="#/upload">${ic('up', 16)} Upload to Library</a></div>
    <div class="stats"><div class="stat"><b>${notes.length}</b><small>Uploads</small></div><div class="stat"><b>${total}</b><small>Times opened</small></div>${u ? `<div class="stat"><b>${Math.round((u.used_bytes / Math.max(1, u.limit_bytes)) * 100)}%</b><small>School storage</small></div>` : ''}</div>
    ${notes.length ? `<div class="grid">${notes.map((n) => noteRow(n, { mine: true }).replace('</div></div>\n', '</div></div>\n')).join('')}</div>` : `<div class="empty">${ic('file', 34)}<h3>You have not uploaded anything</h3><p class="muted">Share your first material with your students.</p><a class="btn" href="#/upload">Upload to Library</a></div>`}`,
  };
}, { need: 'staff' });

// ----- upload note -----
addRoute('/upload', async () => {
  const cls = classesFor(sel.type);
  const ss = await schoolSettings(sel.id);
  const u = await usage().catch(() => null);
  const ro = u && !u.can_write;
  return {
    title: 'Upload', html: `${planBanner(sel)}${ro ? `<div class="banner ${sel.status === 'pending' ? 'warn' : 'bad'}">${ic(sel.status === 'pending' ? 'clock' : 'lock')}<div>${sel.status === 'pending' ? 'Your school is registered. Uploads will be available after its first payment activates the school.' : 'Uploads are paused because the school plan has ended.'}</div></div>` : ''}<form class="card" data-form="upnote"><h3>Upload to the Library</h3>
    <label class="fld">Title<input class="in" name="title" required minlength="3" maxlength="120" placeholder="e.g. Algebra: simple equations"></label>
    <div class="row2" style="margin:0"><label class="fld">Class<select class="in" name="cls" required><option value="">Choose</option>${cls.map((c) => `<option>${c}</option>`).join('')}</select></label><label class="fld">Subject<input class="in" name="subject" required list="subs" maxlength="60" autocomplete="off"><datalist id="subs">${SUBJECTS.map((s) => `<option>${s}</option>`).join('')}</datalist></label></div>
    <div class="row2" style="margin:0"><label class="fld">Term<select class="in" name="term">${TERMS.map((t) => `<option${t === ss.term ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="fld">Session${sessionSelect('session', ss.session || undefined)}</label></div>
    <label class="fld">Short description (optional)<input class="in" name="desc" maxlength="200"></label>
    <label class="fld">File<span class="hint">PDF, Word, PowerPoint or a photo</span><input class="in" name="file" type="file" required accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,image/*"></label>
    <label class="row" style="gap:8px;margin:8px 0"><input type="checkbox" name="tell" ${ss.push_on_upload ? 'checked' : ''}> Tell students on their phones</label><div class="bar" id="upbar" hidden><i></i></div><button class="btn block" type="submit" ${ro ? 'disabled' : ''}>Upload</button></form>`,
  };
}, { need: 'staff' });
forms.upnote = async (f, d) => {
  let file = f.file.files[0]; if (!file) throw new Error('Choose a file.');
  if (file.size > 25 * 1048576) throw new Error('This file is over 25 MB. Please make it smaller or split it.');
  file = await api.compressImage(file);
  const bar = $('#upbar'); bar.hidden = false;
  const up = await api.uploadFile(file, { school_id: sel.id, kind: 'note', onProgress: (p) => { bar.firstElementChild.style.width = Math.round(p * 100) + '%'; } });
  const made = await api.from('notes').insert({ school_id: sel.id, author_id: me.user.id, author_name: me.profile.full_name, title: d.title.trim(), class_level: d.cls, subject: d.subject.trim(), term: d.term, session: readSession(d, 'session') || null, description: d.desc.trim(), file_path: up.path, file_name: up.name, file_bytes: up.bytes });
  try { prepareOne(Array.isArray(made) ? made[0] && made[0].id : made && made.id); } catch (_) { /* optional */ }
  let msg = 'Uploaded to the Library';
  if (f.elements.tell && f.elements.tell.checked) { try { await sendPush('New in the Library: ' + d.title.trim().slice(0, 60), d.cls + ' · ' + d.subject.trim(), '#/library'); } catch (_) { /* notification is optional */ } }
  toast(msg); go(isAdmin() ? '/library' : '/mine');
};

// ----- admin dashboard -----
addRoute('/admin', async () => {
  const [u, nN, nS, teachers, reps, sets] = await Promise.all([
    usage(), api.from('notes').select('id').eq('school_id', sel.id).count(), api.from('students').select('id').eq('school_id', sel.id).count(),
    api.rpc('school_team', { p_school: sel.id }).then((r) => r.filter((x) => x.granted === 'teacher').length).catch(() => 0), api.rpc('report_counts', { p_school: sel.id }).catch(() => []), api.from('result_sets').select('id').eq('school_id', sel.id).count(),
  ]);
  const aiCard = await prepCard(sel.id);
  const flagged = reps.filter((r) => Number(r.reports) > 0).length;
  const d = daysLeft(u.plan_end);
  return {
    title: 'Dashboard', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>School admin</small><h2>${esc(sel.name)}</h2><p>Code <b>${esc(sel.code)}</b> · ${sel.type === 'primary' ? 'Primary' : 'Secondary'} school${u.plan_end ? ' · plan ends ' + fmtDate(u.plan_end) + (d >= 0 ? ' (' + d + ' days)' : '') : ''}</p></div>
    <div class="stats"><div class="stat"><b>${nN}</b><small>Library items</small></div><div class="stat"><b>${teachers}</b><small>Teachers</small></div><div class="stat"><b>${nS}</b><small>Students with results</small></div><div class="stat"><b>${sets}</b><small>Result sets</small></div></div>
    <div class="card"><h4>Storage</h4>${meter(u)}<p><a href="#/admin/plan">Plan and storage →</a></p></div>
    ${aiCard}
    ${flagged ? `<div class="banner warn">${ic('flag')}<div><b>${flagged}</b> Showcase post${flagged === 1 ? ' was' : 's were'} reported. <a href="#/admin/showcase">Review</a></div></div>` : ''}
    <div class="tiles"><a class="tile" href="#/admin/results">${ic('chart', 22)}Publish results</a><a class="tile" href="#/upload">${ic('up', 22)}Upload to Library</a><a class="tile" href="#/admin/uploads">${ic('file', 22)}Who uploaded what</a><a class="tile" href="#/admin/notices">${ic('bell', 22)}Post notice</a><a class="tile" href="#/admin/gallery">${ic('cam', 22)}School pictures</a><a class="tile" href="#/books">${ic('lib', 22)}School Books</a><a class="tile" href="#/admin/settings">${ic('gear', 22)}Settings</a><a class="tile" href="#/admin/team">${ic('users', 22)}Teachers</a><a class="tile" href="#/admin/website">${ic('link', 22)}Website & Public Links</a><a class="tile" href="#/community">${ic('users', 22)}School Community</a><a class="tile" href="#/admin/showcase">${ic('grid', 22)}Showcase</a><a class="tile" href="#/admin/analytics">${ic("chart", 22)}Analytics</a><a class="tile" href="#/admin/plan">${ic('cash', 22)}Plan</a></div>
    <div class="card"><h4>Share with your students</h4><p class="muted small">Students open this link, then open the Library without an account.</p><div class="row"><input class="in grow" readonly value="${esc(location.origin + location.pathname + '#/s/' + sel.code)}" id="sl"><button class="btn s" data-act="copyel" data-el="sl">Copy</button></div></div>`,
  };
}, { need: 'admin' });
acts.copyel = (el) => copyText($('#' + el.dataset.el).value);

// ----- school notifications -----
addRoute('/admin/notices', async () => {
  const list = await api.from('notices').select('*').eq('school_id', sel.id).order('created_at', false).limit(100);
  return {
    title: 'School notifications', wide: true,
    html: `${planBanner(sel)}<div class="card">
      <div class="row" style="align-items:flex-start;margin-bottom:12px"><span class="ava">${ic('bell', 20)}</span><div class="grow"><h3>Post a school announcement</h3><p class="muted small">Every announcement appears in the school notification inbox. You can also send an alert to phones that have notifications enabled.</p></div></div>
      <form data-form="addnotice">
        <label class="fld">Announcement title<input class="in" name="title" required minlength="3" maxlength="120" placeholder="e.g. Examination timetable"></label>
        <label class="fld">Message<textarea class="in" name="body" rows="4" maxlength="2000" placeholder="Write the details students and teachers need to know"></textarea></label>
        <label class="fld">Picture (optional)<input class="in" name="img" type="file" accept="image/*"></label>
        <label class="row" style="gap:8px;margin:6px 0 12px"><input type="checkbox" name="notify" checked> Send a phone alert to subscribed members</label>
        <button class="btn" type="submit">Post announcement</button>
      </form>
    </div>
    <div class="student-section-heading"><h2>Previous announcements</h2><span class="muted small">${list.length} shown</span></div>
    ${list.length ? `<div class="card">${list.map((n) => `<div class="li" style="align-items:flex-start"><span class="ava">${ic('bell', 18)}</span><div class="grow"><b>${esc(n.title)}</b><br><small class="muted">${ago(n.created_at)}</small>${n.body ? `<p class="small" style="margin:6px 0 0;white-space:pre-wrap">${esc(n.body)}</p>` : ''}</div><button class="btn s ghost" data-act="delnotice" data-id="${esc(n.id)}" aria-label="Delete announcement">${ic('trash', 16)}</button></div>`).join('')}</div>` : `<div class="card empty">${ic('bell', 32)}<h3>No announcements yet</h3><p class="muted">Announcements you post will appear here and in members' notification inboxes.</p></div>`}`,
  };
}, { need: 'admin' });
forms.addnotice = async (f, d) => {
  let up = null; const file = f.img.files[0];
  if (file) up = await api.uploadFile(await api.compressImage(file), { school_id: sel.id, kind: 'notice' });
  await api.from('notices').insert({ school_id: sel.id, title: d.title.trim(), body: d.body.trim(), image_path: up ? up.path : null, image_bytes: up ? up.bytes : 0, created_by: me.user.id });
  let msg = 'Announcement posted. It is now in the school notification inbox.';
  if (f.elements.notify && f.elements.notify.checked) {
    try {
      const r = await sendPush(d.title.trim(), d.body.trim().slice(0, 120), '#/notifications');
      msg = r.sent > 0
        ? 'Announcement posted. Phone alert sent to ' + r.sent + ' device' + (r.sent === 1 ? '' : 's') + '.'
        : r.devices > 0
          ? 'Announcement posted, but the phone alert could not be delivered. Members can still read it in Notifications.'
          : 'Announcement posted. No phones are subscribed yet. Members can turn on phone alerts from the bell.';
    } catch (e) {
      msg = 'Announcement posted in the inbox, but the phone alert failed: ' + e.message;
    }
  }
  toast(msg); await rerender(); window.dispatchEvent(new Event('diviro:notifications-changed'));
};
acts.delnotice = async (el) => { if (!(await confirmBox({ title: 'Delete this announcement?', ok: 'Delete', danger: true }))) return; await api.from('notices').del().eq('id', el.dataset.id); toast('Deleted'); await rerender(); window.dispatchEvent(new Event('diviro:notifications-changed')); };

// ----- Showcase moderation -----
addRoute('/admin/showcase', async () => {
  const [posts, reps] = await Promise.all([api.from('projects').select('*').eq('school_id', sel.id).order('created_at', false).limit(200), api.rpc('report_counts', { p_school: sel.id }).catch(() => [])]);
  const rc = Object.fromEntries(reps.map((r) => [r.project_id, Number(r.reports)]));
  const sorted = [...posts].sort((a, b) => (rc[b.id] || 0) - (rc[a.id] || 0) || 0);
  return {
    title: 'Showcase', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>Moderation</small><h2>Showcase posts</h2><p>Posts go live at once. Hide anything that should not be there. Reported posts show first.</p></div>${sorted.length ? `<div class="grid">${sorted.map((p) => `<div class="card post">${p.image_path ? `<img class="pimg" data-path="${esc(p.image_path)}" alt="">` : ''}<div class="row" style="margin-top:8px"><div class="grow"><b>${esc(p.title)}</b><br><small class="muted">${esc(p.author_name || '')} · ${ago(p.created_at)}</small></div>${p.hidden ? '<span class="pill bad">Hidden</span>' : ''}${rc[p.id] ? `<span class="pill warn">${rc[p.id]} report${rc[p.id] === 1 ? '' : 's'}</span>` : ''}</div><p class="small" style="white-space:pre-wrap">${esc((p.body || '').slice(0, 300))}</p><div class="row"><button class="btn s ${p.hidden ? '' : 'ghost'}" data-act="hidepost" data-id="${esc(p.id)}" data-h="${p.hidden ? 0 : 1}">${p.hidden ? 'Show again' : 'Hide'}</button><button class="btn s ghost" data-act="delpost" data-id="${esc(p.id)}">${ic('trash', 16)} Delete</button></div></div>`).join('')}</div>` : `<div class="empty">${ic('grid', 34)}<h3>No posts yet</h3></div>`}`,
    after: loadPostImages,
  };
}, { need: 'admin' });
acts.hidepost = async (el) => { await api.from('projects').update({ hidden: el.dataset.h === '1' }).eq('id', el.dataset.id); toast(el.dataset.h === '1' ? 'Hidden from students' : 'Visible again'); rerender(); };

// ----- team -----
addRoute('/admin/team', async () => {
  const [all, inv] = await Promise.all([api.rpc('school_team', { p_school: sel.id }), api.from('invites').select('*').eq('school_id', sel.id).is('used_by', null).gt('expires_at', new Date().toISOString()).order('created_at', false).limit(50)]);
  const idCard = await schoolIdCard(sel.id);
  const team = all.filter((x) => x.granted !== 'student'), studs = all.filter((x) => x.granted === 'student');
  const link = (t) => `${location.origin}${location.pathname}#/onboard?m=teacher&code=${sel.code}&invite=${t}`;
  return {
    title: 'Team', wide: true,
    html: `<div class="hero"><small>Team</small><h2>Teachers</h2><p>Invite a teacher with a link. Each link works once and lasts 7 days.</p><button class="btn s soft" data-act="newinvite">${ic('plus', 16)} Create invite link</button></div>
    ${idCard}
    ${inv.length ? `<div class="sec">Open invites</div><div class="card">${inv.map((i) => `<div class="li"><span class="ava">${ic('link', 18)}</span><div class="grow" style="min-width:0"><b>${esc(i.token)}</b><br><small class="muted">Expires ${fmtDate(i.expires_at)}</small></div><button class="btn s" data-act="copytxt" data-t="${esc(link(i.token))}">Copy link</button><button class="btn s ghost" data-act="delinvite" data-id="${esc(i.token)}" aria-label="Cancel">${ic('x', 16)}</button></div>`).join('')}</div>` : ''}
    <div class="sec">Members</div><div class="card">${team.map((t) => `<div class="li" style="flex-wrap:wrap"><span class="ava">${esc(t.full_name.slice(0, 2).toUpperCase())}</span><div class="grow" style="min-width:0"><b>${esc(t.full_name)}</b>${t.user_id === me.user.id ? ' <span class="pill">You</span>' : ''}<br><small class="muted">${t.username ? '@' + esc(t.username) + ' · ' : ''}${t.granted === 'admin' ? 'School administrator' : 'Teacher'}${t.phone ? ' · ' + esc(t.phone) : ''}</small></div>${t.user_id === me.user.id ? '' : `<div class="row" style="flex-basis:100%;gap:8px;padding-left:52px;flex-wrap:wrap">${t.granted === 'teacher' ? `<button class="btn s" data-act="mkadmin" data-id="${esc(t.user_id)}" data-n="${esc(t.full_name)}" data-r="admin">Make administrator</button><button class="btn s ghost" data-act="rmteacher" data-id="${esc(t.user_id)}" data-n="${esc(t.full_name)}">Remove</button>` : `<button class="btn s ghost" data-act="mkadmin" data-id="${esc(t.user_id)}" data-n="${esc(t.full_name)}" data-r="teacher">Make teacher</button>`}</div>`}</div>`).join('')}</div>
    <div class="sec">Students with accounts (${studs.length})</div><div class="card">${studs.length ? studs.map((t) => `<div class="li"><span class="ava">${esc(t.full_name.slice(0, 2).toUpperCase())}</span><div class="grow" style="min-width:0"><b>${esc(t.full_name)}</b><br><small class="muted">${t.username ? '@' + esc(t.username) : ''}</small></div><button class="btn s ghost" data-act="rmteacher" data-id="${esc(t.user_id)}" data-n="${esc(t.full_name)}" data-m="1">Remove</button></div>`).join('') : '<p class="muted small">No student has created an account yet. Students can open the Library without one. An account is only for posting in Showcase.</p>'}</div>`,
  };
}, { need: 'admin' });
// ----- who uploaded what -----
addRoute('/admin/uploads', async () => {
  const [notes, items] = await Promise.all([
    api.from('notes').select('id,title,subject,class_level,author_name,created_at').eq('school_id', sel.id).order('created_at', false).limit(500),
    api.from('library_items').select('id,title,created_by_name,created_at').eq('school_id', sel.id).order('created_at', false).limit(500).then((x) => x, () => []),
  ]);
  const rows = [
    ...notes.map((n) => ({ who: n.author_name || 'Unknown', title: n.title, meta: [n.subject, n.class_level].filter(Boolean).join(' · '), at: n.created_at, href: '#/note/' + n.id })),
    ...items.map((n) => ({ who: n.created_by_name || 'Unknown', title: n.title, meta: 'School book', at: n.created_at, href: '#/books' })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const counts = {}; rows.forEach((r) => { counts[r.who] = (counts[r.who] || 0) + 1; });
  const who = new URLSearchParams(location.hash.split('?')[1] || '').get('who') || '';
  const shown = who ? rows.filter((r) => r.who === who) : rows;
  return {
    title: 'Who uploaded what', wide: true,
    html: `<div class="hero"><small>Library</small><h2>Who uploaded what</h2><p>Every upload with the teacher's name and the time.</p></div>
    <div class="chips" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><a class="btn s ${who ? 'ghost' : ''}" href="#/admin/uploads">All (${rows.length})</a>${Object.keys(counts).map((k) => `<a class="btn s ${who === k ? '' : 'ghost'}" href="#/admin/uploads?who=${encodeURIComponent(k)}">${esc(k)} (${counts[k]})</a>`).join('')}</div>
    ${shown.length ? `<div class="card">${shown.map((r) => `<a class="li" style="text-decoration:none;color:inherit" href="${r.href}"><span class="ava">${ic('file', 18)}</span><div class="grow" style="min-width:0"><b>${esc(r.title)}</b><br><small class="muted">${esc(r.who)} · ${esc(fmtDateTime(r.at))}${r.meta ? ' · ' + esc(r.meta) : ''}</small></div></a>`).join('')}</div>` : '<div class="card"><p class="muted">Nothing uploaded yet.</p></div>'}`,
  };
}, { need: 'admin' });
acts.mkadmin = async (el) => {
  const up = el.dataset.r === 'admin';
  if (!(await confirmBox({ title: up ? 'Make ' + el.dataset.n + ' an administrator?' : 'Make ' + el.dataset.n + ' a teacher?', msg: up ? 'They will be able to manage the whole school: team, results, notices, the plan and settings.' : 'They will no longer manage the school, but stay on the team as a teacher.', ok: up ? 'Make administrator' : 'Make teacher' }))) return;
  await api.rpc('set_member_role', { p_user: el.dataset.id, p_school: sel.id, p_role: el.dataset.r }); toast('Done'); rerender();
};
acts.copytxt = (el) => copyText(el.dataset.t);
acts.newinvite = async () => { await api.from('invites').insert({ school_id: sel.id, created_by: me.user.id }); toast('Invite created'); rerender(); };
acts.delinvite = async (el) => { await api.from('invites').del().eq('token', el.dataset.id); rerender(); };
acts.rmteacher = async (el) => { if (!(await confirmBox({ title: 'Remove ' + el.dataset.n + '?', msg: 'They lose access to this school. Their account stays, and what they uploaded stays.', ok: 'Remove', danger: true }))) return; await api.rpc('remove_member', { p_user: el.dataset.id, p_school: sel.id }); toast('Removed'); rerender(); };

// ----- plan, payments, export -----
const PRICE = { secondary: { term: 35000, year: 105000 }, primary: { term: 25000, year: 75000 } };
addRoute('/admin/plan', async ({ query }) => {
  await refreshSel();
  // If Paystack's message has not arrived yet, ask Paystack ourselves about this school's recent unconfirmed payments.
  try {
    const open = await api.from('payments').select('reference,created_at').eq('school_id', sel.id).eq('status', 'pending').order('created_at', false).limit(3);
    let changed = false;
    for (const x of open) { if (Date.now() - new Date(x.created_at).getTime() > 3 * 86400000) continue; try { const r = await api.fn('paystack-init', { action: 'verify', reference: x.reference }); if (r && r.status === 'success') changed = true; } catch (_e) { /* try again next visit */ } }
    if (changed) await refreshSel();
  } catch (_e) { /* ignore */ }
  const [u, pays] = await Promise.all([usage(), api.from('payments').select('*').eq('school_id', sel.id).order('created_at', false).limit(30)]);
  const pr = PRICE[sel.type]; const d = daysLeft(u.plan_end); const active = sel.status === 'active'; const canRenew = active && d !== null && d <= 92;
  const isFree = sel.plan === 'free';
  const firstTime = isFree ? !pays.some((x) => x.status === 'success') : !pays.some((x) => x.status === 'success') && !(u.plan_end && d !== null && d >= 0);
  const free = sel.free_first_year; const nextYear = isFree ? '' : await nextYearCard(sel, u);
  const status = isFree && sel.status === 'active' ? ['Free plan', 'ok'] : sel.status === 'pending' ? ['Not active yet', 'warn'] : sel.status === 'suspended' ? ['Suspended', 'bad'] : sel.status === 'archived' ? ['Archived', 'bad'] : d >= 0 ? ['Active', 'ok'] : d >= -14 ? ['Grace period', 'warn'] : ['Read-only', 'bad'];
  const payBtn = (p, label, price) => `<button class="btn ${p === 'year' ? '' : 'ghost'}" data-act="pay" data-p="${p}">${label} · ${naira(price)}</button>`;
  return {
    title: 'Plan', wide: true,
    html: `${query.paid ? `<div class="banner ok">${ic('check')}<div>Thank you! If your plan has not updated yet, wait a minute and refresh. Payments confirm automatically.</div></div>` : ''}
    <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Your plan</h3><span class="pill ${status[1]}">${status[0]}</span></div>
    <p class="muted">${sel.type === 'primary' ? 'Primary school' : 'Secondary school'} · ${isFree ? 'Free plan with no end date · <b>' + (u.accounts || 0) + ' of 20</b> accounts used' : u.plan_end ? (u.accounts ? '<b>' + u.accounts + ' of 500</b> accounts used · ' : '') + 'ends <b>' + fmtDate(u.plan_end) + '</b>' + (d >= 0 ? ' (' + d + ' days left)' : '') : 'no plan yet'}</p></div>
    <div class="card"><h4 style="margin:0 0 4px">Storage</h4><p class="muted small" style="margin:0 0 10px">Notes, pictures, library files and Showcase posts all count here. ${isFree ? 'The Free plan includes 100 MB. Pro gives ' + (sel.type === 'primary' ? '700 MB' : '1 GB') + ' and lets you buy more.' : (sel.type === 'primary' ? 'Primary schools start with 700 MB' : 'Secondary schools start with 1 GB') + '; extra storage is sold below.'}</p>${meter(u)}</div>
    ${nextYear}
    ${sel.status === 'suspended' || sel.status === 'archived' ? `<div class="banner bad">${ic('lock')}<div>This school is closed. Please contact DIVIRO to restore it.</div></div>` : `
    ${sel.status === 'pending' && !pays.some((x) => x.status === 'success') ? `<div class="card"><h4>Start free</h4><p class="muted small">Not ready to pay yet? Start the Free plan now: 100 MB of storage and up to 20 accounts, with no AI tools. You can upgrade to Pro any time and nothing is lost.</p><button class="btn" data-act="startfree">Start free instead</button><p class="small muted" style="margin:10px 0 0">A school that does not start any plan is removed 30 days after it was registered${sel.created_at ? ', which is <b>' + fmtDate(new Date(new Date(sel.created_at).getTime() + 30 * 86400000)) + '</b>' : ''}. Your own account stays, so you can register again.</p></div>` : ''}
    ${isFree ? `<div class="card"><h4>What Pro adds</h4><ul class="muted small" style="margin:0 0 0 18px;padding:0"><li>${sel.type === 'primary' ? '700 MB' : '1 GB'} of storage, and you can buy more</li><li>Up to 500 accounts instead of 20</li><li>Results: post results and let students check them with a PIN</li><li>AI learning tools: practice questions, flashcards, summaries, teacher tests and weak-topics report</li></ul><p class="small" style="margin:10px 0 0">Everything you already have stays exactly as it is.</p></div>` : ''}
    <div class="card"><h4>${isFree ? 'Upgrade to Pro' : active ? 'Renew' : 'Activate your school'}</h4>${!active || canRenew || isFree ? `<p class="muted small">Pay online by card, bank transfer or USSD. Your plan updates by itself when the payment is confirmed. No hidden fees.</p><div class="row">${payBtn('year', 'Pay for a year', pr.year)}${payBtn('term', 'Pay for a term', pr.term)}</div>` : `<p class="muted small">You can renew when 3 months or less remain on your plan.</p>`}</div>
    ${firstTime || sel.referral_code ? referralBox(sel) : ''}
    ${active && !isFree ? `<div class="card"><h4>More storage</h4><p class="muted small">${naira(6000)} per 1 GB for a year. It is added right after payment.</p><form class="row" data-form="addon"><select class="in" name="qty" style="max-width:140px">${[1, 2, 3, 5, 10].map((n) => `<option value="${n}">${n} GB</option>`).join('')}</select><button class="btn" type="submit">Buy storage</button></form></div>` : ''}`}
    <div class="card"><h4>Export your school's data</h4><p class="muted small">Download everything your school has on DIVIRO: notes list, notices, library, Showcase posts, students, results and payments. You can do this at any time, including after your plan ends.</p><div class="row"><button class="btn ghost" data-act="exportjson">${ic('down', 18)} Download all data</button><button class="btn ghost" data-act="exportcsv">${ic('down', 18)} Students and results (Excel)</button></div>
    <div class="card"><h4>Close this school</h4><p class="muted small">This deletes the school, all its notes, files and results, and every account that belongs to it. It cannot be undone. Export your data first.</p><button class="btn danger s" data-act="delschool" data-id="${esc(sel.id)}" data-n="${esc(sel.name)}">Delete this school</button></div></div>
    <div class="sec">Payments</div>${pays.length ? `<div class="card" style="overflow-x:auto"><table class="t"><tr><th>Date</th><th>For</th><th>Amount</th><th>Status</th></tr>${pays.map((p) => `<tr><td>${fmtDate(p.created_at)}</td><td>${esc({ term: 'A term', year: 'A year', addon: 'Storage' }[p.purpose] || p.purpose)}</td><td>${naira(p.amount_kobo / 100)}</td><td><span class="pill ${p.status === 'success' ? 'ok' : p.status === 'pending' ? 'warn' : 'bad'}">${esc(p.status)}</span></td></tr>`).join('')}</table></div>` : '<p class="muted small">No payments yet.</p>'}`,
  };
}, { need: 'admin' });
async function startPay(purpose, qty) { const r = await api.fn('paystack-init', { school_id: sel.id, purpose, qty }); location.href = r.url; }
acts.pay = (el) => startPay(el.dataset.p, 1);
acts.startfree = async () => { await api.rpc('start_free_plan'); await refreshSel(); toast('Your Free plan is active'); rerender(); };
forms.addon = (f, d) => startPay('addon', Number(d.qty));
let lastExport = null;
async function getExport() { return api.rpc('export_school_data', { p_school: sel.id }); }
acts.exportjson = async () => { const x = await getExport(); download(`${sel.code}-diviro-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(x, null, 2)); toast('Download started'); };
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
acts.exportcsv = async () => {
  const x = await getExport(); const lines = [];
  lines.push(['Student number', 'Name', 'Class', 'Admission no'].map(csvCell).join(','));
  x.students.forEach((s) => lines.push([s.student_no, s.name, s.class, s.admission_no].map(csvCell).join(',')));
  x.results.forEach((r) => { lines.push(''); lines.push(csvCell('Results: ' + r.term)); lines.push(['Student number', 'Name', 'Class', ...r.subjects].map(csvCell).join(',')); (r.rows || []).forEach((w) => lines.push([w.student_no, w.name, w.class, ...(w.scores || [])].map(csvCell).join(','))); });
  download(`${sel.code}-students-results.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8'); toast('Download started');
};

acts.delschool = (el) => sheet(`<h3>Delete ${esc(el.dataset.n)}?</h3><p class="muted">Everything of this school is removed for good, together with all its accounts. To confirm, type the school name exactly.</p><form data-form="delschool"><input type="hidden" name="id" value="${esc(el.dataset.id)}"><label class="fld">School name<input class="in" name="name" required autocomplete="off" placeholder="${esc(el.dataset.n)}"></label><button class="btn danger block" type="submit">Delete the school for ever</button></form>`);
forms.delschool = async (f, d) => { await api.rpc('delete_school', { p_school: d.id, p_name: d.name }); closeSheet(); toast('School deleted'); if (!me.owner) { await api.signOut(); location.hash = '#/'; location.reload(); } else go('/owner/schools'); };
