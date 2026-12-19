import { handle, validate, parseJson } from '../supabase/functions/ai-note/index.ts';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const NOTE = '11111111-2222-3333-4444-555555555555', SCH = 'aaaaaaaa-2222-3333-4444-555555555555';
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc' };
const req = (b, auth = 'Bearer t') => new Request('https://f.test', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(b) });
const res = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
const Q = { questions: [1, 2, 3, 4].map((i) => ({ q: 'Q' + i, options: ['a', 'b', 'c', 'd'], answer: i % 4, why: 'because' })) };
function mk({ providers = [{ id: 'p1', kind: 'gemini', model: 'gm', api_key: 'KEY1' }], cache = {}, noteOk = true, gemini = () => res({ candidates: [{ content: { parts: [{ text: JSON.stringify(Q) }] } }] }), groq } = {}) {
  const stored = []; const calls = [];
  const f = async (u, o = {}) => {
    u = String(u); calls.push(u);
    if (u.includes('/rest/v1/notes?')) return res(noteOk ? [{ id: NOTE, school_id: SCH, title: 'T', subject: 'S', class_level: 'JSS 1', term: 'First term', description: 'Photosynthesis is how green plants use sunlight, water and carbon dioxide to make glucose and release oxygen.', file_path: null, file_name: null }] : []);
    if (u.includes('/rest/v1/schools?')) return res([{ status: 'active', plan_end: new Date(Date.now() + 5e9).toISOString().slice(0, 10) }]);
    if (u.includes('/rest/v1/note_ai?') && (o.method || 'GET') === 'GET') { const k = u.match(/kind=eq\.(\w+)/)[1]; return res(cache[k] ? [{ content: cache[k] }] : []); }
    if (u.includes('/rest/v1/note_ai?')) { stored.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
    if (u.includes('/rest/v1/ai_providers')) return res(providers);
    if (u.includes('generativelanguage')) return gemini(u, o);
    if (u.includes('api.groq.com')) return groq ? groq(u, o) : res({ error: { message: 'x' } }, 500);
    return res({}, 404);
  };
  return { f, stored, calls };
}
let m = mk(), r = await handle(req({ action: 'questions', note_id: NOTE }), env, m.f), j = await r.json();
ok('generates questions with gemini and stores them', r.status === 200 && j.content.questions.length === 4 && m.stored.length === 1 && m.stored[0].kind === 'questions', JSON.stringify(j));
m = mk({ cache: { questions: Q } }); r = await handle(req({ action: 'questions', note_id: NOTE }), env, m.f); j = await r.json();
ok('cache hit: no AI call', j.cached === true && !m.calls.some((c) => c.includes('generativelanguage')));
m = mk({ providers: [] }); r = await handle(req({ action: 'questions', note_id: NOTE.replace('1', '2') }), env, m.f);
ok('no provider -> friendly 503', r.status === 503 && (await r.json()).error === 'AI is not switched on yet');
m = mk({ noteOk: false }); r = await handle(req({ action: 'questions', note_id: NOTE }), env, m.f); ok('unreadable note -> 404', r.status === 404);
m = mk({ providers: [{ id: 'p1', kind: 'gemini', model: 'gm', api_key: 'KEY1' }, { id: 'p2', kind: 'groq', model: 'lm', api_key: 'KEY2' }], gemini: () => res({ error: { message: 'quota KEY1' } }, 429), groq: () => res({ choices: [{ message: { content: JSON.stringify(Q) } }] }) });
r = await handle(req({ action: 'summary', note_id: NOTE.replace('1', '3') }), env, m.f); j = await r.json();
ok('summary kind bad from groq is rejected, not stored', r.status === 502 && m.stored.length === 0);
m = mk({ providers: [{ id: 'p1', kind: 'gemini', model: 'gm', api_key: 'KEY1' }, { id: 'p2', kind: 'groq', model: 'lm', api_key: 'KEY2' }], gemini: () => res({ error: { message: 'quota' } }, 429), groq: () => res({ choices: [{ message: { content: JSON.stringify(Q) } }] }) });
r = await handle(req({ action: 'questions', note_id: NOTE.replace('1', '4') }), env, m.f); j = await r.json();
ok('falls back to groq when gemini fails', r.status === 200 && j.content.questions.length === 4);
m = mk({ gemini: () => res({ candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] }) }); r = await handle(req({ action: 'questions', note_id: NOTE.replace('1', '5') }), env, m.f);
ok('bad model output is handled', r.status === 502 && !JSON.stringify(await r.json()).includes('KEY1'));
r = await handle(req({ action: 'translate', note_id: NOTE, lang: 'Yoruba' }), env, mk().f); ok('translation is gone (bad request)', r.status === 400);
r = await handle(req({ action: 'questions', note_id: NOTE }, ''), env, mk().f); ok('needs bearer', r.status === 401);
ok('validate drops broken questions', validate('questions', { questions: [{ q: 'x', options: ['a'], answer: 0 }] }) === null && parseJson('```json\n{"a":1}\n```').a === 1);
// keys placed straight in Supabase secrets are found by their shape
m = mk({ providers: [], gemini: null, groq: () => res({ choices: [{ message: { content: JSON.stringify(Q) } }] }) }); r = await handle(req({ action: 'questions', note_id: NOTE.replace('1', '3') }), { ...env, MY_SECRET_NAME: 'gsk_' + 'a'.repeat(30) }, m.f); j = await r.json();
ok('uses a Groq key found in secrets when no provider is saved', r.status === 200 && m.calls.some((c) => c.includes('api.groq.com')), JSON.stringify(j));

