// School-side store, picture gallery (and its slideshow) and the "next year" plan card.
import * as api from './api.js';
import { addRoute, me, sel, rerender } from './core.js';
import { esc, ic, acts, toast, confirmBox, fmtDate, naira, daysLeft, $, $$ } from './ui.js';
import { planBanner } from './school.js';

const PRICE_YEAR = { primary: 75000, secondary: 105000 };
const STORAGE_GB_YEAR = 6000;
const GALLERY_MAX = 3;
const kobo = (k) => Number(k || 0) / 100;

// ---------- styles (kept here so nothing else changes) ----------
(function addStyle() {
  if (document.getElementById('store-css')) return;
  const s = document.createElement('style'); s.id = 'store-css';
  s.textContent = `
.gal{position:relative;width:calc(100% - 24px);max-width:640px;margin:12px auto 16px;aspect-ratio:16/7.5;border-radius:20px;overflow:hidden;background:#E3E9F4}
.gal .gs{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity 4s ease-in-out}
.gal .gs.on{opacity:1}
.gal .gd{position:absolute;left:0;right:0;bottom:6px;display:flex;justify-content:center;gap:2px}
.gal .gd button{width:24px;height:24px;border:0;background:none;padding:0;cursor:pointer;display:grid;place-items:center}
.gal .gd button::before{content:"";width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.6);box-shadow:0 0 0 1px rgba(0,0,0,.18)}
.gal .gd button.on::before{background:#fff;width:10px;height:10px}
.gal .gl{position:absolute;inset:0;display:grid;place-items:center;border:0;background:none;color:#4B5B82;font:inherit;font-weight:700;cursor:pointer}
@media(prefers-reduced-motion:reduce){.gal .gs{transition:none}}
.gadm{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));margin-bottom:12px}
.gadm .gi{position:relative;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:#E3E9F4}.gadm .gi img{width:100%;height:100%;object-fit:cover;display:block}
.gadm .gi button{position:absolute;right:8px;top:8px}
.prod{display:flex;flex-direction:column;gap:8px}.prod .pr{font-size:1.15rem;font-weight:800}
.ny table{width:100%;border-collapse:collapse}.ny td{padding:8px 0;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}.ny td:last-child{text-align:right;white-space:nowrap;padding-left:12px;font-weight:700}.ny tr.tot td{border:0;font-size:1.1rem;font-weight:800}
`;
  document.head.appendChild(s);
})();

