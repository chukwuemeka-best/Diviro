// Prepares the quiz and the summary of a note AHEAD of time (called quietly after an upload, or from the "prepare" button).
// It only asks ai-note, which makes each result once and saves it, so students never wait for the AI.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Env = Record<string, string | undefined>;

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL) return j(401, { error: 'Please sign in first' });
    const b = await req.json();
    const noteId = String(b.note_id || '');
    if (!UUID.test(noteId)) return j(400, { error: 'Bad request' });
    const apikey = env.SUPABASE_ANON_KEY || '';
    const ok = await f(`${env.SUPABASE_URL}/rest/v1/rpc/can_prepare_note`, { method: 'POST', headers: { apikey, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_note: noteId }) });
    if (!ok.ok || (await ok.json()) !== true) return j(403, { error: 'Not allowed' });
    const done: string[] = []; let off = false;
    for (const action of ['questions', 'summary']) {
      const r = await f(`${env.SUPABASE_URL}/functions/v1/ai-note`, { method: 'POST', headers: { apikey, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, note_id: noteId }) });
      if (r.ok) done.push(action); else if (r.status === 503) off = true;
    }
    if (!done.length) return j(off ? 503 : 422, { error: off ? 'AI is not switched on yet' : 'We could not read this note' });
    return j(200, { done });
  } catch (_e) { return j(500, { error: 'Could not prepare this note' }); }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