// not enough lesson content: the AI says so and nothing bad is saved
{ const m2 = mk({ gemini: () => res({ candidates: [{ content: { parts: [{ text: '{"insufficient":true}' }] } }] }) }); const rr = await handle(req({ action: 'summary', note_id: NOTE.replace('1', '9') }), env, m2.f); ok('thin note is refused, nothing stored', rr.status === 422 && m2.stored.length === 0, String(rr.status)); }
// Free schools have no AI tools
{ const base = mk().f; const fr = async (u, o) => (String(u).includes('/rest/v1/schools?') ? res([{ status: 'active', plan: 'free', plan_end: '2099-12-31' }]) : base(u, o)); const rr = await handle(req({ action: 'questions', note_id: NOTE }), env, fr); ok('a Free school gets no AI tools', rr.status === 403); }
// flashcards: made once, saved for everyone
const FC = { cards: [1, 2, 3, 4, 5].map((i) => ({ term: 'T' + i, meaning: 'M' + i })) };
m = mk({ gemini: () => res({ candidates: [{ content: { parts: [{ text: JSON.stringify(FC) }] } }] }) }); r = await handle(req({ action: 'flashcards', note_id: NOTE.replace('1', '6') }), env, m.f); j = await r.json();
ok('flashcards are made and stored', r.status === 200 && j.content.cards.length === 5 && m.stored[0].kind === 'flashcards', JSON.stringify(j));
ok('validate drops too few flashcards', validate('flashcards', { cards: [{ term: 'a', meaning: 'b' }] }) === null);
// the printable test is for teachers of that school only
const TST = { title: 'Test', time: '1 hour', instructions: 'Answer all', sectionA: [1, 2, 3, 4, 5].map((i) => ({ q: 'Q' + i, options: ['a', 'b', 'c', 'd'], answer: 1 })), sectionB: [{ q: 'Explain', marks: 3, scheme: 'point one; point two' }, { q: 'Define', marks: 2, scheme: 'definition' }] };
const staffF = (isStaff, base) => async (u, o = {}) => { u = String(u); if (u.includes('/auth/v1/user')) return res({ id: 'bbbbbbbb-2222-3333-4444-555555555555' }); if (u.includes('/rest/v1/memberships?')) return res(isStaff ? [{ role: 'teacher' }] : []); if (u.includes('/rest/v1/profiles?')) return res([]); return base(u, o); };
m = mk({ gemini: () => res({ candidates: [{ content: { parts: [{ text: JSON.stringify(TST) }] } }] }) });
r = await handle(req({ action: 'test', note_id: NOTE.replace('1', '7') }), env, staffF(false, m.f)); ok('a student cannot make a test', r.status === 403 && m.stored.length === 0);
m = mk({ gemini: () => res({ candidates: [{ content: { parts: [{ text: JSON.stringify(TST) }] } }] }) });
r = await handle(req({ action: 'test', note_id: NOTE.replace('1', '7') }), env, staffF(true, m.f)); j = await r.json();
ok('a teacher can make a test and it is saved', r.status === 200 && j.content.sectionA.length === 5 && j.content.sectionB.length === 2 && m.stored[0].kind === 'test', JSON.stringify(j));
ok('validate rejects a test with no marking scheme', validate('test', { sectionA: TST.sectionA, sectionB: [{ q: 'x', marks: 3, scheme: '' }, { q: 'y', marks: 2, scheme: '' }] }) === null);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
