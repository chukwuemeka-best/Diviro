// Makes study helpers for a note (questions, summary, flashcards, plain text, explanations, and a printable test for teachers) with the AI providers the owner switched on.
// Every result is generated ONCE and stored, so every student sees the same thing. API keys stay on the server.
import { presign, encodePath } from './s3.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'diviro-files';
const MAX_AI_FILE = 15 * 1024 * 1024;
const MAX_READ = 26 * 1024 * 1024;
type Env = Record<string, string | undefined>;
type F = typeof fetch;
type Note = { plan?: string; id: string; school_id: string; title: string; subject: string; class_level: string; term: string; description: string; file_path: string | null; file_name: string | null };
type Provider = { id: string; kind: string; model: string; api_key: string };
type Material = { bytes?: Uint8Array; mime?: string; text?: string };
class Fail extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

const recent = new Map<string, number>(); // light throttle: one generation per item every 10 seconds

// ---------- small helpers ----------
const svcHeaders = (env: Env) => ({ apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' });
const rest = async (env: Env, f: F, path: string, init: RequestInit = {}) => f(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...svcHeaders(env), ...(init.headers || {}) } });
const b64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const scrub = (msg: string, keys: string[]) => { let m = String(msg || ''); for (const k of keys) if (k) m = m.split(k).join('***'); return m.replace(/key=[^&\s"]+/gi, 'key=***').slice(0, 220); };
const extOf = (n: string | null) => ((n || '').split('.').pop() || '').toLowerCase();
const MIMES: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

// ---------- reading Word / PowerPoint files without any library ----------
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function unzip(buf: Uint8Array, want: (n: string) => boolean): Promise<Record<string, Uint8Array>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return {};
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const out: Record<string, Uint8Array> = {};
  for (let k = 0; k < n && k < 5000; k++) {
    if (p + 46 > buf.length || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name) || csize > 8 * 1024 * 1024) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const raw = buf.subarray(start, start + csize);
    out[name] = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : new Uint8Array();
  }
  return out;
}
const ent = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');
const xmlText = (xml: string, para: string) => ent(xml.replace(new RegExp('</' + para + '>', 'g'), '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
async function officeText(bytes: Uint8Array, ext: string): Promise<string> {
  const dec = new TextDecoder();
  if (ext === 'docx') { const z = await unzip(bytes, (n) => n === 'word/document.xml'); const d = z['word/document.xml']; return d ? xmlText(dec.decode(d), 'w:p') : ''; }
  if (ext === 'pptx') {
    const z = await unzip(bytes, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    return Object.keys(z).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0])).map((k) => xmlText(dec.decode(z[k]), 'a:p')).filter(Boolean).join('\n\n');
  }
  return '';
}

// ---------- the note and its file ----------
async function loadNote(env: Env, f: F, id: string): Promise<Note | null> {
  const r = await rest(env, f, `notes?id=eq.${id}&select=id,school_id,title,subject,class_level,term,description,file_path,file_name&limit=1`);
  if (!r.ok) return null;
  const note = ((await r.json()) as Note[])[0];
  if (!note) return null;
  const s = await rest(env, f, `schools?id=eq.${note.school_id}&select=status,plan_end,plan&limit=1`);
  if (!s.ok) return null;
  const sc = ((await s.json()) as { status: string; plan_end: string | null; plan?: string }[])[0];
  if (!sc || sc.status !== 'active' || !sc.plan_end) return null;
  const limit = new Date(sc.plan_end + 'T00:00:00Z').getTime() + 104 * 86400000; // plan end + 14 days grace + 90 days read-only
  return Date.now() <= limit + 86400000 ? { ...note, plan: sc.plan || 'pro' } : null;
}
async function fileUrl(env: Env, f: F, path: string): Promise<string | null> {
  if (path.startsWith('sb/')) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
    const r = await f(`${env.SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${encodePath(path)}`, { method: 'POST', headers: svcHeaders(env), body: JSON.stringify({ expiresIn: 300 }) });
    if (!r.ok) return null;
    const u = String(((await r.json()) as { signedURL?: string }).signedURL || '');
    return /^https?:/i.test(u) ? u : env.SUPABASE_URL + (u.startsWith('/storage/v1') ? '' : '/storage/v1') + u;
  }
  if (!(env.B2_KEY_ID && (env.B2_APP_KEY || env.B2_APPLICATION_KEY) && (env.B2_BUCKET || env.B2_BUCKET_NAME) && env.B2_ENDPOINT && env.B2_REGION)) return null;
  return presign({ method: 'GET', host: env.B2_ENDPOINT, path: '/' + (env.B2_BUCKET || env.B2_BUCKET_NAME) + '/' + encodePath(path), keyId: env.B2_KEY_ID, secret: (env.B2_APP_KEY || env.B2_APPLICATION_KEY), region: env.B2_REGION, expires: 300 });
}
async function loadMaterial(env: Env, f: F, note: Note): Promise<Material> {
  if (!note.file_path) return {};
  try {
    const u = await fileUrl(env, f, note.file_path);
    if (!u) return {};
    const r = await f(u);
    if (!r.ok) return {};
    if (Number(r.headers.get('content-length') || 0) > MAX_READ) return {};
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > MAX_READ) return {};
    const ext = extOf(note.file_name || note.file_path);
    if (['txt', 'md', 'csv'].includes(ext)) return { text: new TextDecoder().decode(bytes).slice(0, 60000) };
    if (ext === 'docx' || ext === 'pptx') return { text: (await officeText(bytes, ext)).slice(0, 60000) };
    if (MIMES[ext] && bytes.length <= MAX_AI_FILE) return { bytes, mime: MIMES[ext] };
    return {};
  } catch (_e) { return {}; }
}

