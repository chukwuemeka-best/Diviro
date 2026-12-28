// On-device tools: Notes writer and Scientific calculator. Nothing here is ever sent to a server.
import { addRoute, me, rerender } from './core.js';
import { esc, ic, acts, toast, confirmBox, lsGet, lsSet, $, $$, sheet, closeSheet } from './ui.js';
import { evaluate } from './calc-engine.js';

// ---------- hub ----------
addRoute('/tools', async () => ({
  title: 'Tools',
  html: `<div class="hero"><small>On your device</small><h2>Tools</h2><p>These work without internet and nothing here is sent anywhere.</p></div>
  <a class="card link tl" href="#/tools/notes"><span class="ava">${ic('file', 20)}</span><div class="grow"><h4>Notes</h4><p class="muted small">Write, save and print your own notes.</p></div></a>
  <a class="card link tl" href="#/tools/calc"><span class="ava">${ic('grid', 20)}</span><div class="grow"><h4>Calculator</h4><p class="muted small">Scientific calculator for every kind of maths.</p></div></a>`,
}));

// ---------- notes storage (IndexedDB, falls back to localStorage) ----------
const DB = 'diviro-notes'; const ST = 'notes';
let mem = null;
function idb() { return new Promise((res, rej) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
async function allNotes() {
  try { const d = await idb(); return await new Promise((res, rej) => { const q = d.transaction(ST).objectStore(ST).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); }
  catch (_) { return lsGet('notes-fallback', []) || []; }
}
async function putNote(n) {
  try { const d = await idb(); await new Promise((res, rej) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).put(n); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  catch (_) { const a = (lsGet('notes-fallback', []) || []).filter((x) => x.id !== n.id); a.push(n); lsSet('notes-fallback', a); }
}
async function delNote(id) {
  try { const d = await idb(); await new Promise((res, rej) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).delete(id); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  catch (_) { lsSet('notes-fallback', (lsGet('notes-fallback', []) || []).filter((x) => x.id !== id)); }
}
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plain = (html) => { const d = document.createElement('div'); d.innerHTML = String(html || '').replace(/<\/(p|div|li|h[1-6]|ul|ol|tr)>|<br\s*\/?>/gi, ' $&'); return (d.innerText || d.textContent || '').replace(/\s+/g, ' ').trim(); };
export function clean(html) {
  const d = document.createElement('div'); d.innerHTML = String(html || '');
  d.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,svg').forEach((e) => e.remove());
  d.querySelectorAll('*').forEach((e) => { for (const a of [...e.attributes]) { const k = a.name.toLowerCase(); if (k.startsWith('on') || k === 'style' && /expression|url\(|javascript/i.test(a.value) || (k === 'href' || k === 'src') && /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name); } });
  return d.innerHTML;
}
const titleOf = (n) => ((n.title || '').trim() || plain(n.html).slice(0, 60) || 'Untitled note');
const dateOf = (t) => new Date(t).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
const timeOf = (t) => new Date(t).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
const dayDiff = (t) => { const f = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); return Math.round((f(new Date()) - f(new Date(t))) / 86400000); };
const groupOf = (t) => { const d = dayDiff(t); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? 'This week' : 'Earlier'; };
const COLORS = ['', '#F2C94C', '#6FCF97', '#56CCF2', '#B38CF5', '#F2994A', '#EB5757'];
const words = (n) => { const t = plain(n.html); return t ? t.split(' ').length : 0; };
const metaOf = (n) => 'Edited ' + (dayDiff(n.at) <= 0 ? 'today, ' + timeOf(n.at) : dateOf(n.at)) + ' · ' + words(n) + ' word' + (words(n) === 1 ? '' : 's');
let filter = 'all';
let cur = null; let list = []; let q = ''; let saveT = null; let wide = false;

function listHtml() {
  const v = q.trim().toLowerCase();
  const rows = list.filter((n) => (!v || (titleOf(n) + ' ' + plain(n.html)).toLowerCase().includes(v)) && (filter !== 'pin' || n.pin)).sort((a, b) => b.at - a.at);
  const card = (n) => { const t = titleOf(n); const body = plain(n.html); const pv = n.title && n.title.trim() ? body : body.slice(t.length); return `<button class="nrow${cur && cur.id === n.id ? ' on' : ''}" data-act="nopen" data-id="${esc(n.id)}" style="--c:${n.color || 'transparent'}"><b>${esc(t)}</b>${pv ? `<span class="np">${esc(pv.slice(0, 110))}</span>` : ''}<small class="muted">${dayDiff(n.at) <= 0 ? timeOf(n.at) : dateOf(n.at)}${n.pin ? ' · Pinned' : ''}</small></button>`; };
  if (!rows.length) return `<div class="nempty">${ic('file', 34)}<h3>${list.length ? 'No note matches' : 'Your notebook is empty'}</h3><p class="muted">${list.length ? 'Try another word.' : 'Press New note to write your first one. Notes stay on this phone, even without internet.'}</p></div>`;
  const out = []; const pinned = rows.filter((n) => n.pin); const rest = rows.filter((n) => !n.pin);
  if (pinned.length) out.push(`<div class="ngrp">Pinned</div>${pinned.map(card).join('')}`);
  for (const g of ['Today', 'Yesterday', 'This week', 'Earlier']) { const r = rest.filter((n) => groupOf(n.at) === g); if (r.length) out.push(`<div class="ngrp">${g}</div>${r.map(card).join('')}`); }
  return out.join('');
}
const BTN = (c, l, t) => `<button type="button" class="tb" data-cmd="${c}" aria-label="${t}" title="${t}">${l}</button>`;
function editorHtml() {
  if (!cur) return `<div class="nempty big">${ic('file', 40)}<h3>Pick a note, or start a new one</h3><p class="muted">Everything you write is saved on this phone by itself.</p></div>`;
  return `<div class="ebar"><button class="btn s ghost nback" data-act="nlist">← Notes</button><span class="grow"></span><span class="nsave" id="nsaved" aria-live="polite">Saved</span><button class="btn s ghost nmore" data-act="nmenu" aria-label="More: pin, print, download, delete"><svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg><span>More</span></button></div>
  <div class="npaper" id="npaper" style="--nc:${cur.color || 'transparent'}"><input class="ntitle" id="ntitle" placeholder="Title" value="${esc(cur.title || '')}" maxlength="120" autocomplete="off"><div class="nmeta"><span id="nmeta">${esc(metaOf(cur))}</span><span class="ncolw"><span class="ncl">Colour</span><span class="ncol" role="group" aria-label="Note colour">${COLORS.map((c) => `<button type="button" class="cdot${(cur.color || '') === c ? ' on' : ''}" style="--c:${c || '#fff'}" data-act="ncolor" data-c="${c}" aria-label="${c ? 'Colour ' + c : 'No colour'}"></button>`).join('')}</span></span></div>
  <div class="tbar">${BTN('bold', '<b>B</b>', 'Bold')}${BTN('italic', '<i>I</i>', 'Italic')}${BTN('underline', '<u>U</u>', 'Underline')}${BTN('h', 'H', 'Heading')}${BTN('insertUnorderedList', '• List', 'Bullet list')}${BTN('insertOrderedList', '1. List', 'Numbered list')}${BTN('check', '☑', 'Checklist')}${BTN('fs-', 'A−', 'Smaller text')}${BTN('fs+', 'A+', 'Bigger text')}${BTN('undo', '↶', 'Undo')}${BTN('redo', '↷', 'Redo')}</div>
  <div id="ned" class="ned" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note" spellcheck="true" data-ph="Start writing…">${cur.html || ''}</div></div>
  <details class="nopts"><summary>Print options: header and footer</summary><input class="in hf" id="nhead" placeholder="Header (optional, shown when you print)" value="${esc(cur.head || '')}" maxlength="120"><input class="in hf" id="nfoot" placeholder="Footer (optional, shown when you print)" value="${esc(cur.foot || '')}" maxlength="120"></details>`;
}
function paint(root) {
  const n = list.length;
  root.innerHTML = `<div class="nwrap${cur ? ' editing' : ''}"><div class="nside"><div class="nhead"><div><h2>Notes</h2><small id="ncount">${n} note${n === 1 ? '' : 's'} · private, on this phone</small></div><button class="btn" data-act="nnew">${ic('plus', 16)} New note</button></div><div class="nsearch">${ic('search', 18)}<input id="nq" placeholder="Search your notes" value="${esc(q)}" autocomplete="off" aria-label="Search your notes"></div><div class="nchips"><button class="nchip${filter === 'all' ? ' on' : ''}" data-act="nfilter" data-f="all">All</button><button class="nchip${filter === 'pin' ? ' on' : ''}" data-act="nfilter" data-f="pin">Pinned</button></div><div id="nlist">${listHtml()}</div></div><div class="nmain" id="nmain">${editorHtml()}</div></div><div id="nprint" class="nprint" aria-hidden="true"></div>`;
  wire(root);
}
function save() {
  if (!cur) return; clearTimeout(saveT);
  const sv = $('#nsaved'); if (sv) sv.textContent = 'Saving…';
  saveT = setTimeout(async () => { const e = $('#ned'); if (!e || !cur) return; cur.html = clean(e.innerHTML); cur.title = (($('#ntitle') || {}).value || '').trim(); cur.head = ($('#nhead') || {}).value || ''; cur.foot = ($('#nfoot') || {}).value || ''; cur.at = Date.now(); await putNote(cur); const i = list.findIndex((x) => x.id === cur.id); if (i >= 0) list[i] = cur; const l = $('#nlist'); if (l) l.innerHTML = listHtml(); const m = $('#nmeta'); if (m) m.textContent = metaOf(cur); const sd = $('#nsaved'); if (sd) sd.textContent = 'Saved'; }, 400);
}
function wire(root) {
  const qi = $('#nq', root); if (qi) qi.addEventListener('input', () => { q = qi.value; $('#nlist').innerHTML = listHtml(); });
  const ed = $('#ned', root);
  if (ed) {
    ed.addEventListener('input', save); ed.addEventListener('blur', save);
    ed.addEventListener('paste', (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData); const h = t.getData('text/html'); document.execCommand('insertHTML', false, h ? clean(h) : esc(t.getData('text/plain')).replace(/\n/g, '<br>')); });
    ed.addEventListener('click', (e) => { const c = e.target.closest && e.target.closest('.ck'); if (c) { c.classList.toggle('done'); save(); } });
    for (const id of ['nhead', 'nfoot', 'ntitle']) { const i = $('#' + id, root); if (i) i.addEventListener('input', save); }
  }
  $$('.tb', root).forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));
  $$('.tb', root).forEach((b) => b.addEventListener('click', () => { const c = b.dataset.cmd; const e = $('#ned'); if (!e) return; e.focus();
    if (c === 'h') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock').toLowerCase() === 'h2' ? 'p' : 'h2');
    else if (c === 'check') document.execCommand('insertHTML', false, '<div class="ck">&#8203;</div>');
    else if (c === 'fs+' || c === 'fs-') { const cs = parseFloat(getComputedStyle(e).fontSize); e.style.fontSize = Math.min(32, Math.max(12, cs + (c === 'fs+' ? 2 : -2))) + 'px'; }
    else document.execCommand(c); save(); }));
}
async function openNotes(root) { list = await allNotes(); wide = window.innerWidth >= 900; if (!cur && wide && list.length) cur = list.sort((a, b) => b.at - a.at)[0]; paint(root); }
addRoute('/tools/notes', async () => ({ title: 'Notes', wide: true, html: `<div id="nroot"></div>`, after() { cur = null; q = ''; filter = 'all'; openNotes($('#nroot')); } }));
const root = () => $('#nroot');
acts.nnew = async () => { cur = { id: uid(), title: '', color: '', html: '', head: '', foot: '', pin: false, at: Date.now() }; list.push(cur); await putNote(cur); paint(root()); const e = $('#ntitle') || $('#ned'); if (e) e.focus(); };
acts.nfilter = (el) => { filter = el.dataset.f === 'pin' ? 'pin' : 'all'; $$('.nchip').forEach((c) => c.classList.toggle('on', c.dataset.f === filter)); $('#nlist').innerHTML = listHtml(); };
acts.ncolor = async (el) => { if (!cur) return; cur.color = el.dataset.c || ''; const pp = $('#npaper'); if (pp) pp.style.setProperty('--nc', cur.color || 'transparent'); await putNote(cur); $$('.cdot').forEach((d) => d.classList.toggle('on', d.dataset.c === cur.color)); $('#nlist').innerHTML = listHtml(); };
acts.nopen = (el) => { cur = list.find((n) => n.id === el.dataset.id) || null; paint(root()); };
acts.nmenu = () => sheet(`<h3>This note</h3><div class="nmenu"><button class="nmi" data-act="nact" data-do="npin">${ic('bookmark', 18)} ${cur && cur.pin ? 'Unpin from the top' : 'Pin to the top'}</button><button class="nmi" data-act="nact" data-do="nprint">${ic('print', 18)} Print</button><button class="nmi" data-act="nact" data-do="ndoc">${ic('down', 18)} Download as a Word file</button><button class="nmi bad" data-act="nact" data-do="ndel">${ic('trash', 18)} Delete this note</button></div>`);
acts.nact = (el) => { closeSheet(); const h = acts[el.dataset.do]; if (h) h(el); };
acts.nlist = () => { cur = null; paint(root()); };
acts.npin = async () => { if (!cur) return; cur.pin = !cur.pin; await putNote(cur); paint(root()); };
acts.ndel = async () => { if (!cur) return; if (!(await confirmBox({ title: 'Delete this note?', msg: 'It is removed from this device for good.', ok: 'Delete', danger: true }))) return; await delNote(cur.id); list = list.filter((n) => n.id !== cur.id); cur = null; paint(root()); toast('Note deleted'); };
function snapshot() { const e = $('#ned'); if (e && cur) { cur.title = (($('#ntitle') || {}).value || '').trim(); cur.html = clean(e.innerHTML); cur.head = ($('#nhead') || {}).value || ''; cur.foot = ($('#nfoot') || {}).value || ''; } return cur; }
acts.nprint = () => { const n = snapshot(); if (!n) return; const p = $('#nprint'); p.innerHTML = `${n.head ? `<div class="ph">${esc(n.head)}</div>` : ''}${n.title ? `<h1 class="pt">${esc(n.title)}</h1>` : ''}<div class="pb">${n.html}</div>${n.foot ? `<div class="pf">${esc(n.foot)}</div>` : ''}`; document.body.classList.add('printing-note'); setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('printing-note'), 400); }, 80); };
function dl(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
acts.ndoc = () => {
  const n = snapshot(); if (!n) return; const nm = (titleOf(n).replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'note');
  const html = `<html><head><meta charset="utf-8"><title>${esc(nm)}</title></head><body>${n.head ? `<p><b>${esc(n.head)}</b></p>` : ''}${n.title ? `<h1>${esc(n.title)}</h1>` : ''}${n.html}${n.foot ? `<p><small>${esc(n.foot)}</small></p>` : ''}</body></html>`;
  dl(nm + '.doc', html, 'application/msword'); toast('Downloaded');
};

// ---------- calculator ----------
// [value, label, class, 2nd value, 2nd label]  (the 2nd key swaps these, like SHIFT on a school calculator)
const SCI = [
  ['2nd', '2nd', 'sh'], ['mode', 'DEG', 'fn'], ['sin(', 'sin', 'fn', 'asin(', 'sin⁻¹'], ['cos(', 'cos', 'fn', 'acos(', 'cos⁻¹'], ['tan(', 'tan', 'fn', 'atan(', 'tan⁻¹'],
  ['log(', 'log', 'fn', '10^(', '10ˣ'], ['ln(', 'ln', 'fn', 'exp(', 'eˣ'], ['sqrt(', '√', 'fn', 'cbrt(', '∛'], ['^2', 'x²', 'fn', 'abs(', '|x|'], ['^', 'xʸ', 'fn'],
  ['(', '(', 'fn'], [')', ')', 'fn'], ['π', 'π', 'fn'], ['e', 'e', 'fn'], ['!', 'x!', 'fn'],
  ['1/(', '1/x', 'fn'], ['%', '%', 'fn'], ['Ans', 'Ans', 'fn'], ['M+', 'M+', 'mem', 'M-', 'M−'], ['MR', 'MR', 'mem', 'MC', 'MC'],
];
const PAD = [
  ['C', 'C', 'clr'], ['DEL', '⌫', 'clr'], ['neg', '±', 'op'], ['÷', '÷', 'op'],
  ['7', '7', 'n'], ['8', '8', 'n'], ['9', '9', 'n'], ['×', '×', 'op'],
  ['4', '4', 'n'], ['5', '5', 'n'], ['6', '6', 'n'], ['-', '−', 'op'],
  ['1', '1', 'n'], ['2', '2', 'n'], ['3', '3', 'n'], ['+', '+', 'op'],
  ['0', '0', 'n'], ['.', '.', 'n'],
];
let C = { sh: false, expr: '', deg: true, ans: 0, mem: 0, hist: [], shown: '', err: '' };
const ckBtn = ([v, l, k, v2, l2]) => `<button type="button" class="ck-${k}" data-act="ckey" data-free="1" data-v="${esc(v)}"${v2 ? ` data-v2="${esc(v2)}" data-l1="${esc(l)}" data-l2="${esc(l2)}"` : ''}${v === '2nd' ? ' aria-pressed="false" aria-label="Second function"' : ''}>${v === 'mode' ? (C.deg ? 'DEG' : 'RAD') : esc(l)}</button>`;
function calcHtml() {
  C.sh = false;
  return `<a class="small calc-back" href="#/tools">← Tools</a><div class="calc" id="calc"><div class="cscr"><div class="ctop"><button type="button" class="ccp" data-act="ccopy" aria-label="Copy result">Copy</button><span class="cmem" id="cmem">${C.mem ? 'M ' + C.mem : ''}</span></div><div class="chist" id="chist">${C.hist.slice(-1).map((h) => `<button data-act="chreuse" data-v="${esc(h.e)}">${esc(h.e)} = ${esc(h.r)}</button>`).join('')}</div><div class="cexp" id="cexp" aria-live="polite">${esc(C.expr) || '0'}</div><div class="cres" id="cres">${C.err ? `<span class="cerr">${esc(C.err)}</span>` : esc(C.shown)}</div></div>
  <div class="ckeys sci">${SCI.map(ckBtn).join('')}</div><div class="ckeys pad">${PAD.map(ckBtn).join('')}<button type="button" class="ck-eq" data-act="ckey" data-free="1" data-v="=" aria-label="Equals">=</button></div></div>`;
}
function cshow() { const e = $('#cexp'); if (!e) return; e.textContent = C.expr || '0'; const r = $('#cres'); r.innerHTML = C.err ? `<span class="cerr">${esc(C.err)}</span>` : esc(C.shown); const m = $('#cmem'); if (m) m.textContent = C.mem ? 'M ' + C.mem : ''; const h = $('#chist'); if (h) h.innerHTML = C.hist.slice(-1).map((x) => `<button data-act="chreuse" data-v="${esc(x.e)}">${esc(x.e)} = ${esc(x.r)}</button>`).join(''); }
function live() { if (!C.expr) { C.shown = ''; C.err = ''; return; } const r = evaluate(C.expr.replace(/Ans/g, '(' + C.ans + ')'), { deg: C.deg }); C.err = ''; C.shown = r.ok ? '= ' + r.text : ''; }
function press(v) {
  if (v === 'C') { C.expr = ''; C.shown = ''; C.err = ''; }
  else if (v === 'DEL') { C.expr = C.expr.replace(/(sin\(|cos\(|tan\(|asin\(|acos\(|atan\(|log\(|ln\(|sqrt\(|cbrt\(|abs\(|exp\(|1\/\(|Ans|.)$/, ''); live(); }
  else if (v === 'mode') { C.deg = !C.deg; const b = $('[data-v=mode]'); if (b) b.textContent = C.deg ? 'DEG' : 'RAD'; live(); }
  else if (v === '=') { if (!C.expr) return; const src = C.expr.replace(/Ans/g, '(' + C.ans + ')'); const r = evaluate(src, { deg: C.deg }); if (r.ok) { C.hist.push({ e: C.expr, r: r.text }); C.ans = r.value; C.expr = r.text.includes('e') ? String(r.value) : r.text; C.shown = ''; C.err = ''; } else { C.err = r.error; C.shown = ''; } }
  else if (v === 'neg') { C.expr = C.expr.startsWith('-') ? C.expr.slice(1) : '-' + C.expr; live(); }
  else if (v === 'MC') C.mem = 0;
  else if (v === 'MR') { C.expr += String(C.mem); live(); }
  else if (v === 'M+' || v === 'M-') { const r = evaluate(C.expr.replace(/Ans/g, '(' + C.ans + ')'), { deg: C.deg }); if (r.ok) C.mem = Number((C.mem + (v === 'M+' ? r.value : -r.value)).toPrecision(12)); }
  else { if (C.err) { C.err = ''; } C.expr += v; live(); }
  cshow();
}
addRoute('/tools/calc', async () => ({ title: 'Calculator', html: calcHtml(), after() { window.__calc = { press }; } }));
function shiftPaint() { $$('#calc [data-l2]').forEach((b) => { b.textContent = C.sh ? b.dataset.l2 : b.dataset.l1; }); const s = $('#calc .ck-sh'); if (s) { s.classList.toggle('on', C.sh); s.setAttribute('aria-pressed', String(C.sh)); } }
acts.ckey = (el) => { const v = el.dataset.v; if (v === '2nd') { C.sh = !C.sh; shiftPaint(); return; } const use = C.sh && el.dataset.v2 ? el.dataset.v2 : v; if (C.sh) { C.sh = false; shiftPaint(); } press(use); };
acts.chreuse = (el) => { C.expr = el.dataset.v; live(); cshow(); };
acts.ccopy = async () => { const r = evaluate(C.expr.replace(/Ans/g, '(' + C.ans + ')'), { deg: C.deg }); const t = r.ok ? r.text : String(C.ans); try { await navigator.clipboard.writeText(t); toast('Copied ' + t); } catch (_) { toast(t); } };
document.addEventListener('keydown', (e) => {
  if (!/#\/tools\/calc/.test(location.hash) || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
  const k = e.key; let v = null;
  if (/^[0-9.]$/.test(k)) v = k; else if (k === '+' || k === '-') v = k; else if (k === '*') v = '×'; else if (k === '/') v = '÷'; else if (k === '(' || k === ')' || k === '%' || k === '^' || k === '!') v = k;
  else if (k === 'Enter' || k === '=') v = '='; else if (k === 'Backspace') v = 'DEL'; else if (k === 'Escape') v = 'C';
  if (v) { e.preventDefault(); press(v); }
});