// ---------- gallery slideshow (school home page) ----------
export async function gallerySlideshow(schoolId) {
  let rows = [];
  try { rows = await api.from('school_gallery').select('*').eq('school_id', schoolId).order('sort').limit(GALLERY_MAX); rows = (rows || []).filter((r) => r && r.image_path).slice(0, GALLERY_MAX); try { localStorage.setItem('diviro-gallery-rows:' + schoolId, JSON.stringify(rows)); } catch (_) {} } catch (_) { try { rows = JSON.parse(localStorage.getItem('diviro-gallery-rows:' + schoolId) || '[]'); } catch (_) { rows = []; } }
  if (!rows.length) return { html: '', after() {} };
  const html = `<div class="gal" id="gal" role="region" aria-roledescription="carousel" aria-label="School pictures">${rows.map((r, i) => `<img class="gs${i === 0 ? ' on' : ''}" data-path="${esc(r.image_path)}" alt="School picture ${i + 1}" ${i ? 'aria-hidden="true"' : ''}>`).join('')}${rows.length > 1 ? `<div class="gd">${rows.map((_, i) => `<button type="button" data-gal-dot="${i}" class="${i === 0 ? 'on' : ''}" aria-label="Picture ${i + 1}"></button>`).join('')}</div>` : ''}</div>`;
  const after = () => {
    const box = document.getElementById('gal');
    if (!box) return;
    const allImgs = $$('.gs', box), dots = $$('[data-gal-dot]', box);
    let activeImgs = [], cur = 0, timer = null, destroyed = false;
    const show = (n) => {
      if (!activeImgs.length) return;
      cur = ((n % activeImgs.length) + activeImgs.length) % activeImgs.length;
      activeImgs.forEach((im, i) => {
        im.classList.toggle('on', i === cur);
        im.setAttribute('aria-hidden', i === cur ? 'false' : 'true');
      });
      dots.forEach((d, i) => d.classList.toggle('on', Number(d.dataset.galDot) === Number(activeImgs[cur]?.dataset.index)));
    };
    const stop = () => {
      if (timer) { clearInterval(timer); timer = null; }
    };
    const start = () => {
      if (destroyed || timer || document.hidden || activeImgs.length < 2) return;
      timer = setInterval(() => {
        if (!box.isConnected) {
          destroyed = true; stop(); document.removeEventListener('visibilitychange', vis); return;
        }
        if (!document.hidden) show(cur + 1);
      }, 5000);
    };
    const vis = () => {
      if (!box.isConnected) {
        destroyed = true; stop(); document.removeEventListener('visibilitychange', vis); return;
      }
      document.hidden ? stop() : start();
    };
    const load = async () => {
      const cache = ('caches' in window) ? await caches.open('diviro-school-gallery-v1').catch(() => null) : null;
      await Promise.all(allImgs.map(async (im, index) => {
        const key = new Request(new URL('/__diviro-school-gallery__/' + encodeURIComponent(im.dataset.path), location.origin).href);
        try {
          if (navigator.onLine) {
            const url = await api.fileUrl(im.dataset.path);
            const response = await fetch(url);
            if (!response.ok) throw new Error('Picture download failed');
            if (cache) await cache.put(key, response.clone()).catch(() => {});
            im.src = URL.createObjectURL(await response.blob());
          } else {
            const cached = cache && await cache.match(key);
            if (!cached) throw new Error('Picture is not saved offline yet');
            im.src = URL.createObjectURL(await cached.blob());
          }
          await new Promise((resolve, reject) => {
            if (im.complete && im.naturalWidth > 0) return resolve();
            im.addEventListener('load', resolve, { once: true });
            im.addEventListener('error', reject, { once: true });
          });
          im.dataset.index = String(index);
          activeImgs.push(im);
        } catch (_) {
          const cached = cache && await cache.match(key).catch(() => null);
          if (cached) {
            try {
              im.src = URL.createObjectURL(await cached.blob());
              await new Promise((resolve, reject) => {
                if (im.complete && im.naturalWidth > 0) return resolve();
                im.addEventListener('load', resolve, { once: true });
                im.addEventListener('error', reject, { once: true });
              });
              im.dataset.index = String(index);
              activeImgs.push(im);
              return;
            } catch (_) {}
          }
          im.remove();
        }
      }));
      activeImgs.sort((a, b) => Number(a.dataset.index) - Number(b.dataset.index));
      if (!activeImgs.length) { box.remove(); return; }
      if (activeImgs.length < 2) box.querySelector('.gd')?.remove();
      show(0);
      start();
    };
    box.addEventListener('click', (e) => {
      const d = e.target.closest('[data-gal-dot]');
      if (!d) return;
      const target = activeImgs.findIndex((im) => Number(im.dataset.index) === Number(d.dataset.galDot));
      if (target >= 0) show(target);
    });
    document.addEventListener('visibilitychange', vis);
    load();
  };
  return { html, after };
}

