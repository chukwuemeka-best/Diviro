// Comfort settings that change the whole app: font style, colour theme, text size, data saver, eye comfort,
// screen break reminder and a private background picture. Everything is saved on this device only.
import { acts, lsGet, lsSet, esc, ic, toast, $, $$ } from './ui.js';

export const FONTS = [
  ['default', 'Default'], ['clean', 'Clean'], ['classic', 'Classic'], ['friendly', 'Friendly'],
  ['hand', 'Handwriting'], ['script', 'Script'], ['dyslexia', 'Dyslexia-friendly'],
];
const WEB_FONTS = ['friendly', 'hand', 'script', 'dyslexia'];
export const THEMES = [
  ['recommended', 'Recommended', '#1747E8', '#2F6BFF', '#0F2A8F', '#0B1437'],
  ['green', 'Green and gold', '#166534', '#15803D', '#0B3D24', '#0B3D24'],
  ['royal', 'Royal blue', '#2B3FC9', '#4A5CE0', '#14206B', '#14206B'],
  ['sunset', 'Sunset', '#C2410C', '#DB2777', '#9A3412', '#7C2D12'],
  ['graphite', 'Graphite', '#334155', '#475569', '#0F172A', '#0F172A'],
  ['ocean', 'Ocean', '#0369A1', '#0284C7', '#082F49', '#082F49'],
  ['teal', 'Teal', '#0F766E', '#0D9488', '#134E4A', '#134E4A'],
  ['mint', 'Mint', '#047857', '#10B981', '#064E3B', '#064E3B'],
  ['lavender', 'Lavender', '#6D28D9', '#8B5CF6', '#3B0764', '#3B0764'],
  ['rose', 'Rose', '#BE185D', '#EC4899', '#831843', '#831843'],
  ['coral', 'Coral', '#C2410C', '#F97316', '#7C2D12', '#7C2D12'],
  ['amber', 'Amber', '#A16207', '#D97706', '#713F12', '#713F12'],
  ['sky', 'Sky', '#0369A1', '#38BDF8', '#0C4A6E', '#0C4A6E'],
  ['berry', 'Berry', '#9D174D', '#DB2777', '#500724', '#500724'],
  ['plum', 'Plum', '#7E22CE', '#A855F7', '#581C87', '#581C87'],
  ['custom', 'My colour', '#2563EB', '#3B82F6', '#1E3A8A', '#1E3A8A'],
];
const TS = [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']];
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Caveat:wght@400;700&family=Kalam:wght@400;700&family=Nunito:wght@400;700&display=swap';
const DOC = document.documentElement;
const has = (list, k) => list.some((x) => x[0] === k);

export const dataSaver = () => !!lsGet('datasaver', false);

function loadWebFonts() {
  if (dataSaver() || document.getElementById('webfonts')) return;
  const l = document.createElement('link'); l.id = 'webfonts'; l.rel = 'stylesheet'; l.href = FONT_URL; document.head.appendChild(l);
}

export function applyPrefs() {
  let font = lsGet('font', 'default'); if (!has(FONTS, font)) font = 'default';
  let theme = lsGet('theme', 'recommended'); if (!has(THEMES, theme)) theme = 'recommended';
  DOC.dataset.font = font; DOC.dataset.theme = theme; DOC.dataset.ts = lsGet('ts', 'm');
  const custom = theme === 'custom' ? String(lsGet('customColor', '#2563EB')) : '';
  for (const v of ['--blue','--blue2','--violet','--cyan','--brand-a','--bg','--ink','--muted','--line','--soft','--soft2','--glow','--side1','--side2']) DOC.style.removeProperty(v);
  if (theme === 'custom' && /^#[0-9a-f]{6}$/i.test(custom)) {
    const n = parseInt(custom.slice(1), 16), rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const dark = rgb.map((x) => Math.round(x * .48));
    DOC.style.setProperty('--blue', custom); DOC.style.setProperty('--blue2', custom);
    DOC.style.setProperty('--violet', custom); DOC.style.setProperty('--cyan', custom);
    DOC.style.setProperty('--brand-a', '#' + dark.map((x) => x.toString(16).padStart(2,'0')).join(''));
    DOC.style.setProperty('--bg', '#F7F9FE'); DOC.style.setProperty('--ink', '#172033');
    DOC.style.setProperty('--muted', '#64748B'); DOC.style.setProperty('--line', '#E2E8F0');
    DOC.style.setProperty('--soft', '#EAF0FF'); DOC.style.setProperty('--soft2', '#F1F5FF');
    DOC.style.setProperty('--glow', rgb.join(',')); DOC.style.setProperty('--side1', '#101B3D'); DOC.style.setProperty('--side2', '#1E3268');
  }
  const ds = dataSaver(); DOC.classList.toggle('datasaver', ds); window.__datasaver = ds;
  if (WEB_FONTS.includes(font)) loadWebFonts();
  const t = THEMES.find((x) => x[0] === theme); const m = document.querySelector('meta[name="theme-color"]'); if (m && t) m.setAttribute('content', theme === 'custom' ? custom : t[5]);
  if (document.body) document.body.classList.toggle('eye', !!lsGet('eye', false));
  const bg = lsGet('bgimg', null);
  if (typeof bg === 'string' && bg.startsWith('data:image/')) { DOC.style.setProperty('--bgimg', 'url("' + bg + '")'); DOC.classList.add('hasbg'); } else { DOC.style.removeProperty('--bgimg'); DOC.classList.remove('hasbg'); }
  startBreak();
}

// ----- screen break reminder -----
let brk = null, lastAct = Date.now(), since = Date.now(), listening = false;
const ACTIVE_GAP = 5 * 60000, WORK = 30 * 60000, HOUR = 3600000;
export function breakTick(now = Date.now()) {
  if (!lsGet('breaknudge', false)) return false;
  if (document.hidden || now - lastAct > ACTIVE_GAP) { since = now; return false; }
  if (now - since < WORK) return false;
  since = now;
  if (now - (lsGet('breakAt', 0) || 0) < HOUR) return false;
  lsSet('breakAt', now); calmToast('Time for a short rest'); return true;
}
function calmToast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  const n = document.createElement('div'); n.className = 'tmsg calm'; n.textContent = msg; t.appendChild(n);
  setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 300); }, 7000);
}
function startBreak() {
  if (!lsGet('breaknudge', false)) { if (brk) { clearInterval(brk); brk = null; } return; }
  if (!listening) { listening = true; for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) window.addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true, capture: true }); }
  if (!brk) { since = lastAct = Date.now(); brk = setInterval(() => breakTick(), 30000); }
}
window.__diviroPrefs = { breakTick, rewind: (ms) => { since -= ms; lastAct = Date.now(); } };
applyPrefs(); // at load, before the first render, so there is no flash

