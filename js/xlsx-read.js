// Reads the first sheet of an Excel (.xlsx) file in the browser and returns it as tab-separated text,
// which the results page already understands (the same as pasting from Excel). No library needed.
const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const dec = new TextDecoder();

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open Excel files. Save the sheet as CSV, or copy the table and paste it.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf) {
  const d = new Uint8Array(buf); let eocd = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 65600); i--) if (u32(d, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This does not look like an Excel (.xlsx) file.');
  const n = u16(d, eocd + 10); let p = u32(d, eocd + 16); const files = {};
  for (let i = 0; i < n; i++) {
    if (u32(d, p) !== 0x02014b50) break;
    const method = u16(d, p + 10), csize = u32(d, p + 20), nl = u16(d, p + 28), el = u16(d, p + 30), cl = u16(d, p + 32), lo = u32(d, p + 42);
    const name = dec.decode(d.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = lo + 30 + u16(d, lo + 26) + u16(d, lo + 28); const raw = d.subarray(start, start + csize);
    files[name] = { method, raw };
  }
  const get = async (name) => { const f = files[name]; if (!f) return null; return dec.decode(f.method === 0 ? f.raw : await inflate(f.raw)); };
  return get;
}

const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const colNo = (ref) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const textOf = (el) => [...el.getElementsByTagName('t')].filter((t) => !t.closest('rPh')).map((t) => t.textContent).join('');

export async function xlsxToText(file) {
  const get = await unzip(await file.arrayBuffer());
  const wb = await get('xl/workbook.xml'); const rels = await get('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('This does not look like an Excel (.xlsx) file.');
  const sheet = [...xml(wb).getElementsByTagName('sheet')][0];
  const rid = sheet && (sheet.getAttribute('r:id') || sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
  const rel = [...xml(rels).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
  if (!rel) throw new Error('Could not find the first sheet in this file.');
  const target = rel.getAttribute('Target').replace(/^\//, '').replace(/^xl\//, ''); const sx = await get('xl/' + target);
  if (!sx) throw new Error('Could not read the first sheet in this file.');
  const ss = await get('xl/sharedStrings.xml'); const strings = ss ? [...xml(ss).getElementsByTagName('si')].map(textOf) : [];
  const out = [];
  for (const r of xml(sx).getElementsByTagName('row')) {
    const cells = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]; let val = '';
      if (t === 's') val = v ? strings[Number(v.textContent)] || '' : '';
      else if (t === 'inlineStr') val = textOf(c);
      else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
      else val = v ? v.textContent : '';
      const at = c.getAttribute('r') ? colNo(c.getAttribute('r')) : cells.length; while (cells.length < at) cells.push('');
      cells[at] = String(val).replace(/[\t\r\n]+/g, ' ').trim();
    }
    out.push(cells.join('\t'));
  }
  while (out.length && !out[out.length - 1].replace(/\t/g, '')) out.pop();
  return out.join('\n');
}