// ---------- prompts and validation ----------
const ctxOf = (n: Note) => `Note title: ${n.title}\nSubject: ${n.subject}\nClass: ${n.class_level}\nTerm: ${n.term}\nDescription: ${n.description || '(none)'}`;
const STRICT = 'Reply with strict JSON only, with no markdown and no extra words.';
// Quality rules shared by every study tool: real lesson content only, examiner style, never talk about the app or the file.
const quality = (n: Note) => `Write like an experienced Nigerian examiner for ${n.class_level || 'secondary'} students, in clear, natural, mature English. Base everything on the actual lesson content in the material: facts, definitions, processes, formulas, examples and reasoning. NEVER mention or ask about DIVIRO, the app, the school, the file, the title, the author, the term or the class as if they were facts, and never write questions such as "what is this note about". Test understanding (explain, apply, compare, calculate, identify, give a reason), not just memory of words. If the material does not contain enough real lesson content to do this well, reply exactly {"insufficient":true} and nothing else.`;
const promptFor = (kind: string, n: Note, lang: string, text: string) => {
  if (kind === 'questions') return `You are a Nigerian school teacher. Using ONLY the note given, write exactly 8 multiple-choice questions that suit ${n.class_level} students. Each question has exactly 4 options and one correct answer. Wrong options must be plausible and similar in length and style to the right one; never use "all of the above" or "none of the above". ${quality(n)} ${STRICT} Format: {"questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"why":"one short sentence that explains the answer"}]} where "answer" is the index (0 to 3) of the correct option.\n\n${ctxOf(n)}`;
  if (kind === 'explanation') return `You are a patient Nigerian school teacher. Explain the term "${text}" using ONLY the note context. Give a simple definition suitable for ${n.class_level}, one short example, and why it matters in this lesson. Keep it concise and age-appropriate. ${quality(n)} ${STRICT} Format: {"explanation":"..."}\n\n${ctxOf(n)}`;
  if (kind === 'summary') return `You are a Nigerian school teacher. Write a short summary (80 to 150 words) of the note given, as revision notes: the key ideas, definitions and steps a student must remember, not a description of the document. ${quality(n)} ${STRICT} Format: {"summary":"..."}\n\n${ctxOf(n)}`;
  if (kind === 'flashcards') return `You are a Nigerian school teacher. Using ONLY the note given, make 12 revision flashcards for ${n.class_level} students. Each card has a key term or idea from the lesson and a short, simple meaning (at most 25 words). ${quality(n)} ${STRICT} Format: {"cards":[{"term":"...","meaning":"..."}]}\n\n${ctxOf(n)}`;
  if (kind === 'test') return `You are an experienced Nigerian school teacher setting a termly test. Using ONLY the note given, write a test paper for ${n.class_level} students in ${n.subject}. Section A: 10 multiple-choice questions, each with exactly 4 options and one correct answer (1 mark each). Section B: 4 short-answer or theory questions, each worth between 2 and 5 marks, with a clear marking scheme (the model answer and the points that earn marks). Mix recall with application and reasoning, and make the theory questions need real answers. ${quality(n)} ${STRICT} Format: {"title":"short title","time":"e.g. 1 hour","instructions":"one or two short lines","sectionA":[{"q":"...","options":["...","...","...","..."],"answer":0}],"sectionB":[{"q":"...","marks":3,"scheme":"model answer and marking points"}]} where "answer" is the index (0 to 3) of the correct option.\n\n${ctxOf(n)}`;
  return `Copy out ALL the readable text of the note given as clean plain text, in the original order, without comments. If there is no readable text, return an empty string. ${STRICT} Format: {"text":"..."}\n\n${ctxOf(n)}`;
};
export function parseJson(raw: string): Record<string, unknown> | null {
  let s = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  s = s.slice(a, b + 1);
  try { const o = JSON.parse(s); return o && typeof o === 'object' ? o as Record<string, unknown> : null; } catch (_e) { return null; }
}
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+\n/g, '\n').trim().slice(0, max) : '');
export function validate(kind: string, o: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!o) return null;
  if (kind === 'questions') {
    if (!Array.isArray(o.questions)) return null;
    const out = [];
    for (const x of o.questions as Record<string, unknown>[]) {
      if (!x || typeof x !== 'object') continue;
      const q = str(x.q, 400); const opts = Array.isArray(x.options) ? (x.options as unknown[]).map((v) => str(String(v ?? ''), 200)) : [];
      const ans = Number(x.answer);
      if (!q || opts.length !== 4 || opts.some((v) => !v) || !Number.isInteger(ans) || ans < 0 || ans > 3) continue;
      out.push({ q, options: opts, answer: ans, why: str(x.why, 400) });
      if (out.length >= 10) break;
    }
    return out.length >= 3 ? { questions: out } : null;
  }
  if (kind === 'summary') { const s = str(o.summary, 2500); return s.length >= 20 ? { summary: s } : null; }
  if (kind === 'explanation') { const s = str(o.explanation, 3000); return s.length >= 15 ? { explanation: s } : null; }
  if (kind === 'flashcards') {
    if (!Array.isArray(o.cards)) return null;
    const cards = [];
    for (const x of o.cards as Record<string, unknown>[]) { const term = str(x && x.term, 120), meaning = str(x && x.meaning, 300); if (term && meaning) cards.push({ term, meaning }); if (cards.length >= 20) break; }
    return cards.length >= 4 ? { cards } : null;
  }
  if (kind === 'test') {
    const a: Record<string, unknown>[] = []; const bq: Record<string, unknown>[] = [];
    for (const x of (Array.isArray(o.sectionA) ? o.sectionA : []) as Record<string, unknown>[]) {
      const q = str(x && x.q, 400); const opts = x && Array.isArray(x.options) ? (x.options as unknown[]).map((v) => str(String(v ?? ''), 200)) : []; const ans = Number(x && x.answer);
      if (q && opts.length === 4 && opts.every((v) => v) && Number.isInteger(ans) && ans >= 0 && ans <= 3) a.push({ q, options: opts, answer: ans });
      if (a.length >= 15) break;
    }
    for (const x of (Array.isArray(o.sectionB) ? o.sectionB : []) as Record<string, unknown>[]) {
      const q = str(x && x.q, 500); const scheme = str(x && x.scheme, 900); const marks = Math.round(Number(x && x.marks));
      if (q && scheme && marks >= 1 && marks <= 20) bq.push({ q, marks, scheme });
      if (bq.length >= 8) break;
    }
    if (a.length < 5 || bq.length < 2) return null;
    return { title: str(o.title, 120), time: str(o.time, 40) || '1 hour', instructions: str(o.instructions, 300), sectionA: a, sectionB: bq };
  }
  const t = str(o.text, 60000); return t.length >= 1 ? { text: t } : null;
}

