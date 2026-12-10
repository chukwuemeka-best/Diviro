// On-device tools: Notes writer and Scientific calculator. Notes stay on this device.
import { addRoute, me, rerender } from './core.js';
import { esc, ic, acts, toast, confirmBox, lsGet, lsSet, $, $$ } from './ui.js';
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
  catch (_) { lsSet('notes-fallback', (lsGet('notes-fallback', []) || []).filter((n) => n.id !== id)); }
}
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return (d.innerText || d.textContent || '').replace(/\\s+/g, ' ').trim(); };
export function clean(html) {
  const d = document.createElement('div'); d.innerHTML = String(html || '');
  d.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,svg').forEach((e) => e.remove());
  d.querySelectorAll('*').forEach((e) => { for (const a of [...e.attributes]) { const k = a.name.toLowerCase(); if (k.startsWith('on') || k === 'style' && /expression|url\\(|javascript/i.test(a.value) || (k === 'href' || k === 'src') && /^\\s*javascript:/i.test(a.value)) e.removeAttribute(a.name); } });
  return d.innerHTML;
}
const titleOf = (n) => (String(n.title || '').trim() || plain(n.html).slice(0, 60) || 'Untitled note');
const dateOf = (t) => new Date(t).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
let cur = null; let list = []; let q = ''; let saveT = null; let rootEl = null;

function listHtml() {
  const v = q.trim().toLowerCase();
  const rows = list.filter((n) => !v || (titleOf(n) + ' ' + plain(n.html)).toLowerCase().includes(v)).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at);
  return rows.length ? rows.map((n) => `<button class="nrow${cur && cur.id === n.id ? ' on' : ''}" data-act="nopen" data-id="${esc(n.id)}"><b>${n.pin ? '📌 ' : ''}${esc(titleOf(n))}</b><small class="muted">${dateOf(n.at)} · ${esc(plain(n.html).slice(0, 65) || 'No content yet')}</small></button>`).join('') : `<div class="empty"><p class="muted">${list.length ? 'No note matches.' : 'No notes yet. Create your first note.'}</p></div>`;
}
const TB = (cmd, label, hint) => `<button type="button" class="tb" data-cmd="${cmd}" title="${hint}" aria-label="${hint}">${label}</button>`;
function editorHtml() {
  if (!cur) return `<div class="nwelcome"><div class="nwelcome-icon">✎</div><h2>Your writing space</h2><p>Create a note, lesson material, story or personal document.</p><button class="btn" data-act="nnew">${ic('plus',16)} Create a note</button></div>`;
  return `<div class="ebar"><button class="btn s ghost nback" data-act="nlist">← All notes</button><span class="nsaved" id="nsaved" aria-live="polite">Saved on this device</span><span class="grow"></span><button class="btn s ghost" data-act="npin">${cur.pin ? 'Unpin' : 'Pin'}</button><button class="btn s ghost" data-act="nprint">${ic('print',16)} Print</button><button class="btn s ghost" data-act="ndoc">Download</button><button class="btn s ghost" data-act="ndel">${ic('trash',16)}</button></div>
  <div class="nformat">
    <div class="tbar">
      <select class="nselect" id="nblock" aria-label="Text style"><option value="P">Paragraph</option><option value="H1">Title</option><option value="H2">Heading</option><option value="H3">Subheading</option><option value="BLOCKQUOTE">Quote</option></select>
      ${TB('bold','<b>B</b>','Bold')}${TB('italic','<i>I</i>','Italic')}${TB('underline','<u>U</u>','Underline')}${TB('strikeThrough','S̶','Strikethrough')}
      <span class="ntool-sep"></span>${TB('justifyLeft','☰','Align left')}${TB('justifyCenter','≡','Centre')}${TB('justifyRight','☷','Align right')}
      <span class="ntool-sep"></span>${TB('insertUnorderedList','• List','Bulleted list')}${TB('insertOrderedList','1. List','Numbered list')}${TB('check','☑','Checklist')}${TB('indent','⇥','Indent')}${TB('outdent','⇤','Outdent')}
      <span class="ntool-sep"></span>${TB('undo','↶','Undo')}${TB('redo','↷','Redo')}
      <label class="ncolor" title="Text colour">A<input type="color" id="ntextcolor" value="#202938" aria-label="Text colour"></label>
      <label class="ncolor nhighlight" title="Highlight">▰<input type="color" id="nhighlight" value="#fff1a8" aria-label="Highlight colour"></label>
    </div>
    <div class="tbar tbar-secondary">
      <label class="nfont-label">Font <select class="nselect" id="nfont"><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="'Times New Roman'">Times New Roman</option><option value="Verdana">Verdana</option><option value="Tahoma">Tahoma</option></select></label>
      <label class="nfont-label">Size <select class="nselect" id="nsize"><option value="3">12 pt</option><option value="4" selected>14 pt</option><option value="5">18 pt</option><option value="6">24 pt</option><option value="7">32 pt</option></select></label>
      ${TB('hr','— Divider','Insert divider')}${TB('link','↗ Link','Insert link')}${TB('table','▦ Table','Insert table')}
    </div>
  </div>
  <div class="npaper-wrap"><div class="npaper"><input class="ntitle" id="ntitle" placeholder="Untitled document" value="${esc(cur.title || '')}" maxlength="160" aria-label="Document title"><input class="in hf nhead" id="nhead" placeholder="Optional header" value="${esc(cur.head || '')}" maxlength="120">
  <div id="ned" class="ned" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Document content" spellcheck="true" data-placeholder="Start writing…">${cur.html || ''}</div>
  <input class="in hf nfoot" id="nfoot" placeholder="Optional footer" value="${esc(cur.foot || '')}" maxlength="120">
  <div class="nwordcount" id="nwordcount">0 words · 0 characters</div></div></div>`;
}
function paint(root) {
  rootEl = root;
  root.innerHTML = `<div class="nwrap${cur ? ' editing' : ''}"><aside class="nside"><div class="nside-head"><div><h3>My Notes</h3><p class="muted small">Your personal writing space</p></div><button class="btn s" data-act="nnew">${ic('plus',16)} New note</button></div><input class="in nq" id="nq" placeholder="Search titles and notes" value="${esc(q)}" autocomplete="off"><div id="nlist">${listHtml()}</div><p class="nlocal-note"> <span>●</span> Stored privately on this device</p></aside><main class="nmain" id="nmain">${editorHtml()}</main></div><div id="nprint" class="nprint" aria-hidden="true"></div>`;
  wire(root);
}
function updateCounts() {
  const e=$('#ned'); const c=$('#nwordcount'); if(!e||!c)return;
  const t=plain(e.innerHTML); c.textContent=`${t ? t.split(/\\s+/).length : 0} words · ${t.length} characters`;
}
function snapshot() {
  const e=$('#ned'); if(e&&cur) cur.html=clean(e.innerHTML);
  if(cur) { cur.title=($('#ntitle')||{}).value||''; cur.head=($('#nhead')||{}).value||''; cur.foot=($('#nfoot')||{}).value||''; }
  return cur;
}
function saveNow() {
  if(!cur)return Promise.resolve(); clearTimeout(saveT); snapshot(); cur.at=Date.now();
  const status=$('#nsaved'); if(status)status.textContent='Saving…';
  return putNote(cur).then(()=>{const i=list.findIndex(x=>x.id===cur.id);if(i>=0)list[i]=cur;const l=$('#nlist');if(l)l.innerHTML=listHtml();const s=$('#nsaved');if(s)s.textContent='Saved on this device';});
}
function save() { if(!cur)return; clearTimeout(saveT); const s=$('#nsaved');if(s)s.textContent='Unsaved changes'; saveT=setTimeout(saveNow,500); updateCounts(); }
function command(cmd,value) {
  const e=$('#ned');if(!e)return;e.focus();
  if(cmd==='check') document.execCommand('insertHTML',false,'<div class="ck" contenteditable="false">☐ <span>Checklist item</span></div><p><br></p>');
  else if(cmd==='hr')document.execCommand('insertHorizontalRule');
  else if(cmd==='link'){const u=prompt('Enter the web address');if(u&&/^https?:\\/\\//i.test(u))document.execCommand('createLink',false,u);}
  else if(cmd==='table')document.execCommand('insertHTML',false,'<table class="ndoc-table"><tbody><tr><td> </td><td> </td></tr><tr><td> </td><td> </td></tr></tbody></table><p><br></p>');
  else document.execCommand(cmd,false,value||null);
  save();
}
function wire(root) {
  const qi=$('#nq',root);if(qi)qi.addEventListener('input',()=>{q=qi.value;$('#nlist').innerHTML=listHtml();});
  const ed=$('#ned',root);
  if(ed){
    ed.addEventListener('input',save);ed.addEventListener('blur',save);
    ed.addEventListener('paste',(e)=>{e.preventDefault();const t=e.clipboardData||window.clipboardData;const h=t.getData('text/html');document.execCommand('insertHTML',false,h?clean(h):esc(t.getData('text/plain')).replace(/\\n/g,'<br>'));});
    ed.addEventListener('click',(e)=>{const c=e.target.closest&&e.target.closest('.ck');if(c){c.classList.toggle('done');c.textContent=c.classList.contains('done')?'☑ ':'☐ ';save();}});
    updateCounts();
  }
  ['ntitle','nhead','nfoot'].forEach(id=>{const i=$('#'+id,root);if(i)i.addEventListener('input',save);});
  $$('.tb',root).forEach(b=>{b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>command(b.dataset.cmd));});
  const block=$('#nblock',root);if(block)block.addEventListener('change',()=>command('formatBlock',block.value));
  const font=$('#nfont',root);if(font)font.addEventListener('change',()=>command('fontName',font.value));
  const size=$('#nsize',root);if(size)size.addEventListener('change',()=>command('fontSize',size.value));
  const color=$('#ntextcolor',root);if(color)color.addEventListener('input',()=>command('foreColor',color.value));
  const hi=$('#nhighlight',root);if(hi)hi.addEventListener('input',()=>command('hiliteColor',hi.value));
}
async function openNotes(root){list=await allNotes();paint(root);}
addRoute('/tools/notes',async()=>({title:'Notes',wide:true,html:`<a class="small" href="#/tools">← Tools</a><div id="nroot" class="notes-root"></div>`,after(){cur=null;q='';openNotes($('#nroot'));}}));
const root=()=>$('#nroot');
acts.nnew=async()=>{await saveNow();cur={id:uid(),title:'',html:'',head:'',foot:'',pin:false,at:Date.now()};list.push(cur);await putNote(cur);paint(root());$('#ntitle')?.focus();};
acts.nopen=async(el)=>{await saveNow();cur=list.find(n=>n.id===el.dataset.id)||null;paint(root());};
acts.nlist=async()=>{await saveNow();cur=null;paint(root());};
acts.npin=async()=>{if(!cur)return;cur.pin=!cur.pin;await saveNow();paint(root());};
acts.ndel=async()=>{if(!cur)return;if(!(await confirmBox({title:'Delete this note?',msg:'It is removed from this device for good.',ok:'Delete',danger:true})))return;clearTimeout(saveT);await delNote(cur.id);list=list.filter(n=>n.id!==cur.id);cur=null;paint(root());toast('Note deleted');};
acts.nprint=()=>{const n=snapshot();if(!n)return;const p=$('#nprint');p.innerHTML=`<h1>${esc(titleOf(n))}</h1>${n.head?`<div class="ph">${esc(n.head)}</div>`:''}<div class="pb">${clean(n.html)}</div>${n.foot?`<div class="pf">${esc(n.foot)}</div>`:''}`;document.body.classList.add('printing-note');setTimeout(()=>{window.print();setTimeout(()=>document.body.classList.remove('printing-note'),500);},80);};
function dl(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
acts.ndoc=async()=>{const n=await saveNow();if(!n)return;const suggested=titleOf(n).normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,'').replace(/[/:*?"<>|]/g,'-').replaceAll(String.fromCharCode(92),'-').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'').slice(0,90)||'My Diviro Note';const entered=window.prompt('What would you like to name this file?',suggested);if(entered===null)return;const nm=entered.normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,'').replace(/[/:*?"<>|]/g,'-').replaceAll(String.fromCharCode(92),'-').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'').slice(0,90);if(!nm){toast('Please enter a file name');return;}const filename=/\.doc$/i.test(nm)?nm:nm+'.doc';const html=\`<!doctype html><html><head><meta charset="utf-8"><title>\${esc(titleOf(n))}</title><style>body{font:14pt/1.65 Arial,sans-serif;max-width:800px;margin:40px auto;padding:0 24px}h1{font-size:24pt}table{border-collapse:collapse;width:100%}td{border:1px solid #999;padding:8px}</style></head><body><h1>\${esc(titleOf(n))}</h1>\${n.head?\`<p><b>\${esc(n.head)}</b></p>\`:''}\${clean(n.html)}\${n.foot?\`<p><small>\${esc(n.foot)}</small></p>\`:''}</body></html>\`;dl(filename,html,'application/msword');toast('Downloaded: '+filename);};

// ---------- calculator ----------
const KEYS = [
  ['mode', 'DEG', 'fn'], ['sin(', 'sin', 'fn'], ['cos(', 'cos', 'fn'], ['tan(', 'tan', 'fn'], ['C', 'C', 'clr'],
  ['asin(', 'sin⁻¹', 'fn'], ['acos(', 'cos⁻¹', 'fn'], ['atan(', 'tan⁻¹', 'fn'], ['DEL', '⌫', 'clr'], ['%', '%', 'fn'],
  ['log(', 'log', 'fn'], ['ln(', 'ln', 'fn'], ['sqrt(', '√', 'fn'], ['cbrt(', '∛', 'fn'], ['!', 'x!', 'fn'],
  ['^2', 'x²', 'fn'], ['^', 'xʸ', 'fn'], ['1/(', '1/x', 'fn'], ['abs(', '|x|', 'fn'], ['exp(', 'eˣ', 'fn'],
  ['(', '(', 'fn'], [')', ')', 'fn'], ['π', 'π', 'fn'], ['e', 'e', 'fn'], ['Ans', 'Ans', 'fn'],
  ['7', '7', 'n'], ['8', '8', 'n'], ['9', '9', 'n'], ['÷', '÷', 'op'], ['MC', 'MC', 'mem'],
  ['4', '4', 'n'], ['5', '5', 'n'], ['6', '6', 'n'], ['×', '×', 'op'], ['MR', 'MR', 'mem'],
  ['1', '1', 'n'], ['2', '2', 'n'], ['3', '3', 'n'], ['-', '−', 'op'], ['M+', 'M+', 'mem'],
  ['0', '0', 'n'], ['.', '.', 'n'], ['neg', '±', 'n'], ['+', '+', 'op'], ['M-', 'M−', 'mem'],
];
let C = { expr: '', deg: true, ans: 0, mem: 0, hist: [], shown: '', err: '' };
function calcHtml() {
  return `<a class="small" href="#/tools">← Tools</a><div class="calc-shell"><div class="calc" id="calc"><div class="cscr"><div class="chist" id="chist">${C.hist.slice(-3).map((h) => `<button data-act="chreuse" data-v="${esc(h.e)}">${esc(h.e)} = ${esc(h.r)}</button>`).join('')}</div><div class="cexp" id="cexp" aria-live="polite">${esc(C.expr) || '0'}</div><div class="cres" id="cres">${C.err ? `<span class="cerr">${esc(C.err)}</span>` : esc(C.shown)}</div></div>
  <div class="ckeys">${KEYS.map(([v, l, k]) => `<button type="button" class="ck-${k}" data-act="ckey" data-v="${esc(v)}">${v === 'mode' ? (C.deg ? 'DEG' : 'RAD') : esc(l)}</button>`).join('')}<button type="button" class="ck-eq" data-act="ckey" data-v="=">=</button></div><div class="row ctools"><button class="btn s ghost" data-act="ccopy">Copy result</button><span class="muted small grow" id="cmem">${C.mem ? 'Memory: ' + C.mem : ''}</span></div></div></div>`;
}
function cshow() { const e = $('#cexp'); if (!e) return; e.textContent = C.expr || '0'; const r = $('#cres'); r.innerHTML = C.err ? `<span class="cerr">${esc(C.err)}</span>` : esc(C.shown); const m = $('#cmem'); if (m) m.textContent = C.mem ? 'Memory: ' + C.mem : ''; const h = $('#chist'); if (h) h.innerHTML = C.hist.slice(-3).map((x) => `<button data-act="chreuse" data-v="${esc(x.e)}">${esc(x.e)} = ${esc(x.r)}</button>`).join(''); }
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
addRoute('/tools/calc', async () => ({ title: 'Calculator', wide: true, html: calcHtml(), after() { window.__calc = { press }; } }));
acts.ckey = (el) => press(el.dataset.v);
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
