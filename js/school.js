// Reader and student screens: home, notes, library, Showcase, results.
import * as api from './api.js';
import { addRoute, go, me, sel, setSel, isStaff, isAdmin, rerender, refreshSel } from './core.js';
import { aiPanel, aiAfter } from './ai.js';
import { gallerySlideshow, hydrateLogos } from './store.js';
import { schoolSettings } from './settings.js';
import { shortName, esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtBytes, fmtDate, ago, daysLeft, vbadge, badgeHue, lsGet, lsSet, deviceId, debounce, $, $$, initials, logoMark } from './ui.js';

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

// ----- file names and what can open in the browser -----
const VIEWABLE = /\.(pdf|png|jpe?g|webp|gif|txt)$/i;
const extOf = (n) => { const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
// A readable default name for a downloaded note: "Title - Subject - Class.ext"
export const niceName = (n) => {
  const e = extOf(n.file_name || n.file_path);
  const base = [n.title, n.subject && n.subject !== n.title ? n.subject : '', n.class_level].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Note';
  return base + (e ? '.' + e : '');
};
function saveBlobAs(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }

// ----- offline saved notes -----
const FILES = 'diviro-files';
const saved = () => lsGet('saved', {});
const savedKey = (id) => '/_saved/' + id;
// Keeps a copy of the note on this device (it then lives in "My notes" and opens without internet). Returns the file.
async function saveOffline(n) {
  if (!('caches' in window)) throw new Error('This browser cannot save files for offline use.');
  const url = await api.fileUrl(n.file_path);
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not download the file. Try again.');
  const blob = await r.clone().blob();
  const c = await caches.open(FILES);
  await c.put(savedKey(n.id), r);
  const s = saved(); s[n.id] = { id: n.id, title: n.title, file_name: n.file_name, subject: n.subject, class_level: n.class_level, term: n.term, session: n.session, bytes: blob.size, at: Date.now(), school: sel ? sel.name : '' }; lsSet('saved', s);
  return blob;
}
async function removeOffline(id) { try { const c = await caches.open(FILES); await c.delete(savedKey(id)); } catch (_) { /* ignore */ } const s = saved(); delete s[id]; lsSet('saved', s); }
async function openOffline(id) {
  const c = await caches.open(FILES); const r = await c.match(savedKey(id));
  if (!r) throw new Error('This note is not saved on this device.');
  const b = await r.blob(); const s = saved()[id] || {};
  if (VIEWABLE.test(s.file_name || '')) window.open(URL.createObjectURL(b), '_blank'); else saveBlobAs(b, niceName(s));
}

// ----- notes -----
const noteRow = (n, o = {}) => {
  const sv = !!saved()[n.id];
  return `<article class="premium-note-card"><div class="premium-note-main"><span class="premium-pdf-icon">${ic('file',25)}<small>${esc(ext(n.file_name))}</small></span><div class="premium-note-copy"><h3><a href="#/note/${esc(n.id)}">${esc(n.title)}</a></h3><p class="premium-note-meta">${esc(n.subject)} · ${esc(n.class_level)}</p><p class="premium-note-detail">${esc(n.term || '')}${n.session ? ' · ' + esc(n.session) : ''}${n.file_bytes ? ' · ' + fmtBytes(n.file_bytes) : ''}</p>${n.description ? `<p class="premium-note-description">${esc(n.description)}</p>` : ''}</div></div><div class="premium-note-actions"><a class="btn s" href="#/note/${esc(n.id)}">${ic('down',15)} Open resource</a>${sv ? `<span class="pill ok">${ic('book',14)} Saved</span>` : ''}${o.mine ? `<button class="btn s ghost" data-act="delnote" data-id="${esc(n.id)}">${ic('trash',15)} Delete</button>` : ''}</div></article>`;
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
    html: `${planBanner(sel)}<div class="notes-page"><header class="notes-page-heading"><div class="notes-page-icon">${ic('book-open',26)}</div><div><p>YOUR SCHOOL RESOURCES</p><h1>Class Notes</h1><small>Find notes and learning materials shared by your teachers.</small></div></header><section class="notes-filter-panel"><div class="notes-search"><span>${ic('search',19)}</span><input class="in" id="nq" placeholder="Search notes, subjects or teachers" value="${esc(filt.q)}" autocomplete="off"></div><div class="notes-filter-grid"><select class="in" data-f="cls">${opt(classes, filt.cls, 'All classes')}</select><select class="in" data-f="sub">${opt(subs, filt.sub, 'All subjects')}</select><select class="in" data-f="term">${opt(TERMS, filt.term, 'Any term')}</select><select class="in" data-f="ses">${opt(sessions(), filt.ses, 'Any session')}</select></div></section><div class="notes-list-heading"><h2>All notes</h2><span id="ncount"></span></div><div id="nlist"></div></div>`,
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
    html: `<a class="small" href="#/notes">← All notes</a><div class="card" style="margin-top:10px"><div class="row"><span class="premium-pdf-icon detail">${ic('file',26)}<small>${esc(ext(n.file_name))}</small></span><div class="grow"><h2 style="margin:0">${esc(n.title)}</h2><p class="muted small" style="margin:4px 0 0">${esc(n.subject)} · ${esc(n.class_level)}</p></div></div>
    ${n.description ? `<p style="margin-top:12px">${esc(n.description)}</p>` : ''}
    <div class="stats s3" style="margin-top:12px"><div class="stat"><b style="font-size:1rem">${esc(n.term || '-')}</b><small>Term</small></div><div class="stat"><b style="font-size:1rem">${esc(n.session || '-')}</b><small>Session</small></div><div class="stat"><b style="font-size:1rem">${n.file_bytes ? fmtBytes(n.file_bytes) : '-'}</b><small>Size</small></div></div>
    <p class="muted small">${n.author_name ? 'By ' + esc(n.author_name) + ' · ' : ''}${n.created_at ? fmtDate(n.created_at) : ''}</p>
    <div class="row">${n.file_path ? `${VIEWABLE.test(n.file_name || n.file_path) ? `<button class="btn" data-act="opennote" data-id="${esc(n.id)}" data-path="${esc(n.file_path)}">${ic('eye', 18)} Open</button>` : ''}<button class="btn ${VIEWABLE.test(n.file_name || n.file_path) ? 'ghost' : ''}" data-act="dlnote" data-path="${esc(n.file_path)}">${ic('down', 18)} Download</button>${VIEWABLE.test(n.file_name || n.file_path) ? `<button class="btn ghost" data-act="printnote" data-path="${esc(n.file_path)}" data-name="${esc(n.file_name || '')}">${ic('file', 18)} Print</button>` : ''}` : ''}
    ${sv ? `<button class="btn ghost" data-act="opensaved" data-id="${esc(n.id)}">Open saved copy</button><button class="btn ghost" data-act="unsave" data-id="${esc(n.id)}">Remove from this device</button>` : n.file_path ? `<button class="btn soft" data-act="savenote" data-id="${esc(n.id)}">${ic('wifi', 18)} Save to My notes</button>` : ''}</div></div>${offlineOnly ? '' : aiPanel(n)}`,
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
acts.dlnote = (el) => {
  const n = window._note || {}; const path = el.dataset.path;
  sheet(`<h3>Download note</h3><p class="muted small">Choose the file name you want. The file is saved only when you press Download.</p><form data-form="dlnote"><input type="hidden" name="path" value="${esc(path)}"><label class="fld">File name<input class="in" name="fname" required maxlength="140" value="${esc(niceName({ ...n, file_path: path }))}" autocomplete="off"></label><button class="btn block" type="submit">${ic('down', 18)} Download</button></form>`);
};
forms.dlnote = async (_f, d) => {
  let name = d.fname.trim().replace(/[\\/:*?"<>|]+/g, ' ');
  const e = extOf(d.path); if (e && extOf(name) !== e) name += '.' + e;
  const n = window._note;
  closeSheet();
  try {
    if (!n || n.file_path !== d.path) throw new Error('plain');
    const blob = saved()[n.id] ? await (async () => { const c = await caches.open(FILES); const r = await c.match(savedKey(n.id)); return r ? r.blob() : saveOffline(n); })() : await saveOffline(n);
    saveBlobAs(blob, name); toast('Downloaded. It is also in My notes.'); rerender();
  } catch (_) { location.href = await api.fileUrl(d.path, true, name); }
};
acts.savenote = async (el) => { const n = window._note; if (!n || n.id !== el.dataset.id) return; toast('Saving…'); await saveOffline(n); toast('Saved in My notes. It opens without internet.'); rerender(); };
acts.unsave = async (el) => { await removeOffline(el.dataset.id); toast('Removed from My notes'); rerender(); };
acts.opensaved = async (el) => { await openOffline(el.dataset.id); };

// Offline library is registered in offline-library.js.

// ----- Diviro-wide Showcase: people share, the school name is only a small tag -----
const TYPES = ['Story', 'Poem', 'Art', 'Science', 'Project', 'Sports', 'Other'];
const TYPE_LABEL = { Art: 'Art & drawing', Science: 'Science & ideas', Project: 'Projects' };
const typeLabel = (t) => TYPE_LABEL[t] || t;
const liked = () => lsGet('liked', {});
const who = (p) => (p.author_username ? '@' + p.author_username : 'Diviro member');
const hue = (str) => { let h = 0; for (const c of String(str || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avaOf = (p, size = 26) => `<span class="sc-ava" style="--h:${hue(p.author_username || p.author_id)};width:${size}px;height:${size}px">${esc(String(p.author_username || '?').slice(0, 1).toUpperCase())}</span>`;
const feed = { posts: [], byId: {}, filter: 'foryou', mine: null, canDel: () => false };
const feedSeed = () => { let v = lsGet('feedseed', 0); if (!v) { v = Math.floor(Math.random() * 1e9) + 1; lsSet('feedseed', v); } return v; };
const rnd = (key) => { let h = feedSeed() ^ 0x9e3779b9; for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };
// "For you": fresh, loved and talked-about posts first, a little more of what you liked, never one person all the way down,
// and a small shuffle that is different on every phone.
export function rankFeed(posts, mine) {
  const now = Date.now(), L = liked(), pref = {};
  posts.forEach((p) => { if (L[p.id]) pref[p.type] = (pref[p.type] || 0) + 1; });
  const pool = posts.map((p) => {
    const h = Math.max(0, (now - new Date(p.created_at).getTime()) / 36e5);
    let sc = (1 + (p.likes || 0) * 3 + (p.comments || 0) * 4) / Math.pow(h + 2, 1.25);
    sc *= 1 + 0.35 * Math.min(pref[p.type] || 0, 4); if (mine && p.school_id === mine) sc *= 1.15; if (p.image_path) sc *= 1.2;
    return { p, sc: sc * (0.85 + rnd(p.id) * 0.3) };
  });
  const out = [], seen = {};
  while (pool.length) {
    let bi = 0, bs = -1;
    pool.forEach((x, i) => { const v = x.sc * Math.pow(0.6, seen[x.p.author_id] || 0); if (v > bs) { bs = v; bi = i; } });
    const [x] = pool.splice(bi, 1); seen[x.p.author_id] = (seen[x.p.author_id] || 0) + 1; out.push(x.p);
  }
  return out;
}
const list = () => {
  const f = feed.filter;
  if (f === 'foryou') return rankFeed(feed.posts, feed.mine);
  if (f === 'latest') return feed.posts;
  return feed.posts.filter((p) => p.type === f);
};
export const postCard = (p) => {
  const noImg = !p.image_path;
  return `<article class="sc" data-act="postopen" data-id="${esc(p.id)}" tabindex="0">
    ${noImg ? `<div class="sc-text" style="--h:${hue(p.id)}"><span>${esc(typeLabel(p.type))}</span><b>${esc(p.title)}</b></div>` : `<div class="sc-media"><img class="pimg" data-path="${esc(p.image_path)}" alt="" loading="lazy"></div>`}
    <div class="sc-body">
      ${noImg ? '' : `<h3>${esc(p.title)}</h3>`}
      <div class="sc-by">${avaOf(p)}<b>${esc(who(p))}</b></div>
      <div class="sc-meta"><span>${ic('heart', 14)} ${p.likes || 0}</span><span>${ic('message-circle', 14)} ${p.comments || 0}</span>${noImg ? '' : `<span class="sc-type">${esc(typeLabel(p.type))}</span>`}</div>
      ${p.school_name ? `<small class="sc-school">${esc(p.school_name)}</small>` : ''}
    </div></article>`;
};
const feedHtml = () => { const r = list(); return r.length ? `<div class="sc-grid">${r.map(postCard).join('')}</div>` : `<div class="sc-empty"><span>${ic('star', 30)}</span><h3>Nothing here yet</h3><p>Be the first to share something in this category.</p></div>`; };
const chipsHtml = () => ['foryou', 'latest', ...TYPES].map((k) => `<button class="sc-chip ${feed.filter === k ? 'on' : ''}" data-act="sfilter" data-k="${k}">${k === 'foryou' ? 'For you' : k === 'latest' ? 'Latest' : esc(typeLabel(k))}</button>`).join('');
const storiesHtml = () => {
  const week = Date.now() - 7 * 864e5, by = {};
  feed.posts.forEach((p) => { if (new Date(p.created_at).getTime() >= week) { const b = by[p.author_id] || (by[p.author_id] = { p, n: 0 }); b.n += 1; if ((p.likes || 0) > (b.p.likes || 0)) b.p = p; } });
  const top = Object.values(by).sort((x, y) => y.n - x.n || (y.p.likes || 0) - (x.p.likes || 0)).slice(0, 14);
  return top.length ? `<div class="sc-rail">${top.map((x) => `<button class="sc-story" data-act="postopen" data-id="${esc(x.p.id)}"><span class="sc-ring" style="--h:${hue(x.p.author_username || x.p.author_id)}"><i>${esc(String(x.p.author_username || '?').slice(0, 1).toUpperCase())}</i></span><small>${esc(x.p.author_username || 'member')}</small></button>`).join('')}</div>` : '';
};
async function loadSchools(posts) {
  const ids = [...new Set(posts.map((p) => p.school_id).filter(Boolean))];
  const rows = ids.length ? await api.from('schools').select('id,name').in('id', ids).catch(() => []) : [];
  const m = Object.fromEntries(rows.map((r) => [r.id, r.name])); posts.forEach((p) => { p.school_name = m[p.school_id] || ''; });
}
addRoute('/showcase', async ({ query }) => {
  const posts = await api.from('projects').select('*').eq('hidden', false).order('created_at', false).limit(120);
  await loadSchools(posts);
  feed.posts = posts; feed.byId = Object.fromEntries(posts.map((p) => [p.id, p])); feed.mine = me.profile?.school_id || null;
  feed.canDel = (p) => !!me.profile && (p.author_id === me.profile.id || (p.school_id === me.profile.school_id && isAdmin()));
  let canPublish = false;
  if (me.user && me.profile && feed.mine) {
    const own = await api.from('schools').select('id,status').eq('id', feed.mine).first().catch(() => null);
    if (own && own.status === 'active') canPublish = !!(await schoolSettings(own.id)).showcase_on;
  }
  const open = query && query.p;
  return {
    title: 'Showcase', wide: true,
    html: `<section class="sc-page">
      <header class="sc-head"><div><h1>Showcase</h1><p>Stories, drawings, ideas and projects from young people across Diviro.</p></div>
        ${canPublish ? `<button class="btn" data-act="newpost">${ic('plus', 18)} Share</button>` : me.user ? '' : '<a class="btn" href="#/signin">Sign in to share</a>'}</header>
      ${storiesHtml()}
      <div class="sc-chips" id="scchips">${chipsHtml()}</div>
      <div id="scfeed">${feedHtml()}</div>
      ${me.user && !canPublish ? '<p class="sc-note">Students of a school that allows Showcase can share here. Everyone can explore and like.</p>' : ''}
    </section>`,
    after() { loadPostImages(); if (open) setTimeout(() => acts.postopen({ dataset: { id: open } }), 200); },
  };
});
export async function loadPostImages() { for (const im of $$('img.pimg')) { api.fileUrl(im.dataset.path).then((u) => { im.src = u; }).catch(() => { im.remove(); }); } }
acts.sfilter = (el) => { feed.filter = el.dataset.k; $('#scchips').innerHTML = chipsHtml(); $('#scfeed').innerHTML = feedHtml(); loadPostImages(); };
async function getPost(id) {
  if (feed.byId[id]) return feed.byId[id];
  const p = await api.from('projects').select('*').eq('id', id).eq('hidden', false).first().catch(() => null);
  if (p) { await loadSchools([p]); feed.byId[id] = p; }
  return p;
}
acts.postopen = async (el) => {
  const p = await getPost(el.dataset.id); if (!p) { toast('This post is no longer available'); return; }
  const likedNow = !!liked()[p.id];
  sheet(`<article class="sd">
    ${p.image_path ? `<img class="pimg sd-img" data-path="${esc(p.image_path)}" alt="">` : ''}
    <div class="sd-by">${avaOf(p, 38)}<div class="grow"><b>${esc(who(p))}</b><small class="muted"> · ${ago(p.created_at)}</small></div><span class="sc-type">${esc(typeLabel(p.type))}</span></div>
    <h2>${esc(p.title)}</h2>
    ${p.body ? `<p class="sd-body">${esc(p.body)}</p>` : ''}
    ${p.school_name ? `<small class="sc-school">${esc(p.school_name)}</small>` : ''}
    <div class="sd-actions">
      <button class="btn s ${likedNow ? 'soft' : 'ghost'}" data-act="like" data-id="${esc(p.id)}">${ic('heart', 16)} <span>${p.likes || 0}</span></button>
      <button class="btn s ghost" data-act="comments" data-id="${esc(p.id)}">${ic('message-circle', 16)} ${p.comments || 0}</button>
      <button class="btn s ghost" data-act="postshare" data-id="${esc(p.id)}">${ic('share', 16)} Share</button>
      <button class="btn s ghost" data-act="report" data-id="${esc(p.id)}">${ic('flag', 16)}</button>
      ${feed.canDel(p) ? `<button class="btn s ghost" data-act="delpost" data-id="${esc(p.id)}">${ic('trash', 16)}</button>` : ''}
    </div></article>`);
  loadPostImages();
};
acts.postshare = async (el) => {
  const p = feed.byId[el.dataset.id]; const url = location.origin + location.pathname + '#/showcase?p=' + el.dataset.id;
  try { if (navigator.share) { await navigator.share({ title: p ? p.title : 'Diviro Showcase', text: p ? p.title + ' on Diviro Showcase' : '', url }); return; } } catch (_) { return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (_) { toast(url); }
};
acts.comments = async (el) => {
  const projectId = el.dataset.id;
  if (!me.user) { sheet('<h3>Join the conversation</h3><p class="muted">Anyone can explore Showcase. Sign in or create a Diviro account to comment.</p><a class="btn block" href="#/signin">Sign in</a><a class="btn soft block" href="#/signup">Create account</a>'); return; }
  const rows = await api.from('project_comments').select('*').eq('project_id', projectId).order('created_at', true).limit(100);
  const rowsHtml = rows.length ? rows.map((r) => `<div class="comment-item"><b>${esc(r.author_username ? '@' + r.author_username : 'Diviro member')}</b><small class="muted"> · ${ago(r.created_at)}</small><p>${esc(r.body)}</p></div>`).join('') : '<p class="muted">No comments yet. Start the conversation.</p>';
  sheet(`<h3>Comments</h3><div class="comment-list">${rowsHtml}</div><form data-form="addshowcasecomment"><input type="hidden" name="project_id" value="${esc(projectId)}"><label class="fld">Write a comment<textarea class="in" name="body" rows="3" maxlength="2000" required placeholder="Add your comment…"></textarea></label><button class="btn block" type="submit">Post comment</button></form>`);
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
  if (feed.byId[id]) feed.byId[id].likes = n;
  el.className = 'btn s soft'; el.querySelector('span').textContent = n;
};
acts.report = async (el) => {
  if (!(await confirmBox({ title: 'Report this post?', msg: 'This post will be sent for review.', ok: 'Report' }))) return;
  await api.rpc('report_project', { p_project: el.dataset.id, p_device: deviceId(), p_reason: '' }); toast('Thank you. Your report has been sent.');
};
acts.delpost = async (el) => { if (!(await confirmBox({ title: 'Delete this post?', ok: 'Delete', danger: true }))) return; await api.from('projects').del().eq('id', el.dataset.id); closeSheet(); toast('Post deleted'); rerender(); };
acts.newpost = () => sheet(`<h3>Share with Diviro</h3><p class="muted small">Everyone sees your username. Your school's name shows only as a small tag.</p><form data-form="newpost"><label class="fld">Title<input class="in" name="title" required minlength="3" maxlength="120"></label><label class="fld">Category<select class="in" name="type">${TYPES.map((t) => `<option value="${t}">${esc(typeLabel(t))}</option>`).join('')}</select></label><label class="fld">Your story, idea or description<textarea class="in" name="body" rows="5" maxlength="4000" placeholder="Write here…"></textarea></label><label class="fld">Picture or drawing (optional)<input class="in" type="file" name="img" accept="image/*"></label><button class="btn block" type="submit">Publish</button></form>`);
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

// ----- My notes: every note saved or downloaded on this device (works offline) -----
addRoute('/saved', async () => {
  const all = () => Object.values(saved()).sort((x, y) => (y.at || 0) - (x.at || 0));
  window._mynotes = { q: '' };
  const draw = () => {
    const q = (window._mynotes.q || '').toLowerCase(); const el = $('#mylist'); if (!el) return;
    const r = all().filter((x) => !q || (x.title + ' ' + (x.subject || '') + ' ' + (x.class_level || '')).toLowerCase().includes(q));
    el.innerHTML = r.length ? `<div class="grid">${r.map((x) => `<div class="card note"><div class="row"><span class="ava file">${esc(ext(x.file_name))}</span><div class="grow" style="min-width:0"><h4>${esc(x.title)}</h4><small class="muted">${esc([x.subject, x.class_level, x.term, x.session].filter(Boolean).join(' · '))}</small><br><small class="muted">${x.school ? esc(x.school) + ' · ' : ''}${x.bytes ? fmtBytes(x.bytes) + ' · ' : ''}${x.at ? 'saved ' + ago(new Date(x.at).toISOString()) : ''}</small></div></div>
      <div class="row" style="margin-top:10px"><button class="btn s" data-act="opensaved" data-id="${esc(x.id)}">${ic(VIEWABLE.test(x.file_name || '') ? 'eye' : 'down', 16)} ${VIEWABLE.test(x.file_name || '') ? 'Open' : 'Open / save'}</button><button class="btn s ghost" data-act="unsave" data-id="${esc(x.id)}">${ic('trash', 16)} Remove</button></div></div>`).join('')}</div>` : `<div class="empty">${ic('book', 34)}<h3>${all().length ? 'No note matches' : 'Nothing saved yet'}</h3><p class="muted">${all().length ? 'Try another word.' : 'When you download a note, or press Save to My notes, it appears here and opens without internet.'}</p><a class="btn" href="#/notes">Find notes</a></div>`;
  };
  const total = all().reduce((a, x) => a + (x.bytes || 0), 0);
  return {
    title: 'My notes',
    html: `<div class="hero"><small>On this device</small><h2>My notes</h2><p>${all().length} saved${total ? ' · ' + fmtBytes(total) : ''}. These open without internet.</p></div>
    <div class="card"><input class="in" id="myq" placeholder="Search my notes" autocomplete="off"></div><div id="mylist"></div>`,
    after() { draw(); $('#myq').addEventListener('input', debounce((e) => { window._mynotes.q = e.target.value; draw(); }, 120)); },
  };
});

// ----- results (student side) -----
export const grade = (n) => (n >= 70 ? 'A' : n >= 60 ? 'B' : n >= 50 ? 'C' : n >= 45 ? 'D' : n >= 40 ? 'E' : 'F');
const remark = (n) => (n >= 70 ? 'Excellent' : n >= 60 ? 'Very good' : n >= 50 ? 'Good' : n >= 45 ? 'Fair' : n >= 40 ? 'Pass' : 'Needs help');
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export function renderResult(set, student, school) {
  const subs = set.subjects || [], sc = set.scores || [];
  const vals = sc.map((v) => (v === null || v === '' ? null : Number(v))); const got = vals.filter((v) => v !== null && !isNaN(v));
  const total = got.reduce((a, b) => a + b, 0), avg = got.length ? total / got.length : 0;
  const head = `<div class="rh"><span class="school-badge" style="--h:${badgeHue(school.name)}"${school.logo_path ? ` data-logo="${esc(school.logo_path)}"` : ''}>${esc(initials(school.name))}</span><div><h3>${esc(student.name)}</h3><small>${esc(school.name)} · ${esc(student.class || '')} · ${esc(set.term)}</small></div></div>`;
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
    <form class="card" data-form="checkres"><label class="fld">School code<input class="in" name="code" required maxlength="16" value="${esc(last.code || (sel ? sel.code : ''))}" autocapitalize="off" autocomplete="off" placeholder="e.g. BHS"></label><label class="fld">Student number<input class="in" name="no" required value="${esc(last.no || '')}" style="text-transform:uppercase" autocomplete="off" placeholder="e.g. BHS-0012"></label><label class="fld">PIN<input class="in" name="pin" required inputmode="numeric" maxlength="12" type="password" autocomplete="off" placeholder="4 to 6 digits"></label><button class="btn block" type="submit">Show my result</button><p class="muted small center" style="margin-top:10px">${ic('lock', 14)} Only you can see your result. Five wrong tries lock the page for 15 minutes.</p></form><div id="resout"></div>`,
  };
});
forms.checkres = async (f, d) => {
  const code = d.code.trim(), no = d.no.trim().toUpperCase();
  const r = await api.rpc('check_result', { p_school_code: code, p_student_no: no, p_pin: d.pin.trim() });
  const out = $('#resout');
  if (!r.ok) { out.innerHTML = `<div class="banner bad">${ic('alert')}<div>${esc(r.message)}</div></div>`; return; }
  lsSet(RES_KEY, { code, no }); f.pin.value = '';
  out.innerHTML = (r.sets.length ? r.sets.map((s) => renderResult(s, r.student, r.school)).join('') + `<div class="center noprint"><button class="btn ghost" onclick="window.print()">${ic('print', 18)} Print or save as PDF</button></div>` : `<div class="empty">${ic('chart', 34)}<h3>No result published yet</h3><p class="muted">Hello ${esc(r.student.name)}. Your school has not published a result for you yet.</p></div>`);
  hydrateLogos(out); out.scrollIntoView({ behavior: 'smooth' });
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
        <span class="school-badge school-badge-lg" style="--h:${badgeHue(school.name)}"${school.logo_path ? ` data-logo="${esc(school.logo_path)}"` : ''}>${esc(school.name.slice(0,2).toUpperCase())}</span>
        <div class="school-profile-title"><span class="school-profile-pin">${ic('map-pin',23)}</span><h1>${esc(school.name)}</h1></div>${school.verified ? `<div style="margin:8px 0 0">${vbadge()}</div>` : ''}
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
      <header class="student-school-header" aria-label="School identity">
        ${sel.logo_path ? `<span class="student-school-logo" style="--h:${badgeHue(sel.name)}" data-logo="${esc(sel.logo_path)}">${esc(sel.name.slice(0,2).toUpperCase())}</span>` : `<span class="student-school-logo" style="--h:${badgeHue(sel.name)}">${esc(sel.name.slice(0,2).toUpperCase())}</span>`}
        <div class="student-school-copy">
          <h1>${esc(sel.name)}</h1>
          <p class="student-school-subtitle">${esc([sel.town,sel.state].filter(Boolean).join(' · ') || 'Your school community')}</p>
        </div>
        ${!me.user ? `<a class="student-school-change" href="#/schools">Change</a>` : ''}
      </header>
      <section class="student-welcome-banner" aria-label="School welcome">
        <div class="student-welcome-pattern" aria-hidden="true"></div>
        <p class="student-welcome-eyebrow">WELCOME TO YOUR SCHOOL</p>
        <h2>${esc(sel.name)}</h2>
        <p>${ss.motto ? esc(ss.motto) : esc([sel.town,sel.state].filter(Boolean).join(' · ') || 'Learning, growing and achieving together')}</p>
      </section>
      <section class="student-highlights" aria-label="School highlights">
        <div class="student-section-heading"><h2>School Highlights</h2><a href="#/admin/gallery" class="student-see-all" ${!isAdmin() ? 'hidden' : ''}>Manage ›</a></div>
        ${gal.html || '<div class="school-highlights-empty">School pictures will appear here when the school adds them.</div>'}
      </section>
      <section class="student-feature-grid" aria-label="School resources">
        <a class="student-feature" href="#/notes"><span class="student-feature-icon">${ic('file',28)}</span><b>Notes</b><small>Class notes & learning materials</small></a>
        <a class="student-feature" href="#/library"><span class="student-feature-icon">${ic('lib',28)}</span><b>School Resources</b><small>Materials shared by your school</small></a>
        <a class="student-feature" href="#/community"><span class="student-feature-icon">${ic('message-circle',28)}</span><b>Community</b><small>School communication</small></a>
        <a class="student-feature" href="#/showcase"><span class="student-feature-icon">${ic('grid',28)}</span><b>Showcase</b><small>Projects & achievements</small></a>
        <a class="student-feature" href="#/results"><span class="student-feature-icon">${ic('chart',28)}</span><b>Results</b><small>Grades & reports</small></a>
      </section>
      <section class="student-home-details" aria-label="School updates">
        <div class="student-mini-stats"><div><span class="student-stat-icon">${ic('file',20)}</span><b>${nCount}</b><span>Notes available</span></div><div><span class="student-stat-icon">${ic('bell',20)}</span><b>${notices.length}</b><span>Recent notices</span></div>${ss.session || ss.term ? `<div><span class="student-stat-icon">${ic('cal',20)}</span><b>${esc((ss.term || '-').replace(' term',''))}</b><span>${esc(ss.session || 'Current session')}</span></div>` : ''}</div>
        ${notices.length ? `<div class="student-section-heading"><h2>Notices</h2><a href="#/notifications" class="student-see-all">All notifications ›</a></div><div class="card">${notices.map((n) => `<div class="li" style="align-items:flex-start"><span class="student-list-icon notice">${ic('bell',20)}</span><div class="grow"><b>${esc(n.title)}</b><br><small class="muted">${ago(n.created_at)}</small>${n.body ? `<p class="small" style="margin:6px 0 0;white-space:pre-wrap">${esc(n.body)}</p>` : ''}${n.image_path ? `<img class="pimg" data-path="${esc(n.image_path)}" alt="" style="margin-top:8px;border-radius:12px">` : ''}</div></div>`).join('')}</div>` : ''}
        ${notes.length ? `<div class="student-section-heading"><h2>Latest notes</h2><a href="#/notes" class="student-see-all">See all ›</a></div><div class="grid">${notes.map((n) => noteRow(n)).join('')}</div>` : ''}
        ${posts.length ? `<div class="student-section-heading"><h2>From the Showcase</h2><a href="#/showcase" class="student-see-all">See all ›</a></div><div class="grid">${posts.map((p) => postCard(p, false)).join('')}</div>` : ''}
        ${(() => { const sv = Object.values(saved()).sort((x, y) => (y.at || 0) - (x.at || 0)); return `<div class="student-section-heading"><h2>My notes</h2>${sv.length ? '<a href="#/saved" class="student-see-all">See all ›</a>' : ''}</div>` + (sv.length ? `<div class="card">${sv.slice(0, 3).map((x) => `<div class="li"><span class="student-list-icon saved">${ic('book',20)}</span><div class="grow"><b>${esc(x.title)}</b><br><small class="muted">${esc(x.subject || '')}${x.class_level ? ' · ' + esc(x.class_level) : ''}</small></div><button class="btn s" data-act="opensaved" data-id="${esc(x.id)}">Open</button></div>`).join('')}</div>` : `<div class="card"><p class="muted small" style="margin:0">Every note you download or save is kept here. It opens even without internet.</p></div>`); })()}
      </section>
    </div>`,
    after() { loadPostImages(); gal.after(); hydrateLogos(); },
  };
});
