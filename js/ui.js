// Small helpers shared by every screen: safe HTML, icons, toasts, confirm boxes, click handling.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Short counts like Facebook/TikTok: 950, 1.2K, 12K, 4.3M
export const fmtCount = (n) => { n = Math.max(0, Number(n) || 0); const f = (v, u) => { const t = v >= 100 ? Math.floor(v) : Math.floor(v * 10) / 10; return String(t).replace(/\.0$/, '') + u; }; return n < 1000 ? String(n) : n < 1e6 ? (n < 1e5 ? f(n / 1e3, 'K') : Math.floor(n / 1e3) + 'K') : n < 1e9 ? (n < 1e8 ? f(n / 1e6, 'M') : Math.floor(n / 1e6) + 'M') : f(n / 1e9, 'B'); };
export const fmtBytes = (b) => { b = Number(b) || 0; return b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB'; };
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
export function ago(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' days ago'; return fmtDate(d);
}
export const daysLeft = (d) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null);
export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
let memoryDeviceId = null;
export const deviceId = () => { const make = () => { if (crypto.randomUUID) return crypto.randomUUID(); const a = new Uint8Array(16); crypto.getRandomValues(a); a[6] = (a[6] & 15) | 64; a[8] = (a[8] & 63) | 128; const h = [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20); }; try { let d = localStorage.getItem('diviro.device'); if (!/^[0-9a-f-]{36}$/i.test(d || '')) { d = make(); localStorage.setItem('diviro.device', d); } memoryDeviceId = d; return d; } catch (_) { if (!memoryDeviceId) memoryDeviceId = make(); return memoryDeviceId; } };
export const lsGet = (k, d = null) => { try { const v = localStorage.getItem('diviro.' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } };
export const lsSet = (k, v) => { try { localStorage.setItem('diviro.' + k, JSON.stringify(v)); } catch (_) { /* ignore */ } };

const P = {
  'chevron-right': 'M9 6l6 6-6 6', 'arrow-right': 'M5 12h14M13 6l6 6-6 6', 'arrow-left': 'M19 12H5M11 6l-6 6 6 6', 'book-open': 'M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3zM21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z', sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13', lib: 'M4 4h4v16H4zM10 4h4v16h-4zM16 6l4-1 3 14-4 1z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', 'map-pin': 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0zM12 10a2.5 2.5 0 100-5 2.5 2.5 0 000 5z', phone: 'M5 3h4l2 5-3 2a14 14 0 006 6l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 2-2z', quote: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z', school: 'M3 10l9-7 9 7M5 9v11h14V9M9 20v-6h6v6M2 21h20', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0', up: 'M12 16V4M7 9l5-5 5 5M4 20h16', down: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  check: 'M5 13l4 4L19 7', x: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', bell: 'M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 004 0', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2', shield: 'M12 3l8 3v6c0 5-3 8-8 9-5-1-8-4-8-9V6z', cash: 'M3 7h18v10H3zM12 14a2 2 0 100-4 2 2 0 000 4z', users: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M17 11a3 3 0 100-6M21 20a6 6 0 00-4-5.6',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', heart: 'M12 20s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 9c0 6-8 11-8 11z', flag: 'M5 21V4M5 4h11l-2 4 2 4H5', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5', print: 'M7 9V3h10v6M6 17H4v-6h16v6h-2M7 14h10v7H7z', logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', wifi: 'M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01',
  tr: 'M4 5h8M8 3v2M5 5c1 4 3 6 6 7M11 5c-1 4-3 6-6 7M13 20l4-9 4 9M14.5 17h5', spk: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11', qz: 'M12 17h.01M9.5 9a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 4M12 22a10 10 0 100-20 10 10 0 000 20z',
  'message-circle': 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z', share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', bookmark: 'M6 3h12v18l-6-4-6 4z', arrow: 'M9 6l6 6-6 6', calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01', notebook: 'M6 4h12v16H6zM6 8H4M6 12H4M6 16H4M10 14l5-5 2 2-5 5-3 1z',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5', menu: 'M4 7h16M4 12h16M4 17h16', cam: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z', alert: 'M12 3l10 18H2zM12 10v5M12 18h.01', clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
};
export const ic = (n, s = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.file}"/></svg>`;
export const badgeHue = (name) => { let h = 0; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const vbadge = () => `<span class="vbadge" title="Verified by DIVIRO"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1F9D3A"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</span>`;
export const logoMark = (s = 34) => `<img class="mark" src="/icons/icon-192.png" width="${s}" height="${s}" alt="DIVIRO" style="width:${s}px;height:${s}px;border-radius:${Math.round(s * .24)}px;background:none;box-shadow:none">`;

export function toast(msg, kind = '') {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
  const n = document.createElement('div'); n.className = 'tmsg ' + kind; n.textContent = msg; t.appendChild(n);
  setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 300); }, kind === 'err' ? 5000 : 2800);
}
export function sheet(html, { onClose } = {}) {
  closeSheet();
  const o = document.createElement('div'); o.className = 'ov'; o.id = 'sheet';
  o.innerHTML = `<div class="sh" role="dialog" aria-modal="true"><button class="x" data-act="closeSheet" aria-label="Close">${ic('x', 18)}</button>${html}</div>`;
  o.addEventListener('click', (e) => { if (e.target === o) closeSheet(); });
  o._onClose = onClose; document.body.appendChild(o); document.body.classList.add('noscroll');
  return o;
}
export function closeSheet() { const o = $('#sheet'); if (o) { o.remove(); if (o._onClose) o._onClose(); } document.body.classList.remove('noscroll'); }
export function confirmBox({ title, msg, ok = 'Confirm', danger = false, typeWord = '' }) {
  return new Promise((resolve) => {
    const o = sheet(`<h3>${esc(title)}</h3><p class="muted">${esc(msg)}</p>${typeWord ? `<label class="fld">Type <b>${esc(typeWord)}</b> to confirm<input class="in" id="cfw" autocomplete="off" autocapitalize="characters"></label>` : ''}<div class="row2"><button class="btn ghost" data-cf="0">Cancel</button><button class="btn ${danger ? 'danger' : ''}" data-cf="1" ${typeWord ? 'disabled' : ''}>${esc(ok)}</button></div>`, { onClose: () => resolve(false) });
    const okb = $('[data-cf="1"]', o);
    const w = $('#cfw', o); if (w) w.addEventListener('input', () => { okb.disabled = w.value.trim().toUpperCase() !== typeWord.toUpperCase(); });
    o.addEventListener('click', (e) => { const b = e.target.closest('[data-cf]'); if (!b) return; o._onClose = null; closeSheet(); resolve(b.dataset.cf === '1'); });
  });
}

