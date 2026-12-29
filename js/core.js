// The app's spine: who is signed in, which school is chosen, the router, and the page frame.
import * as api from './api.js';
import { $, esc, ic, logoMark, lsGet, lsSet, toast, closeSheet, initials, myAvatar, cacheAvatarUrl } from './ui.js';

export const me = { user: null, profile: null, school: null, owner: false, worker: false, loaded: false };
export let sel = null; // the school a visitor is reading (a member's own school once signed in)
export const setSel = (s) => { sel = s; if (s) { lsSet('school', s.code); lsSet('schoolRow', s); } api.setSchoolKey(s ? lsGet('skey:' + s.id, '') : ''); api.setSchoolId(s ? s.id : ''); };
// A hook that can replace a page with a "school password" screen (set by gate.js).
let gateFn = null; export const setGate = (f) => { gateFn = f; };
export const clearSel = () => { sel = null; lsSet('school', null); lsSet('schoolRow', null); };
export const role = () => (me.profile ? me.profile.role : me.owner ? 'owner' : 'guest');
export const isStaff = () => !!me.profile && (me.profile.role === 'teacher' || me.profile.role === 'admin');
export const isAdmin = () => !!me.profile && me.profile.role === 'admin';
export const go = (p) => { if (location.hash === '#' + p) route(); else location.hash = '#' + p; };

export async function loadMe() {
  const cached = lsGet('me');
  me.user = null; me.profile = null; me.school = null; me.owner = false; me.worker = false;
  if (!api.session()) { me.loaded = true; lsSet('me', null); restoreSel(); return; }
  try {
    me.user = await api.loadUser();
    if (!api.session()) { me.user = null; me.loaded = true; restoreSel(); return; }
    me.profile = await api.from('profiles').select('*').eq('id', me.user.id).first();
    try { me.owner = (await api.rpc('am_owner')) === true; } catch (_) { me.owner = false; }
    try { me.worker = !me.owner && (await api.rpc('am_worker')) === true; } catch (_) { me.worker = false; }
    const avatarPath = (me.profile && me.profile.avatar_path) || (me.owner && me.user.user_metadata && me.user.user_metadata.avatar_path) || null;
    if (avatarPath) { try { cacheAvatarUrl(me.user.id, await api.fileUrl(avatarPath)); } catch (_) { cacheAvatarUrl(me.user.id, null); } } else cacheAvatarUrl(me.user.id, null);
    if (me.profile && me.profile.school_id) me.school = await api.from('schools').select('*').eq('id', me.profile.school_id).first();
    if (me.school) setSel(me.school); else restoreSel();
    lsSet('me', { user: { id: me.user.id, email: me.user.email, user_metadata: me.user.user_metadata }, profile: me.profile, school: me.school, owner: me.owner, worker: me.worker });
  } catch (e) {
    if (e.offline && cached) { Object.assign(me, cached); if (me.school) sel = me.school; } // offline: use what we last knew
    else { restoreSel(); }
  }
  me.loaded = true;
}
function restoreSel() {
  const row = lsGet('schoolRow');
  if (row && !sel) { sel = row; api.setSchoolKey(lsGet('skey:' + row.id, '')); api.setSchoolId(row.id); }
}
export async function refreshSel() {
  if (!sel) return;
  try { const s = await api.from('schools').select('*').eq('id', sel.id).first(); if (s) setSel(s); } catch (_) { /* offline */ }
}
export function homePath() {
  if ((me.owner || me.worker) && !me.profile) return '/owner';
  if (me.profile) return me.profile.role === 'admin' ? '/admin' : me.profile.role === 'teacher' ? '/mine' : '/home';
  return sel ? '/home' : '/';
}
// Every new account must choose its account type (student, teacher or school) before it goes on. The setup page asks for the name first if needed.
export const needsName = () => !!(me.user && !me.profile && !me.owner && !me.worker);
export async function afterLogin() { await loadMe(); go(needsName() ? '/onboard' : homePath()); }