// ---------- providers ----------
async function callProvider(p: Provider, prompt: string, mat: Material, f: F): Promise<string> {
  const model = encodeURIComponent(p.model);
  if (p.kind === 'gemini') {
    const parts: Record<string, unknown>[] = [{ text: prompt }];
    if (mat.text) parts.push({ text: 'NOTE TEXT:\n' + mat.text.slice(0, 60000) });
    else if (mat.bytes && mat.mime) parts.push({ inline_data: { mime_type: mat.mime, data: b64(mat.bytes) } });
    const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': p.api_key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }),
    });
    const body = await r.json().catch(() => ({})) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
    if (!r.ok) throw new Error(`${p.kind} ${r.status}: ${body.error?.message || 'request failed'}`);
    const t = (body.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
    if (!t) throw new Error(`${p.kind}: empty answer`);
    return t;
  }
  const user = mat.text ? prompt + '\n\nNOTE TEXT:\n' + mat.text.slice(0, 24000) : prompt;
  const r = await f('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + p.api_key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: p.model, messages: [{ role: 'system', content: 'You help Nigerian school students learn. Answer with JSON only.' }, { role: 'user', content: user }], response_format: { type: 'json_object' }, temperature: 0.3 }),
  });
  const body = await r.json().catch(() => ({})) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  if (!r.ok) throw new Error(`${p.kind} ${r.status}: ${body.error?.message || 'request failed'}`);
  const t = body.choices?.[0]?.message?.content || '';
  if (!t) throw new Error(`${p.kind}: empty answer`);
  return t;
}
// Keys can also be placed straight into the Supabase secrets (any name). They are recognised by how they start.
function envProviders(env: Env): Provider[] {
  const out: Provider[] = []; const seen = new Set<string>();
  for (const [k, v] of Object.entries(env as Record<string, string | undefined>)) {
    const val = (v || '').trim(); if (!val || seen.has(val) || /^SUPABASE_|^VAPID_|^PAYSTACK_|^B2_/.test(k)) continue;
    if (/^AIza[0-9A-Za-z_\-]{20,}$/.test(val)) { seen.add(val); out.push({ id: 'env-gemini', kind: 'gemini', model: env.GEMINI_MODEL || 'gemini-2.0-flash', api_key: val } as Provider); }
    else if (/^gsk_[0-9A-Za-z]{20,}$/.test(val)) { seen.add(val); out.push({ id: 'env-groq', kind: 'groq', model: env.GROQ_MODEL || 'llama-3.3-70b-versatile', api_key: val } as Provider); }
  }
  return out.sort((a, b) => (a.kind === 'gemini' ? 0 : 1) - (b.kind === 'gemini' ? 0 : 1));
}
async function loadProviders(env: Env, f: F, id?: string): Promise<Provider[]> {
  if (id && id.startsWith('env-')) return envProviders(env).filter((p) => p.id === id);
  const q = id ? `ai_providers?id=eq.${id}&select=id,kind,model,api_key` : 'ai_providers?enabled=eq.true&select=id,kind,model,api_key&order=priority.asc,created_at.asc';
  const r = await rest(env, f, q);
  const rows = r.ok ? ((await r.json()) as Provider[]).filter((p) => p.api_key) : [];
  return rows.length || id ? rows : envProviders(env);
}
async function generate(env: Env, f: F, providers: Provider[], kind: string, note: Note, lang: string, text: string, mat: Material): Promise<Record<string, unknown>> {
  const keys = providers.map((p) => p.api_key);
  const prompt = promptFor(kind, note, lang, text);
  const hasFile = !!(note.file_path || note.file_name); // Groq only sees text, so it must not guess a lesson from its title alone
  let last = ''; const fails: string[] = [];
  for (const p of providers) {
    try {
      // Groq cannot look at files. It only gets text; kinds that need the file go to a provider that can see it.
      if (p.kind === 'groq' && !mat.text && (kind === 'text' || hasFile)) { last = 'groq cannot read files'; continue; }
      const parsed = parseJson(await callProvider(p, prompt, mat, f));
      if (parsed && parsed.insufficient === true) throw new Fail(422, 'This note does not have enough lesson text for good AI study tools yet.');
      const out = validate(kind, parsed);
      if (out) return out;
      last = `${p.kind}: answer was not usable`; fails.push(last);
    } catch (e) { if (e instanceof Fail) throw e; last = scrub((e as Error).message, keys); fails.push(`${p.kind}/${p.model}: ${last}`); }
  }
  console.log('ai-note: all providers failed:', fails.length ? fails.join(' | ') : last);
  throw new Fail(502, 'The AI could not do this right now. Please try again later.');
}

