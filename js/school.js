// Reader and student screens: home, notes, library, Showcase, results.
import * as api from './api.js';
import { addRoute, go, me, sel, setSel, isStaff, isAdmin, rerender, refreshSel } from './core.js';
import { aiPanel, aiAfter } from './ai.js';
import { gallerySlideshow, hydrateLogos } from './store.js';
import { schoolSettings } from './settings.js';
import { shortName, esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtBytes, fmtDate, ago, daysLeft, lsGet, lsSet, deviceId, debounce, $, $, initials, logoMark } from './ui.js';

export const TERMS = ['First term', 'Second term', 'Third term'];
export const sessions = () => { const d = new Date(), y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; return [0, 1, 2, 3].map((i) => `${y - i}/${y - i + 1}`); };
export const classesFor = (type) => (type === 'primary' ? ['Nursery', 'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6'] : ['JSS 1', 'JSS 2', 'JSS 3', 'SS 1', 'SS 2', 'SS 3']);
export const SUBJECTS = ['Mathematics', 'English Language', 'Basic Science', 'Biology', 'Chemistry', 'Physics', 'Economics', 'Government', 'Literature', 'Civic Education', 'Computer Studies', 'Agricultural Science', 'Geography', 'History', 'Christian Religious Studies', 'Islamic Studies', 'Yoruba', 'Igbo', 'Hausa', 'French', 'Further Mathematics', 'Financial Accounting', 'Commerce', 'Business Studies', 'Social Studies', 'Quantitative Reasoning', 'Verbal Reasoning'];
const tone = (s) => `<option value="">${s}</option>`;
const sub = (t) => `<p class="muted small">${esc(t)}</p>`;
const needSchool = () => ({ title: 'DIVIRO', html: `<div class="empty">${ic('home', 34)}<h3>Choose your school first</h3><p class="muted">Then you can read its notes.</p><a class="btn" href="#/schools">Find my school</a></div>` });
const isMember = () => !!(me.profile && sel && me.profile.school_id === sel.id);
export const ext = (n) => ((String(n || '').split('.').pop() || '').toUpperCase().slice(0, 4) || 'FILE');

// ----- plan banner (shown to members) -----
export function planBanner(s) {
  if (!s || !isMember()) return '';
  if (s.status === 'pending') return `<div class="banner warn">${ic('clock')}<div>Your school is waiting for its first payment. ${isAdmin() ? '<a href="#/admin/plan">Open the Plan page</a>' : 'Ask your school admin.'}</div></div>`;
  if (!s.plan_end) return '';
  const d = daysLeft(s.plan_end);
  if (d > 30 || (d > 14 && !isAdmin())) return '';
  if (d >= 0) return `<div class="banner warn">${ic('clock')}<div>Your school plan ends in <b>${d} day${d === 1 ? '' : 's'}</b>. ${isAdmin() ? '<a href="#/admin/plan">Renew now</a>' : 'Please tell your school admin.'}</div></div>`;
  if (d >= -14) return `<div class="banner warn">${ic('alert')}<div>Your school plan has ended. You have <b>${14 + d} day${14 + d === 1 ? '' : 's'}</b> to renew before uploads stop. ${isAdmin() ? '<a href="#/admin/plan">Renew now</a>' : ''}</div></div>`;
  return `<div class="banner bad">${ic('lock')}<div>Your school is in read-only mode because the plan ended. Everything can be read, but nothing new can be added. ${isAdmin() ? '<a href="#/admin/plan">Renew to unlock</a>' : 'Please tell your school admin.'}</div></div>`;
}

// ----- offline saved notes -----
const FILES = 'diviro-files';
const saved = () => lsGet('saved', {});
const savedKey = (id) => '/_saved/' + id;
async function saveOffline(n) {
  if (!('caches' in window)) throw new Error('This browser cannot save files for offline use.');
  const url = await api.fileUrl(n.file_path);
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not download the file. Try again.');
  const c = await caches.open(FILES);
  await c.put(savedKey(n.id), r);
  const s = saved(); s[n.id] = { id: n.id, title: n.title, file_name: n.file_name, subject: n.subject, class_level: n.class_level }; lsSet('saved', s);
}
async function removeOffline(id) { try { const c = await caches.open(FILES); await c.delete(savedKey(id)); } catch (_) { /* ignore */ } const s = saved(); delete s[id]; lsSet('saved', s); }
async function openOffline(id) {
  const c = await caches.open(FILES); const r = await c.match(savedKey(id));
  if (!r) throw new Error('This note is not saved on this device.');
  const b = await r.blob(); window.open(URL.createObjectURL(b), '_blank');
}

