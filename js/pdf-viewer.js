// Reads a PDF inside DIVIRO (no leaving the app). pdf.js is loaded only when someone opens a PDF.
// The reader (pdf.js) is kept on the device in its own cache, so it works with no internet once downloaded.
const CACHE = 'diviro-reader';
const FILES = [['pdf', '../vendor/pdfjs/pdf.min.js', 512483], ['worker', '../vendor/pdfjs/pdf.worker.min.js', 1312452]];
const TOTAL = FILES.reduce((t, f) => t + f[2], 0);
const furl = (f) => new URL(f[1], import.meta.url).href;
let lib = null, blobs = null;
export async function readerReady() {
  try { if (blobs) return true; const c = await caches.open(CACHE); for (const f of FILES) if (!(await c.match(furl(f)))) return false; return true; } catch (_) { return false; }
}
// Downloads the reader once, reporting progress (0..1).
export async function downloadReader(onProgress) {
  const c = await caches.open(CACHE); let done = 0;
  for (const f of FILES) {
    const r = await fetch(furl(f), { cache: 'no-cache' }); if (!r.ok || !r.body) throw new Error('Download failed (' + r.status + ')');
    const rd = r.body.getReader(); const chunks = [];
    for (;;) { const { done: end, value } = await rd.read(); if (end) break; chunks.push(value); done += value.length; if (onProgress) onProgress(Math.min(0.99, done / TOTAL)); }
    const blob = new Blob(chunks, { type: 'text/javascript' });
    if (blob.size < f[2] * 0.5) throw new Error('Download was cut short');
    await c.put(furl(f), new Response(blob, { headers: { 'content-type': 'text/javascript' } }));
  }
  if (onProgress) onProgress(1);
}
async function load() {
  if (lib) return lib;
  if (!blobs) {
    const c = await caches.open(CACHE); blobs = {};
    for (const f of FILES) { const r = await c.match(furl(f)); if (!r) { blobs = null; throw new Error('The reader is not downloaded yet'); } blobs[f[0]] = URL.createObjectURL(await r.blob()); }
  }
  lib = await import(blobs.pdf);
  lib.GlobalWorkerOptions.workerSrc = blobs.worker;
  return lib;
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// opts: { title, getBytes: async () => ArrayBuffer, onDownload: () => void }
const I = {
  back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
  dl: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>',
};
const MAXPX = 4.5e6; // never draw a page bigger than this many pixels (protects cheap phones)
export async function openPdf(opts) {
  const old = document.getElementById('pdfv'); if (old) old.remove();
  const back = document.activeElement;
  const el = document.createElement('div'); el.id = 'pdfv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', String(opts.title || 'Document'));
  el.innerHTML = `<div class="pv-bar"><button class="pv-b" data-x="close" aria-label="Close and go back">${I.back}</button><div class="pv-tt"><div class="pv-t">${esc(opts.title)}</div><div class="pv-sub" id="pvsub" aria-live="polite">Opening…</div></div>${opts.onDownload ? `<button class="pv-b pv-lab" data-x="dl" aria-label="Download this file">${I.dl}<span>Save</span></button>` : ''}</div>
<div class="pv-body" id="pvbody" tabindex="0"><div class="pv-state"><span class="pv-spin" aria-hidden="true"></span><p>Opening your note…</p></div></div>
<div class="pv-dock" id="pvdock" role="toolbar" aria-label="Reading controls" hidden>
<button class="pv-k" data-x="prev" aria-label="Previous page" disabled>${I.up}</button><span class="pv-pgw" id="pvpgw"><button class="pv-pgb" data-x="jump" aria-label="Go to a page"><span id="pvpg">1 / 1</span></button></span><button class="pv-k" data-x="next" aria-label="Next page" disabled>${I.down}</button><i class="pv-sep" aria-hidden="true"></i>
<button class="pv-k" data-x="out" aria-label="Zoom out" disabled>${I.minus}</button><button class="pv-zb" data-x="fit" aria-label="Fit page to screen width" title="Fit to width"><span id="pvz">Fit</span></button><button class="pv-k" data-x="in" aria-label="Zoom in">${I.plus}</button></div>`;
  document.body.appendChild(el); document.documentElement.classList.add('pv-open');
  const body = el.querySelector('#pvbody'), sub = el.querySelector('#pvsub'), dock = el.querySelector('#pvdock'), zl = el.querySelector('#pvz');
  const btn = (a) => el.querySelector(`[data-x="${a}"]`);
  let doc = null, zoom = 1, io = null, dead = false, cur = 1; const cvs = [];
  const close = () => { dead = true; if (io) io.disconnect(); try { doc && doc.destroy(); } catch (_) { /* ignore */ } el.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', key); try { back && back.focus && back.focus(); } catch (_) { /* ignore */ } };
  const state = (html) => { body.innerHTML = `<div class="pv-state">${html}</div>`; };
  const friendly = (kind) => {
    const dlb = opts.onDownload ? '<button class="pv-act" data-x="dl">Save the file</button>' : '';
    if (kind === 'offline') state(`<p><b>This note is not saved on your phone yet.</b></p><p>Connect to the internet to open it. Tap Save once, and it will open without internet next time.</p><button class="pv-act pv-pri" data-x="retry">Try again</button>`);
    else if (kind === 'file') state(`<p><b>We could not get this file.</b></p><p>Check your internet and try again.</p><button class="pv-act pv-pri" data-x="retry">Try again</button>`);
    else state(`<p><b>This file cannot be shown here.</b></p><p>It may be damaged or a type we cannot display.${opts.onDownload ? ' You can still save it and open it in another app.' : ''}</p><button class="pv-act pv-pri" data-x="retry">Try again</button>${dlb}`);
    sub.textContent = 'Could not open'; dock.hidden = true;
  };
  const sync = () => {
    const n = cvs.length; const pgl = el.querySelector('#pvpg'); if (pgl) pgl.textContent = cur + ' / ' + n; sub.textContent = n > 1 ? 'Page ' + cur + ' of ' + n : '1 page';
    btn('prev').disabled = cur <= 1; btn('next').disabled = cur >= n; btn('out').disabled = zoom <= 0.5; btn('in').disabled = zoom >= 3;
    zl.textContent = Math.abs(zoom - 1) < 0.01 ? 'Fit' : Math.round(zoom * 100) + '%';
  };
  const goPage = (n) => { n = Math.max(1, Math.min(cvs.length, n)); const c = cvs[n - 1]; if (c) body.scrollTo({ top: c.offsetTop - 12, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const pgBtn = '<button class="pv-pgb" data-x="jump" aria-label="Go to a page"><span id="pvpg"></span></button>';
  const jump = () => {
    const w = el.querySelector('#pvpgw'); const inp = document.createElement('input'); inp.type = 'number'; inp.min = 1; inp.max = cvs.length; inp.value = cur; inp.className = 'pv-jin'; inp.setAttribute('aria-label', 'Page number (1 to ' + cvs.length + ')'); inp.inputMode = 'numeric';
    w.replaceChildren(inp); inp.focus(); inp.select();
    let fin = false; const done = (go) => { if (fin || !inp.isConnected) return; fin = true; const v = parseInt(inp.value, 10); w.innerHTML = pgBtn; sync(); if (go && v) goPage(v); const nb = w.querySelector('button'); if (nb) nb.focus(); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') done(false); }); inp.addEventListener('blur', () => done(true));
  };
  const key = (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') close();
    else if (!doc) return;
    else if (e.key === 'ArrowRight') goPage(cur + 1);
    else if (e.key === 'ArrowLeft') goPage(cur - 1);
    else if (e.key === '+' || e.key === '=') setZoom(Math.min(3, zoom + 0.25));
    else if (e.key === '-') setZoom(Math.max(0.5, zoom - 0.25));
    else if (e.key === '0') setZoom(1);
  };
  document.addEventListener('keydown', key);
  let run = () => {};
  el.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]'); if (!x || x.disabled) return; const a = x.dataset.x;
    if (a === 'close') close(); else if (a === 'dl') opts.onDownload(); else if (a === 'retry') run();
    else if (a === 'in') setZoom(Math.min(3, zoom + 0.25)); else if (a === 'out') setZoom(Math.max(0.5, zoom - 0.25)); else if (a === 'fit') setZoom(1);
    else if (a === 'prev') goPage(cur - 1); else if (a === 'next') goPage(cur + 1); else if (a === 'jump' && !x.querySelector('input')) jump();
  });
  const fitW = () => Math.max(220, Math.min(body.clientWidth - 24, 900));
  async function renderPage(c) {
    if (c.dataset.done === String(zoom) || dead) return; c.dataset.done = String(zoom);
    try {
      const p = await doc.getPage(Number(c.dataset.n)); if (dead) return; const w = fitW() * zoom;
      const base = p.getViewport({ scale: 1 }); const scale = w / base.width; let dpr = Math.min(2, window.devicePixelRatio || 1);
      const px = (w * dpr) * (w * base.height / base.width * dpr); if (px > MAXPX) dpr *= Math.sqrt(MAXPX / px);
      const vp = p.getViewport({ scale: scale * dpr });
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = Math.floor(w) + 'px'; c.style.height = Math.floor(w * base.height / base.width) + 'px';
      await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      c.classList.remove('ld', 'er');
    } catch (_) { delete c.dataset.done; c.classList.remove('ld'); c.classList.add('er'); }
  }
  async function layout() {
    const first = await doc.getPage(1); const b = first.getViewport({ scale: 1 }); const w = fitW() * zoom;
    body.innerHTML = '<div class="pv-pages" id="pvpages"></div>'; const host = body.firstChild; cvs.length = 0; if (io) io.disconnect();
    io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) renderPage(en.target); }), { root: body, rootMargin: '700px 0px' });
    for (let i = 1; i <= doc.numPages; i++) {
      const c = document.createElement('canvas'); c.className = 'pv-c ld'; c.dataset.n = i; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Page ' + i); c.style.width = Math.floor(w) + 'px'; c.style.height = Math.floor(w * b.height / b.width) + 'px';
      c.addEventListener('click', () => { if (c.classList.contains('er')) { c.classList.remove('er'); c.classList.add('ld'); renderPage(c); } });
      host.appendChild(c); cvs.push(c); io.observe(c);
    }
    dock.hidden = false; cur = Math.min(cur, cvs.length); sync();
  }
  async function setZoom(z) { if (!doc || z === zoom) return; zoom = z; const top = body.scrollTop / Math.max(1, body.scrollHeight); await layout(); body.scrollTop = top * body.scrollHeight; sync(); }
  body.addEventListener('scroll', () => {
    if (!cvs.length) return; const mid = body.scrollTop + body.clientHeight / 3; let n = 1;
    for (const c of cvs) { if (c.offsetTop <= mid) n = Number(c.dataset.n); else break; }
    if (n !== cur) { cur = n; sync(); }
  }, { passive: true });
  let stage = 'start';
  const readerCard = async () => {
    body.innerHTML = `<div class="pv-state"><div class="pv-card"><h3>One quick download</h3><p>To read notes inside DIVIRO, your phone needs the reader once (about 1.8 MB). After that it works with no internet, and nothing is sent to anyone.</p><button class="pv-go" id="pvgo">Download reader</button><div class="pv-prog" id="pvprog" hidden><i id="pvbar"></i></div><p class="pv-note" id="pvnote" aria-live="polite"></p></div></div>`;
    sub.textContent = 'Reader needed';
    await new Promise((res) => {
      const go = el.querySelector('#pvgo'), prog = el.querySelector('#pvprog'), bar = el.querySelector('#pvbar'), note = el.querySelector('#pvnote');
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'Downloading…'; prog.hidden = false; note.textContent = '';
        try { await downloadReader((f) => { bar.style.width = Math.round(f * 100) + '%'; note.textContent = Math.round(f * 100) + '%'; }); res(); }
        catch (e) { go.disabled = false; go.textContent = 'Try again'; prog.hidden = true; note.textContent = navigator.onLine === false ? 'No internet right now. Connect once to download the reader.' : 'It did not finish. Check your internet and try again.'; }
      };
    });
  };
  run = async () => {
    cvs.length = 0; doc = null; zoom = 1; cur = 1; dock.hidden = true; sub.textContent = 'Opening…'; state('<span class="pv-spin" aria-hidden="true"></span><p>Opening your note…</p>'); stage = 'start';
    if (!(await readerReady())) { if (dead) return; await readerCard(); if (dead) return; state('<span class="pv-spin" aria-hidden="true"></span><p>Opening your note…</p>'); sub.textContent = 'Opening…'; }
    try {
      stage = 'viewer code'; const pdfjs = await load(); stage = 'file'; const data = await opts.getBytes(); if (dead) return;
      stage = 'reading';
      try { doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise; }
      catch (e1) {
        // The background worker could not start on this device: read the PDF on the main page instead.
        globalThis.pdfjsWorker = await import(blobs.worker);
        doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), useWorkerFetch: false }).promise;
      }
      if (dead) return;
      stage = 'drawing'; await layout(); body.focus({ preventScroll: true });
    } catch (e) {
      if (dead) return; console.error('pdf viewer failed at', stage, e);
      friendly(stage === 'file' ? (navigator.onLine === false ? 'offline' : 'file') : 'bad');
    }
  };
  await run();
  return { close };
}

// Plain text of a PDF, read on the device (no AI, works offline). Empty string for scanned pages.
export async function pdfText(data) {
  const pdfjs = await load(); const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise; const out = [];
  try { for (let i = 1; i <= Math.min(doc.numPages, 80); i++) { const t = await (await doc.getPage(i)).getTextContent(); out.push(t.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(' ').replace(/[ \t]+/g, ' ').trim()); } } finally { try { doc.destroy(); } catch (_) { /* ignore */ } }
  return out.join('\n\n').trim();
}

