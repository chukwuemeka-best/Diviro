// In-app readers for pictures, text, Word and PowerPoint files. Everything happens on the phone; nothing is sent anywhere.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const dec = new TextDecoder();

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This phone cannot open this file type here.');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
async function unzipWanted(buf, want) {
  const d = new Uint8Array(buf); let eocd = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 65600); i--) if (u32(d, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This file could not be read.');
  const n = u16(d, eocd + 10); let p = u32(d, eocd + 16); const out = {};
  for (let i = 0; i < n; i++) {
    if (u32(d, p) !== 0x02014b50) break;
    const method = u16(d, p + 10), csize = u32(d, p + 20), nl = u16(d, p + 28), el = u16(d, p + 30), cl = u16(d, p + 32), lo = u32(d, p + 42);
    const name = dec.decode(d.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    if (!want(name) || csize > 12 * 1024 * 1024) continue;
    const start = lo + 30 + u16(d, lo + 26) + u16(d, lo + 28); const raw = d.subarray(start, start + csize);
    out[name] = dec.decode(method === 0 ? raw : method === 8 ? await inflate(raw) : new Uint8Array());
  }
  return out;
}
const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, c) => String.fromCharCode(Number(c))).replace(/&amp;/g, '&');
const paras = (xml, tag) => ent(xml.replace(new RegExp('</' + tag + '>', 'g'), '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// Returns plain text (with "Slide N" headings for PowerPoint) from a Word, PowerPoint or text file.
export async function fileText(buf, name) {
  const e = (String(name).split('.').pop() || '').toLowerCase();
  if (e === 'txt' || e === 'md') return dec.decode(new Uint8Array(buf));
  if (e === 'docx') { const z = await unzipWanted(buf, (n) => n === 'word/document.xml'); return z['word/document.xml'] ? paras(z['word/document.xml'], 'w:p') : ''; }
  if (e === 'pptx') {
    const z = await unzipWanted(buf, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    return Object.keys(z).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).map((k, i) => 'Slide ' + (i + 1) + '\n' + paras(z[k], 'a:p')).join('\n\n');
  }
  return '';
}

function shell(title, onDownload, extraBtns) {
  const old = document.getElementById('pdfv'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'pdfv';
  el.innerHTML = `<div class="pv-bar"><button class="pv-b" data-x="close" aria-label="Close">←</button><div class="pv-t">${esc(title)}</div>${extraBtns || ''}${onDownload ? '<button class="pv-b" data-x="dl" aria-label="Download">⬇</button>' : ''}</div><div class="pv-body" id="pvbody"></div>`;
  document.body.appendChild(el); document.documentElement.classList.add('pv-open');
  const key = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { el.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', key); };
  document.addEventListener('keydown', key);
  const body = el.querySelector('#pvbody');
  el.addEventListener('click', (e) => { const x = e.target.closest('[data-x]'); if (!x) return; if (x.dataset.x === 'close') close(); else if (x.dataset.x === 'dl' && onDownload) onDownload(); else if (shell.onx) shell.onx(x.dataset.x); });
  return { el, body, close };
}

export function openImage(blob, title, onDownload) {
  const url = URL.createObjectURL(blob); let z = 1;
  const s = shell(title, onDownload, '<button class="pv-b" data-x="out" aria-label="Zoom out">−</button><button class="pv-b" data-x="in" aria-label="Zoom in">+</button>');
  s.body.innerHTML = `<img class="pv-img" alt="${esc(title)}" src="${url}">`;
  const img = s.body.firstChild; shell.onx = (a) => { z = Math.max(0.5, Math.min(4, z + (a === 'in' ? 0.25 : -0.25))); img.style.width = Math.round(z * 100) + '%'; };
  img.addEventListener('load', () => {}); return s;
}
export async function openText(getBuf, name, title, onDownload) {
  const s = shell(title, onDownload);
  s.body.innerHTML = '<p class="pv-msg">Opening…</p>';
  try {
    const text = (await fileText(await getBuf(), name)).trim();
    if (!text) { s.body.innerHTML = `<p class="pv-msg">There is no text to show in this file.${onDownload ? ' Use the download button (top right) to get the file.' : ''}</p>`; return s; }
    s.body.innerHTML = `<div class="pv-doc"><p class="pv-hint">This shows the text of the file. Pictures and the exact design are not shown.</p>${esc(text).split(/\n{2,}/).map((p) => (/^Slide \d+\n/.test(p) ? `<h3>${p.split('\n')[0]}</h3><p>${p.split('\n').slice(1).join('<br>')}</p>` : `<p>${p.replace(/\n/g, '<br>')}</p>`)).join('')}</div>`;
  } catch (e) { s.body.innerHTML = `<p class="pv-msg">This file could not be shown here.</p>`; }
  return s;
}
