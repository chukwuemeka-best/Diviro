// Study helpers on a note: questions, summary, flashcards, explanations, read aloud, and (for teachers) a printable test. Everything is made once by the server and reused.
import * as api from './api.js';
import { esc, ic, acts, $, $$, toast, lsGet, lsSet } from './ui.js';
import { me, sel } from './core.js';
import { pdfText } from './pdf-viewer.js';

if (!document.getElementById('ai-css')) { const l = document.createElement('link'); l.id = 'ai-css'; l.rel = 'stylesheet'; l.href = 'css/ai.css'; document.head.appendChild(l); }
export const isTeacher = () => !!me.profile && (me.profile.role === 'teacher' || me.profile.role === 'admin');
const S = { note: null, tab: 'quiz', quiz: null, cards: null, test: null, speaking: false, rate: 1 };
const box = () => $('#aibox');
const aiCacheKey = (action, extra = {}) => new URL('/_diviro_ai_cache/' + [S.note.id, action, extra.lang || '', extra.term || ''].map(encodeURIComponent).join('/'), location.origin).href;
const call = async (action, extra = {}) => {
  const key = aiCacheKey(action, extra);
  if (navigator.onLine === false && 'caches' in window) {
    const c = await caches.open('diviro-ai');
    const hit = await c.match(key);
    if (hit) return hit.json();
    throw new Error('This result is not saved on this device yet. Connect to the internet once to prepare it for offline use.');
  }
  const result = await api.fn('ai-note', { note_id: S.note.id, action, ...extra });
  try { if ('caches' in window) { const c = await caches.open('diviro-ai'); await c.put(key, new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } })); } } catch (_) { /* local cache is optional */ }
  return result;
};
const loading = (t) => `<p class="muted"><span class="spin"></span>${esc(t)}</p>`;
const errBox = (m) => `<div class="banner ${/not switched on/i.test(m) ? 'info' : 'warn'}">${ic('alert')}<div>${esc(m)}</div></div>`;

export function aiPanel(note) {
  if (!note || (!note.file_path && !note.file_name)) return '';
  return `<div class="card ai"><h4 style="margin:0 0 4px">Learning tools</h4><p class="muted small" style="margin:0 0 10px">Choose how you want to work with this lesson. AI-generated explanations can make mistakes, so check important points with your teacher.</p>
  <div class="tabs"><button class="chip on" data-act="aitab" data-v="quiz">Test yourself</button><button class="chip" data-act="aitab" data-v="summary">Summary</button><button class="chip" data-act="aitab" data-v="cards">Flashcards</button><button class="chip" data-act="aitab" data-v="explain">Explain terms</button><button class="chip" data-act="aitab" data-v="read">Read aloud</button>${isTeacher() ? '<button class="chip" data-act="aitab" data-v="maketest">Make a test</button>' : ''}</div><div id="aibox"></div></div>`;
}
export function aiAfter(note) { stopSpeech(); Object.assign(S, { note, tab: 'quiz', quiz: null, cards: null, test: null }); show('quiz'); flushQuiz(); if (navigator.onLine !== false) { call('summary').catch(() => {}); call('questions').catch(() => {}); call('flashcards').catch(() => {}); } }
export function aiWorkspace(note) { return '<div class="ai-workspace"><div class="ai-welcome"><span class="ai-mark">' + ic('sparkles', 22) + '</span><div><h2>AI Learning Assistant</h2><p>Learn from your school notes, online or offline.</p></div></div>' + aiPanel(note) + '</div>'; }
export async function prefetchAi(note) { const old = S.note; S.note = note; try { await Promise.all([call('summary'), call('questions'), call('flashcards')]); } finally { S.note = old; } }

function show(tab) {
  S.tab = tab; stopSpeech();
  $$('.ai .tabs .chip').forEach((c) => c.classList.toggle('on', c.dataset.v === tab));
  if (tab === 'quiz') return quizHome();
  if (tab === 'summary') return summary();
  if (tab === 'cards') return cardsHome();
  if (tab === 'maketest') return testHome();
  if (tab === 'explain') return explainHome();
  return readHome();
}
acts.aitab = (el) => show(el.dataset.v);

