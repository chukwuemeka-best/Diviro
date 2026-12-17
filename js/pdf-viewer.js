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
  if (!(await readerReady())) {
    if (dead) return;
    body.innerHTML = `<div class="pv-dl"><h3>Download the reader</h3><p>To read files inside DIVIRO, your phone needs the reader once (about 1.8 MB). After that it works without internet, and nothing is sent to anyone.</p><button class="pv-go" id="pvgo">Download reader</button><div class="pv-prog" id="pvprog" hidden><i id="pvbar"></i></div><p class="pv-note" id="pvnote"></p></div>`;
    await new Promise((res) => {
      const go = el.querySelector('#pvgo'), prog = el.querySelector('#pvprog'), bar = el.querySelector('#pvbar'), note = el.querySelector('#pvnote');
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'Downloading…'; prog.hidden = false; note.textContent = '';
        try { await downloadReader((f) => { bar.style.width = Math.round(f * 100) + '%'; note.textContent = Math.round(f * 100) + '%'; }); res(); }
        catch (e) { go.disabled = false; go.textContent = 'Try again'; prog.hidden = true; note.textContent = navigator.onLine === false ? 'No internet right now. Connect once to download the reader.' : 'It did not finish. Check your internet and try again.'; }
      };
    });
    if (dead) return; body.innerHTML = '<p class="pv-msg">Opening…</p>';
  }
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

