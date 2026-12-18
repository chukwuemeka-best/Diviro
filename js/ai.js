// Study helpers on a note: questions, summary, translation and read aloud. Everything is made once by the server and reused.
import * as api from './api.js';
import { esc, ic, acts, $, $$, toast } from './ui.js';
import { reqSheet } from './extras.js';
import { pdfText } from './pdf-viewer.js';

if (!document.getElementById('ai-css')) { const l = document.createElement('link'); l.id = 'ai-css'; l.rel = 'stylesheet'; l.href = 'css/ai.css'; document.head.appendChild(l); }
export const AI_LANGS = [['Yoruba', 'yo-NG'], ['Igbo', 'ig-NG'], ['Hausa', 'ha-NG'], ['French', 'fr-FR'], ['English', 'en-NG']];
const S = { note: null, tab: 'quiz', quiz: null, tr: null, trLang: '', speaking: false, rate: 1 };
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
  <div class="tabs"><button class="chip on" data-act="aitab" data-v="quiz">Test yourself</button><button class="chip" data-act="aitab" data-v="summary">Summary</button><button class="chip" data-act="aitab" data-v="translate">Translate</button><button class="chip" data-act="aitab" data-v="explain">Explain terms</button><button class="chip" data-act="aitab" data-v="read">Read aloud</button></div><div id="aibox"></div></div>`;
}
export function aiAfter(note) { stopSpeech(); Object.assign(S, { note, tab: 'quiz', quiz: null, tr: null, trLang: '' }); show('quiz'); if (navigator.onLine !== false) { call('summary').catch(() => {}); call('questions').catch(() => {}); } }
export function aiWorkspace(note) { return '<div class="ai-workspace"><div class="ai-welcome"><span class="ai-mark">' + ic('sparkles', 22) + '</span><div><h2>AI Learning Assistant</h2><p>Learn from your school notes, online or offline.</p></div></div>' + aiPanel(note) + '</div>'; }
export async function prefetchAi(note) { const old = S.note; S.note = note; try { await Promise.all([call('summary'), call('questions')]); } finally { S.note = old; } }

function show(tab) {
  S.tab = tab; stopSpeech();
  $$('.ai .tabs .chip').forEach((c) => c.classList.toggle('on', c.dataset.v === tab));
  if (tab === 'quiz') return quizHome();
  if (tab === 'summary') return summary();
  if (tab === 'translate') return translateHome();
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
  try { const r = await call('questions'); S.quiz = { qs: r.content.questions, i: 0, score: 0, picked: null, done: false }; quizHome(); }
  catch (e) { box().innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aiq">Try again</button>'; }
};
function quizQ() {
  const q = S.quiz.qs[S.quiz.i]; const p = S.quiz.picked; const L = 'ABCD';
  return `<div class="prog"><i style="width:${Math.round((S.quiz.i / S.quiz.qs.length) * 100)}%"></i></div><small class="muted">Question ${S.quiz.i + 1} of ${S.quiz.qs.length}</small><div class="qq">${esc(q.q)}</div>
  ${q.options.map((o, k) => `<button class="opt ${p === null ? '' : k === q.answer ? 'right' : k === p ? 'wrong' : ''}" ${p === null ? '' : 'disabled'} data-act="aians" data-k="${k}"><b>${L[k]}.</b> ${esc(o)}</button>`).join('')}
  ${p !== null ? `<div class="why"><b>${p === q.answer ? 'Correct!' : 'Not quite.'}</b> ${esc(q.why || '')}</div><button class="btn" data-act="ainext">${S.quiz.i + 1 < S.quiz.qs.length ? 'Next question' : 'See my score'}</button>` : ''}`;
}
acts.aians = (el) => { if (!S.quiz || S.quiz.picked !== null) return; const k = Number(el.dataset.k); S.quiz.picked = k; if (k === S.quiz.qs[S.quiz.i].answer) S.quiz.score++; box().innerHTML = quizQ(); };
acts.ainext = () => { if (S.quiz.i + 1 < S.quiz.qs.length) { S.quiz.i++; S.quiz.picked = null; } else S.quiz.done = true; quizHome(); };
const quizDone = () => { const n = S.quiz.qs.length, s = S.quiz.score; return `<div class="center" style="padding:8px 0"><h2 style="margin:0">${s} / ${n}</h2><p class="muted">${s === n ? 'Perfect!' : s >= n * .7 ? 'Very good!' : s >= n * .5 ? 'Good try. Read the material again and retry.' : 'Read the material again, then try once more.'}</p><button class="btn" data-act="airetry">Try again</button></div>`; };
acts.airetry = () => { S.quiz = { ...S.quiz, i: 0, score: 0, picked: null, done: false }; quizHome(); };

// ----- summary -----
async function summary() {
  box().innerHTML = loading('Reading the note…');
  try { const r = await call('summary'); if (S.tab === 'summary') box().innerHTML = `<div class="txt">${esc(r.content.summary)}</div>`; }
  catch (e) { if (S.tab === 'summary') box().innerHTML = errBox(e.message) + '<button class="btn s ghost" data-act="aisum">Try again</button>'; }
}
acts.aisum = () => summary();

// ----- translate -----
function translateHome() {
  box().innerHTML = `<p class="muted small">Choose a language. Each translation is made once and saved for everyone.</p><div class="chips">${AI_LANGS.map(([l]) => `<button class="chip${S.trLang === l ? ' on' : ''}" data-act="aitr" data-l="${l}">${l}</button>`).join('')}</div><button class="btn s ghost" data-act="aireqlang" style="margin-top:8px">Request a language</button><div id="aitrout">${S.tr ? trHtml() : ''}</div>`;
}
const trHtml = () => `<div class="txt">${esc(S.tr.text)}</div>${S.tr.partial ? '<p class="muted small">Only the first part of a long note was translated.</p>' : ''}<div class="row" style="margin-top:10px"><button class="btn s" data-act="aispeaktr">${ic('spk', 16)} Read this aloud</button></div>`;
acts.aireqlang = () => reqSheet('language', 'Request a language', 'Which language should DIVIRO add?');
acts.aitr = async (el) => {
  const l = el.dataset.l; S.trLang = l; S.tr = null; translateHome(); $('#aitrout').innerHTML = loading('Translating to ' + l + '… this can take a little while the first time.');
  try { const r = await call('translate', { lang: l }); if (S.trLang === l) { S.tr = r.content; $('#aitrout').innerHTML = trHtml(); } }
  catch (e) { if (S.trLang === l) $('#aitrout').innerHTML = errBox(e.message); }
};
acts.aispeaktr = () => { if (S.tr) speak(S.tr.text, (AI_LANGS.find((x) => x[0] === S.trLang) || [])[1] || 'en-NG'); };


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
