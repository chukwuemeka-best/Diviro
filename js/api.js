// A small, dependency-free client for Supabase: sign-in, database, functions and file upload.
import { CFG } from './config.js';

const KEY = 'diviro.session';
let S = null;
try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { /* private mode */ }
const listeners = new Set();
const nowSec = () => Math.floor(Date.now() / 1000);

export const session = () => S;
export const authUser = () => (S && S.user) || null;
export const onAuth = (f) => { listeners.add(f); };
function store(s) {
  S = s;
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch (_) { /* ignore */ }
  listeners.forEach((f) => f(S));
}
function fromTokenResponse(j) {
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || nowSec() + (j.expires_in || 3600), user: j.user };
}

// ---------- plain-language errors ----------
const MAP = [
  [/invalid login credentials/i, 'Wrong email or password.'],
  [/email not confirmed/i, 'Please confirm your email first. Check your inbox.'],
  [/user already registered/i, 'This email already has an account. Try signing in.'],
  [/password should be at least/i, 'Use a password with at least 6 characters.'],
  [/rate limit|too many requests|over_email_send_rate_limit/i, 'Too many tries. Please wait a few minutes and try again.'],
  [/schools_code_key|duplicate key.*code/i, 'That school code is already used. Please choose another.'],
  [/failed to fetch|networkerror|load failed/i, 'No internet connection. Please check your network and try again.'],
  [/jwt expired/i, 'Your session ended. Please sign in again.'],
];
export function friendly(j, status) {
  let m = (j && (j.message || j.msg || j.error_description || j.error)) || '';
  if (typeof m !== 'string') m = JSON.stringify(m);
  m = m.replace(/^[a-z_]+: /, (x) => (/^(plan_inactive|storage_full): /.test(x) ? '' : x));
  for (const [re, txt] of MAP) if (re.test(m)) return txt;
  if (status === 401) return 'Please sign in again.';
  if (status === 403 && !m) return 'You are not allowed to do that.';
  return m || 'Something went wrong. Please try again.';
}

// ---------- http ----------
let refreshing = null;
async function refresh() {
  if (!S || !S.refresh_token) return;
  if (!refreshing) {
    refreshing = fetch(CFG.URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: CFG.KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: S.refresh_token }),
    }).then(async (r) => {
      if (r.ok) store(fromTokenResponse(await r.json()));
      else if (r.status === 400 || r.status === 401) store(null); // refresh token is no longer valid
    }).catch(() => { /* offline: keep old token */ }).finally(() => { refreshing = null; });
  }
  return refreshing;
}