// ---------- teachers only ----------
async function isStaff(env: Env, f: F, auth: string, school: string): Promise<boolean> {
  try {
    const u = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth } });
    if (!u.ok) return false;
    const uid = String(((await u.json()) as { id?: string }).id || '');
    if (!UUID.test(uid)) return false;
    const m = await rest(env, f, `memberships?user_id=eq.${uid}&school_id=eq.${school}&role=in.(teacher,admin)&select=role&limit=1`);
    if (m.ok && ((await m.json()) as unknown[]).length) return true;
    const p = await rest(env, f, `profiles?id=eq.${uid}&school_id=eq.${school}&role=in.(teacher,admin)&select=role&limit=1`);
    return p.ok && ((await p.json()) as unknown[]).length > 0;
  } catch (_e) { return false; }
}

// ---------- cache ----------
async function cached(env: Env, f: F, id: string, kind: string, lang: string): Promise<Record<string, unknown> | null> {
  const r = await rest(env, f, `note_ai?note_id=eq.${id}&kind=eq.${kind}&lang=eq.${encodeURIComponent(lang)}&select=content&limit=1`);
  if (!r.ok) return null;
  const row = ((await r.json()) as { content: Record<string, unknown> }[])[0];
  return row ? row.content : null;
}
async function store(env: Env, f: F, id: string, kind: string, lang: string, content: Record<string, unknown>) {
  await rest(env, f, 'note_ai?on_conflict=note_id,kind,lang', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ note_id: id, kind, lang, content }) });
}

