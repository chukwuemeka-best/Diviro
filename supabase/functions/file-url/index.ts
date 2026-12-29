// Gives a signed, short-lived link to READ one file from Backblaze B2, only if the database says this
// visitor may read it (school plan live, post not hidden, and so on).
import { presign, encodePath } from './s3.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-school-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const BUCKET = 'diviro-files';
const PATH = /^(sb\/)?(s\/[0-9a-f-]{36}|g)\/[0-9a-f-]{36}\/[^/]{1,120}$/i;

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  // accept the Backblaze secret names the dashboard shows as well as the short ones
  env = { ...env, B2_APP_KEY: env.B2_APP_KEY || env.B2_APPLICATION_KEY, B2_BUCKET: env.B2_BUCKET || env.B2_BUCKET_NAME };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const useB2 = !!(env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT && env.B2_REGION);
    const b = await req.json();
    const path = String(b.path || '');
    const inSupabase = path.startsWith('sb/');
    if (inSupabase ? !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) : !useB2) return j(503, { error: 'File storage is not set up yet' });
    if (!PATH.test(path) || path.includes('..')) return j(400, { error: 'Bad file' });
    const r = await f(`${env.SUPABASE_URL}/rest/v1/rpc/file_access`, {
      method: 'POST',
      // Ask the database as the visitor (their own sign-in and school key), so school passwords and membership are honoured.
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: req.headers.get('authorization') || ('Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY), 'x-school-key': req.headers.get('x-school-key') || '', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: path }),
    });
    if (!r.ok || (await r.json()) !== true) return j(404, { error: 'This file is not available' });
    const given = String(b.filename || '').normalize('NFC').replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/ \./g, '.').trim().slice(0, 150);
    const name = given || path.split('/').pop() || 'file';
    if (inSupabase) {
      const r2 = await f(`${env.SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${encodePath(path)}`, {
        method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 }),
      });
      if (!r2.ok) return j(404, { error: 'This file is not available' });
      const sj = await r2.json();
      const u = String(sj.signedURL || sj.signedUrl || '');
      const full = /^https?:/i.test(u) ? u : env.SUPABASE_URL + (u.startsWith('/storage/v1') ? '' : '/storage/v1') + u;
      return j(200, { url: b.download ? full + (full.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(name) : full });
    }
    const query: Record<string, string> = {};
    if (b.download) query['response-content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    const url = await presign({ method: 'GET', host: env.B2_ENDPOINT!, path: '/' + env.B2_BUCKET + '/' + encodePath(path), keyId: env.B2_KEY_ID!, secret: env.B2_APP_KEY!, region: env.B2_REGION!, expires: 3600, query });
    return j(200, { url });
  } catch (_e) {
    return j(500, { error: 'Could not open the file. Try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