// ----- background picture (kept on this device only) -----
function pickBg(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let q = 0.7, d = c.toDataURL('image/jpeg', q); while (d.length > 900000 && q > 0.3) { q -= 0.15; d = c.toDataURL('image/jpeg', q); }
      res(d);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture could not be opened.')); };
    im.src = url;
  });
}

// ----- markup -----
const fontBtn = (k, l, cur) => `<button type="button" class="fopt${cur === k ? ' on' : ''}" data-act="font" data-v="${k}" data-f="${k}" data-free="1" aria-pressed="${cur === k}"><span>${esc(l)}</span><small>The quick brown fox jumps over the lazy dog</small></button>`;
const themeBtn = (t, cur) => `<button type="button" class="topt${cur === t[0] ? ' on' : ''}" data-act="theme" data-v="${t[0]}" data-free="1" aria-pressed="${cur === t[0]}"><i style="background:linear-gradient(135deg,${t[2]},${t[3]})"></i><span>${esc(t[1])}</span></button>`;
const sw = (id, title, sub, on) => `<label class="sw"><span><b>${title}</b><br><small class="muted">${sub}</small></span><input type="checkbox" id="${id}" data-pref="${id}" ${on ? 'checked' : ''}></label>`;
export function comfortHtml() {
  const ts = lsGet('ts', 'm'), font = DOC.dataset.font || 'default', theme = DOC.dataset.theme || 'recommended';
  const fname = (FONTS.find((f) => f[0] === font) || FONTS[0])[1], tname = (THEMES.find((t) => t[0] === theme) || THEMES[0])[1];
  const hasbg = DOC.classList.contains('hasbg');
  return `<div class="sec">Comfort</div><div class="card"><b>Text size</b><div class="chips" id="tschips" style="margin-top:8px">${TS.map(([k, l]) => `<button class="chip${ts === k ? ' on' : ''}" data-act="ts" data-v="${k}" data-free="1">${l}</button>`).join('')}</div>
    ${sw('datasaver', 'Data saver', 'Pictures wait until you tap them. No animations.', dataSaver())}
    ${sw('eye', 'Eye comfort', 'A warm tint that is gentler on the eyes.', !!lsGet('eye', false))}
    ${sw('breaknudge', 'Screen break reminder', 'A calm reminder to rest after 30 minutes of use.', !!lsGet('breaknudge', false))}</div>
    <details class="card fold" id="fontcard"><summary><span><b>Font style</b><br><small class="muted" id="fontnow">${esc(fname)}</small></span></summary><div class="opts" id="fontopts">${FONTS.map(([k, l]) => fontBtn(k, l, font)).join('')}</div></details>
    <details class="card fold" id="themecard"><summary><span><b>Colour theme</b><br><small class="muted" id="themenow">${esc(tname)}</small></span></summary>
      <div class="opts themes">${THEMES.map((t) => themeBtn(t, theme)).join('')}
        <button type="button" class="topt bgadd" data-act="bgpick" data-free="1" aria-label="Add a background picture"><i>+</i><span>${hasbg ? 'Change background' : 'Add background picture'}</span></button>
      </div>
      <div class="pref-custom"><label for="customcolour"><b>Choose your own colour</b><br><small class="muted">Pick any colour for your theme.</small></label><input type="color" id="customcolour" value="${/^#[0-9a-f]{6}$/i.test(lsGet('customColor','#2563EB')) ? lsGet('customColor','#2563EB') : '#2563EB'}" aria-label="Choose a custom theme colour"></div>
      <input type="file" id="bgfile" accept="image/*" hidden>
      <div class="pref-bgrow"><span class="muted small">${hasbg ? 'Your background picture is active.' : 'Background picture is optional and stays on this device.'}</span><button type="button" class="btn s ghost" id="bgrm" data-act="bgremove" data-free="1" ${hasbg ? '' : 'hidden'}>Remove picture</button></div>
      <div class="pref-reset"><button type="button" class="btn ghost s" data-act="prefreset" data-free="1">Restore default appearance</button></div>
    </details>`;
}
export const dsToggleHtml = () => `<label class="dsmini"><input type="checkbox" data-pref="datasaver" aria-label="Data saver" ${dataSaver() ? 'checked' : ''}><span>Data saver</span></label>`;

