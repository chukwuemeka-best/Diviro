// Permanently deletes a website source object after checking school-admin access.
import { presign, encodePath } from './s3.ts';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-school-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const PATH = /^(sb\/)?s\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[^/]{1,120}$/i;
const BUCKET = 'diviro-files';
export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  // accept the Backblaze secret names the dashboard shows as well as the short ones
  env = { ...env, B2_APP_KEY: env.B2_APP_KEY || env.B2_APPLICATION_KEY, B2_BUCKET: env.B2_BUCKET || env.B2_BUCKET_NAME };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    const b = await req.json();
    const path = String(b.path || '');
    if (!PATH.test(path) || path.includes('..')) return j(400, { error: 'Bad file path' });
    const check = await f(`${env.SUPABASE_URL}/rest/v1/rpc/website_file_access`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth, 'x-school-key': req.headers.get('x-school-key') || '', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: path }),
    });
    if (!check.ok || (await check.json()) !== true) return j(404, { error: 'This file is not available' });
    if (path.startsWith('sb/')) {
      if (!env.SUPABASE_SERVICE_ROLE_KEY) return j(503, { error: 'File storage is not set up yet' });
      const del = await f(`${env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
        method: 'DELETE', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY },
      });
      if (!del.ok && del.status !== 404) return j(502, { error: 'The file could not be deleted. Try again.' });
    } else {
      if (!(env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT && env.B2_REGION)) return j(503, { error: 'File storage is not set up yet' });
      const url = await presign({ method: 'DELETE', host: env.B2_ENDPOINT, path: '/' + env.B2_BUCKET + '/' + encodePath(path), keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY, region: env.B2_REGION, expires: 300 });
      const del = await f(url, { method: 'DELETE' });
      if (!del.ok && del.status !== 404) return j(502, { error: 'The file could not be deleted. Try again.' });
    }
    return j(200, { ok: true });
  } catch (_e) { return j(500, { error: 'The file could not be deleted. Try again.' }); }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
