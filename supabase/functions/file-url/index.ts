// Gives a signed, short-lived link to READ one file from Backblaze B2, only if the database says this
// visitor may read it (school plan live, post not hidden, and so on).
import { presign, encodePath } from './s3.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const PATH = /^(s\/[0-9a-f-]{36}|g)\/[0-9a-f-]{36}\/[^/]{1,120}$/i;

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!env.B2_KEY_ID || !env.B2_APP_KEY || !env.B2_BUCKET || !env.B2_ENDPOINT || !env.B2_REGION) return j(503, { error: 'File storage is not set up yet' });
    const b = await req.json();
    const path = String(b.path || '');
    if (!PATH.test(path) || path.includes('..')) return j(400, { error: 'Bad file' });
    const r = await f(`${env.SUPABASE_URL}/rest/v1/rpc/file_access`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: path }),
    });
    if (!r.ok || (await r.json()) !== true) return j(404, { error: 'This file is not available' });
    const name = path.split('/').pop() || 'file';
    const query: Record<string, string> = {};
    if (b.download) query['response-content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    const url = await presign({ method: 'GET', host: env.B2_ENDPOINT, path: '/' + env.B2_BUCKET + '/' + encodePath(path), keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY, region: env.B2_REGION, expires: 3600, query });
    return j(200, { url });
  } catch (_e) {
    return j(500, { error: 'Could not open the file. Try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