// ---------- router ----------
export const routes = [];
export function addRoute(pattern, handler, opts = {}) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/?]+)'; }) + '/?$');
  routes.push({ re, keys, handler, opts });
}
let navId = 0; let lastPath = null;
try { history.scrollRestoration = 'manual'; } catch (_) { /* ignore */ }
const NAV = {
  student: [['/home', 'Home', 'home', ['/home', '/results', '/result', '/notices', '/tools']], ['/library', 'Library', 'lib', ['/library', '/notes', '/note/', '/saved', '/books']], ['/showcase', 'Showcase', 'grid', ['/showcase']], ['/account', 'Account', 'user', ['/account']]],
  teacher: [['/mine', 'My uploads', 'file', ['/mine']], ['/upload', 'Upload', 'up', ['/upload']], ['/library', 'Library', 'lib', ['/library', '/notes', '/note/', '/saved', '/books']], ['/showcase', 'Showcase', 'grid', ['/showcase']]],
  admin: [['/admin', 'Dashboard', 'home', ['/admin$']], ['/admin/results', 'Results', 'chart', ['/admin/results']], ['/admin/notices', 'Notices', 'bell', ['/admin/notices']], ['/admin/showcase', 'Showcase', 'grid', ['/admin/showcase']], ['/admin/plan', 'Plan', 'cash', ['/admin/plan']], ['/admin/team', 'Team', 'users', ['/admin/team']], ['/admin/website', 'Website & Public Links', 'link', ['/admin/website']], ['/library', 'Library', 'lib', ['/library', '/notes', '/note/', '/saved', '/books']], ['/admin/store', 'Store', 'cash', ['/admin/store']], ['/admin/gallery', 'Pictures', 'cam', ['/admin/gallery']]],
  owner: [['/owner', 'Console', 'home', ['/owner$']], ['/owner/schools', 'Schools', 'layers', ['/owner/schools', '/owner/school/']], ['/owner/requests', 'Requests', 'bell', ['/owner/requests']], ['/owner/alerts', 'Alerts', 'alert', ['/owner/alerts']], ['/owner/payments', 'Payments', 'cash', ['/owner/payments']], ['/owner/library', 'Library', 'lib', ['/owner/library']], ['/owner/products', 'Store', 'cash', ['/owner/products', '/owner/groups', '/owner/ratings']], ['/owner/referrals', 'Referrals', 'users', ['/owner/referrals']], ['/owner/ai', 'AI', 'spk', ['/owner/ai']], ['/owner/team', 'Team', 'user', ['/owner/team']], ['/owner/audit', 'Activity', 'clock', ['/owner/audit']], ['/owner/analytics', 'Users', 'users', ['/owner/analytics']], ['/owner/settings', 'Settings', 'shield', ['/owner/settings']]],
};
const WORKER_OK = ['/owner', '/owner/schools', '/owner/requests', '/owner/alerts', '/owner/library', '/owner/audit'];
const navFor = (path) => (path.startsWith('/owner') ? (me.owner ? NAV.owner : NAV.owner.filter((n) => WORKER_OK.includes(n[0]))) : me.profile && me.profile.role === 'admin' ? NAV.admin : me.profile && me.profile.role === 'teacher' ? NAV.teacher : NAV.student);
const onNav = (path, m) => m.some((x) => (x.endsWith('$') ? path === x.slice(0, -1) : path.startsWith(x)));

export function shell(v, path) {
  const nav = navFor(path);
  const links = (cls) => nav.map(([h, l, i, m]) => `<a class="${cls}${onNav(path, m) ? ' on' : ''}" href="#${h}">${ic(i, 20)}<span>${esc(l)}</span></a>`).join('');
  const bottom = nav.slice(0, 5).map(([h, l, i, m]) => `<a class="${onNav(path, m) ? 'on' : ''}" href="#${h}">${ic(i, 22)}<span>${esc(l)}</span></a>`).join('');
  const meta = (me.user && me.user.user_metadata) || {};
  const name = me.profile ? me.profile.full_name : (meta.full_name || meta.name || (me.user && me.user.email ? me.user.email.split('@')[0] : ''));
  const acct = me.user ? `<a class="iconbtn" href="#/account" aria-label="My account">${myAvatar(name || 'Account', 40, me.user.id)}</a>` : `<a class="iconbtn" href="#/signin" aria-label="Sign in">${ic('user', 20)}</a>`;
  const returnHome = me.owner || me.worker ? ['/owner', 'Back to Console'] : me.profile && me.profile.role === 'admin' ? ['/admin', 'Back to School'] : me.profile && me.profile.role === 'teacher' ? ['/mine', 'Back to My uploads'] : ['/home', 'Back to Home'];
  const accountReturn = path === '/account' && me.user ? `<a class="topreturn" href="#${returnHome[0]}" aria-label="${esc(returnHome[1])}">${esc(returnHome[1])}</a>` : '';
  const notificationBell = `<a class="notification-bell" id="notification-bell" href="#/notifications" aria-label="Notifications" title="Notifications">${ic('bell', 21)}<span class="notification-badge" id="notification-badge" hidden aria-live="polite"></span></a>`;
  const extra = [];
  if ((me.owner || me.worker) && !path.startsWith('/owner')) extra.push(`<a class="nv" href="#/owner">${ic('shield', 20)}<span>DIVIRO console</span></a>`);
  if (me.profile && me.profile.role === 'admin' && path.startsWith('/owner')) extra.push(`<a class="nv" href="#/admin">${ic('home', 20)}<span>My school</span></a>`);
  return `<div class="app"><aside class="side"><a class="brand" href="#${homePath()}">${logoMark(34)}DIVIRO</a>${links('nv')}${extra.join('')}${nav.some((x) => x[0] === '/account') ? '' : `<a class="nv${path === '/account' ? ' on' : ''}" href="#/account">${ic('user', 20)}<span>Account</span></a>`}<div class="foot">${sel ? esc(sel.name) : 'No school chosen'}</div></aside>
  <div class="main"><header class="top"><a class="brand" href="#${homePath()}">${logoMark(32)}</a><div class="ttl">${esc(v.title || (sel ? sel.name : 'DIVIRO'))}</div>${accountReturn}${notificationBell}${acct}</header>
  <main id="view" class="view${v.wide ? ' wide' : ''}">${v.html}</main></div><nav class="bottom" aria-label="Main">${bottom}</nav></div>`;
}

