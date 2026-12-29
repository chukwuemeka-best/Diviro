// Reader and student screens: home, notes, library, Showcase, results.
import * as api from './api.js';
import { addRoute, go, me, sel, setSel, isStaff, isAdmin, rerender, refreshSel } from './core.js';
import { aiPanel, aiAfter, aiWorkspace, prefetchAi, weakTopics } from './ai.js';
import { openPdf } from './pdf-viewer.js';
import { openImage, openText } from './reader.js';
import { gallerySlideshow, hydrateLogos } from './store.js';
import { schoolSettings } from './settings.js';
import { unreadNotices } from './notifications.js';
import { siteInfo } from './school-website.js';
import { fmtCount, shortName, esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtBytes, fmtDate, fmtDateTime, ago, daysLeft, vbadge, badgeHue, myAvatar, lsGet, lsSet, deviceId, debounce, $, $$, initials, logoMark } from './ui.js';

export const TERMS = ['First term', 'Second term', 'Third term'];
export const currentSession = () => { const d = new Date(), y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; return `${y}/${y + 1}`; };
// Sessions never need to be added by hand: three years back, this one, and six years ahead, always counted from today.
export const sessions = () => { const d = new Date(), y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; return Array.from({ length: 10 }, (_, i) => `${y - 3 + i}/${y - 3 + i + 1}`); };
// A session picker: the list above, plus "Other" so a school can write its own (for example 2040/2041).
export function sessionSelect(name, selected, { blank = '' } = {}) {
  const list = sessions(); const cur = selected === undefined || selected === null ? (blank ? '' : currentSession()) : selected;
  const extra = cur && !list.includes(cur) ? [cur] : [];
  return `<select class="in" name="${name}" data-ses="1">${blank ? `<option value="">${blank}</option>` : ''}${[...extra, ...list].map((x) => `<option${x === cur ? ' selected' : ''}>${x}</option>`).join('')}<option value="__other">Other (write it)…</option></select><input class="in" name="${name}_other" data-ses-other="1" placeholder="Write the session, for example 2040/2041" maxlength="20" hidden style="margin-top:8px">`;
}
export const readSession = (d, name) => (d[name] === '__other' ? String(d[name + '_other'] || '').trim() : d[name]);
document.addEventListener('change', (e) => { const t = e.target; if (!t || !t.matches || !t.matches('select[data-ses]')) return; const o = t.parentElement && t.parentElement.querySelector('[data-ses-other]'); if (o) { o.hidden = t.value !== '__other'; if (!o.hidden) o.focus(); } });
export const classesFor = (type) => (type === 'primary' ? ['Nursery', 'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6'] : ['JSS 1', 'JSS 2', 'JSS 3', 'SS 1', 'SS 2', 'SS 3']);
export const SUBJECTS = ['Mathematics', 'English Language', 'Basic Science', 'Biology', 'Chemistry', 'Physics', 'Economics', 'Government', 'Literature', 'Civic Education', 'Computer Studies', 'Agricultural Science', 'Geography', 'History', 'Christian Religious Studies', 'Islamic Studies', 'Yoruba', 'Igbo', 'Hausa', 'French', 'Further Mathematics', 'Financial Accounting', 'Commerce', 'Business Studies', 'Social Studies', 'Quantitative Reasoning', 'Verbal Reasoning'];
const tone = (s) => `<option value="">${s}</option>`;
const sub = (t) => `<p class="muted small">${esc(t)}</p>`;
const needSchool = () => ({ title: 'DIVIRO', html: `<div class="empty">${ic('home', 34)}<h3>Choose your school first</h3><p class="muted">Then you can open its Library.</p><a class="btn" href="#/schools">Find my school</a></div>` });
const isMember = () => !!(me.profile && sel && me.profile.school_id === sel.id);
export const ext = (n) => ((String(n || '').split('.').pop() || '').toUpperCase().slice(0, 4) || 'FILE');

// ----- plan banner (shown to members) -----
export function planBanner(s) {
  if (!s || !isMember()) return '';
  if (s.status === 'pending') return `<div class="banner warn">${ic('clock')}<div>Your school has no plan yet. ${isAdmin() ? '<a href="#/admin/plan">Start free or pay</a>. A school with no plan is removed 30 days after registration.' : 'Ask your school admin.'}</div></div>`;
  if (!s.plan_end) return '';
  const d = daysLeft(s.plan_end);
  if (d > 30 || (d > 14 && !isAdmin())) return '';
  if (d >= 0) return `<div class="banner warn">${ic('clock')}<div>Your school plan ends in <b>${d} day${d === 1 ? '' : 's'}</b>. ${isAdmin() ? '<a href="#/admin/plan">Renew now</a>' : 'Please tell your school admin.'}</div></div>`;
  if (d >= -14) return `<div class="banner warn">${ic('alert')}<div>Your school plan has ended. You have <b>${14 + d} day${14 + d === 1 ? '' : 's'}</b> to renew before uploads stop. ${isAdmin() ? '<a href="#/admin/plan">Renew now</a>' : ''}</div></div>`;
  return `<div class="banner bad">${ic('lock')}<div>Your school is in read-only mode because the plan ended. Everything can be read, but nothing new can be added. ${isAdmin() ? '<a href="#/admin/plan">Renew to unlock</a>' : 'Please tell your school admin.'}</div></div>`;
}

