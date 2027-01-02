// Gives a signed, short-lived link so the browser can upload ONE file straight to Backblaze B2.
// The database decides (with the user's own login) whether this upload is allowed.
import { presign, encodePath } from './s3.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['note', 'library', 'notice', 'logo', 'gallery', 'project', 'website', 'general'];
const BUCKET = 'diviro-files';
const absolute = (origin: string, u: string) => (/^https?:/i.test(u) ? u : origin + (u.startsWith('/storage/v1') ? '' : '/storage/v1') + u);
const clean = (m?: string) => String(m || 'Upload not allowed').replace(/^[a-z_]+: /, '');

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  // accept the Backblaze secret names the dashboard shows as well as the short ones
  env = { ...env, B2_APP_KEY: env.B2_APP_KEY || env.B2_APPLICATION_KEY, B2_BUCKET: env.B2_BUCKET || env.B2_BUCKET_NAME };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    let useB2 = !!(env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT && env.B2_REGION);
    if (!useB2 && !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)) return j(503, { error: 'File storage is not set up yet' });
    const b = await req.json();
    // The app asks for Supabase storage when a direct upload to Backblaze was blocked on the device.
    if (b.store === 'supabase' && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) useB2 = false;
    const kind = String(b.kind || '');
    const size = Number(b.size);
    const name = String(b.filename || 'file');
    const school = b.school_id ? String(b.school_id) : null;
    if (!KINDS.includes(kind)) return j(400, { error: 'Unknown upload type' });
    if (kind === 'general' ? school !== null : !school || !UUID.test(school)) return j(400, { error: 'School is missing' });
    if (!Number.isFinite(size) || size < 1) return j(400, { error: 'File is empty' });

    const r = await f(`${env.SUPABASE_URL}/rest/v1/rpc/check_upload`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_school: school, p_kind: kind, p_bytes: size }),
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      return j(r.status === 401 ? 401 : 403, { error: clean(e.message) });
    }
    const safe = name.normalize('NFKD').replace(/[^\w.\- ]+/g, '_').replace(/^\.+/, '').slice(-80) || 'file';
    const base = `${school ? 's/' + school : 'g'}/${crypto.randomUUID()}/${safe}`;
    if (!useB2) {
      // Supabase Storage until Backblaze is connected. These files carry the "sb/" prefix so the app always knows where they live.
      const path = 'sb/' + base;
      const r2 = await f(`${env.SUPABASE_URL}/storage/v1/object/upload/sign/${BUCKET}/${encodePath(path)}`, {
        method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!r2.ok) return j(502, { error: 'File storage is busy. Try again.' });
      const sj = await r2.json();
      return j(200, { url: absolute(env.SUPABASE_URL!, sj.url), path });
    }
    const path = base;
    const url = await presign({ method: 'PUT', host: env.B2_ENDPOINT!, path: '/' + env.B2_BUCKET + '/' + encodePath(path), keyId: env.B2_KEY_ID!, secret: env.B2_APP_KEY!, region: env.B2_REGION!, expires: 900 });
    return j(200, { url, path });
  } catch (_e) {
    return j(500, { error: 'Upload could not start. Try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
