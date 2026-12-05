// Paystack tells us a payment succeeded. We check the signature, ask Paystack again to be sure,
// then the database activates or extends the school's plan. Nothing manual.
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function sign512(secret: string, body: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(body)));
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function handle(req: Request, env: Record<string, string | undefined>, f: typeof fetch = fetch): Promise<Response> {
  if (req.method !== 'POST') return new Response('ok');
  const secret = env.PAYSTACK_SECRET_KEY;
  if (!secret) return new Response('not set up', { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get('x-paystack-signature') || '';
  if (!same(await sign512(secret, raw), sig.toLowerCase())) return new Response('bad signature', { status: 401 });
  const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
  try {
    const ev = JSON.parse(raw);
    if (ev.event !== 'charge.success') return new Response('ignored');
    const ref = String(ev.data?.reference || '');
    // never trust the message alone: ask Paystack
    const v = await f('https://api.paystack.co/transaction/verify/' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + secret } });
    const vj = await v.json();
    if (!v.ok || !vj.status || vj.data?.status !== 'success') return new Response('not confirmed');
    const r = await f(`${env.SUPABASE_URL}/rest/v1/rpc/apply_payment`, { method: 'POST', headers: svc, body: JSON.stringify({ p_reference: ref, p_amount_kobo: vj.data.amount }) });
    if (!r.ok) {
      await f(`${env.SUPABASE_URL}/rest/v1/alerts`, { method: 'POST', headers: { ...svc, Prefer: 'return=minimal' }, body: JSON.stringify({ kind: 'payment_error', detail: 'A payment was confirmed by Paystack but the plan could not be updated: ' + ref }) });
      return new Response('retry', { status: 500 }); // Paystack will try again
    }
    return new Response('ok');
  } catch (_e) {
    return new Response('retry', { status: 500 });
  }
}
// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== 'undefined') (globalThis as any).Deno.serve((req: Request) => handle(req, (globalThis as any).Deno.env.toObject()));