// ---------- offline: remember what was read, keep changes made offline and send them later ----------
let IDBP = null;
const idb = () => IDBP || (IDBP = new Promise((res, rej) => {
  try {
    const r = indexedDB.open('diviro-offline', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('reads'); r.result.createObjectStore('queue', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  } catch (e) { rej(e); }
}));
async function idbDo(store, mode, fn) {
  try {
    const d = await idb();
    return await new Promise((res, rej) => { const t = d.transaction(store, mode); const q = fn(t.objectStore(store)); t.oncomplete = () => res(q ? q.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  } catch (_) { return undefined; }
}
const READ_RPC = new Set(['school_usage', 'school_team', 'report_counts', 'school_password_status', 'school_join_id', 'notes_needing_ai', 'am_owner', 'am_worker', 'owner_platform_usage', 'ai_list_providers', 'can_read_school']);
// changes a school may make while offline (they wait on the device, then are sent). Files and account/role changes need internet.
const QUEUE_TABLES = new Set(['notices', 'school_settings', 'schools', 'school_websites', 'school_public_links', 'notes', 'library_items', 'notice_reads', 'school_ratings']);
const myId = () => (S && S.user && S.user.id) || 'anon';
const readKey = (method, path, body) => myId() + '|' + method + '|' + path.replace(/\d{4}-\d{2}-\d{2}T[\d:%A-Fa-f.]+(Z|%2[Bb][\d:%A-Fa-f]+)?/g, 'T') + (method === 'POST' ? '|' + JSON.stringify(body || {}) : '');
const cacheable = (method, path) => (method === 'GET' && path.startsWith('/rest/v1/') && !path.startsWith('/rest/v1/rpc/')) || (method === 'POST' && path.startsWith('/rest/v1/rpc/') && READ_RPC.has(path.slice(13)));
const saveRead = (key, v) => { try { if (JSON.stringify(v).length < 1500000) idbDo('reads', 'readwrite', (st) => st.put({ v, t: Date.now() }, key)); } catch (_) { /* too big or not storable */ } };
const loadRead = (key) => idbDo('reads', 'readonly', (st) => st.get(key));
let lastStale = 0;
const markStale = () => { if (Date.now() - lastStale > 30000) { lastStale = Date.now(); window.dispatchEvent(new Event('diviro:stale')); } };
export async function queuedCount() { const all = await idbDo('queue', 'readonly', (st) => st.getAll()); return (all || []).filter((x) => x.uid === myId()).length; }
const tellQueue = () => queuedCount().then((n) => window.dispatchEvent(new CustomEvent('diviro:queue', { detail: n })));
async function enqueue(method, path, body, headers) {
  if (!S || method === 'GET' || !path.startsWith('/rest/v1/') || path.startsWith('/rest/v1/rpc/')) return null;
  const table = path.slice(9).split('?')[0];
  if (!QUEUE_TABLES.has(table)) return null;
  await idbDo('queue', 'readwrite', (st) => st.put({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), uid: myId(), method, path, body, headers, t: Date.now() }));
  tellQueue();
  return Object.assign([], { queued: true });
}
let flushing = false;
// Send what was kept while offline, in the order it was made. Stops at the first network problem and tries again later.
export async function flushQueue() {
  if (flushing || !S || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  flushing = true; let sent = 0, dropped = 0;
  try {
    const all = ((await idbDo('queue', 'readonly', (st) => st.getAll())) || []).filter((x) => x.uid === myId()).sort((a, b) => (a.t < b.t ? -1 : 1));
    for (const it of all) {
      let r;
      try { r = await http(it.path, { method: it.method, body: it.body, headers: it.headers || {}, raw: true, queue: false }); } catch (_) { break; }
      if (r.ok) { sent++; await idbDo('queue', 'readwrite', (st) => st.delete(it.id)); }
      else if (r.status >= 500 || r.status === 408 || r.status === 429) break;
      else { dropped++; await idbDo('queue', 'readwrite', (st) => st.delete(it.id)); }
    }
  } finally { flushing = false; }
  if (sent || dropped) { tellQueue(); window.dispatchEvent(new CustomEvent('diviro:synced', { detail: { sent, dropped } })); }
  return sent;
}

let SKEY = '', SID = '';
// The school the visitor opened. It lets a school's own people see that school's "school only" posts.
export function setSchoolId(i) { SID = i || ''; }
// The reading key of a school that locked its notes with a student password.
export function setSchoolKey(k) { SKEY = k || ''; }
export async function http(path, { method = 'GET', body, headers = {}, auth = true, raw = false, queue = true } = {}) {
  let tok = CFG.KEY;
  if (auth && S) { if (S.expires_at - nowSec() < 60) await refresh(); if (S) tok = S.access_token; }
  let r;
  try {
    r = await fetch(CFG.URL + path, {
      method,
      headers: { apikey: CFG.KEY, Authorization: 'Bearer ' + tok, ...(SKEY ? { 'x-school-key': SKEY } : {}), ...(SID && path.startsWith('/rest/') ? { 'x-school-id': SID } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (!raw && queue) {
      if (cacheable(method, path)) { const hit = await loadRead(readKey(method, path, body)); if (hit) { markStale(); return hit.v; } }
      const q = await enqueue(method, path, body, headers); if (q) return q;
    }
    const err = new Error(friendly({ message: String(e.message || e) }, 0)); err.offline = true; throw err;
  }
  if (raw) return r;
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : null; } catch (_) { /* not json */ }
  if (!r.ok) { const e = new Error(r.status === 401 && !auth ? 'The public library service rejected this request. No sign-in is required; please try again shortly.' : friendly(j, r.status)); e.status = r.status; e.code = j && (j.code || j.error_code); throw e; }
  if (cacheable(method, path)) saveRead(readKey(method, path, body), j);
  return j;
}

// ---------- sign in ----------
export async function signUp(email, password, data) {
  const j = await http('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password, data } });
  if (j && j.access_token) { store(fromTokenResponse(j)); return { signedIn: true }; }
  return { signedIn: false, needsConfirm: true };
}
export async function signIn(email, password) {
  const j = await http('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } });
  store(fromTokenResponse(j));
}
export async function signOut() {
  try { if (S) await http('/auth/v1/logout', { method: 'POST' }); } catch (_) { /* ignore */ }
  store(null);
}
// Google's own popup gives us a signed proof of who the person is; Supabase checks it and signs them in.
export async function googleIdTokenSignIn(idToken, nonce) {
  const j = await http('/auth/v1/token?grant_type=id_token', { method: 'POST', auth: false, body: { provider: 'google', id_token: idToken, nonce } });
  store(fromTokenResponse(j));
}
export function googleSignIn() {
  const back = location.origin + location.pathname;
  location.href = CFG.URL + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(back);
}
export const resendSignup = (email) => http('/auth/v1/resend', { method: 'POST', auth: false, body: { type: 'signup', email, options: { email_redirect_to: location.origin + location.pathname } } });
export const magicLink = (email) => http('/auth/v1/otp', { method: 'POST', auth: false, body: { email, create_user: false, email_redirect_to: location.origin + location.pathname } });
export const sendReset = (email) => http('/auth/v1/recover', { method: 'POST', auth: false, body: { email, redirect_to: location.origin + location.pathname } });
export const setPassword = (password) => http('/auth/v1/user', { method: 'PUT', body: { password } });
export const updateUserData = (data) => http('/auth/v1/user', { method: 'PUT', body: { data } });
// After Google / email-link sign-in the address ends with #access_token=...
export function readAuthHash() {
  const h = location.hash || '';
  if (!/access_token=|error_description=/.test(h)) return null;
  const p = new URLSearchParams(h.replace(/^#\/?/, ''));
  history.replaceState(null, '', location.pathname + location.search + '#/');
  if (p.get('error_description')) return { error: p.get('error_description').replace(/\+/g, ' ') };
  store({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_at: Number(p.get('expires_at')) || nowSec() + Number(p.get('expires_in') || 3600), user: null });
  return { type: p.get('type') || 'signin' };
}
export async function loadUser() {
  if (!S) return null;
  try { const u = await http('/auth/v1/user'); store({ ...S, user: u }); return u; } catch (e) { if (e.status === 401 || e.status === 403) store(null); return S && S.user; }
}

// ---------- database ----------
class Q {
  constructor(t) { this.t = t; this.p = []; this.m = 'GET'; this.b = undefined; this.h = {}; this.mode = ''; this.auth = true; }
  // Public catalogue reads must not send a stale signed-in user's JWT.
  public() { this.auth = false; return this; }
  select(c = '*') { this.p.push(['select', c]); return this; }
  eq(c, v) { this.p.push([c, 'eq.' + v]); return this; }
  neq(c, v) { this.p.push([c, 'neq.' + v]); return this; }
  gt(c, v) { this.p.push([c, 'gt.' + v]); return this; }
  ilike(c, v) { this.p.push([c, 'ilike.' + v]); return this; }
  is(c, v) { this.p.push([c, 'is.' + v]); return this; }
  in(c, a) { this.p.push([c, 'in.(' + a.join(',') + ')']); return this; }
  or(s) { this.p.push(['or', '(' + s + ')']); return this; }
  order(c, asc = true) { this.p.push(['order', c + (asc ? '.asc' : '.desc')]); return this; }
  limit(n) { this.p.push(['limit', String(n)]); return this; }
  insert(rows) { this.m = 'POST'; this.b = rows; this.h.Prefer = 'return=representation'; return this; }
  upsert(rows, on) { this.m = 'POST'; this.b = rows; this.h.Prefer = 'resolution=merge-duplicates,return=representation'; if (on) this.p.push(['on_conflict', on]); return this; }
  update(patch) { this.m = 'PATCH'; this.b = patch; this.h.Prefer = 'return=representation'; return this; }
  del() { this.m = 'DELETE'; this.h.Prefer = 'return=representation'; return this; }
  first() { this.mode = 'first'; this.p.push(['limit', '1']); return this; }
  count() { this.mode = 'count'; this.h.Prefer = 'count=exact'; this.h.Range = '0-0'; if (!this.p.some((x) => x[0] === 'select')) this.p.push(['select', 'id']); return this; }
  async run() {
    const qs = this.p.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    const path = '/rest/v1/' + this.t + (qs ? '?' + qs : '');
    if (this.mode === 'count') {
      const ck = readKey('COUNT', path);
      let r;
      try { r = await http(path, { headers: this.h, raw: true, auth: this.auth }); }
      catch (e) { if (e.offline) { const hit = await loadRead(ck); if (hit) { markStale(); return hit.v; } } throw e; }
      if (!r.ok) throw new Error(friendly(await r.json().catch(() => null), r.status));
      const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      const n = m ? Number(m[1]) : 0; saveRead(ck, n); return n;
    }
    const j = await http(path, { method: this.m, body: this.b, headers: this.h, auth: this.auth });
    if (this.mode === 'first') return (j && j[0]) || null;
    return j;
  }
  then(a, b) { return this.run().then(a, b); }
  catch(f) { return this.run().catch(f); }
}
export const from = (t) => new Q(t);
export const rpc = (name, args) => http('/rest/v1/rpc/' + name, { method: 'POST', body: args || {} });
export const fn = (name, body) => http('/functions/v1/' + name, { method: 'POST', body });

// ---------- files (Backblaze B2 through signed links) ----------
export const MB = 1048576;
export async function compressImage(file, max = 1600, quality = 0.78) {
  if (!/^image\/(jpe?g|png|webp)$/i.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    if (blob && blob.size < file.size) return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch (_) { /* use the original */ }
  return file;
}
export async function uploadFile(file, { school_id = null, kind, onProgress }) {
  const put = (url) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed (' + x.status + '). Please try again.')));
    x.onerror = () => { const e = new Error('The upload failed. Check your internet and try again.'); e.network = true; reject(e); };
    x.send(file);
  });
  const ask = (store) => fn('upload-url', { school_id, kind, filename: file.name, size: file.size, content_type: file.type, ...(store ? { store } : {}) });
  let { url, path } = await ask();
  try { await put(url); } catch (e) {
    // A blocked direct upload (for example the storage bucket does not allow this website yet): save it the safe way instead.
    if (!e.network || path.startsWith('sb/')) throw e;
    ({ url, path } = await ask('supabase')); await put(url);
  }
  return { path, bytes: file.size, name: file.name };
}
export const urlCache = new Map();
export async function fileUrl(path, download = false, filename = '') {
  const k = path + (download ? '#d' + filename : '');
  const c = urlCache.get(k);
  if (c && c.exp > Date.now()) return c.url;
  const { url } = await fn('file-url', { path, download, filename });
  urlCache.set(k, { url, exp: Date.now() + 50 * 60 * 1000 });
  return url;
}

// School logos are public school branding assets. Keep their image bytes on this
// device so the badge can appear immediately on later app opens, without relying
// on a short-lived signed URL. A new upload gets a new storage path and therefore
// a separate cache entry.
const SCHOOL_LOGO_CACHE = 'diviro-school-logos-v1';
const SCHOOL_LOGO_MAX_AGE = 6 * 60 * 60 * 1000;
const schoolLogoObjectUrls = new Map();

function rememberSchoolLogoUrl(path, blob) {
  const next = URL.createObjectURL(blob);
  const previous = schoolLogoObjectUrls.get(path);
  schoolLogoObjectUrls.set(path, next);
  if (previous && previous !== next) setTimeout(() => URL.revokeObjectURL(previous), 30000);
  return next;
}

async function downloadSchoolLogo(path, cache, key) {
  const signedUrl = await fileUrl(path);
  const response = await fetch(signedUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load the school logo.');
  const blob = await response.blob();
  const headers = new Headers({ 'Content-Type': blob.type || 'image/png', 'X-Diviro-Cached-At': String(Date.now()) });
  if (cache && key) await cache.put(key, new Response(blob, { status: 200, headers })).catch(() => {});
  return rememberSchoolLogoUrl(path, blob);
}

export async function schoolLogoUrl(path, onRefresh) {
  if (!path) throw new Error('No school logo was provided.');
  if (!('caches' in window) || typeof URL.createObjectURL !== 'function') return fileUrl(path);

  let cache, key, saved;
  try {
    cache = await caches.open(SCHOOL_LOGO_CACHE);
    key = new Request(new URL('/__diviro-school-logo__/' + encodeURIComponent(path), location.origin).href);
    saved = await cache.match(key);
  } catch (_) {
    return fileUrl(path);
  }

  if (saved) {
    const blob = await saved.blob();
    const cachedUrl = rememberSchoolLogoUrl(path, blob);
    const savedAt = Number(saved.headers.get('X-Diviro-Cached-At')) || 0;
    if (navigator.onLine && Date.now() - savedAt > SCHOOL_LOGO_MAX_AGE) {
      downloadSchoolLogo(path, cache, key).then((freshUrl) => {
        if (typeof onRefresh === 'function') onRefresh(freshUrl);
      }).catch(() => {});
    }
    return cachedUrl;
  }

  return downloadSchoolLogo(path, cache, key);
}
