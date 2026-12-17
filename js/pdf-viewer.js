// Reads a PDF inside DIVIRO (no leaving the app). pdf.js is loaded only when someone opens a PDF.
let lib = null;
async function load() {
  if (lib) return lib;
  lib = await import('../vendor/pdfjs/pdf.min.js');
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
  return lib;
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// opts: { title, getBytes: async () => ArrayBuffer, onDownload: () => void }
export async function openPdf(opts) {
  const old = document.getElementById('pdfv'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'pdfv';
  el.innerHTML = `<div class="pv-bar"><button class="pv-b" data-x="close" aria-label="Close">←</button><div class="pv-t">${esc(opts.title)}</div><span class="pv-pg" id="pvpg"></span><button class="pv-b" data-x="out" aria-label="Zoom out">−</button><button class="pv-b" data-x="in" aria-label="Zoom in">+</button>${opts.onDownload ? '<button class="pv-b" data-x="dl" aria-label="Download">⬇</button>' : ''}</div><div class="pv-body" id="pvbody"><p class="pv-msg" id="pvmsg">Opening…</p></div>`;
  document.body.appendChild(el); document.documentElement.classList.add('pv-open');
  const body = el.querySelector('#pvbody'), msg = el.querySelector('#pvmsg'), pg = el.querySelector('#pvpg');
  let doc = null, zoom = 1, io = null, dead = false; const cvs = [];
  const close = () => { dead = true; if (io) io.disconnect(); try { doc && doc.destroy(); } catch (_) { /* ignore */ } el.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  el.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]'); if (!x) return; const a = x.dataset.x;
    if (a === 'close') close(); else if (a === 'dl') opts.onDownload();
    else if (a === 'in') setZoom(Math.min(3, zoom + 0.25)); else if (a === 'out') setZoom(Math.max(0.5, zoom - 0.25));
  });
  const fitW = () => Math.max(220, Math.min(body.clientWidth - 16, 1100));
  async function renderPage(c) {
    if (c.dataset.done === String(zoom) || dead) return; c.dataset.done = String(zoom);
    const p = await doc.getPage(Number(c.dataset.n)); const w = fitW() * zoom;
    const base = p.getViewport({ scale: 1 }); const scale = w / base.width; const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vp = p.getViewport({ scale: scale * dpr });
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = Math.floor(w) + 'px'; c.style.height = Math.floor(w * base.height / base.width) + 'px';
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  async function layout() {
    const first = await doc.getPage(1); const b = first.getViewport({ scale: 1 }); const w = fitW() * zoom;
    body.innerHTML = ''; cvs.length = 0; if (io) io.disconnect();
    io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) renderPage(en.target).catch(() => {}); }), { root: body, rootMargin: '600px 0px' });
    for (let i = 1; i <= doc.numPages; i++) {
      const c = document.createElement('canvas'); c.className = 'pv-c'; c.dataset.n = i; c.style.width = Math.floor(w) + 'px'; c.style.height = Math.floor(w * b.height / b.width) + 'px';
      body.appendChild(c); cvs.push(c); io.observe(c);
    }
    pg.textContent = '1 / ' + doc.numPages;
  }
  async function setZoom(z) { if (!doc || z === zoom) return; zoom = z; const top = body.scrollTop / Math.max(1, body.scrollHeight); await layout(); body.scrollTop = top * body.scrollHeight; }
  body.addEventListener('scroll', () => {
    if (!cvs.length) return; const mid = body.scrollTop + body.clientHeight / 3; let n = 1;
    for (const c of cvs) { if (c.offsetTop <= mid) n = Number(c.dataset.n); else break; } pg.textContent = n + ' / ' + cvs.length;
  }, { passive: true });
  let stage = 'start';
  try {
    stage = 'viewer code'; const pdfjs = await load(); stage = 'file'; const data = await opts.getBytes(); if (dead) return;
    stage = 'reading';
    try { doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise; }
    catch (e1) {
      // The background worker could not start on this device: read the PDF on the main page instead.
      globalThis.pdfjsWorker = await import('../vendor/pdfjs/pdf.worker.min.js');
      doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), useWorkerFetch: false }).promise;
    }
    if (dead) return;
    stage = 'drawing'; await layout();
  } catch (e) {
    if (dead) return; console.error(e); body.innerHTML = `<p class="pv-msg">This file could not be shown here.${opts.onDownload ? ' Use the download button (top right) to save it.' : ''}</p><p class="pv-msg" style="font-size:.8rem;opacity:.7">Reason (${stage}): ${esc(String((e && e.message) || e).slice(0, 160))}</p>`;
  }
  return { close };
}

// Plain text of a PDF, read on the device (no AI, works offline). Empty string for scanned pages.
export async function pdfText(data) {
  const pdfjs = await load(); const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise; const out = [];
  try { for (let i = 1; i <= Math.min(doc.numPages, 80); i++) { const t = await (await doc.getPage(i)).getTextContent(); out.push(t.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(' ').replace(/[ \t]+/g, ' ').trim()); } } finally { try { doc.destroy(); } catch (_) { /* ignore */ } }
  return out.join('\n\n').trim();
}

// Downloads the viewer engine quietly in the background (the service worker keeps it), so a PDF opens fast and without internet later.
let warmed = false;
export function warmPdf() {
  if (warmed) return; warmed = true;
  setTimeout(() => { ['../vendor/pdfjs/pdf.min.js', '../vendor/pdfjs/pdf.worker.min.js'].forEach((u) => fetch(new URL(u, import.meta.url)).catch(() => { warmed = false; })); }, 1500);
}