// click and form handling: screens register handlers here
export const acts = {}; export const forms = {};
const inflight = new Set();
export async function guard(fn, btn, key) {
  // The same action cannot start twice while it is still running (double tap, Enter pressed twice, slow network).
  if (key) { if (inflight.has(key)) return undefined; inflight.add(key); }
  const old = btn && btn.innerHTML;
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try { return await fn(); } catch (e) { toast(e.message || 'Something went wrong', 'err'); return undefined; }
  finally { if (key) inflight.delete(key); if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); if (old !== undefined && !btn.dataset.keep) btn.innerHTML = old; } }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const h = acts[el.dataset.act]; if (!h) return;
  if (el.tagName === 'A') e.preventDefault();
  guard(() => h(el, e), el.tagName === 'BUTTON' && !el.dataset.free ? el : null, el.dataset.free ? null : 'a:' + el.dataset.act + ':' + (el.dataset.id || el.dataset.path || el.dataset.k || ''));
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  const h = forms[f.dataset.form]; if (!h) return;
  const b = f.querySelector('button[type=submit]');
  guard(() => h(f, Object.fromEntries(new FormData(f))), b, 'f:' + f.dataset.form);
});
export const debounce = (f, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
export const copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch (_) { const i = document.createElement('input'); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); toast('Copied'); } catch (__) { toast('Press and hold to copy: ' + t); } i.remove(); } };

export const shortName = (n) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? (w.length > 1 ? w[0] + ' ' + w[w.length - 1][0].toUpperCase() + '.' : w[0]) : 'Student'; };

// ----- profile picture: remote URL is cached for the current app session -----
const avatarUrls = new Map();
export const cacheAvatarUrl = (userId, url) => { if (userId) { if (url) avatarUrls.set(String(userId), url); else avatarUrls.delete(String(userId)); } };
export const myAvatar = (name, size = 40, userId = null) => {
  const url = userId ? avatarUrls.get(String(userId)) : null;
  const base = 'width:' + size + 'px;height:' + size + 'px;border-radius:50%;flex:none;';
  const cleanName = String(name || '').trim();
  const label = cleanName && cleanName !== '?' ? initials(cleanName) : 'U';
  if (url) return '<img class="ava" src="' + esc(url) + '" alt="' + esc(label) + '" style="' + base + 'object-fit:cover" referrerpolicy="no-referrer">';
  return '<span class="ava" aria-label="' + esc(label) + '" style="' + base + 'font-size:' + Math.round(size * 0.38) + 'px">' + esc(label) + '</span>';
};
export function setAvatarFile(file, userId) {
  if (!userId) return Promise.reject(new Error('Sign in before adding a profile picture.'));
  if (!file || !String(file.type || '').startsWith('image/')) return Promise.reject(new Error('Choose an image file.'));
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const S = 256; const c = document.createElement('canvas'); c.width = S; c.height = S; const k = Math.max(S / im.width, S / im.height); const w = im.width * k, h = im.height * k;
      c.getContext('2d').drawImage(im, (S - w) / 2, (S - h) / 2, w, h); URL.revokeObjectURL(url);
      c.toBlob((blob) => blob ? res(new File([blob], 'avatar.jpg', {type:'image/jpeg'})) : rej(new Error('Could not prepare that picture.')), 'image/jpeg', 0.82);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture could not be opened.')); };
    im.src = url;
  });
}