// ----- notes -----
const noteRow = (n, o = {}) => {
  const sv = !!saved()[n.id];
  return `<div class="card note"><div class="row"><span class="ava file">${esc(ext(n.file_name))}</span><div class="grow" style="min-width:0"><h4><a href="#/note/${esc(n.id)}" style="color:inherit;text-decoration:none">${esc(n.title)}</a></h4><small class="muted">${esc(n.subject)} · ${esc(n.class_level)} · ${esc(n.term)} · ${esc(n.session)}</small>${n.description ? `<p class="small" style="margin:6px 0 0">${esc(n.description)}</p>` : ''}<small class="muted">${esc(n.author_name || '')}${n.author_name ? ' · ' : ''}${ago(n.created_at)}${n.file_bytes ? ' · ' + fmtBytes(n.file_bytes) : ''}</small></div></div>
  <div class="row" style="margin-top:10px"><a class="btn s" href="#/note/${esc(n.id)}">Open</a>${sv ? `<span class="pill ok">${ic('check', 14)} Saved offline</span>` : ''}${o.mine ? `<button class="btn s ghost" data-act="delnote" data-id="${esc(n.id)}">${ic('trash', 16)} Delete</button>` : ''}</div></div>`;
};
export { noteRow };
const filt = { q: '', cls: '', sub: '', term: '', ses: '' };
addRoute('/notes', async ({ query }) => {
  if (!sel) return needSchool();
  if (query.reset) Object.assign(filt, { q: '', cls: '', sub: '', term: '', ses: '' });
  const notes = await api.from('notes').select('*').eq('school_id', sel.id).order('created_at', false).limit(1000);
  const subs = [...new Set(notes.map((n) => n.subject))].sort();
  const opt = (arr, cur, label) => `<option value="">${label}</option>` + arr.map((x) => `<option${cur === x ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const classes = [...new Set([...classesFor(sel.type), ...notes.map((n) => n.class_level)])];
  const draw = () => {
    const q = filt.q.toLowerCase();
    const r = notes.filter((n) => (!filt.cls || n.class_level === filt.cls) && (!filt.sub || n.subject === filt.sub) && (!filt.term || n.term === filt.term) && (!filt.ses || n.session === filt.ses) && (!q || (n.title + ' ' + n.subject + ' ' + (n.description || '') + ' ' + (n.author_name || '')).toLowerCase().includes(q)));
    const el = $('#nlist'); if (!el) return;
    const mine = (n) => !!me.profile && (n.author_id === me.profile.id || isAdmin());
    el.innerHTML = r.length ? `<div class="grid">${r.map((n) => noteRow(n, { mine: mine(n) })).join('')}</div>` : `<div class="empty">${ic('book', 34)}<h3>${notes.length ? 'No notes match' : 'No notes yet'}</h3><p class="muted">${notes.length ? 'Try clearing a filter.' : 'Your teachers will upload notes here.'}</p>${notes.length ? '<a class="btn soft s" href="#/notes?reset=1">Clear filters</a>' : ''}</div>`;
    $('#ncount').textContent = r.length + ' note' + (r.length === 1 ? '' : 's');
  };
  return {
    title: 'Notes', wide: true, sig: notes.map((n) => n.id + (n.created_at || '')).join(),
    html: `${planBanner(sel)}<div class="card"><input class="in" id="nq" placeholder="Search notes, subjects or teachers" value="${esc(filt.q)}" autocomplete="off"><div class="row2" style="margin-top:10px"><select class="in" data-f="cls">${opt(classes, filt.cls, 'All classes')}</select><select class="in" data-f="sub">${opt(subs, filt.sub, 'All subjects')}</select></div><div class="row2" style="margin-top:10px"><select class="in" data-f="term">${opt(TERMS, filt.term, 'Any term')}</select><select class="in" data-f="ses">${opt(sessions(), filt.ses, 'Any session')}</select></div></div><p class="muted small" id="ncount" style="margin:4px 4px 10px"></p><div id="nlist"></div>`,
    after() { draw(); $('#nq').addEventListener('input', debounce((e) => { filt.q = e.target.value; draw(); }, 150)); $$('[data-f]').forEach((s) => s.addEventListener('change', () => { filt[s.dataset.f] = s.value; draw(); })); },
  };
});
acts.delnote = async (el) => {
  if (!(await confirmBox({ title: 'Delete this note?', msg: 'Students will no longer see it.', ok: 'Delete', danger: true }))) return;
  await api.from('notes').del().eq('id', el.dataset.id); toast('Note deleted'); rerender();
};
addRoute('/note/:id', async ({ params }) => {
  let n = null, offlineOnly = false;
  try { n = await api.from('notes').select('*').eq('id', params.id).first(); }
  catch (e) { const s = saved()[params.id]; if (e.offline && s) { n = { ...s, description: '', session: '', term: '', author_name: '', file_path: null }; offlineOnly = true; } else throw e; }
  if (!n) return { title: 'Note', html: `<div class="empty">${ic('file', 34)}<h3>This note is not available</h3><p class="muted">It may have been removed.</p><a class="btn" href="#/notes">Back to notes</a></div>` };
  if (!offlineOnly) api.rpc('track_view', { p_note: n.id }).catch(() => {});
  const sv = !!saved()[n.id];
  return {
    title: n.title,
    html: `<a class="small" href="#/notes">← All notes</a><div class="card" style="margin-top:10px"><div class="row"><span class="ava file" style="width:56px;height:56px">${esc(ext(n.file_name))}</span><div class="grow"><h2 style="margin:0">${esc(n.title)}</h2><p class="muted small" style="margin:4px 0 0">${esc(n.subject)} · ${esc(n.class_level)}</p></div></div>
    ${n.description ? `<p style="margin-top:12px">${esc(n.description)}</p>` : ''}
    <div class="stats s3" style="margin-top:12px"><div class="stat"><b style="font-size:1rem">${esc(n.term || '-')}</b><small>Term</small></div><div class="stat"><b style="font-size:1rem">${esc(n.session || '-')}</b><small>Session</small></div><div class="stat"><b style="font-size:1rem">${n.file_bytes ? fmtBytes(n.file_bytes) : '-'}</b><small>Size</small></div></div>
    <p class="muted small">${n.author_name ? 'By ' + esc(n.author_name) + ' · ' : ''}${n.created_at ? fmtDate(n.created_at) : ''}</p>
    <div class="row">${n.file_path ? `<button class="btn" data-act="opennote" data-id="${esc(n.id)}" data-path="${esc(n.file_path)}">${ic('eye', 18)} Open</button><button class="btn ghost" data-act="dlnote" data-path="${esc(n.file_path)}">${ic('down', 18)} Download</button><button class="btn ghost" data-act="printnote" data-path="${esc(n.file_path)}" data-name="${esc(n.file_name || '')}">${ic('file', 18)} Print</button>` : ''}
    ${sv ? `<button class="btn ghost" data-act="opensaved" data-id="${esc(n.id)}">Open saved copy</button><button class="btn ghost" data-act="unsave" data-id="${esc(n.id)}">Remove from this device</button>` : n.file_path ? `<button class="btn soft" data-act="savenote" data-id="${esc(n.id)}">${ic('wifi', 18)} Save for offline</button>` : ''}</div></div>${offlineOnly ? '' : aiPanel(n)}`,
    after() { window._note = n; if (!offlineOnly) aiAfter(n); },
  };
});
acts.opennote = async (el) => { const w = window.open('', '_blank'); try { const u = await api.fileUrl(el.dataset.path); if (w) w.location = u; else location.href = u; } catch (e) { if (w) w.close(); throw e; } };
acts.printnote = async (el) => {
  const w = window.open('', '_blank'); const isImg = /\.(png|jpe?g|webp|gif)$/i.test(el.dataset.name || el.dataset.path || '');
  try {
    const u = await api.fileUrl(el.dataset.path);
    if (isImg && w) { w.document.write('<title>Print</title><style>body{margin:0}img{max-width:100%}</style><img src="' + u.replace(/"/g, '&quot;') + '" onload="setTimeout(function(){print()},300)">'); w.document.close(); }
    else if (w) { w.location = u; toast('Opened. Press the Print button in the viewer.'); }
    else location.href = u;
  } catch (e) { if (w) w.close(); throw e; }
};
acts.dlnote = async (el) => { const u = await api.fileUrl(el.dataset.path, true); location.href = u; };
acts.savenote = async (el) => { const n = window._note; if (!n || n.id !== el.dataset.id) return; toast('Saving…'); await saveOffline(n); toast('Saved. It opens without internet now.'); rerender(); };
acts.unsave = async (el) => { await removeOffline(el.dataset.id); toast('Removed from this device'); rerender(); };
acts.opensaved = async (el) => { await openOffline(el.dataset.id); };

// Offline library is registered in offline-library.js.

// ----- Diviro-wide Showcase -----
const TYPES = ['Story', 'Poem', 'Art', 'Science', 'Project', 'Sports', 'Other'];
const liked = () => lsGet('liked', {});
const postCard = (p, canDel) => {
  const schoolName = p.school_name || 'Diviro school';
  return `<article class="card post showcase-post" id="showcase-post-${esc(p.id)}" data-id="${esc(p.id)}">
    <div class="showcase-post-head">
      <span class="showcase-school-mark">${esc(initials(schoolName))}</span>
      <div class="grow"><b>${esc(schoolName)}</b><small class="muted showcase-byline">${esc(shortName(p.author_name))} · ${ago(p.created_at)}</small></div>
      <span class="showcase-type">${esc(p.type)}</span>
    </div>
    ${p.image_path ? `<img class="pimg showcase-post-image" data-path="${esc(p.image_path)}" alt="" loading="lazy">` : ''}
    <div class="showcase-post-copy"><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p></div>
    <div class="showcase-post-actions">
      <button class="btn s ${liked()[p.id] ? 'soft' : 'ghost'}" data-act="like" data-id="${esc(p.id)}">${ic('heart',16)} <span>${p.likes || 0}</span></button>
      <button class="btn s ghost" data-act="comments" data-id="${esc(p.id)}">${ic('message-circle',16)} Comments</button>
      <button class="btn s ghost" data-act="report" data-id="${esc(p.id)}">${ic('flag',16)} Report</button>
      ${canDel ? `<button class="btn s ghost" data-act="delpost" data-id="${esc(p.id)}">${ic('trash',16)}</button>` : ''}
    </div>
  </article>`;
};
addRoute('/showcase', async () => {
  const posts = await api.from('projects').select('*').eq('hidden', false).order('created_at', false).limit(100);
  const schoolIds = [...new Set(posts.map((p) => p.school_id).filter(Boolean))];
  const schools = schoolIds.length ? await api.from('schools').select('id,name').in('id', schoolIds) : [];
  const schoolMap = Object.fromEntries(schools.map((s) => [s.id, s.name]));
  posts.forEach((p) => { p.school_name = schoolMap[p.school_id] || 'Diviro school'; });
  const stories = posts.filter((p) => p.type === 'Story').slice(0, 18);
  const canDelete = (p) => !!me.profile && (p.author_id === me.profile.id || (p.school_id === me.profile.school_id && isAdmin()));
  const ownSchoolId = me.profile?.school_id || null;
  let canPublish = false, publishSchoolName = '';
  if (me.user && me.profile && ownSchoolId) {
    const ownSchool = await api.from('schools').select('*').eq('id', ownSchoolId).first();
    if (ownSchool && ownSchool.status === 'active') {
      const ownSettings = await schoolSettings(ownSchool.id);
      canPublish = !!ownSettings.showcase_on;
      publishSchoolName = ownSchool.name;
    }
  }
  return {
    title: 'Diviro Showcase', wide: true,
    html: `<section class="showcase-page">
      <div class="showcase-hero">
        <div class="showcase-hero-orb"></div>
        <span class="showcase-eyebrow">THE DIVIRO COMMUNITY</span>
        <h1>Ideas deserve<br>to be seen.</h1>
        <p>A shared space for creativity, projects and stories from schools across Diviro.</p>
        ${canPublish ? `<button class="btn showcase-share" data-act="newpost">${ic('plus',18)} Share with Diviro</button><small class="showcase-publish-school">Posting as ${esc(publishSchoolName)}</small>` : me.user ? '<p class="showcase-join-note">Your school can enable Showcase publishing for its members.</p>' : '<a class="btn showcase-share" href="#/signin">Sign in to join the conversation</a>'}
      </div>
      <section class="showcase-stories">
        <div class="showcase-section-heading"><div><span>FROM ACROSS DIVIRO</span><h2>Stories</h2></div><small>${stories.length} recent</small></div>
        ${stories.length ? `<div class="showcase-story-rail">${stories.map((p) => `<button class="showcase-story" data-act="storyopen" data-id="${esc(p.id)}"><span class="showcase-story-ring"><span>${esc(initials(p.school_name))}</span></span><b>${esc(p.school_name)}</b><small>${esc(p.title)}</small></button>`).join('')}</div>` : '<p class="showcase-muted">Stories shared by schools will appear here.</p>'}
      </section>
      <section class="showcase-feed">
        <div class="showcase-section-heading"><div><span>THE COMMUNITY FEED</span><h2>Discover</h2></div><small>Latest posts</small></div>
        ${posts.length ? `<div class="showcase-post-list">${posts.map((p) => postCard(p, canDelete(p))).join('')}</div>` : `<div class="showcase-empty"><span>${ic('star',30)}</span><h3>Your community starts here</h3><p>Creative work, ideas and stories from every school will appear here.</p></div>`}
      </section>
      ${!me.user ? '<p class="showcase-footer-note">Everyone can explore public posts. Sign in or create a Diviro account to comment.</p>' : '<p class="showcase-footer-note">One Diviro community. Many schools. Shared inspiration.</p>'}
    </section>`,
    after: loadPostImages,
  };
});
export async function loadPostImages() { for (const im of $$('img.pimg')) { api.fileUrl(im.dataset.path).then((u) => { im.src = u; }).catch(() => { im.remove(); }); } }
acts.storyopen = (el) => { const target = document.getElementById('showcase-post-' + el.dataset.id); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
acts.comments = async (el) => {
  const projectId = el.dataset.id;
  if (!me.user) { sheet('<h3>Join the conversation</h3><p class="muted">Anyone can explore public Showcase posts. Sign in or create a Diviro account to comment.</p><a class="btn block" href="#/signin">Sign in</a><a class="btn soft block" href="#/signup">Create account</a>'); return; }
  const rows = await api.from('project_comments').select('*').eq('project_id', projectId).order('created_at', true).limit(100);
  const list = rows.length ? rows.map((r) => `<div class="comment-item"><b>${esc(shortName(r.author_name))}</b><small class="muted"> · ${ago(r.created_at)}</small><p>${esc(r.body)}</p></div>`).join('') : '<p class="muted">No comments yet. Start the conversation.</p>';
  sheet(`<h3>Comments</h3><div class="comment-list">${list}</div><form data-form="addshowcasecomment"><input type="hidden" name="project_id" value="${esc(projectId)}"><label class="fld">Write a comment<textarea class="in" name="body" rows="3" maxlength="2000" required placeholder="Add your comment…"></textarea></label><button class="btn block" type="submit">Post comment</button></form>`);
};
forms.addshowcasecomment = async (_f, d) => {
  if (!me.user || !me.profile) throw new Error('Please sign in to comment.');
  const body = (d.body || '').trim(); if (!body) throw new Error('Write a comment first.');
  const post = await api.from('projects').select('school_id,hidden').eq('id', d.project_id).first();
  if (!post || post.hidden) throw new Error('This post is no longer available.');
  await api.from('project_comments').insert({ project_id: d.project_id, school_id: post.school_id, author_id: me.user.id, author_name: me.profile.full_name, body });
  closeSheet(); toast('Comment posted'); rerender();
};
acts.like = async (el) => {
  const id = el.dataset.id; const l = liked(); if (l[id]) { toast('You already liked this'); return; }
  const n = await api.rpc('like_project', { p_project: id, p_device: deviceId() }); l[id] = 1; lsSet('liked', l);
  el.className = 'btn s soft'; el.querySelector('span').textContent = n;
};
acts.report = async (el) => {
  if (!(await confirmBox({ title: 'Report this post?', msg: 'This post will be sent for review.', ok: 'Report' }))) return;
  await api.rpc('report_project', { p_project: el.dataset.id, p_device: deviceId(), p_reason: '' }); toast('Thank you. Your report has been sent.');
};
acts.delpost = async (el) => { if (!(await confirmBox({ title: 'Delete this post?', ok: 'Delete', danger: true }))) return; await api.from('projects').del().eq('id', el.dataset.id); toast('Post deleted'); rerender(); };
acts.newpost = () => sheet(`<h3>Share with Diviro</h3><p class="muted small">Your post will appear in the shared Diviro Showcase under your school's name.</p><form data-form="newpost"><label class="fld">Title<input class="in" name="title" required minlength="3" maxlength="120"></label><label class="fld">Category<select class="in" name="type">${TYPES.map((t) => `<option>${t}</option>`).join('')}</select></label><label class="fld">Your work<textarea class="in" name="body" rows="5" maxlength="8000" placeholder="Share your idea or story…"></textarea></label><label class="fld">A picture (optional)<input class="in" name="img" type="file" accept="image/*"></label><p class="muted small">Posting as ${esc(me.school?.name || 'your school')}.</p><button class="btn block" type="submit">Publish to Diviro Showcase</button></form>`);
forms.newpost = async (f, d) => {
  if (!me.user || !me.profile?.school_id) throw new Error('Join a school before publishing to Showcase.');
  const ownSchool = await api.from('schools').select('*').eq('id', me.profile.school_id).first();
  if (!ownSchool || ownSchool.status !== 'active') throw new Error('Your school must be active to publish.');
  const ownSettings = await schoolSettings(ownSchool.id);
  if (!ownSettings.showcase_on) throw new Error('Your school has disabled Showcase publishing for now.');
  let up = null; const file = f.img.files[0];
  if (file) { const c = await api.compressImage(file); up = await api.uploadFile(c, { school_id: ownSchool.id, kind: 'project' }); }
  if (!d.body.trim() && !up) throw new Error('Write something or add a picture.');
  await api.from('projects').insert({ school_id: ownSchool.id, author_id: me.user.id, author_name: me.profile.full_name, title: d.title.trim(), type: d.type, body: d.body.trim(), image_path: up ? up.path : null, image_bytes: up ? up.bytes : 0 });
  closeSheet(); toast('Published to Diviro Showcase'); rerender();
};

// ----- results (student side) -----
export const grade = (n) => (n >= 70 ? 'A' : n >= 60 ? 'B' : n >= 50 ? 'C' : n >= 45 ? 'D' : n >= 40 ? 'E' : 'F');
const remark = (n) => (n >= 70 ? 'Excellent' : n >= 60 ? 'Very good' : n >= 50 ? 'Good' : n >= 45 ? 'Fair' : n >= 40 ? 'Pass' : 'Needs help');
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export function renderResult(set, student, school) {
  const subs = set.subjects || [], sc = set.scores || [];
  const vals = sc.map((v) => (v === null || v === '' ? null : Number(v))); const got = vals.filter((v) => v !== null && !isNaN(v));
  const total = got.reduce((a, b) => a + b, 0), avg = got.length ? total / got.length : 0;
  const head = `<div class="rh"><span class="ava" style="background:#fff;color:#0F2A8F">${esc(initials(school.name))}</span><div><h3>${esc(student.name)}</h3><small>${esc(school.name)} · ${esc(student.class || '')} · ${esc(set.term)}</small></div></div>`;
  const summary = `<div class="sum"><div><b>${total}</b><small>Total</small></div><div><b>${avg.toFixed(1)}</b><small>Average</small></div><div><b>${set.position ? ord(set.position) : '-'}</b><small>Position${set.of ? ' of ' + set.of : ''}</small></div></div>`;
  const t = set.template; let rows = '';
  if (t === 'tiles') rows = `<div class="subs">${subs.map((s, i) => `<div class="sub"><small>${esc(s)}</small><b>${vals[i] ?? '-'}</b><span class="gr g${vals[i] == null ? 'F' : grade(vals[i])}">${vals[i] == null ? '-' : grade(vals[i])}</span></div>`).join('')}</div>`;
  else if (t === 'bars') rows = subs.map((s, i) => `<div class="barrow"><span>${esc(s)}</span><div class="bt"><i style="width:${Math.max(0, Math.min(100, vals[i] || 0))}%"></i></div><b>${vals[i] ?? '-'}</b></div>`).join('');
  else if (t === 'compact') rows = subs.map((s, i) => `<div class="subr"><span>${esc(s)}</span><b>${vals[i] ?? '-'} <small class="muted">${vals[i] == null ? '' : grade(vals[i])}</small></b></div>`).join('');
  else rows = (t === 'report' ? `<div class="subr muted small"><b>Subject</b><b>Score</b><b>Grade</b></div>` : '') + subs.map((s, i) => (t === 'report' ? `<div class="subr"><span>${esc(s)}</span><b>${vals[i] ?? '-'}</b><span class="gr g${vals[i] == null ? 'F' : grade(vals[i])}">${vals[i] == null ? '-' : grade(vals[i])}</span></div>` : `<div class="subr"><span>${esc(s)}</span><span><b>${vals[i] ?? '-'}</b> <span class="gr g${vals[i] == null ? 'F' : grade(vals[i])}" style="width:26px;height:26px">${vals[i] == null ? '-' : grade(vals[i])}</span></span></div>`)).join('');
  return `<div class="res ${t === 'classic' ? 'compact' : esc(t)}">${head}<div class="rb">${summary}${rows}<p class="center muted small" style="margin:14px 0 0">${esc(remark(avg))} · Average ${avg.toFixed(1)}</p></div></div>`;
}
const RES_KEY = 'lastresult';
addRoute('/results', async () => {
  const last = lsGet(RES_KEY, {});
  return {
    title: 'Results', html: `<div class="hero"><small>Private</small><h2>Check my result</h2><p>Use the school code, your student number and your PIN. Your school gives you these.</p></div>
    <form class="card" data-form="checkres"><label class="fld">School code<input class="in" name="code" required maxlength="6" value="${esc(last.code || (sel ? sel.code : ''))}" style="text-transform:uppercase" autocomplete="off" placeholder="e.g. BHS"></label><label class="fld">Student number<input class="in" name="no" required value="${esc(last.no || '')}" style="text-transform:uppercase" autocomplete="off" placeholder="e.g. BHS-0012"></label><label class="fld">PIN<input class="in" name="pin" required inputmode="numeric" maxlength="12" type="password" autocomplete="off" placeholder="4 to 6 digits"></label><button class="btn block" type="submit">Show my result</button><p class="muted small center" style="margin-top:10px">${ic('lock', 14)} Only you can see your result. Five wrong tries lock the page for 15 minutes.</p></form><div id="resout"></div>`,
  };
});
forms.checkres = async (f, d) => {
  const code = d.code.trim().toUpperCase(), no = d.no.trim().toUpperCase();
  const r = await api.rpc('check_result', { p_school_code: code, p_student_no: no, p_pin: d.pin.trim() });
  const out = $('#resout');
  if (!r.ok) { out.innerHTML = `<div class="banner bad">${ic('alert')}<div>${esc(r.message)}</div></div>`; return; }
  lsSet(RES_KEY, { code, no }); f.pin.value = '';
  out.innerHTML = (r.sets.length ? r.sets.map((s) => renderResult(s, r.student, r.school)).join('') + `<div class="center noprint"><button class="btn ghost" onclick="window.print()">${ic('print', 18)} Print or save as PDF</button></div>` : `<div class="empty">${ic('chart', 34)}<h3>No result published yet</h3><p class="muted">Hello ${esc(r.student.name)}. Your school has not published a result for you yet.</p></div>`);
  out.scrollIntoView({ behavior: 'smooth' });
};
addRoute('/school-profile/:code', async ({ params }) => {
  const school = await api.from('schools').select('*').eq('code', params.code.toUpperCase()).eq('status', 'active').first();
  if (!school) return { title: 'School profile', html: `<div class="empty"><h3>School not found</h3><a class="btn" href="#/schools">Find another school</a></div>` };
  const [settings, gallery] = await Promise.all([
    schoolSettings(school.id),
    api.from('school_gallery').select('*').eq('school_id', school.id).order('sort').limit(3).catch(() => []),
  ]);
  const cover = gallery[0]?.image_path || null;
  return {
    title: 'School Profile',
    html: `<section class="school-profile">
      <div class="school-profile-cover">${cover ? `<img data-profile-cover="${esc(cover)}" alt="">` : `<div class="school-profile-cover-placeholder">${school.logo_path ? `<span data-logo="${esc(school.logo_path)}">${esc(school.name.slice(0,2).toUpperCase())}</span>` : ic('school',48)}</div>`}</div>
      <div class="school-profile-card">
        <div class="school-profile-title"><span class="school-profile-pin">${ic('map-pin',23)}</span><h1>${esc(school.name)}</h1></div>
        ${[school.town, school.state].filter(Boolean).length ? `<p class="school-profile-location">${esc([school.town, school.state].filter(Boolean).join(', '))}</p>` : ''}
        ${school.phone && settings.show_contact ? `<p class="school-profile-detail">${ic('phone',20)} <span>Contact number: ${esc(school.phone)}</span></p>` : ''}
        ${settings.motto ? `<p class="school-profile-detail">${ic('quote',20)} <span>Motto: ${esc(settings.motto)}</span></p>` : ''}
        <button class="btn block school-enter" data-act="enterschool" data-code="${esc(school.code)}">${ic('school',19)} Enter School</button>
      </div>
      <a class="school-profile-change" href="#/schools">Change School</a>
    </section>`,
    after() {
      const img = document.querySelector('[data-profile-cover]');
      if (img) api.fileUrl(img.dataset.profileCover).then((url) => { img.src = url; }).catch(() => { img.parentElement.classList.add('is-empty'); img.remove(); });
      hydrateLogos();
    },
  };
});
acts.enterschool = async (el) => {
  const school = await api.from('schools').select('*').eq('code', el.dataset.code).eq('status', 'active').first();
  if (!school) throw new Error('This school is no longer available.');
  setSel(school); go('/home');
};

addRoute('/result', async () => ({ redirect: '/results' }));

// ----- home -----
addRoute('/home', async () => {
  if (!sel) return needSchool();
  refreshSel();
  const [notices, notes, posts] = await Promise.all([
    api.from('notices').select('*').eq('school_id', sel.id).order('created_at', false).limit(5).catch(() => []),
    api.from('notes').select('*').eq('school_id', sel.id).order('created_at', false).limit(4).catch(() => []),
    api.from('projects').select('*').eq('school_id', sel.id).eq('hidden', false).order('created_at', false).limit(2).catch(() => []),
  ]);
  const nCount = await api.from('notes').select('id').eq('school_id', sel.id).count().catch(() => 0);
  const gal = await gallerySlideshow(sel.id).catch(() => ({ html: '', after() {} }));
  const ss = await schoolSettings(sel.id);
  const hello = me.profile ? `Hello, ${esc(me.profile.full_name.split(' ')[0])}` : 'Welcome';
  return {
    title: sel.name, wide: true,
    html: `<div class="student-home">
      ${planBanner(sel)}
      <header class="student-brand" aria-label="Diviro">
        ${logoMark(76)}
        <span>DIVIRO</span>
      </header>
      <section class="student-school-card" aria-label="School information">
        ${sel.logo_path ? `<span class="student-school-logo" data-logo="${esc(sel.logo_path)}">${esc(sel.name.slice(0,2).toUpperCase())}</span>` : `<span class="student-school-logo student-school-logo-fallback">${ic('school',34)}</span>`}
        <div class="student-school-copy">
          <h1>${esc(sel.name)}</h1>
          ${ss.motto ? `<p class="student-school-motto"><span>Motto:</span> ${esc(ss.motto)}</p>` : ''}
          ${[sel.town,sel.state].filter(Boolean).length ? `<p class="student-school-detail">${ic('map-pin',15)} ${esc([sel.town,sel.state].filter(Boolean).join(', '))}</p>` : ''}
          ${sel.phone && ss.show_contact ? `<p class="student-school-detail">${ic('phone',15)} ${esc(sel.phone)}</p>` : ''}
        </div>
        ${!me.user ? `<a class="student-school-change" href="#/schools">Change</a>` : ''}
      </section>
      <section class="student-highlights" aria-label="School highlights">
        <div class="student-section-heading"><h2>School Highlights</h2><a href="#/admin/gallery" class="student-see-all" ${!isAdmin() ? 'hidden' : ''}>Manage ${ic('chevron-right',16)}</a></div>
        ${gal.html || '<div class="school-highlights-empty">School pictures will appear here when the school adds them.</div>'}
      </section>
      <section class="student-feature-grid" aria-label="School resources">
        <a class="student-feature" href="#/notes"><span class="student-feature-icon">${ic('book',34)}</span><b>Notes</b></a>
        <a class="student-feature" href="#/library"><span class="student-feature-icon">${ic('lib',34)}</span><b>Library</b></a>
        <a class="student-feature" href="#/showcase"><span class="student-feature-icon">${ic('grid',34)}</span><b>Showcase</b></a>
        <a class="student-feature" href="#/results"><span class="student-feature-icon">${ic('chart',34)}</span><b>Results</b></a>
      </section>
      <section class="student-home-details" aria-label="School updates">
        <div class="student-mini-stats"><div><b>${nCount}</b><span>Notes</span></div><div><b>${notices.length}</b><span>Notices</span></div>${ss.show_code ? `<div><b>${esc(sel.code)}</b><span>School code</span></div>` : ss.session || ss.term ? `<div><b>${esc((ss.term || '').replace(' term',''))}</b><span>${esc(ss.session || 'Current term')}</span></div>` : ''}</div>
        ${notices.length ? `<div class="student-section-heading"><h2>Notices</h2></div><div class="card">${notices.map((n) => `<div class="li" style="align-items:flex-start"><span class="ava">${ic('bell',18)}</span><div class="grow"><b>${esc(n.title)}</b><br><small class="muted">${ago(n.created_at)}</small>${n.body ? `<p class="small" style="margin:6px 0 0;white-space:pre-wrap">${esc(n.body)}</p>` : ''}${n.image_path ? `<img class="pimg" data-path="${esc(n.image_path)}" alt="" style="margin-top:8px;border-radius:12px">` : ''}</div></div>`).join('')}</div>` : ''}
        ${notes.length ? `<div class="student-section-heading"><h2>Latest notes</h2><a href="#/notes" class="student-see-all">See all ${ic('chevron-right',16)}</a></div><div class="grid">${notes.map((n) => noteRow(n)).join('')}</div>` : ''}
        ${posts.length ? `<div class="student-section-heading"><h2>From the Showcase</h2><a href="#/showcase" class="student-see-all">See all ${ic('chevron-right',16)}</a></div><div class="grid">${posts.map((p) => postCard(p, false)).join('')}</div>` : ''}
        ${Object.keys(saved()).length ? `<div class="sec">Saved on this device</div><div class="card">${Object.values(saved()).map((s) => `<div class="li"><span class="ava">${ic('wifi',18)}</span><div class="grow"><b>${esc(s.title)}</b><br><small class="muted">${esc(s.subject || '')}</small></div><a class="btn s" href="#/note/${esc(s.id)}">Open</a></div>`).join('')}</div>` : ''}
      </section>
    </div>`,
    after() { loadPostImages(); gal.after(); hydrateLogos(); },
  };
});