const LIVE = /^\/(home|notes|library|books|notices|showcase|mine|admin|admin\/notices|admin\/showcase|admin\/results|owner|owner\/schools|owner\/alerts|owner\/requests|community|notifications)$/;
let busy = 0; let lastSig = '';
export async function route(arg) {
  const soft = arg === 'soft';
  if (soft) {
    const here = ((location.hash || '#/').slice(1) || '/').split('?')[0];
    const a = document.activeElement;
    if (busy || !LIVE.test(here) || document.getElementById('sheet') || document.hidden || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#view'))) return;
  } else busy++;
  try { await doRoute(soft); } finally { if (!soft) busy--; }
}
async function doRoute(soft) {
  const my = ++navId;
  if (!soft) closeSheet();
  const raw = (location.hash || '#/').slice(1) || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  let hit = null, params = {};
  for (const r of routes) { const m = r.re.exec(path); if (m) { hit = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; } }
  const root = $('#root');
  if (!hit) { if (soft) return; root.innerHTML = shell({ html: `<div class="empty">${ic('search', 34)}<h3>Page not found</h3><p><a href="#/">Go to the start</a></p></div>` }, path); return; }
  const o = hit.opts;
  if (!me.loaded) await loadMe();
  // A new account must choose its account type first; nothing else opens until it does.
  if (needsName() && path !== '/' && !/^\/(onboard|legal|signin|signup|reset|newpass|linkin|schools|diagnose)/.test(path)) { go('/onboard'); return; }
  if (o.need) {
    const ok = o.need === 'auth' ? !!me.user : o.need === 'staff' ? isStaff() : o.need === 'admin' ? isAdmin() : o.need === 'owner' ? me.owner : o.need === 'console' ? (me.owner || me.worker) : o.need === 'school' ? !!sel : true;
    if (!ok) {
      if (o.need === 'school') { go('/schools'); return; }
      if (!me.user) { lsSet('next', raw); go('/signin'); return; }
      toast('You do not have access to that page.', 'err'); go(homePath()); return;
    }
  }
  if (!o.full && !sel && o.needSchool !== false && !['/account'].includes(path)) { /* pages that need a school handle it themselves */ }
  if (!o.full && gateFn && sel && /^\/(home|notes|note\/.*|library|books|saved|notices|showcase)$/.test(path)) {
    const g = await gateFn(); if (my !== navId) return;
    if (g) { root.innerHTML = shell(g, path); root.dataset.shell = '1'; if (g.after) { try { g.after(); } catch (e) { console.error(e); } } return; }
  }
  const keep = !o.full && !!root.querySelector('.app') && root.dataset.shell === '1';
  if (soft && !keep) return;
  if (!keep) root.innerHTML = o.full ? '' : shell({ html: '<div class="skel"></div><div class="skel"></div><div class="skel"></div>' }, path);
  let y = window.scrollY; const same = lastPath === path;
  let v;
  try { v = await hit.handler({ params, query, path }); }
  catch (e) { if (soft || my !== navId) return; v = { html: `<div class="empty">${ic('alert', 34)}<h3>Could not load this page</h3><p class="muted">${esc(e.message || 'Please try again')}</p><button class="btn" onclick="location.reload()">Try again</button></div>` }; }
  if (my !== navId || !v) return;
  if (soft && (v.redirect || v.full || (v.sig ?? v.html) === lastSig)) return;
  if (v.redirect) { go(v.redirect); return; }
  lastSig = v.sig ?? v.html;
  if (soft) y = window.scrollY;
  root.innerHTML = v.full ? v.html : shell(v, path);
  root.dataset.shell = v.full ? '0' : '1';
  lastPath = path;
  window.scrollTo(0, same ? y : 0);
  if (v.after) { try { v.after(); } catch (e) { console.error(e); } }
  document.title = (v.title ? v.title + ' · ' : '') + 'DIVIRO';
}
export const rerender = () => route();