// ---------- /admin/gallery ----------
addRoute('/admin/gallery', async () => {
  const rows = await api.from('school_gallery').select('*').eq('school_id', sel.id).order('sort').limit(GALLERY_MAX);
  const full = rows.length >= GALLERY_MAX;
  return {
    title: 'Pictures', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>School home page</small><h2>School pictures</h2><p>Up to ${GALLERY_MAX} pictures play as a calm slideshow at the top of your school's home page.</p></div>
    <div class="card">${rows.length ? `<div class="gadm">${rows.map((r) => `<div class="gi"><img class="pimg" data-path="${esc(r.image_path)}" alt=""><button class="btn s ghost" data-act="galdel" data-id="${esc(r.id)}" aria-label="Remove picture">${ic('trash', 16)}</button></div>`).join('')}</div>` : `<p class="muted">No pictures yet.</p>`}
    <label class="fld">${full ? `You have ${GALLERY_MAX} pictures. Remove one to add another.` : `Add a picture (${rows.length} of ${GALLERY_MAX})`}<input class="in" id="galfile" type="file" accept="image/*" ${full ? 'disabled' : ''}></label>
    <div class="bar" id="galbar" hidden><i></i></div><p class="muted small">Wide pictures (landscape) look best. They are made smaller on your phone before upload and count in your school storage.</p></div>`,
    after() { $$('img.pimg').forEach((im) => { api.fileUrl(im.dataset.path).then((u) => { im.src = u; }).catch(() => { im.remove(); }); }); const f = $('#galfile'); if (f) f.addEventListener('change', onPick); },
  };
}, { need: 'admin' });
async function onPick(e) {
  const inp = e.target; let file = inp.files[0]; if (!file) return;
  inp.disabled = true;
  try {
    if (!/^image\//.test(file.type)) throw new Error('Please choose a picture.');
    if (file.size > 15 * api.MB) throw new Error('This picture is over 15 MB. Please choose a smaller one.');
    file = await api.compressImage(file, 1280, 0.8);
    const bar = $('#galbar'); if (bar) bar.hidden = false;
    const up = await api.uploadFile(file, { school_id: sel.id, kind: 'gallery', onProgress: (p) => { const i = bar && bar.firstElementChild; if (i) i.style.width = Math.round(p * 100) + '%'; } });
    const have = await api.from('school_gallery').select('id').eq('school_id', sel.id).count().catch(() => 0);
    await api.from('school_gallery').insert({ school_id: sel.id, image_path: up.path, image_bytes: up.bytes, sort: have });
    toast('Picture added'); rerender();
  } catch (err) { toast(err.message || 'Could not add the picture', 'err'); inp.disabled = false; inp.value = ''; const bar = $('#galbar'); if (bar) bar.hidden = true; }
}
acts.galdel = async (el) => {
  if (!(await confirmBox({ title: 'Remove this picture?', msg: 'It will no longer show on your home page.', ok: 'Remove', danger: true }))) return;
  await api.from('school_gallery').del().eq('id', el.dataset.id); toast('Removed'); rerender();
};

// ---------- /admin/store ----------
addRoute('/admin/store', async () => {
  const [prods, mine, group] = await Promise.all([
    api.from('products').select('*').eq('active', 'true').order('sort').limit(100),
    api.from('school_products').select('*').eq('school_id', sel.id).limit(200).catch(() => []),
    sel.group_id ? api.from('school_groups').select('*').eq('id', sel.group_id).first().catch(() => null) : null,
  ]);
  const held = Object.fromEntries((mine || []).filter((m) => m.status === 'active').map((m) => [m.product_id, m]));
  const pct = group ? Math.min(100, Math.max(0, Math.floor(Number(group.discount_pct) || 0))) : 0;
  const freePlan = sel.plan === 'free';
  const active = sel.status === 'active' && !freePlan;
  const KIND = { badge: 'Badge', storage: 'Storage', service: 'Service', other: 'Other' };
  const card = (p) => {
    const h = held[p.id]; const yearly = p.billing === 'yearly';
    const owned = h ? `<span class="pill ok">${ic('check', 14)} You have this${h.expires_at ? ' · until ' + esc(fmtDate(h.expires_at)) : ''}</span>` : '';
    const btn = h && !yearly ? '' : `<button class="btn s ${h ? 'ghost' : ''}" data-act="buyprod" data-id="${esc(p.id)}" ${active ? '' : 'disabled'}>${h ? 'Renew' : 'Buy'} · ${naira(kobo(p.price_kobo))}</button>`;
    return `<div class="card prod"><div class="row" style="justify-content:space-between"><span class="pill">${esc(KIND[p.kind] || 'Other')}</span>${owned}</div><h4 style="margin:0">${esc(p.name)}</h4>${p.description ? `<p class="muted small" style="margin:0">${esc(p.description)}</p>` : ''}<div class="pr">${naira(kobo(p.price_kobo))} <small class="muted" style="font-weight:600">${yearly ? 'per year' : 'one time'}${p.kind === 'storage' && p.storage_mb ? ' · +' + esc(p.storage_mb >= 1024 ? (p.storage_mb / 1024) + ' GB' : p.storage_mb + ' MB') : ''}</small></div><div class="row" style="margin-top:auto">${btn}</div></div>`;
  };
  return {
    title: 'Store', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>DIVIRO store</small><h2>Extras for your school</h2><p>Pay online and it is added to your school right after the payment is confirmed.</p></div>
    ${pct > 0 ? `<div class="banner info">${ic('cash')}<div>Your group${group.name ? ' (<b>' + esc(group.name) + '</b>)' : ''} gets <b>${pct}% off</b> yearly and termly plans. This is applied on the Plan page. Store items are sold at the prices shown here.</div></div>` : ''}
    ${active ? '' : freePlan ? `<div class="banner info">${ic('lock')}<div>The store is part of the Pro plan. <a href="#/admin/plan">Upgrade to Pro</a> to buy extras.</div></div>` : `<div class="banner warn">${ic('lock')}<div>Activate your school plan first, then you can buy from the store. <a href="#/admin/plan">Open the Plan page</a></div></div>`}
    ${prods.length ? `<div class="grid">${prods.map(card).join('')}</div>` : `<div class="empty">${ic('grid', 34)}<h3>Nothing in the store yet</h3><p class="muted">New items will appear here.</p></div>`}
    <p class="muted small" style="margin-top:14px"><a href="#/admin/gallery">School pictures</a> · <a href="#/admin/plan">Plan and storage</a></p>`,
  };
}, { need: 'admin' });
acts.buyprod = async (el) => {
  const r = await api.fn('paystack-init', { school_id: sel.id, purpose: 'product', product_id: el.dataset.id });
  if (!r || !r.url) throw new Error('Could not start the payment. Please try again.');
  el.dataset.keep = '1'; location.href = r.url;
};