// ----- file names and what can open in the browser -----
const VIEWABLE = /\.(pdf|png|jpe?g|webp|gif|txt)$/i;
// Files DIVIRO can show inside the app (Open never downloads anything).
const OPENABLE = /\.(pdf|png|jpe?g|webp|gif|txt|md|docx|pptx)$/i;
const extOf = (n) => { const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
// A readable default name for a downloaded note: "Title - Subject - Class.ext"
export const niceName = (n) => {
  const e = extOf(n.file_name || n.file_path);
  const base = [n.title, n.subject && n.subject !== n.title ? n.subject : '', n.class_level].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Material';
  return base + (e ? '.' + e : '');
};
function saveBlobAs(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }

// ----- offline saved notes -----
const FILES = 'diviro-files';
const saved = () => lsGet('saved', {});
const savedKey = (id) => '/_saved/' + id;
// Keeps a copy of the note on this device (it then lives in "My notes" and opens without internet). Returns the file.
async function saveOffline(n, onProgress) {
  if (!('caches' in window)) throw new Error('This browser cannot save files for offline use.');
  const url = await api.fileUrl(n.file_path);
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not download the file. Try again.');
  const total = Number(r.headers.get('content-length')) || Number(n.file_bytes) || 0; let blob;
  if (r.body && onProgress) {
    const rd = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
    blob = new Blob(parts, { type: r.headers.get('content-type') || 'application/octet-stream' });
  } else blob = await r.blob();
  const c = await caches.open(FILES);
  await c.put(savedKey(n.id), new Response(blob, { headers: { 'content-type': blob.type || 'application/octet-stream' } }));
  const sv = saved(); sv[n.id] = { id: n.id, title: n.title, file_name: n.file_name, file_path: n.file_path, subject: n.subject, class_level: n.class_level, term: n.term, session: n.session, bytes: blob.size, at: Date.now(), school: sel ? sel.name : '' }; lsSet('saved', sv); prefetchAi(n).catch(() => {});
  return blob;
}
async function removeOffline(id) { try { const c = await caches.open(FILES); await c.delete(savedKey(id)); } catch (_) { /* ignore */ } const s = saved(); delete s[id]; lsSet('saved', s); }
async function openOffline(id) {
  const c = await caches.open(FILES); const r = await c.match(savedKey(id));
  if (!r) { await removeOffline(id); throw new Error('This file was cleared from this device. Open it from the note page to get it again.'); }
  const s0 = saved()[id] || {}; const nn = { ...s0, id, file_path: s0.file_path || 'saved', file_bytes: s0.bytes }; window._note = nn; await openBlob(nn, await r.blob());
}
// Shows a file inside the app, by type. Never downloads anything.
async function openBlob(n, blob) {
  const name = n.file_name || n.file_path || ''; const e = extOf(name); const dl = () => acts.dlnote({ dataset: { path: n.file_path || '' } });
  if (e === 'pdf') return openPdf({ title: n.title || 'Material', getBytes: () => blob.arrayBuffer(), onDownload: dl });
  if (/^(png|jpe?g|webp|gif)$/.test(e)) return openImage(blob, n.title || 'Picture', dl);
  if (/^(txt|md|docx|pptx)$/.test(e)) return openText(() => blob.arrayBuffer(), name, n.title || 'Material', dl);
  throw new Error('This file type cannot be shown inside the app. Use Download.');
}
// ----- notes -----
const noteRow = (n, o = {}) => {
  const sv = !!saved()[n.id];
  return `<article class="premium-note-card"><div class="premium-note-main"><span class="premium-pdf-icon">${ic('file',25)}<small>${esc(ext(n.file_name))}</small></span><div class="premium-note-copy"><h3><a href="#/note/${esc(n.id)}">${esc(n.title)}</a></h3><p class="premium-note-meta">${esc(n.subject)} · ${esc(n.class_level)}</p><p class="premium-note-detail">${esc(n.term || '')}${n.session ? ' · ' + esc(n.session) : ''}${n.file_bytes ? ' · ' + fmtBytes(n.file_bytes) : ''}</p>${n.description ? `<p class="premium-note-description">${esc(n.description)}</p>` : ''}</div></div><div class="premium-note-actions"><a class="btn s" href="#/note/${esc(n.id)}">${ic('eye',15)} Open</a>${sv ? `<span class="pill ok">${ic('book',14)} Saved</span>` : ''}${o.mine ? `<button class="btn s ghost" data-act="delnote" data-id="${esc(n.id)}">${ic('trash',15)} Delete</button>` : ''}</div></article>`;
};
export { noteRow };
// ----- Library: every note in the school, in one place (the Notes button opens it for your class) -----
const lib = { q: '', cls: '', sub: '', term: '', ses: '', tab: 'all', byId: {} };
let libFresh = true; let libDraw = null;
window.addEventListener('hashchange', () => { if (!/^#\/(library|note\/|books)/.test(location.hash)) libFresh = true; });
const bm = () => lsGet('bm', {});
const ftype = (e) => (/^pdf$/i.test(e) ? 'pdf' : /^(docx?|odt|rtf|txt)$/i.test(e) ? 'doc' : /^(pptx?|odp)$/i.test(e) ? 'ppt' : /^(xlsx?|csv)$/i.test(e) ? 'xls' : /^(png|jpe?g|webp|gif)$/i.test(e) ? 'img' : 'oth');
const libRow = (n, o = {}) => {
  const dl = !!saved()[n.id]; const b = !!bm()[n.id]; const e = ext(n.file_name || n.file_path); const size = n.file_bytes || n.bytes;
  const meta = [n.subject, n.class_level, size ? fmtBytes(size) : ''].filter(Boolean).map(esc).join(' • ');
  const by = n.author_name && n.created_at ? `<small class="lb-by">${esc(n.author_name)} • ${esc(fmtDateTime(n.created_at))}</small>` : '';
  const main = dl ? `<button class="lb-btn done" data-act="opensaved" data-id="${esc(n.id)}">${ic('check', 16)} Open</button>` : n.file_path ? `<button class="lb-btn" data-act="${OPENABLE.test(n.file_name || n.file_path) ? 'libopen' : 'libdl'}" data-id="${esc(n.id)}">${OPENABLE.test(n.file_name || n.file_path) ? 'Open' : 'Download'}</button>` : `<a class="lb-btn" href="#/note/${esc(n.id)}">Open</a>`;
  const extra = o.removable ? `<button class="lb-ic" data-act="unsave" data-id="${esc(n.id)}" aria-label="Remove from this device">${ic('trash', 16)}</button>` : o.mine ? `<button class="lb-ic" data-act="delnote" data-id="${esc(n.id)}" aria-label="Delete">${ic('trash', 16)}</button>` : '';
  return `<div class="lb-row"><span class="lb-ft ${ftype(e)}">${esc(e)}</span><a class="lb-t" href="#/note/${esc(n.id)}"><b>${esc(n.title)}</b><small>${meta}</small>${by}</a><div class="lb-act">${main}<div class="lb-mini"><button class="lb-ic${b ? ' on' : ''}" data-act="libbm" data-id="${esc(n.id)}" aria-label="${b ? 'Remove bookmark' : 'Bookmark'}" aria-pressed="${b}">${ic('bookmark', 16)}</button>${extra}</div></div></div>`;
};
addRoute('/notes', async () => ({ redirect: isStaff() ? '/library' : '/library?mine=1' }));
addRoute('/library', async ({ query }) => {
  if (!sel) return needSchool();
  if (query.reset || (libFresh && !query.mine)) Object.assign(lib, { q: '', cls: '', sub: '', term: '', ses: '', tab: 'all' });
  let notes = [];
  try { notes = await api.from('notes').select('*').eq('school_id', sel.id).order('created_at', false).limit(1000); } catch (e) { if (!e.offline) throw e; }
  lib.byId = Object.fromEntries(notes.map((n) => [n.id, n]));
  const classes = [...new Set([...classesFor(sel.type), ...notes.map((n) => n.class_level)])].filter(Boolean);
  let askClass = false;
  if (query.mine) {
    Object.assign(lib, { q: '', sub: '', term: '', ses: '', tab: 'all', cls: '' });
    const c = lsGet('libcls', ''); if (c && classes.includes(c)) lib.cls = c; else askClass = true;
  }
  libFresh = false;
  const opt = (arr, cur, label) => `<option value="">${label}</option>` + arr.map((x) => `<option${cur === x ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const draw = () => {
    const el = $('#lbdraw'); if (!el) return;
    const q = lib.q.toLowerCase();
    const inScope = (n) => (!lib.cls || n.class_level === lib.cls) && (!lib.term || n.term === lib.term) && (!lib.ses || n.session === lib.ses);
    const scope = notes.filter(inScope);
    const subs = [...new Set(scope.map((n) => n.subject).filter(Boolean))].sort();
    if (lib.sub && !subs.includes(lib.sub) && lib.tab === 'all') lib.sub = '';
    const hit = (n) => (!lib.sub || n.subject === lib.sub) && (!q || (n.title + ' ' + (n.subject || '') + ' ' + (n.description || '') + ' ' + (n.author_name || '') + ' ' + (n.class_level || '')).toLowerCase().includes(q));
    const dls = Object.values(saved()).sort((x, y) => (y.at || 0) - (x.at || 0));
    const marks = bm();
    const mine = (n) => !!me.profile && (n.author_id === me.profile.id || isAdmin());
    let rows, label;
    if (lib.tab === 'down') { label = 'Downloaded'; rows = dls.filter(hit).map((x) => libRow(x, { removable: true })); }
    else if (lib.tab === 'saved') { label = 'Saved'; rows = notes.filter((n) => marks[n.id] && hit(n)).map((n) => libRow(n, { mine: mine(n) })); }
    else { label = 'All Materials'; rows = scope.filter(hit).map((n) => libRow(n, { mine: mine(n) })); }
    const emptyMsg = lib.tab === 'down' ? (dls.length ? 'No downloaded file matches.' : 'Files you download appear here and open even without internet.') : lib.tab === 'saved' ? (Object.keys(marks).length ? 'Nothing saved matches.' : 'Tap the bookmark on a material to keep it here.') : (notes.length ? 'Nothing matches. Try another class, subject or word.' : isStaff() ? 'The Library is empty. Upload the first material.' : 'Your teachers have not added anything to the Library yet.');
    const tab = (t, txt, icn) => `<button class="lb-tab${lib.tab === t ? ' on' : ''}" data-act="libtab" data-t="${t}">${icn ? ic(icn, 17) : ''}${txt}</button>`;
    el.innerHTML = `<div class="lb-chips" role="tablist" aria-label="Subjects"><button class="lb-chip${!lib.sub ? ' on' : ''}" data-act="libsub" data-s="">All</button>${subs.map((s) => `<button class="lb-chip${lib.sub === s ? ' on' : ''}" data-act="libsub" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="lb-tabs">${tab('all', 'All')}${tab('down', 'Downloaded', 'check')}${tab('saved', 'Saved', 'bookmark')}</div>
    <div class="lb-sec"><h2>${label}</h2><span>• ${rows.length} item${rows.length === 1 ? '' : 's'}</span></div>
    ${rows.length ? `<div class="lb-list">${rows.join('')}</div>` : `<div class="empty">${ic('book', 34)}<h3>Nothing here</h3><p class="muted">${emptyMsg}</p>${lib.tab === 'all' && isStaff() && !notes.length ? '<a class="btn" href="#/upload">Upload to Library</a>' : ''}</div>`}`;
  };
  libDraw = draw;
  const name = me.profile ? me.profile.full_name : '';
  const unread = await unreadNotices().catch(() => 0);
  const who = me.user ? `<a class="lb-me" href="#/account" aria-label="My account">${myAvatar(name || '?', 42, me.user.id)}</a>` : `<a class="lb-me lb-me-in" href="#/signin" aria-label="Sign in">${ic('user', 22)}</a>`;
  return {
    title: 'Library', wide: true, sig: notes.map((n) => n.id + (n.created_at || '')).join(),
    html: `<div class="lb-page">${planBanner(sel)}
      <header class="lb-head"><span class="school-badge" style="--h:${badgeHue(sel.name)}"${sel.logo_path ? ` data-logo="${esc(sel.logo_path)}"` : ''}>${esc(initials(sel.name))}</span><div class="lb-hn"><h1>${esc(sel.name)}</h1><small>${sel.type === 'primary' ? 'Primary' : 'Secondary'} School${sel.town ? ' • ' + esc(sel.town) : ''}</small></div>${isStaff() ? `<a class="btn s" href="#/upload">${ic('plus', 16)} Upload</a>` : ''}<a class="hm-bell" href="#/notifications" aria-label="Notifications${unread ? ', ' + unread + ' unread' : ''}">${ic('bell', 22)}${unread ? `<i>${unread > 99 ? '99+' : unread}</i>` : ''}</a>${who}</header>
      <div class="lb-search">${ic('search', 20)}<input id="lbq" type="search" placeholder="Search the Library" value="${esc(lib.q)}" autocomplete="off" aria-label="Search the Library"></div>
      <div class="lb-sel"><select class="in" data-f="cls" aria-label="Class">${opt(classes, lib.cls, 'All classes')}</select><select class="in" data-f="term" aria-label="Term">${opt(TERMS, lib.term, 'All terms')}</select><select class="in" data-f="ses" aria-label="Session">${opt(sessions().slice(0, 4).reverse(), lib.ses, 'All years')}</select></div>
      <div id="lbdraw"></div>
      <a class="lb-books" href="#/books">${ic('book', 20)}<span><b>Books and resources</b><small>School books and free public books</small></span>${ic('arrow', 16)}</a></div>`,
    after() {
      draw(); hydrateLogos();
      $('#lbq').addEventListener('input', debounce((e) => { lib.q = e.target.value; draw(); }, 150));
      $$('.lb-sel [data-f]').forEach((s) => s.addEventListener('change', () => { lib[s.dataset.f] = s.value; if (s.dataset.f === 'cls' && s.value) lsSet('libcls', s.value); lib.sub = ''; draw(); }));
      if (query.mine) { try { history.replaceState(null, '', '#/library'); } catch (_) { /* ignore */ } }
      if (askClass && classes.length) sheet(`<h3>Which class are you in?</h3><p class="muted small">We will show the materials for your class. You can change it any time.</p><div class="lb-cls">${classes.map((c) => `<button class="lb-chip" data-act="libcls" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div><button class="btn ghost block" style="margin-top:14px" data-act="libcls" data-c="">Show all classes</button>`);
    },
  };
});
acts.libcls = (el) => { const c = el.dataset.c || ''; if (c) lsSet('libcls', c); lib.cls = c; lib.sub = ''; closeSheet(); rerender(); };
acts.libtab = (el) => { lib.tab = el.dataset.t; if (libDraw) libDraw(); };
acts.libsub = (el) => { lib.sub = el.dataset.s || ''; if (libDraw) libDraw(); };
acts.libbm = (el) => { const m = bm(); if (m[el.dataset.id]) delete m[el.dataset.id]; else m[el.dataset.id] = 1; lsSet('bm', m); if (libDraw) libDraw(); };
acts.libdl = (el) => { const n = lib.byId[el.dataset.id]; if (!n || !n.file_path) return; window._note = n; acts.dlnote({ dataset: { path: n.file_path } }); };
acts.libopen = (el) => { const n = lib.byId[el.dataset.id]; if (!n || !n.file_path) return; window._note = n; acts.opennote({ dataset: { path: n.file_path } }); };
acts.delnote = async (el) => {
  if (!(await confirmBox({ title: 'Delete this material?', msg: 'Students will no longer see it.', ok: 'Delete', danger: true }))) return;
  await api.from('notes').del().eq('id', el.dataset.id); toast('Deleted'); rerender();
};
addRoute('/note/:id', async ({ params }) => {
  let n = null, offlineOnly = false;
  try { n = await api.from('notes').select('*').eq('id', params.id).first(); }
  catch (e) { const s = saved()[params.id]; if (e.offline && s) { n = { ...s, description: '', session: '', term: '', author_name: '', file_path: null }; offlineOnly = true; } else throw e; }
  if (!n) return { title: 'Material', html: `<div class="empty">${ic('file', 34)}<h3>This material is not available</h3><p class="muted">It may have been removed.</p><a class="btn" href="#/library">Back to Library</a></div>` };
  if (!offlineOnly) api.rpc('track_view', { p_note: n.id }).catch(() => {});
  const sv = !!saved()[n.id];
  return {
    title: n.title,
    html: `<a class="small" href="#/library">← Library</a><div class="card" style="margin-top:10px"><div class="row"><span class="premium-pdf-icon detail">${ic('file',26)}<small>${esc(ext(n.file_name))}</small></span><div class="grow"><h2 style="margin:0">${esc(n.title)}</h2><p class="muted small" style="margin:4px 0 0">${esc(n.subject)} · ${esc(n.class_level)}</p></div></div>
    ${n.description ? `<p style="margin-top:12px">${esc(n.description)}</p>` : ''}
    <div class="stats s3" style="margin-top:12px"><div class="stat"><b style="font-size:1rem">${esc(n.term || '-')}</b><small>Term</small></div><div class="stat"><b style="font-size:1rem">${esc(n.session || '-')}</b><small>Session</small></div><div class="stat"><b style="font-size:1rem">${n.file_bytes ? fmtBytes(n.file_bytes) : '-'}</b><small>Size</small></div></div>
    <p class="muted small">${n.author_name ? 'Uploaded by <b>' + esc(n.author_name) + '</b> · ' : ''}${n.created_at ? fmtDateTime(n.created_at) : ''}</p>
    <div class="row">${sv ? `<button class="btn" data-act="opensaved" data-id="${esc(n.id)}">${ic('eye', 18)} Open</button><button class="btn ghost" data-act="dlnote" data-path="${esc(n.file_path || '')}">${ic('check', 18)} Downloaded</button><button class="btn ghost" data-act="unsave" data-id="${esc(n.id)}">Remove from this phone</button>` : n.file_path ? `${OPENABLE.test(n.file_name || n.file_path) ? `<button class="btn" data-act="opennote" data-id="${esc(n.id)}" data-path="${esc(n.file_path)}">${ic('eye', 18)} Open</button>` : ''}<button class="btn ${OPENABLE.test(n.file_name || n.file_path) ? 'ghost' : ''}" data-act="dlnote" data-path="${esc(n.file_path)}">${ic('down', 18)} Download</button>${VIEWABLE.test(n.file_name || n.file_path) ? `<button class="btn ghost" data-act="printnote" data-path="${esc(n.file_path)}" data-name="${esc(n.file_name || '')}">${ic('file', 18)} Print</button>` : ''}` : ''}</div></div>${offlineOnly ? '' : aiPanel(n)}`,
    after() { window._note = n; if (!offlineOnly) aiAfter(n); },
  };
});
acts.opennote = async (el) => {
  const n = window._note; const path = el.dataset.path; if (!n || n.file_path !== path) return;
  if (saved()[n.id]) return openOffline(n.id); // already on this phone: no internet needed
  const e = extOf(n.file_name || path);
  const getBlob = async () => { const r = await fetch(await api.fileUrl(path)); if (!r.ok) throw new Error('Could not open the file. Try again.'); return r.blob(); };
  if (e === 'pdf') return openPdf({ title: n.title || 'Material', getBytes: async () => (await getBlob()).arrayBuffer(), onDownload: () => acts.dlnote({ dataset: { path } }) });
  toast('Opening…'); return openBlob(n, await getBlob());
};
acts.printnote = async (el) => {
  const w = window.open('', '_blank'); const isImg = /\.(png|jpe?g|webp|gif)$/i.test(el.dataset.name || el.dataset.path || '');
  try {
    const u = await api.fileUrl(el.dataset.path);
    if (isImg && w) { w.document.write('<title>Print</title><style>body{margin:0}img{max-width:100%}</style><img src="' + u.replace(/"/g, '&quot;') + '" onload="setTimeout(function(){print()},300)">'); w.document.close(); }
    else if (w) { w.location = u; toast('Opened. Press the Print button in the viewer.'); }
    else location.href = u;
  } catch (e) { if (w) w.close(); throw e; }
};
// Download card: keeps the file on this phone (opens without internet) and shows progress inside the app.
acts.dlnote = async (el) => {
  const n = window._note; if (!n || !n.file_path) return;
  const e = ext(n.file_name || n.file_path); const size = n.file_bytes ? fmtBytes(n.file_bytes) : '';
  const act = (html) => { const o = $('#dlact'); if (o) o.innerHTML = html; };
  const done = (blob) => {
    const ic0 = $('#dlic'), bar = $('#dlbar'), st = $('#dlst'); if (!ic0) return;
    ic0.classList.add('ok'); ic0.innerHTML = '✓'; bar.classList.add('done'); bar.firstElementChild.style.width = '100%'; st.className = 'dlc-st ok'; st.textContent = 'Downloaded. It opens without internet.';
    act(`${OPENABLE.test(n.file_name || n.file_path) ? '<button class="btn block" data-act="dlopen">Open now</button>' : ''}<button class="btn ghost block" data-act="dlfiles">Also save a copy in my phone’s Files</button><button class="btn ghost block" data-act="closesheet">Done</button>`);
    dlBlob = blob;
  };
  let dlBlob = null; window._dlDone = () => dlBlob;
  sheet(`<div class="dlc"><div class="dlc-ic" id="dlic">${esc(e)}</div><b>${esc(n.title)}</b><small>${esc([n.subject, n.class_level, size].filter(Boolean).join(' • '))}</small><div class="dlc-bar" id="dlbar"><i></i></div><p class="dlc-st" id="dlst">Getting ready…</p><div class="dlc-act" id="dlact"></div></div>`, { onClose: () => { if (dlBlob) rerender(); } });
  try {
    if (saved()[n.id]) { const c = await caches.open(FILES); const r = await c.match(savedKey(n.id)); if (r) { done(await r.blob()); return; } }
    const blob = await saveOffline(n, (got, total) => { const bar = $('#dlbar'), st = $('#dlst'); if (!bar) return; const pct = total ? Math.min(99, Math.round(got * 100 / total)) : 0; bar.firstElementChild.style.width = Math.max(4, pct) + '%'; st.textContent = total ? 'Downloading… ' + pct + '%' : 'Downloading…'; });
    done(blob);
  } catch (err) {
    console.error('download card', err);
    const st = $('#dlst'); if (st) { st.className = 'dlc-st bad'; st.textContent = navigator.onLine === false ? 'No internet. Connect and try again.' : 'It did not finish. Check your internet and try again.'; act('<button class="btn block" data-act="dlnote">Try again</button>'); }
  }
};
acts.dlopen = async () => { closeSheet(); const n = window._note; if (n) await openOffline(n.id); };
acts.dlfiles = () => { const b = window._dlDone && window._dlDone(); const n = window._note; if (b && n) { saveBlobAs(b, niceName(n)); toast('Saved in your phone’s Files'); } };
acts.closesheet = () => closeSheet();
acts.savenote = async (el) => { acts.dlnote(el); };
acts.unsave = async (el) => { await removeOffline(el.dataset.id); toast('Removed from this phone'); rerender(); };
acts.opensaved = async (el) => { await openOffline(el.dataset.id); };

// Offline library is registered in offline-library.js.

// ----- Diviro-wide Showcase: people share, the school name is only a small tag -----
const TYPES = ['Story', 'Poem', 'Art', 'Science', 'Project', 'Sports', 'Other'];
const TYPE_LABEL = { Art: 'Art & drawing', Science: 'Science & ideas', Project: 'Projects' };
const typeLabel = (t) => TYPE_LABEL[t] || t;
const liked = () => lsGet('liked', {});
const who = (p) => (p.author_username ? '@' + p.author_username : 'Diviro member');
const hue = (str) => { let h = 0; for (const c of String(str || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avaOf = (p, size = 26) => `<span class="sc-ava"${p.author_avatar_path ? ` data-ava="${esc(p.author_avatar_path)}"` : ''} style="--h:${hue(p.author_username || p.author_id)};width:${size}px;height:${size}px">${esc(String(p.author_username || '?').slice(0, 1).toUpperCase())}</span>`;
const ago7 = () => Date.now() - 7 * 864e5;
const heat = (p) => (p.likes || 0) * 3 + (p.comments || 0) * 4 + (p.views || 0);
const badge = (p) => {
  const age = Date.now() - new Date(p.created_at).getTime();
  if ((p.views || 0) >= 100) return ['hot', 'Hot'];
  if ((p.likes || 0) >= 10) return ['pop', 'Popular'];
  if (age < 864e5) return ['new', 'New'];
  return null;
};
const preview = (p) => { const t = String(p.body || '').replace(/\s+/g, ' ').trim(); return t.length > 120 ? t.slice(0, 117).trimEnd() + '…' : t; };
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
  if (f === 'trending') return feed.posts.filter((p) => new Date(p.created_at).getTime() >= Date.now() - 14 * 864e5).sort((a, b) => heat(b) - heat(a));
  if (f === 'mine') return feed.posts.filter((p) => p.school_id === feed.mine);
  return feed.posts.filter((p) => p.type === f);
};
// One post per row, like a Facebook post: person on top, the content in full, big Like / Comment / Share buttons.
export const postCard = (p) => {
  const bd = badge(p); const body = String(p.body || '').trim(); const hasImg = !!p.image_path; const statement = !hasImg && body.length > 0 && body.length <= 150;
  const l = !!liked()[p.id];
  const content = hasImg
    ? `${p.title ? `<h3 class="fp-title">${esc(p.title)}</h3>` : ''}${body ? `<div class="fp-text" id="fpt-${esc(p.id)}">${esc(body)}</div>${body.length > 220 ? `<button class="fp-more" data-act="fpmore" data-id="${esc(p.id)}">See more</button>` : ''}` : ''}<div class="fp-img" data-act="postopen" data-id="${esc(p.id)}"><img class="pimg" data-path="${esc(p.image_path)}" alt="" loading="lazy"></div>`
    : statement
      ? `<div class="fp-bg" style="--h:${hue(p.type + p.id)}" data-act="postopen" data-id="${esc(p.id)}"><b>${esc(p.title)}</b><p>${esc(body)}</p></div>`
      : `<h3 class="fp-title">${esc(p.title)}</h3>${body ? `<div class="fp-text" id="fpt-${esc(p.id)}">${esc(body)}</div>${body.length > 220 ? `<button class="fp-more" data-act="fpmore" data-id="${esc(p.id)}">See more</button>` : ''}` : ''}`;
  return `<article class="fp" data-pid="${esc(p.id)}">
    <header class="fp-h">${avaOf(p, 44)}<div class="grow"><b>${esc(who(p))}</b><small>${esc(ago(p.created_at))}${p.school_name ? ' · ' + esc(p.school_name) : ''}</small></div>${p.audience === 'school' ? `<em class="sc-badge sc-only">${ic('lock', 11)} School</em>` : ''}${bd ? `<em class="sc-badge ${bd[0]}">${bd[1]}</em>` : ''}<span class="sc-type">${esc(typeLabel(p.type))}</span></header>
    ${content}
    <div class="fp-stats"><span><span class="clap" aria-hidden="true">👏</span> <b id="fpl-${esc(p.id)}">${fmtCount(p.likes)}</b></span><button data-act="comments" data-id="${esc(p.id)}">${fmtCount(p.comments)} comment${p.comments === 1 ? '' : 's'}</button><span class="fp-v">${ic('eye', 15)} ${fmtCount(p.views)} view${p.views === 1 ? '' : 's'}</span></div>
    <div class="fp-bar"><button class="fp-b${l ? ' on' : ''}" data-act="like" data-id="${esc(p.id)}"><span class="clap" aria-hidden="true">👏</span> <span>${l ? 'Clapped' : 'Clap'}</span></button><button class="fp-b" data-act="comments" data-id="${esc(p.id)}">${ic('message-circle', 22)} <span>Comment</span></button><button class="fp-b" data-act="postshare" data-id="${esc(p.id)}">${ic('share', 22)} <span>Share</span></button></div>
  </article>`;
};
acts.fpmore = (el) => { const t = $('#fpt-' + el.dataset.id); if (!t) return; const open = t.classList.toggle('open'); el.textContent = open ? 'See less' : 'See more'; };
// A post counts as seen when at least 60% of it is on the screen for a moment.
let viewObs = null;
function watchViews() {
  if (!('IntersectionObserver' in window)) return; if (viewObs) viewObs.disconnect();
  const seen = lsGet('viewed', {}); const timers = new Map();
  viewObs = new IntersectionObserver((es) => es.forEach((en) => {
    const id = en.target.dataset.pid;
    if (en.isIntersecting && en.intersectionRatio >= 0.6) { if (seen[id] || timers.has(id)) return; timers.set(id, setTimeout(() => { seen[id] = 1; lsSet('viewed', seen); api.rpc('view_project', { p_project: id, p_device: deviceId() }).then((n) => { const p = feed.byId[id]; if (p) p.views = n; const v = en.target.querySelector('.fp-v'); if (v) v.innerHTML = `${ic('eye', 15)} ${fmtCount(n)} view${n === 1 ? '' : 's'}`; }).catch(() => {}); }, 900)); }
    else if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
  }), { threshold: [0.6] });
  $$('.fp').forEach((x) => viewObs.observe(x));
}
const feedHtml = () => {
  const r = list();
  if (r.length) return `<div class="fp-list">${r.map(postCard).join('')}</div>`;
  const first = !feed.posts.length;
  return `<div class="sc-empty"><span>${ic('star', 30)}</span><h3>${first ? 'The stage is yours' : 'Nothing here yet'}</h3><p>${first ? 'Be the first to share a poem, a story, a drawing or a project. Everyone on Diviro will see it, like it and cheer you on.' : 'Nothing in this group yet. Try another one, or share something yourself.'}</p>${feed.canShare ? `<button class="btn" data-act="newpost">${ic('plus', 18)} Share yours</button>` : ''}</div>`;
};
const chipsHtml = () => ['foryou', 'trending', 'latest', ...(feed.mine ? ['mine'] : []), ...TYPES].map((k) => `<button class="sc-chip ${feed.filter === k ? 'on' : ''}" data-act="sfilter" data-k="${k}">${k === 'foryou' ? 'For you' : k === 'trending' ? 'Trending' : k === 'latest' ? 'Latest' : k === 'mine' ? 'My school' : esc(typeLabel(k))}</button>`).join('');
const heroStats = () => {
  const creators = new Set(feed.posts.map((p) => p.author_id)).size; const likes = feed.posts.reduce((t, p) => t + (p.likes || 0), 0); const views = feed.posts.reduce((t, p) => t + (p.views || 0), 0);
  return feed.posts.length ? `<div class="sc-stats"><div><b>${fmtCount(feed.posts.length)}</b><small>Creations</small></div><div><b>${fmtCount(creators)}</b><small>Creators</small></div><div><b>${fmtCount(likes)}</b><small>Likes</small></div><div><b>${fmtCount(views)}</b><small>Views</small></div></div>` : '';
};
const trendHtml = () => {
  const top = feed.posts.filter((p) => new Date(p.created_at).getTime() >= Date.now() - 14 * 864e5).sort((a, b) => heat(b) - heat(a)).slice(0, 8);
  if (top.length < 3) return '';
  return `<section class="sc-trend"><h2>${ic('chart', 18)} Trending this week</h2><div class="sc-rail2">${top.map((p, i) => `<button class="sc-tr" data-act="postopen" data-id="${esc(p.id)}"><i class="sc-rank">${i + 1}</i><span class="sc-trt" style="--h:${hue(p.type + p.id)}">${esc(typeLabel(p.type))}</span><b>${esc(p.title)}</b><small>${esc(who(p))}</small><em><span class="clap" aria-hidden="true">👏</span> ${fmtCount(p.likes)} · ${ic('eye', 12)} ${fmtCount(p.views)}</em></button>`).join('')}</div></section>`;
};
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
  posts.forEach((p) => { p.views = p.views || 0; });
  feed.posts = posts; feed.byId = Object.fromEntries(posts.map((p) => [p.id, p])); feed.mine = me.profile?.school_id || null;
  feed.canDel = (p) => !!me.profile && (p.author_id === me.profile.id || (p.school_id === me.profile.school_id && isAdmin()));
  let canPublish = false;
  if (me.user && me.profile && feed.mine) {
    const own = await api.from('schools').select('id,status').eq('id', feed.mine).first().catch(() => null);
    if (own && own.status === 'active') canPublish = !!(await schoolSettings(own.id)).showcase_on;
  }
  feed.canShare = canPublish;
  const open = query && query.p;
  return {
    title: 'Showcase', wide: true,
    html: `<section class="sc-page">
      <header class="sc-hero"><div class="sc-head"><div><h1>Showcase</h1><p>Stories, poems, drawings, ideas and projects made by young people across Diviro. Share yours and get seen.</p></div>
        ${canPublish ? `<button class="btn" data-act="newpost">${ic('plus', 18)} Share yours</button>` : me.user ? '' : '<a class="btn" href="#/signin">Sign in to share</a>'}</div>${heroStats()}</header>
      ${trendHtml()}
      ${storiesHtml()}
      <div class="sc-chips" id="scchips">${chipsHtml()}</div>
      <div id="scfeed">${feedHtml()}</div>
      ${me.user && !canPublish ? '<p class="sc-note">Students of a school that allows Showcase can share here. Everyone can explore and clap.</p>' : ''}
    </section>`,
    after() { loadPostImages(); watchViews(); if (open) setTimeout(() => acts.postopen({ dataset: { id: open } }), 200); },
  };
});
export async function loadPostImages() {
  for (const im of $$('img.pimg')) { api.fileUrl(im.dataset.path).then((u) => { im.src = u; }).catch(() => { im.remove(); }); }
  for (const a of $$('.sc-ava[data-ava]')) { const path = a.dataset.ava; a.removeAttribute('data-ava'); api.fileUrl(path).then((u) => { a.style.backgroundImage = 'url("' + u + '")'; a.classList.add('has'); a.textContent = ''; }).catch(() => {}); }
}
acts.sfilter = (el) => { feed.filter = el.dataset.k; $('#scchips').innerHTML = chipsHtml(); $('#scfeed').innerHTML = feedHtml(); loadPostImages(); watchViews(); };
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
    ${p.school_name ? `<small class="sc-school">${esc(p.school_name)}${p.audience === 'school' ? ' · School only' : ''}</small>` : ''}
    <div class="sd-actions">
      <button class="btn s ${likedNow ? 'soft' : 'ghost'}" data-act="like" data-id="${esc(p.id)}"><span class="clap" aria-hidden="true">👏</span> <span>${fmtCount(p.likes)}</span></button>
      <button class="btn s ghost" data-act="comments" data-id="${esc(p.id)}">${ic('message-circle', 16)} ${fmtCount(p.comments)}</button>
      <span class="sd-views">${ic('eye', 16)} <span id="sdviews">${fmtCount(p.views)}</span></span>
      <button class="btn s ghost" data-act="report" data-id="${esc(p.id)}">${ic('flag', 16)}</button>
      ${feed.canDel(p) ? `<button class="btn s ghost" data-act="delpost" data-id="${esc(p.id)}">${ic('trash', 16)}</button>` : ''}
    </div>
    ${me.profile && p.author_id === me.profile.id ? `<p class="sd-proud">${ic('star', 16)} ${p.views ? fmtCount(p.views) + (p.views === 1 ? ' person has' : ' people have') + ' seen your post.' : 'Your post is live. Share it so people can see it.'}</p>` : ''}
    <div class="sd-share"><button class="btn wa" data-act="postwa" data-id="${esc(p.id)}">Share on WhatsApp</button><button class="btn ghost" data-act="postshare" data-id="${esc(p.id)}">${ic('share', 16)} More</button><button class="btn ghost" data-act="postcopy" data-id="${esc(p.id)}">${ic('link', 16)} Copy link</button></div></article>`);
  loadPostImages();
  const seen = lsGet('viewed', {});
  if (!seen[p.id]) { seen[p.id] = 1; lsSet('viewed', seen); api.rpc('view_project', { p_project: p.id, p_device: deviceId() }).then((n) => { p.views = n; const v = $('#sdviews'); if (v) v.textContent = fmtCount(n); }).catch(() => {}); }
};
acts.postshare = async (el) => {
  const p = feed.byId[el.dataset.id]; const url = location.origin + location.pathname + '#/showcase?p=' + el.dataset.id;
  try { if (navigator.share) { await navigator.share({ title: p ? p.title : 'Diviro Showcase', text: p ? p.title + ' on Diviro Showcase' : '', url }); return; } } catch (_) { return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (_) { toast(url); }
};
const postLink = (id) => location.origin + location.pathname + '#/showcase?p=' + id;
acts.postwa = (el) => { const p = feed.byId[el.dataset.id]; const text = (p ? '“' + p.title + '” on Diviro Showcase. Have a look: ' : 'Have a look at this on Diviro Showcase: ') + postLink(el.dataset.id); window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); };
acts.postcopy = async (el) => { const url = postLink(el.dataset.id); try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (_) { toast(url); } };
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
  const id = el.dataset.id; const l = liked(); if (l[id]) { toast('You already clapped for this'); return; }
  const n = await api.rpc('like_project', { p_project: id, p_device: deviceId() }); l[id] = 1; lsSet('liked', l);
  if (feed.byId[id]) feed.byId[id].likes = n;
  if (el.classList.contains('fp-b')) el.classList.add('on'); else el.className = 'btn s soft';
  el.querySelector('span').textContent = el.classList.contains('fp-b') ? 'Clapped' : fmtCount(n);
  const c = $('#fpl-' + id); if (c) c.textContent = fmtCount(n);
};
acts.report = async (el) => {
  if (!(await confirmBox({ title: 'Report this post?', msg: 'This post will be sent for review.', ok: 'Report' }))) return;
  await api.rpc('report_project', { p_project: el.dataset.id, p_device: deviceId(), p_reason: '' }); toast('Thank you. Your report has been sent.');
};
acts.delpost = async (el) => { if (!(await confirmBox({ title: 'Delete this post?', ok: 'Delete', danger: true }))) return; await api.from('projects').del().eq('id', el.dataset.id); closeSheet(); toast('Post deleted'); rerender(); };
const POST_RULES = `<h3>Before you post</h3><p class="muted small">These rules apply to every post: writing, pictures and videos.</p>
  <p class="small" style="margin:10px 0 4px"><b>You can share</b></p><p class="small muted" style="margin:0">Lessons, experiments, projects, school events, performances, sports, and your own work about learning or school life.</p>
  <p class="small" style="margin:12px 0 4px"><b>You must not share</b></p>
  <ul class="small muted" style="margin:0 0 0 18px;padding:0"><li>Nudity or sexual content</li><li>Fighting, violence, bullying or shaming anyone</li><li>Insults or hate against a tribe, religion or person</li><li>Drugs, alcohol, weapons or dangerous stunts</li><li>Exam malpractice or leaked papers</li><li>Photos or videos of anyone without their permission</li><li>Copyrighted music, movies or other people's work</li><li>Adverts, scams or politics</li><li>Phone numbers, addresses or other private details</li></ul>
  <p class="small muted" style="margin:12px 0">Your school is responsible for what its members post, and school admins can remove any post. Posts that break these rules can be removed, and accounts can be warned or blocked.</p>
  <button class="btn block" data-act="postrules">Agree and continue</button><button class="btn block ghost" style="margin-top:8px" data-act="closesheet">Cancel</button>`;
// the rules show once, at an account's first post; the date is kept on the profile (a new account after deleting shows them again)
acts.newpost = () => (me.profile && me.profile.post_rules_at ? openComposer() : sheet(POST_RULES));
acts.postrules = async () => {
  try { await api.rpc('accept_post_rules'); if (me.profile) me.profile.post_rules_at = new Date().toISOString(); } catch (_) { /* the post can still go ahead; the rules show again next time */ }
  openComposer();
};
const openComposer = async () => {
  const ss = await schoolSettings(me.profile && me.profile.school_id).catch(() => ({}));
  const aud = ss.showcase_lock ? 'school' : ss.showcase_audience === 'school' ? 'school' : 'public';
  const who = ss.showcase_lock ? `<p class="muted small" style="margin:0 0 12px">${ic('lock', 14)} Your school keeps Showcase posts inside the school. Only people of your school can see this post.</p>` : `<label class="fld">Who can see this?<select class="in" name="audience"><option value="public" ${aud === 'public' ? 'selected' : ''}>Public: everyone on DIVIRO</option><option value="school" ${aud === 'school' ? 'selected' : ''}>My school only</option></select></label>`;
  sheet(`<h3>${ss.showcase_lock ? 'Share with your school' : 'Share with Diviro'}</h3><p class="muted small">Everyone who can see the post sees your username. Your school's name shows only as a small tag.</p><form data-form="newpost"><label class="fld">Title<input class="in" name="title" required minlength="3" maxlength="120"></label><label class="fld">Category<select class="in" name="type">${TYPES.map((t) => `<option value="${t}">${esc(typeLabel(t))}</option>`).join('')}</select></label><label class="fld">Your story, idea or description<textarea class="in" name="body" rows="5" maxlength="4000" placeholder="Write here…"></textarea></label><label class="fld">Picture or drawing (optional)<input class="in" type="file" name="img" accept="image/*"></label>${who}<button class="btn block" type="submit">Publish</button></form>`);
};
forms.newpost = async (f, d) => {
  if (!me.user || !me.profile?.school_id) throw new Error('Join a school before publishing to Showcase.');
  const ownSchool = await api.from('schools').select('*').eq('id', me.profile.school_id).first();
  if (!ownSchool || ownSchool.status !== 'active') throw new Error('Your school must be active to publish.');
  const ownSettings = await schoolSettings(ownSchool.id);
  if (!ownSettings.showcase_on) throw new Error('Your school has disabled Showcase publishing for now.');
  let up = null; const file = f.img.files[0];
  if (file) { const c = await api.compressImage(file); up = await api.uploadFile(c, { school_id: ownSchool.id, kind: 'project' }); }
  if (!d.body.trim() && !up) throw new Error('Write something or add a picture.');
  await api.from('projects').insert({ school_id: ownSchool.id, author_id: me.user.id, author_name: me.profile.full_name, title: d.title.trim(), type: d.type, body: d.body.trim(), image_path: up ? up.path : null, image_bytes: up ? up.bytes : 0, audience: ownSettings.showcase_lock ? 'school' : d.audience === 'school' ? 'school' : d.audience === 'public' ? 'public' : (ownSettings.showcase_audience === 'school' ? 'school' : 'public') });
  closeSheet(); toast(ownSettings.showcase_lock || d.audience === 'school' ? 'Published to your school' : 'Published to Diviro Showcase'); rerender();
};

// ----- My notes: every note saved or downloaded on this device (works offline) -----
addRoute('/saved', async () => { Object.assign(lib, { q: '', cls: '', sub: '', term: '', ses: '', tab: 'down' }); libFresh = false; return { redirect: '/library' }; });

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
  if (sel && sel.plan === 'free') return { title: 'Results', html: `<div class="empty">${ic('lock', 34)}<h3>Online results are not available for this school</h3><p class="muted">Please ask your school for your result.</p></div>` };
  const last = lsGet(RES_KEY, {});
  return {
    title: 'Results', html: `<div class="hero"><small>Private</small><h2>Check my result</h2><p>Use the school code, your student number and your PIN. Your school gives you these.</p></div>
    <form class="card" data-form="checkres"><label class="fld">School code<input class="in" name="code" required maxlength="16" value="${esc(last.code || (sel ? sel.code : ''))}" autocapitalize="off" autocomplete="off" placeholder="e.g. BHS"></label><label class="fld">Student number<input class="in" name="no" required value="${esc(last.no || '')}" style="text-transform:uppercase" autocomplete="off" placeholder="e.g. BHS-0012"></label><label class="fld">PIN<input class="in" name="pin" required inputmode="numeric" maxlength="12" type="password" autocomplete="off" placeholder="4 to 6 digits"></label><button class="btn block" type="submit">Show my result</button><p class="muted small center" style="margin-top:10px">${ic('lock', 14)} Only you can see your result. Five wrong tries lock the page for 15 minutes.</p></form><div id="resout"></div>`,
  };
});
forms.checkres = async (f, d) => {
  const code = d.code.trim(), no = d.no.trim().toUpperCase();
  // the opened school is sent by its id, so two schools with the same short name never mix
  const r = await api.rpc('check_result', { p_school_code: sel && sel.id && sel.code && sel.code.toLowerCase() === code.toLowerCase() ? sel.id : code, p_student_no: no, p_pin: d.pin.trim() });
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
      if (img) { img.onerror = () => { img.parentElement.classList.add('is-empty'); img.remove(); }; api.fileUrl(img.dataset.profileCover).then((url) => { img.src = url; }).catch(() => { img.parentElement.classList.add('is-empty'); img.remove(); }); }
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


// ----- AI Learning Assistant (separate screen; not part of bottom navigation) -----
const aiLocked = () => ({ title: 'AI Learning Assistant', html: '<div class="empty">' + ic('lock', 34) + '<h3>AI learning tools are part of the Pro plan</h3><p class="muted">' + (isAdmin() ? 'Upgrade your school to Pro to unlock practice questions, flashcards, summaries and teacher tests.' : 'Your school is on the Free plan. Ask your school admin to upgrade to Pro to unlock these tools.') + '</p>' + (isAdmin() ? '<a class="btn" href="#/admin/plan">Upgrade to Pro</a>' : '') + '</div>' });
addRoute('/ai-helper/:id', async ({ params }) => {
  if (!sel) return needSchool();
  if (sel.plan === 'free') return aiLocked();
  let note = null;
  try { note = await api.from('notes').select('*').eq('id', params.id).eq('school_id', sel.id).first(); }
  catch (e) { if (!e.offline) throw e; }
  if (!note) note = Object.values(saved()).find((n) => n.id === params.id) || null;
  if (!note) return { title: 'AI Helper', html: '<div class="empty"><h3>Lesson not available</h3><p class="muted">Open this lesson online or download it for offline use first.</p><a class="btn" href="#/ai-helper">Choose another lesson</a></div>' };
  return { title: 'AI Helper', wide: true, html: '<div class="ai-page"><a class="ai-back" href="#/ai-helper">' + ic('arrow-left', 17) + ' All lessons</a>' + aiWorkspace(note) + '</div>', after() { aiAfter(note); } };
}, { need: 'school' });
addRoute('/ai-helper', async () => {
  if (!sel) return needSchool();
  if (sel.plan === 'free') return aiLocked();
  let notes = [];
  try { notes = await api.from('notes').select('id,title,subject,class_level,term,session,file_path,file_name,file_bytes').eq('school_id', sel.id).order('created_at', false).limit(300); }
  catch (e) { if (!e.offline) throw e; }
  if (!notes.length) notes = Object.values(saved()).filter((n) => n.school === sel.name);
  const weak = await weakTopics(sel.id).catch(() => '');
  const rows = notes.filter((n) => n.file_path || n.file_name).map((n) => '<a class="ai-note-row" href="#/ai-helper/' + encodeURIComponent(n.id) + '"><span class="ai-note-icon">' + ic('book-open', 21) + '</span><span><b>' + esc(n.title || n.file_name || 'Lesson') + '</b><small>' + esc([n.subject, n.class_level, n.term].filter(Boolean).join(' • ')) + '</small></span>' + ic('chevron-right', 18) + '</a>').join('');
  return { title: 'AI Learning Assistant', wide: true, html: '<div class="ai-page"><div class="ai-welcome"><span class="ai-mark">' + ic('sparkles', 22) + '</span><div><h2>AI Learning Assistant</h2><p>Choose a lesson to summarise, practise, revise with flashcards, get a summary or listen to it.</p></div></div><section class="ai-note-list"><h3>Your lessons</h3>' + (rows || '<div class="empty"><h3>No lessons available</h3><p class="muted">Your school notes will appear here. Download a lesson while online to use saved materials offline.</p><a class="btn" href="#/library">Open Library</a></div>') + '</section>' + weak + '</div>' };
}, { need: 'school' });

// ----- home -----
addRoute('/home', async () => {
  if (!sel) return needSchool();
  refreshSel();
  const [unread, nCount, gal, ss, site] = await Promise.all([
    unreadNotices().catch(() => 0),
    api.from('notes').select('id').eq('school_id', sel.id).count().catch(() => 0),
    gallerySlideshow(sel.id).catch(() => ({ html: '', after() {} })),
    schoolSettings(sel.id),
    siteInfo(sel.id),
  ]);
  const savedN = Object.keys(saved()).length;
  const sub = [sel.town, sel.state].filter(Boolean).map(esc).join(', ');
  const tool = (href, icon, title, text, dot) => `<a class="hm-tool" href="${href}"><span class="hm-ti">${ic(icon, 26)}${dot ? '<i class="hm-dot"></i>' : ''}</span><b>${title}</b><small>${text}</small></a>`;
  return {
    title: sel.name, wide: true,
    html: `<div class="hm-page">
      ${planBanner(sel)}
      <header class="hm-head"><span class="school-badge" style="--h:${badgeHue(sel.name)}"${sel.logo_path ? ` data-logo="${esc(sel.logo_path)}"` : ''}>${esc(initials(sel.name))}</span><div class="hm-name"><h1>${esc(sel.name)}${sel.verified ? ' ' + vbadge() : ''}</h1>${!me.user ? '<a class="hm-change" href="#/schools">Change school ›</a>' : ''}</div><a class="hm-bell" href="#/notifications" aria-label="Notifications${unread ? ', ' + unread + ' unread' : ''}">${ic('bell', 22)}${unread ? `<i>${unread > 99 ? '99+' : unread}</i>` : ''}</a></header>
      <section class="hm-hero" aria-label="${esc(sel.name)}"><h2>${esc(ss.motto || 'Welcome')}</h2>${sub ? `<p>${sub}</p>` : ''}${(sel.join_id && ss.show_id !== false) || site ? `<div class="hm-chips">${sel.join_id && ss.show_id !== false ? `<span class="hm-id">School ID <b>${esc(sel.join_id)}</b></span>` : ''}${site ? `<span class="vw-site" role="link" tabindex="0" data-act="viewsite" data-code="${esc(sel.code)}" data-html="${site.html ? 1 : 0}" data-url="${esc(site.url)}">View Website ${ic('link', 14)}</span>` : ''}</div>` : ''}</section>
      <section class="hm-stats" aria-label="Your activity">
        <a class="hm-stat" href="#/saved"><span class="hm-ti">${ic('file', 24)}</span><div><b>${savedN} File${savedN === 1 ? '' : 's'}</b><small>Downloaded</small></div></a>
        <a class="hm-stat" href="#/notifications"><span class="hm-ti">${ic('bell', 24)}</span><div><b>${unread} Notice${unread === 1 ? '' : 's'}</b><small>Unread</small></div></a>
      </section>
      <a class="hm-ai-feature" href="#/ai-helper"><span class="hm-ai-icon">${ic('sparkles', 25)}</span><span><b>AI Learning Assistant</b><small>Understand lessons, practise and learn at your pace.</small></span><span class="hm-ai-arrow">${ic('arrow-right', 19)}</span></a>
      <div class="hm-sec"><h2>Tools</h2><a href="#/tools">View all ›</a></div>
      <section class="hm-tools" aria-label="Tools">
        ${tool('#/library?mine=1', 'lib', 'Library', `School materials • ${nCount}`)}
        ${tool('#/tools/notes', 'notebook', 'Notes', 'My personal notes')}
        ${tool('#/tools/calc', 'calc', 'Calculator', 'Quick calculations')}
        ${tool('#/community', 'message-circle', 'Community', 'School communication')}
        ${tool('#/showcase', 'star', 'Showcase', 'Projects &amp; achievements')}
        ${tool('#/results', 'chart', 'Results', 'Grades &amp; reports')}
        ${tool('#/books', 'book', 'Books', 'School &amp; public books')}
        ${tool('#/notifications', 'bell', 'Notices', unread ? `${unread} new notice${unread === 1 ? '' : 's'}` : 'No new notices', unread)}
      </section>
      ${gal.html ? `<div class="hm-sec"><h2>School Highlights</h2>${isAdmin() ? '<a href="#/admin/gallery">Manage ›</a>' : ''}</div><section class="student-highlights">${gal.html}</section>` : isAdmin() ? '<a class="hm-add" href="#/admin/gallery">' + ic('cam', 20) + '<span>Add pictures to your school highlights</span>' + ic('arrow', 16) + '</a>' : ''}
    </div>`,
    after() { gal.after(); hydrateLogos(); },
  };
});
