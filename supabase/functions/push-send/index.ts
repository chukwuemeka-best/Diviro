// Sends a notification to every phone that joined a school. Only that school's staff may call it.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAILY_LIMIT = 30;

type Sub = { endpoint: string; p256dh: string; auth: string };
export type Sender = (sub: Sub, payload: string) => Promise<void>;

async function defaultSender(env: Record<string, string | undefined>): Promise<Sender> {
  // deno-lint-ignore no-explicit-any
  const mod: any = await import('npm:web-push@3.6.7');
  const wp = mod.default || mod;
  wp.setVapidDetails(env.VAPID_SUBJECT || 'https://github.com/chukwuemeka-best/Diviro', env.VAPID_PUBLIC as string, env.VAPID_PRIVATE as string);
  return (sub, payload) => wp.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 86400, urgency: 'high' });
}

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch, sender?: Sender): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return j(503, { error: 'Notifications are not switched on yet' });
    if (!sender && !(env.VAPID_PUBLIC && env.VAPID_PRIVATE)) return j(503, { error: 'Notifications are not switched on yet' });
    const b = await req.json();
    const school = String(b.school_id || '');
    const title = String(b.title || '').trim().slice(0, 80);
    const body = String(b.body || '').trim().slice(0, 200);
    let url = String(b.url || '#/home');
    if (!UUID.test(school) || title.length < 2) return j(400, { error: 'Write a title for the notification' });
    if (!/^#\/[A-Za-z0-9/_\-?=&.]*$/.test(url)) url = '#/home';

    const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
    const can = await f(`${env.SUPABASE_URL}/rest/v1/rpc/can_push`, { method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_school: school }) });
    if (!can.ok || (await can.json()) !== true) return j(403, { error: 'You cannot send notifications for this school' });

    const since = new Date(Date.now() - 864e5).toISOString();
    const used = await f(`${env.SUPABASE_URL}/rest/v1/push_log?school_id=eq.${school}&created_at=gte.${encodeURIComponent(since)}&select=id`, { headers: { ...svc, Prefer: 'count=exact', Range: '0-0' } });
    const total = Number((used.headers.get('content-range') || '').split('/')[1] || 0);
    if (total >= DAILY_LIMIT) return j(429, { error: `You can send ${DAILY_LIMIT} notifications a day. Please try again tomorrow.` });

    const sr = await f(`${env.SUPABASE_URL}/rest/v1/push_subscriptions?school_id=eq.${school}&select=endpoint,p256dh,auth&limit=20000`, { headers: svc });
    const subs: Sub[] = sr.ok ? await sr.json() : [];
    const send = sender || (await defaultSender(env));
    const payload = JSON.stringify({ title, body, url, tag: 'diviro-' + school });
    let sent = 0, failed = 0; const gone: string[] = [];
    for (let i = 0; i < subs.length; i += 25) {
      await Promise.all(subs.slice(i, i + 25).map(async (s) => {
        try { await send(s, payload); sent++; }
        catch (e) { failed++; const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) gone.push(s.endpoint); }
      }));
    }
    for (const ep of gone) await f(`${env.SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(ep)}`, { method: 'DELETE', headers: svc });
    await f(`${env.SUPABASE_URL}/rest/v1/push_log`, { method: 'POST', headers: { ...svc, Prefer: 'return=minimal' }, body: JSON.stringify({ school_id: school, title, sent, failed }) });
    return j(200, { sent, failed, devices: subs.length });
  } catch (_e) {
    return j(500, { error: 'The notification could not be sent. Please try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