// ---------- the request ----------
export async function handle(req: Request, env: Env, f: F = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return j(503, { error: 'AI is not switched on yet' });
    const b = await req.json();
    const action = String(b.action || '');

    if (action === 'ping') { // owner only: try one provider with a tiny request
      const own = await f(`${env.SUPABASE_URL}/rest/v1/rpc/am_owner`, { method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
      if (!own.ok || (await own.json()) !== true) return j(403, { error: 'Only DIVIRO can test this' });
      if (action === 'ping' && b.status === true) return j(200, { env: envProviders(env).map((p) => ({ id: p.id, kind: p.kind, model: p.model })) });
      const id = String(b.provider_id || '');
      if (!UUID.test(id) && !/^env-(gemini|groq)$/.test(id)) return j(400, { error: 'Bad request' });
      const ps = await loadProviders(env, f, id);
      if (!ps.length) return j(404, { error: 'Provider not found or has no key' });
      try { await callProvider(ps[0], 'Reply with this JSON only: {"ok":true}', {}, f); return j(200, { ok: true, model: ps[0].model }); }
      catch (e) { return j(502, { error: scrub((e as Error).message, [ps[0].api_key]) }); }
    }

    const kind = ({ questions: 'questions', summary: 'summary', text: 'text', explain: 'explanation', flashcards: 'flashcards', test: 'test' } as Record<string, string>)[action];
    const noteId = String(b.note_id || '');
    const term = kind === 'explanation' ? String(b.term || '').trim().slice(0, 120) : '';
    const lang = kind === 'explanation' ? `term:${term.toLowerCase()}` : '';
    if (kind === 'explanation' && term.length < 2) return j(400, { error: 'Enter a word or term to explain.' });
    if (!kind || !UUID.test(noteId)) return j(400, { error: 'Bad request' });

    const note = await loadNote(env, f, noteId);
    if (!note) return j(404, { error: 'This note is not available' });
    if (note.plan === 'free') return j(403, { error: 'AI learning tools are part of the Pro plan. Ask your school admin to upgrade.' });

    if (kind === 'test' && !(await isStaff(env, f, auth, note.school_id))) return j(403, { error: 'Only teachers of this school can make a test.' });
    const fresh = kind === 'test' && b.fresh === true; // a teacher may ask for a different test
    const hit = fresh ? null : await cached(env, f, noteId, kind, lang);
    if (hit) return j(200, { content: hit, cached: true });

    const key = `${noteId}|${kind}|${lang}`;
    const t0 = recent.get(key);
    if (t0 && Date.now() - t0 < 10000) return j(429, { error: 'This is being prepared. Please try again in a few seconds.' });
    recent.set(key, Date.now());
    if (recent.size > 500) for (const [k, t] of recent) if (Date.now() - t > 60000) recent.delete(k);

    // plain text of the note: stored once, taken from Word/text files directly, or read by the AI from PDFs and pictures
    const ensureText = async (providers: Provider[]): Promise<{ text: string; mat: Material }> => {
      const have = await cached(env, f, noteId, 'text', '');
      const mat = await loadMaterial(env, f, note);
      if (have && typeof have.text === 'string') return { text: have.text, mat };
      if (mat.text && mat.text.trim()) { const c = { text: mat.text.trim() }; await store(env, f, noteId, 'text', '', c); return { text: c.text, mat }; }
      if (!providers.length) throw new Fail(503, 'AI is not switched on yet');
      if (!mat.bytes) throw new Fail(422, 'We could not read the text of this note.');
      const c = await generate(env, f, providers, 'text', note, '', '', mat);
      await store(env, f, noteId, 'text', '', c); return { text: String(c.text), mat };
    };

    const providers = await loadProviders(env, f);
    let content: Record<string, unknown>;
    if (kind === 'text') {
      content = { text: (await ensureText(providers)).text };
    } else {
      if (!providers.length) throw new Fail(503, 'AI is not switched on yet');
      // the saved plain text of the note is best (every AI can use it); otherwise the file itself
      const tcache = await cached(env, f, noteId, 'text', '');
      const mat: Material = tcache && typeof tcache.text === 'string' && tcache.text.trim().length > 40 ? { text: tcache.text } : await loadMaterial(env, f, note);
      if (!mat.text && !mat.bytes && (note.description || '').trim().length < 80) throw new Fail(422, 'This note does not have readable lesson text yet, so AI study tools cannot be made from it.');
      content = await generate(env, f, providers, kind, note, '', kind === 'explanation' ? term : '', mat);
    }
    await store(env, f, noteId, kind, lang, content);
    recent.delete(key);
    return j(200, { content, cached: false });
  } catch (e) {
    if (e instanceof Fail) return j(e.status, { error: e.message });
    return j(500, { error: 'The AI could not do this right now. Please try again later.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
