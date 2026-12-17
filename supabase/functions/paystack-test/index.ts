// Owner-only test payment (100 naira) to check that Paystack live mode and the webhook work. No plan or school is changed.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const REF = /^DVR-[A-Z0-9]{8,40}$/;

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    if (!env.PAYSTACK_SECRET_KEY) return j(503, { error: 'Paystack is not set up yet' });
    const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
    const own = await f(`${env.SUPABASE_URL}/rest/v1/rpc/am_owner`, { method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
    if (!own.ok || (await own.json()) !== true) return j(403, { error: 'Only the DIVIRO owner can do this' });
    const u = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth } });
    if (!u.ok) return j(401, { error: 'Please sign in again' });
    const user = await u.json();
    const b = await req.json().catch(() => ({}));
    const rest = (p: string, init: RequestInit = {}) => f(`${env.SUPABASE_URL}/rest/v1/${p}`, { ...init, headers: { ...svc, ...(init.headers || {}) } });
    const prod = (await (await rest('products?name=eq.Payment%20test&select=id,price_kobo&limit=1')).json())[0];
    if (!prod) return j(404, { error: 'The test product is missing' });

    const verifyOne = async (ref: string) => {
      const py = (await (await rest(`payments?reference=eq.${ref}&product_id=eq.${prod.id}&select=status,amount_kobo`)).json())[0];
      if (!py) return { status: 'unknown' };
      if (py.status === 'success') return { status: 'success' };
      const v = await f('https://api.paystack.co/transaction/verify/' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY } });
      const vj = await v.json().catch(() => ({}));
      if (!v.ok || !vj.status || vj.data?.status !== 'success') return { status: vj.data?.status || 'pending' };
      const ap = await rest('rpc/apply_payment', { method: 'POST', body: JSON.stringify({ p_reference: ref, p_amount_kobo: vj.data.amount }) });
      return { status: ap.ok ? 'success' : 'error' };
    };

    if (b.action === 'recent') {
      const rows = await (await rest(`payments?product_id=eq.${prod.id}&select=reference,amount_kobo,status,created_at,paid_at&order=created_at.desc&limit=5`)).json();
      for (const r of rows) if (r.status === 'pending') { const v = await verifyOne(r.reference); if (v.status === 'success') { r.status = 'success'; r.paid_at = new Date().toISOString(); } }
      return j(200, { payments: rows, amount_kobo: prod.price_kobo });
    }
    if (b.action === 'verify') {
      const ref = String(b.reference || ''); if (!REF.test(ref)) return j(400, { error: 'Bad request' });
      return j(200, await verifyOne(ref));
    }
    // start a 100-naira payment (linked to the first school only so the record has a place; nothing about that school changes)
    const sc = (await (await rest('schools?select=id&order=created_at.asc&limit=1')).json())[0];
    if (!sc) return j(404, { error: 'No school found' });
    const amount = Number(prod.price_kobo);
    if (!(amount > 0)) return j(400, { error: 'The test price is not set' });
    const reference = 'DVR-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    const ins = await rest('payments', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ school_id: sc.id, amount_kobo: amount, reference, purpose: 'product', product_id: prod.id, status: 'pending' }) });
    if (!ins.ok) return j(500, { error: 'Could not start the payment' });
    const site = (env.SITE_URL || req.headers.get('origin') || '').replace(/\/$/, '');
    const pay = await f('https://api.paystack.co/transaction/initialize', { method: 'POST', headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, amount, reference, currency: 'NGN', callback_url: site + '/#/owner/testpay', metadata: { purpose: 'owner payment test' } }) });
    const pj = await pay.json();
    if (!pay.ok || !pj.status) return j(502, { error: 'Paystack could not start the payment' });
    return j(200, { url: pj.data.authorization_url, reference });
  } catch (_e) {
    return j(500, { error: 'Something went wrong. Try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