// ----- test yourself -----
function quizHome() {
  box().innerHTML = S.quiz && S.quiz.done ? quizDone() : S.quiz ? quizQ() : `<p class="muted small">8 questions made from this note. Everyone sees the same questions.</p><button class="btn" data-act="aiq">Start the test</button>`;
}
acts.aiq = async () => {
  box().innerHTML = loading('Preparing your questions…');
  try { const r = await call('questions'); S.quiz = { qs: r.content.questions, i: 0, score: 0, picked: null, done: false, log: [] }; quizHome(); }
  catch (e) { box().innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aiq">Try again</button>'; }
};
function quizQ() {
  const q = S.quiz.qs[S.quiz.i]; const p = S.quiz.picked; const L = 'ABCD';
  return `<div class="prog"><i style="width:${Math.round((S.quiz.i / S.quiz.qs.length) * 100)}%"></i></div><small class="muted">Question ${S.quiz.i + 1} of ${S.quiz.qs.length}</small><div class="qq">${esc(q.q)}</div>
  ${q.options.map((o, k) => `<button class="opt ${p === null ? '' : k === q.answer ? 'right' : k === p ? 'wrong' : ''}" ${p === null ? '' : 'disabled'} data-act="aians" data-k="${k}"><b>${L[k]}.</b> ${esc(o)}</button>`).join('')}
  ${p !== null ? `<div class="why"><b>${p === q.answer ? 'Correct!' : 'Not quite.'}</b> ${esc(q.why || '')}</div><button class="btn" data-act="ainext">${S.quiz.i + 1 < S.quiz.qs.length ? 'Next question' : 'See my score'}</button>` : ''}`;
}
acts.aians = (el) => { if (!S.quiz || S.quiz.picked !== null) return; const k = Number(el.dataset.k); S.quiz.picked = k; const right = k === S.quiz.qs[S.quiz.i].answer; if (right) S.quiz.score++; (S.quiz.log = S.quiz.log || []).push({ q: S.quiz.qs[S.quiz.i].q, wrong: !right }); box().innerHTML = quizQ(); };
acts.ainext = () => { if (S.quiz.i + 1 < S.quiz.qs.length) { S.quiz.i++; S.quiz.picked = null; } else { S.quiz.done = true; sendQuiz(S.note.id, S.quiz.log || []); } quizHome(); };
const quizDone = () => { const n = S.quiz.qs.length, s = S.quiz.score; return `<div class="center" style="padding:8px 0"><h2 style="margin:0">${s} / ${n}</h2><p class="muted">${s === n ? 'Perfect!' : s >= n * .7 ? 'Very good!' : s >= n * .5 ? 'Good try. Read the material again and retry.' : 'Read the material again, then try once more.'}</p><button class="btn" data-act="airetry">Try again</button></div>`; };
acts.airetry = () => { S.quiz = { ...S.quiz, i: 0, score: 0, picked: null, done: false, log: [] }; quizHome(); };

// ----- summary -----
async function summary() {
  box().innerHTML = loading('Reading the note…');
  try { const r = await call('summary'); if (S.tab === 'summary') box().innerHTML = `<div class="txt">${esc(r.content.summary)}</div>`; }
  catch (e) { if (S.tab === 'summary') box().innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aisum">Try again</button>'; }
}
acts.aisum = () => summary();

// ----- results sent to the school (anonymous: no names, only which questions were missed) -----
async function sendQuiz(noteId, log) {
  if (!log.length) return;
  const items = log.slice(0, 12).map((x) => ({ q: String(x.q).slice(0, 300), wrong: !!x.wrong }));
  try { if (navigator.onLine === false) throw new Error('offline'); await api.rpc('record_quiz', { p_note: noteId, p_items: items }); }
  catch (_) { const q = lsGet('quizq', []); q.push({ n: noteId, i: items }); lsSet('quizq', q.slice(-30)); }
}
async function flushQuiz() {
  const q = lsGet('quizq', []); if (!q.length || navigator.onLine === false) return;
  lsSet('quizq', []); const keep = [];
  for (const x of q) { try { await api.rpc('record_quiz', { p_note: x.n, p_items: x.i }); } catch (_) { keep.push(x); } }
  if (keep.length) lsSet('quizq', keep);
}

// ----- flashcards -----
function cardsHome() {
  const c = S.cards;
  if (!c) { box().innerHTML = '<p class="muted small">Key terms from this note. Tap a card to see the meaning. They are saved on this device after the first time.</p><button class="btn" data-act="aicards">Start flashcards</button>'; return; }
  const x = c.list[c.i];
  box().innerHTML = `<div class="prog"><i style="width:${Math.round(((c.i + 1) / c.list.length) * 100)}%"></i></div><small class="muted">Card ${c.i + 1} of ${c.list.length}</small>
  <button class="fcard${c.flip ? ' flip' : ''}" data-act="aiflip" aria-label="Flip card"><small>${c.flip ? 'Meaning' : 'Term'}</small><span>${esc(c.flip ? x.meaning : x.term)}</span></button>
  <div class="row" style="margin-top:10px"><button class="btn ghost" data-act="aicprev" ${c.i === 0 ? 'disabled' : ''}>Back</button>${c.i + 1 < c.list.length ? '<button class="btn" data-act="aicnext">Next</button>' : '<button class="btn" data-act="aicards" data-again="1">Start again</button>'}<button class="btn ghost" data-act="aicshuf">Shuffle</button></div>`;
}
acts.aicards = async () => {
  box().innerHTML = loading('Making your flashcards…');
  try { const r = await call('flashcards'); S.cards = { list: r.content.cards, i: 0, flip: false }; if (S.tab === 'cards') cardsHome(); }
  catch (e) { if (S.tab === 'cards') box().innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aicards">Try again</button>'; }
};
acts.aiflip = () => { if (S.cards) { S.cards.flip = !S.cards.flip; cardsHome(); } };
acts.aicnext = () => { if (S.cards && S.cards.i + 1 < S.cards.list.length) { S.cards.i++; S.cards.flip = false; cardsHome(); } };
acts.aicprev = () => { if (S.cards && S.cards.i > 0) { S.cards.i--; S.cards.flip = false; cardsHome(); } };
acts.aicshuf = () => { if (!S.cards) return; const l = S.cards.list.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } S.cards = { list: l, i: 0, flip: false }; cardsHome(); };

// ----- make a test (teachers) -----
function testHome() {
  if (!isTeacher()) { box().innerHTML = errBox('Only teachers can make a test.'); return; }
  box().innerHTML = '<p class="muted small">Make a printable test paper from this note, with a marking scheme for you. Students do not see it.</p><button class="btn" data-act="aitest">Make a test</button><div id="aitestout">' + (S.test ? testPaper(S.test, true) : '') + '</div>';
}
const L4 = 'ABCD';
function testPaper(t, withKey) {
  const a = t.sectionA.map((q, i) => `<div class="tq"><b>${i + 1}.</b> ${esc(q.q)}<div class="to">${q.options.map((o, k) => `<div>${L4[k]}. ${esc(o)}</div>`).join('')}</div></div>`).join('');
  const b = t.sectionB.map((q, i) => `<div class="tq"><b>${t.sectionA.length + i + 1}.</b> ${esc(q.q)} <i>(${q.marks} mark${q.marks === 1 ? '' : 's'})</i></div>`).join('');
  const total = t.sectionA.length + t.sectionB.reduce((n, q) => n + q.marks, 0);
  const key = withKey ? `<div class="tkey"><h4>Marking scheme</h4><p><b>Section A:</b> ${t.sectionA.map((q, i) => `${i + 1}${L4[q.answer]}`).join(', ')}</p>${t.sectionB.map((q, i) => `<p><b>${t.sectionA.length + i + 1}.</b> (${q.marks}) ${esc(q.scheme)}</p>`).join('')}</div>` : '';
  return `<div class="tpaper"><h3>${esc(t.title || 'Test')}</h3><p class="muted small">${esc((sel && sel.name) || '')} · ${esc(S.note.subject || '')} · ${esc(S.note.class_level || '')} · Time: ${esc(t.time)} · Total: ${total} marks</p><p><i>${esc(t.instructions || '')}</i></p><h4>Section A</h4>${a}<h4>Section B</h4>${b}</div>${key}
  <div class="row" style="margin:10px 0 0"><button class="btn" data-act="aitprint">Print test</button><button class="btn" data-act="aitprint" data-key="1">Print with marking scheme</button><button class="btn ghost" data-act="aitest" data-fresh="1">Make a different test</button></div>`;
}
acts.aitest = async (el) => {
  const out = $('#aitestout'); if (!out) return; out.innerHTML = loading('Writing the test… this can take a little while.');
  try { const r = await call('test', el && el.dataset && el.dataset.fresh ? { fresh: true } : {}); S.test = r.content; if (S.tab === 'maketest') out.innerHTML = testPaper(S.test, true); }
  catch (e) { out.innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aitest">Try again</button>'; }
};
acts.aitprint = (el) => {
  if (!S.test) return;
  document.querySelectorAll('.tprint').forEach((n) => n.remove());
  const d = document.createElement('div'); d.className = 'tprint'; d.innerHTML = testPaper(S.test, !!(el && el.dataset && el.dataset.key)).replace(/<div class="row"[\s\S]*$/, '');
  document.body.appendChild(d); document.body.classList.add('printing-test');
  const done = () => { document.body.classList.remove('printing-test'); d.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
};

// ----- weak topics (teachers, from anonymous practice results) -----
export async function weakTopics(schoolId) {
  if (!isTeacher() || !schoolId) return '';
  const rows = await api.rpc('quiz_report', { p_school: schoolId });
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r.runs > 0);
  if (!list.length) return '<section class="ai-note-list" style="margin-top:14px"><h3>Weak topics</h3><p class="muted small">When students practise a note, the questions they find hard will show here. No names are recorded.</p></section>';
  return '<section class="ai-note-list" style="margin-top:14px"><h3>Weak topics</h3><p class="muted small">From student practice. No names are recorded.</p>' + list.map((r) => `<div class="wt-row"><b>${esc(r.title || 'Note')}</b><small>${esc([r.subject, r.class_level].filter(Boolean).join(' • '))} · ${r.runs} practice${r.runs === 1 ? '' : 's'} · average ${Math.round(r.avg_pct || 0)}%</small>${(r.weak || []).map((w) => `<div class="wt-q">${esc(w.q)} <span>${Math.round((w.wrong / w.tries) * 100)}% missed</span></div>`).join('')}</div>`).join('') + '</section>';
}

// ----- explain difficult terms -----
function explainHome() {
  box().innerHTML = `<p class="muted small">Enter a word or concept from this lesson. Explanations are saved on this device after they are prepared online.</p><label class="fld">Word or term<input class="in" id="aiexplainterm" maxlength="120" placeholder="e.g. Photosynthesis"></label><button class="btn" data-act="aiexplain">Explain this term</button><div id="aiexplainout"></div>`;
}
acts.aiexplain = async () => {
  const input = $('#aiexplainterm'); const term = (input && input.value || '').trim(); const out = $('#aiexplainout');
  if (!term) { toast('Enter a word or term first.', 'err'); return; }
  out.innerHTML = loading('Explaining ' + term + '…');
  try { const r = await call('explain', { term }); out.innerHTML = '<div class="txt">' + esc(r.content.explanation) + '</div>'; }
  catch (e) { out.innerHTML = errBox(e.message); }
};

// ----- read aloud -----
function readHome() {
  if (!('speechSynthesis' in window)) { box().innerHTML = errBox('This browser cannot read aloud. Try Chrome on your phone.'); return; }
  box().innerHTML = `<p class="muted small">The note is read to you in a voice on your device.</p><div class="row"><button class="btn" data-act="airead">${ic('spk', 18)} Read the note</button><button class="btn ghost" data-act="aistop">Stop</button></div><label class="fld" style="margin-top:10px">Speed<select class="in" data-ai-rate><option value="0.8">Slow</option><option value="1" selected>Normal</option><option value="1.25">Fast</option></select></label><div id="aireadout"></div>`;
  $('[data-ai-rate]').addEventListener('change', (e) => { S.rate = Number(e.target.value); });
}
// Text for reading aloud: taken from the file on this device when possible (works offline); the AI is only the fallback.
async function localText(n) {
  const name = n.file_name || n.file_path || ''; let buf = null;
  try { if ('caches' in window) { const c = await caches.open('diviro-files'); const r = await c.match('/_saved/' + n.id); if (r) buf = await r.arrayBuffer(); } } catch (_) { /* ignore */ }
  if (!buf) { const r = await fetch(await api.fileUrl(n.file_path)); if (!r.ok) throw new Error('download'); buf = await r.arrayBuffer(); }
  if (/\.pdf$/i.test(name)) return pdfText(buf);
  if (/\.(txt|md|csv)$/i.test(name)) return new TextDecoder().decode(buf);
  return '';
}
acts.airead = async () => {
  const out = $('#aireadout'); out.innerHTML = loading('Getting the text…');
  let text = '';
  try { text = (await localText(S.note)).trim(); } catch (_) { /* fall back to AI */ }
  if (text.length < 20) {
    try { text = (await call('text')).content.text; } catch (e) { out.innerHTML = errBox(navigator.onLine === false ? 'You are offline. Save this note for offline use first, then Read aloud works without internet.' : e.message); return; }
  }
  out.innerHTML = `<div class="txt" style="margin-top:10px">${esc(text)}</div>`; speak(text, 'en-NG');
};
acts.aistop = () => stopSpeech();
function stopSpeech() { try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (_) { /* ignore */ } S.speaking = false; }
function speak(text, lang) {
  if (!('speechSynthesis' in window)) { toast('This browser cannot read aloud', 'err'); return; }
  stopSpeech();
  const voices = speechSynthesis.getVoices();
  const pick = voices.find((v) => v.lang === lang) || voices.find((v) => v.lang.startsWith(lang.slice(0, 2))) || voices.find((v) => v.lang.startsWith('en'));
  if (!voices.some((v) => v.lang.startsWith(lang.slice(0, 2))) && !lang.startsWith('en')) toast('No ' + lang + ' voice on this device. The closest voice is used.');
  const parts = String(text).replace(/\s+/g, ' ').match(/[^.!?\n]+[.!?]?\s*/g) || [text];
  const chunks = []; let cur = '';
  for (const p of parts) { if ((cur + p).length > 180) { if (cur) chunks.push(cur); cur = p; } else cur += p; }
  if (cur) chunks.push(cur);
  S.speaking = true;
  chunks.forEach((c) => { const u = new SpeechSynthesisUtterance(c); u.lang = pick ? pick.lang : lang; if (pick) u.voice = pick; u.rate = S.rate; speechSynthesis.speak(u); });
}