// ---------- "Your plan next year" card (mounted on /admin/plan) ----------
export async function nextYearCard(school, usage) {
  try {
    const [sp, prods] = await Promise.all([
      api.from('school_products').select('*').eq('school_id', school.id).limit(200).catch(() => []),
      api.from('products').select('*').limit(200).catch(() => []),
    ]);
    const byId = Object.fromEntries((prods || []).map((p) => [p.id, p]));
    const today = new Date().toISOString().slice(0, 10);
    const yearly = (sp || []).filter((m) => m.status === 'active' && (!m.expires_at || m.expires_at >= today)).map((m) => ({ m, p: byId[m.product_id] })).filter((x) => x.p && x.p.billing === 'yearly');
    const base = PRICE_YEAR[school.type] || PRICE_YEAR.secondary;
    const lines = [[`${school.type === 'primary' ? 'Primary' : 'Secondary'} school plan, one year`, base]];
    yearly.forEach((x) => lines.push([x.p.name, kobo(x.p.price_kobo)]));
    const inProducts = yearly.filter((x) => x.p.kind === 'storage').reduce((a, x) => a + (Number(x.p.storage_mb) || 0), 0);
    const extraMb = Math.max(0, (Number(school.extra_storage_mb) || 0) - inProducts);
    const gb = Math.ceil(extraMb / 1024);
    if (gb > 0) lines.push([`Extra storage, ${gb} GB`, gb * STORAGE_GB_YEAR]);
    const total = lines.reduce((a, l) => a + l[1], 0);
    const end = usage && usage.plan_end ? usage.plan_end : school.plan_end; const d = daysLeft(end);
    return `<div class="card ny"><h4>Your plan next year</h4><p class="muted small" style="margin-top:0">What renewing for another year would cost, based on what your school has today.</p>
    <table>${lines.map((l) => `<tr><td>${esc(l[0])}</td><td>${naira(l[1])}</td></tr>`).join('')}<tr class="tot"><td>Total for one year</td><td>${naira(total)}</td></tr></table>
    <p class="small" style="margin:12px 0 4px">${end ? `Your plan ends on <b>${esc(fmtDate(end))}</b>${d >= 0 ? ` (<b>${d} day${d === 1 ? '' : 's'}</b> left)` : ' (it has ended)'}.` : 'Your plan has no end date yet.'}</p>
    <p class="muted small" style="margin:0">After the end date you have 14 days of grace to renew. After that your school is read-only for 90 days: everything can be read, but nothing new can be added. Your data is yours at any time: use <b>Download all data</b> further down this page. Group discounts, if any, are applied when you pay.</p></div>`;
  } catch (_) { return ''; }
}

// School logos: show a locally cached image immediately, then refresh old cache entries quietly.
export function hydrateLogos(root = document) {
  root.querySelectorAll('[data-logo]').forEach((el) => {
    const path = el.dataset.logo;
    if (!path || el.dataset.logoDone === path || el.dataset.logoLoading === path) return;
    el.dataset.logoLoading = path;
    const put = (url) => {
      if (!el.isConnected || el.dataset.logo !== path) return;
      let img = el.querySelector('img');
      if (!img) {
        img = document.createElement('img');
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;object-fit:contain;border-radius:0';
        el.replaceChildren(img);
      }
      img.src = url;
    };
    api.schoolLogoUrl(path, (fresh) => put(fresh)).then((url) => {
      put(url);
      el.dataset.logoDone = path;
      if (el.dataset.logoLoading === path) delete el.dataset.logoLoading;
    }).catch(() => {
      // Keep the school initials visible and allow a later render to retry.
      if (el.dataset.logoLoading === path) delete el.dataset.logoLoading;
    });
  });
}
