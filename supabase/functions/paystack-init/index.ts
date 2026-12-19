// Starts a Paystack payment for a school. Prices are decided HERE (never by the browser).
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// prices in kobo
export const PRICE: Record<string, Record<string, number>> = {
  secondary: { term: 3500000, year: 10500000 },
  primary: { term: 2500000, year: 7500000 },
};
export const ADDON_KOBO = 600000; // 6,000 naira per extra 1 GB per year

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return j(401, { error: 'Please sign in first' });
    if (!env.PAYSTACK_SECRET_KEY) return j(503, { error: 'Online payment is not set up yet' });
    const b = await req.json();
    if (b.action === 'verify') { // safety net when the webhook has not arrived: ask Paystack about one payment of this admin's school
      const ref = String(b.reference || '');
      if (!/^DVR-[A-Z0-9]{8,40}$/.test(ref)) return j(400, { error: 'Bad request' });
      const svc0 = { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
      const u0 = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth } });
      if (!u0.ok) return j(401, { error: 'Please sign in again' });
      const user0 = await u0.json();
      const pr0 = (await (await f(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${user0.id}&select=role,school_id`, { headers: svc0 })).json())[0];
      const py = (await (await f(`${env.SUPABASE_URL}/rest/v1/payments?reference=eq.${ref}&select=school_id,status`, { headers: svc0 })).json())[0];
      if (!pr0 || pr0.role !== 'admin' || !py || py.school_id !== pr0.school_id) return j(403, { error: 'Not allowed' });
      if (py.status === 'success') return j(200, { status: 'success' });
      const v = await f('https://api.paystack.co/transaction/verify/' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY } });
      const vj = await v.json().catch(() => ({}));
      if (!v.ok || !vj.status || vj.data?.status !== 'success') return j(200, { status: vj.data?.status || 'pending' });
      const ap = await f(`${env.SUPABASE_URL}/rest/v1/rpc/apply_payment`, { method: 'POST', headers: svc0, body: JSON.stringify({ p_reference: ref, p_amount_kobo: vj.data.amount }) });
      return j(ap.ok ? 200 : 500, { status: ap.ok ? 'success' : 'error' });
    }
    const school = String(b.school_id || '');
    const purpose = String(b.purpose || '');
    const qty = Math.min(20, Math.max(1, Math.floor(Number(b.qty) || 1)));
    const productId = b.product_id ? String(b.product_id) : null;
    if (!UUID.test(school) || !['term', 'year', 'addon', 'product'].includes(purpose)) return j(400, { error: 'Bad request' });
    if (purpose === 'product' && (!productId || !UUID.test(productId))) return j(400, { error: 'Bad request' });

    const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
    const u = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY || '', Authorization: auth } });
    if (!u.ok) return j(401, { error: 'Please sign in again' });
    const user = await u.json();
    const pr = await f(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=role,school_id`, { headers: svc });
    const prof = (await pr.json())[0];
    if (!prof || prof.role !== 'admin' || prof.school_id !== school) return j(403, { error: 'Only the school admin can pay' });

    const sr = await f(`${env.SUPABASE_URL}/rest/v1/schools?id=eq.${school}&select=type,status,plan,plan_end,name,group_id`, { headers: svc });
    const s = (await sr.json())[0];
    if (!s) return j(404, { error: 'School not found' });
    if (s.status === 'suspended' || s.status === 'archived') return j(403, { error: 'This school is closed. Please contact DIVIRO.' });
    if (s.plan === 'free' && (purpose === 'addon' || purpose === 'product')) return j(400, { error: 'Extra storage is part of the Pro plan. Upgrade to Pro first.' });
    let amount: number;
    let productName = '';
    if (purpose === 'product') {
      // store products: the owner's price, read here from the database (never from the browser)
      if (s.status !== 'active') return j(400, { error: 'Activate your plan first' });
      const rp = await f(`${env.SUPABASE_URL}/rest/v1/products?id=eq.${productId}&active=eq.true&select=id,name,price_kobo`, { headers: svc });
      const prod = rp.ok ? (await rp.json())[0] : null;
      if (!prod || !(Number(prod.price_kobo) > 0)) return j(404, { error: 'This product is not available' });
      amount = Number(prod.price_kobo);
      productName = String(prod.name || '');
    } else if (purpose === 'addon') {
      if (s.status !== 'active') return j(400, { error: 'Activate your plan first' });
      amount = ADDON_KOBO * qty;
    } else {
      amount = PRICE[s.type]?.[purpose];
      if (!amount) return j(400, { error: 'No price for this school' });
      if (s.plan_end && s.plan !== 'free') {
        const left = (new Date(s.plan_end).getTime() - Date.now()) / 86400000;
        if (left > 92) return j(400, { error: 'You can renew when 3 months or less remain on your plan' });
      }
      // group discount (set by DIVIRO) applies to term and year plans only
      if (s.group_id && UUID.test(String(s.group_id))) {
        const rg = await f(`${env.SUPABASE_URL}/rest/v1/school_groups?id=eq.${s.group_id}&select=discount_pct`, { headers: svc });
        const g = rg.ok ? (await rg.json())[0] : null;
        const pct = Math.min(100, Math.max(0, Math.floor(Number(g && g.discount_pct) || 0)));
        if (pct > 0) amount = Math.max(100, Math.round(amount * (100 - pct) / 100));
      }
    }
    const reference = 'DVR-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    const ins = await f(`${env.SUPABASE_URL}/rest/v1/payments`, {
      method: 'POST', headers: { ...svc, Prefer: 'return=minimal' },
      body: JSON.stringify({ school_id: school, amount_kobo: amount, reference, purpose, status: 'pending', ...(purpose === 'product' ? { product_id: productId } : {}) }),
    });
    if (!ins.ok) return j(500, { error: 'Could not start the payment' });
    const site = (env.SITE_URL || req.headers.get('origin') || '').replace(/\/$/, '');
    const pay = await f('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, amount, reference, currency: 'NGN', callback_url: site + '/?paid=1', metadata: { school_id: school, purpose, school: s.name, ...(purpose === 'product' ? { product_id: productId, product: productName } : {}) } }),
    });
    const pj = await pay.json();
    if (!pay.ok || !pj.status) return j(502, { error: 'Paystack could not start the payment' });
    return j(200, { url: pj.data.authorization_url, reference });
  } catch (_e) {
    return j(500, { error: 'Payment could not start. Try again.' });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