function mark(sel, attr, v) { $$(sel).forEach((b) => { const on = b.dataset[attr] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }
const SETTERS = {
  datasaver: (v) => { lsSet('datasaver', v); applyPrefs(); $$('input[data-pref=datasaver]').forEach((i) => { i.checked = v; }); if (!/#\/account/.test(location.hash)) import('./core.js').then((c) => c.rerender()); },
  eye: (v) => { lsSet('eye', v); applyPrefs(); },
  breaknudge: (v) => { lsSet('breaknudge', v); if (v) toast('Reminder is on. You will get a calm nudge after 30 minutes.'); applyPrefs(); },
};
document.addEventListener('change', async (e) => {
  const i = e.target; if (!i || !i.dataset) return;
  if (i.dataset.pref && SETTERS[i.dataset.pref]) { SETTERS[i.dataset.pref](i.checked); return; }
  if (i.id === 'customcolour') {
    lsSet('customColor', i.value); lsSet('theme', 'custom'); applyPrefs();
    mark('.topt', 'v', 'custom'); const n = $('#themenow'); if (n) n.textContent = 'My colour';
    return;
  }
  if (i.id === 'bgfile' && i.files && i.files[0]) {
    try { const d = await pickBg(i.files[0]); lsSet('bgimg', d); if (lsGet('bgimg', null) !== d) throw new Error('This device has no room to keep that picture. Try a smaller one.'); applyPrefs(); const r = $('#bgrm'); if (r) r.hidden = false; const add = $('.bgadd span'); if (add) add.textContent = 'Change background'; toast('Background set'); }
    catch (err) { toast(err.message || 'Could not use that picture', 'err'); }
    i.value = '';
  }
});
document.addEventListener('toggle', (e) => { if (e.target && e.target.id === 'fontcard' && e.target.open) loadWebFonts(); }, true);
acts.font = (el) => { lsSet('font', el.dataset.v); applyPrefs(); mark('.fopt', 'v', el.dataset.v); const n = $('#fontnow'); if (n) n.textContent = $('span', el).textContent; };
acts.theme = (el) => { lsSet('theme', el.dataset.v); applyPrefs(); mark('.topt', 'v', el.dataset.v); const n = $('#themenow'); if (n) n.textContent = $('span', el).textContent; };
acts.ts = (el) => { lsSet('ts', el.dataset.v); applyPrefs(); mark('#tschips .chip', 'v', el.dataset.v); };
acts.bgpick = () => { const i = $('#bgfile'); if (i) i.click(); };
acts.bgremove = () => { lsSet('bgimg', null); applyPrefs(); const r = $('#bgrm'); if (r) r.hidden = true; const add = $('.bgadd span'); if (add) add.textContent = 'Add background picture'; toast('Background removed'); };
acts.prefreset = () => {
  lsSet('font', 'default'); lsSet('theme', 'recommended');
  lsSet('customColor', '#2563EB'); lsSet('ts', 'm');
  lsSet('bgimg', null); lsSet('eye', false);
  applyPrefs(); import('./core.js').then((c) => c.rerender()); toast('Default appearance restored');
};
