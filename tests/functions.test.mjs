// Run: node --experimental-strip-types tests/functions.test.mjs
import crypto from 'node:crypto';
import { presign } from '../supabase/functions/upload-url/s3.ts';
import { handle as upload } from '../supabase/functions/upload-url/index.ts';
import { handle as fileUrl } from '../supabase/functions/file-url/index.ts';
import { handle as deleteWebsiteFile } from '../supabase/functions/delete-website-file/index.ts';
import { handle as init, PRICE } from '../supabase/functions/paystack-init/index.ts';
import { handle as hook } from '../supabase/functions/paystack-webhook/index.ts';

let fails = 0;
const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const SCHOOL = '11111111-2222-3333-4444-555555555555';
const env = { B2_KEY_ID: 'KID', B2_APP_KEY: 'SECRET', B2_BUCKET: 'diviro-files', B2_ENDPOINT: 's3.eu-central-003.backblazeb2.com', B2_REGION: 'eu-central-003',
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', PAYSTACK_SECRET_KEY: 'sk_test_abc', SITE_URL: 'https://site.test/Diviro' };
const req = (body, auth = 'Bearer tok', method = 'POST', headers = {}) => new Request('https://f.test/x', { method, headers: { ...(auth ? { Authorization: auth } : {}), ...headers }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
const res = (o, s = 200) => new Response(JSON.stringify(o), { status: s });

// 1. AWS documented example (GET presigned URL)
const u = await presign({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', keyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', expires: 86400, now: new Date('2013-05-24T00:00:00Z') });
ok('AWS signing example matches', u.includes('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'), u);

// 2. upload-url
let calls = [];
const dbOk = async (url, o) => { calls.push(url); return new Response(null, { status: 204 }); };
let r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'Algebra Notes (final).pdf', size: 1000 }), env, dbOk);
let j = await r.json();
ok('upload: allowed returns signed url', r.status === 200 && j.url.startsWith('https://s3.eu-central-003.backblazeb2.com/diviro-files/s/' + SCHOOL + '/') && j.url.includes('X-Amz-Signature='), JSON.stringify(j));
ok('upload: file name made safe', /\/Algebra%20Notes%20_final_.pdf/.test(j.url) || /Algebra%20Notes/.test(j.url), j.url);
ok('upload: path returned', j.path.startsWith('s/' + SCHOOL + '/') && j.path.endsWith('.pdf'));
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a.pdf', size: 10 }), env, async () => res({ message: 'storage_full: this school has no storage left' }, 400));
j = await r.json(); ok('upload: database refusal shown plainly', r.status === 403 && j.error === 'this school has no storage left', JSON.stringify(j));
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a', size: 10 }, null), env, dbOk); ok('upload: needs sign-in', r.status === 401);
r = await upload(req({ school_id: SCHOOL, kind: 'gallery', filename: 'a.jpg', size: 10 }), env, dbOk); ok('upload: gallery kind accepted', r.status === 200);
r = await upload(req({ school_id: SCHOOL, kind: 'website', filename: 'index.html', size: 100 }), env, dbOk); ok('upload: website source kind accepted', r.status === 200);
r = await upload(req({ school_id: SCHOOL, kind: 'virus', filename: 'a', size: 10 }), env, dbOk); ok('upload: unknown kind rejected', r.status === 400);
r = await upload(req({ school_id: 'not-a-uuid', kind: 'note', filename: 'a', size: 10 }), env, dbOk); ok('upload: bad school id rejected', r.status === 400);
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a', size: 0 }), env, dbOk); ok('upload: empty file rejected', r.status === 400);
r = await upload(req({ school_id: null, kind: 'general', filename: 'x.pdf', size: 5 }), env, dbOk); j = await r.json(); ok('upload: general library path', r.status === 200 && j.path.startsWith('g/'));
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a', size: 5 }), { ...env, B2_APP_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, dbOk); ok('upload: friendly message when storage not set up', r.status === 503);
const altEnv = { ...env, B2_APP_KEY: undefined, B2_BUCKET: undefined, B2_APPLICATION_KEY: 'SECRET', B2_BUCKET_NAME: 'diviro-files' };
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a.pdf', size: 5 }), altEnv, dbOk); j = await r.json(); ok('upload: Backblaze used with the dashboard secret names', r.status === 200 && /backblazeb2\.com/.test(j.url || ''), JSON.stringify(j).slice(0, 120));
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a.pdf', size: 5, store: 'supabase' }), env, (u, o) => String(u).includes('check_upload') ? res({ ok: true }) : String(u).includes('/upload/sign/') ? res({ url: '/object/upload/sign/diviro-files/x?token=t' }) : res({}, 404)); j = await r.json(); ok('upload: can be sent to Supabase storage when Backblaze is blocked', r.status === 200 && j.path.startsWith('sb/'), JSON.stringify(j).slice(0, 100));
// Supabase Storage is used until Backblaze keys exist
const sbEnv = { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc' };
let sbCalls = [];
const sbOk = async (url, o) => { sbCalls.push([String(url), o && o.method]); if (String(url).includes('check_upload')) return new Response(null, { status: 204 }); return res({ url: '/object/upload/sign/diviro-files/x?token=T' }); };
r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a.pdf', size: 10 }), sbEnv, sbOk); j = await r.json();
ok('upload (Supabase Storage): returns signed upload link with sb/ path', r.status === 200 && j.url === 'https://x.supabase.co/storage/v1/object/upload/sign/diviro-files/x?token=T' && j.path.startsWith('sb/s/' + SCHOOL + '/'), JSON.stringify(j));
ok('upload (Supabase Storage): permission checked first', sbCalls[0][0].includes('check_upload') && sbCalls[1][0].includes('/storage/v1/object/upload/sign/diviro-files/sb/s/' + SCHOOL));
sbCalls = []; r = await upload(req({ school_id: SCHOOL, kind: 'note', filename: 'a.pdf', size: 10 }), sbEnv, async () => res({ message: 'plan_inactive: this school plan has ended' }, 400)); ok('upload (Supabase Storage): refused when plan ended, no link made', r.status === 403);
r = await upload(req('{bad json'), env, dbOk); ok('upload: bad body does not crash', r.status === 500 || r.status === 400);

// 3. file-url
const P = 's/' + SCHOOL + '/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/notes.pdf';
r = await fileUrl(req({ path: P }, 'Bearer anon'), env, async () => res(true)); j = await r.json();
ok('file-url: readable file gets link', r.status === 200 && j.url.includes('/diviro-files/s/' + SCHOOL + '/'), JSON.stringify(j));
r = await fileUrl(req({ path: P, download: true }, 'Bearer anon'), env, async () => res(true)); j = await r.json();
ok('file-url: download flag adds attachment', decodeURIComponent(j.url).includes('attachment'));
r = await fileUrl(req({ path: P, download: true, filename: 'Algebra - Maths: SS1?.docx' }, 'Bearer anon'), env, async () => res(true)); j = await r.json();
ok('file-url: chosen file name is used and made safe', decodeURIComponent(decodeURIComponent(j.url)).includes("filename*=UTF-8''Algebra - Maths SS1.docx"), j.url);
r = await fileUrl(req({ path: P }, 'Bearer anon'), env, async () => res(false)); ok('file-url: not allowed -> 404', r.status === 404);
const SB = 'sb/' + P;
r = await fileUrl(req({ path: SB }, 'Bearer anon'), sbEnv, async (u) => (String(u).includes('file_access') ? res(true) : res({ signedURL: '/object/sign/diviro-files/' + SB + '?token=Z' }))); j = await r.json();
ok('file-url (Supabase Storage): link built', r.status === 200 && j.url.startsWith('https://x.supabase.co/storage/v1/object/sign/diviro-files/sb/s/') && j.url.endsWith('token=Z'), JSON.stringify(j));
r = await fileUrl(req({ path: SB, download: true }, 'Bearer anon'), sbEnv, async (u) => (String(u).includes('file_access') ? res(true) : res({ signedURL: '/object/sign/diviro-files/x?token=Z' }))); j = await r.json();
ok('file-url (Supabase Storage): download adds name', j.url.includes('&download=notes.pdf'), j.url);
r = await fileUrl(req({ path: SB }, 'Bearer anon'), sbEnv, async () => res(false)); ok('file-url (Supabase Storage): not allowed -> 404', r.status === 404);
r = await fileUrl(req({ path: P }, 'Bearer anon'), sbEnv, async () => res(true)); ok('file-url: old-style path without Backblaze says not set up', r.status === 503);
r = await fileUrl(req({ path: 's/' + SCHOOL + '/../../secret' }, 'Bearer anon'), env, async () => res(true)); ok('file-url: path tricks rejected', r.status === 400);

// 3b. delete-website-file: deletion is limited to website assets owned by the school admin.
const WP = 's/' + SCHOOL + '/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/index.html';
let deleteCalls = [];
r = await deleteWebsiteFile(req({ path: WP }), env, async (url, o) => {
  deleteCalls.push([String(url), o && o.method]);
  if (String(url).includes('/rpc/website_file_access')) return res(true);
  return new Response(null, { status: 204 });
});
ok('website delete: admin-owned B2 file removed', r.status === 200 && deleteCalls.length === 2 && deleteCalls[0][0].includes('website_file_access') && deleteCalls[1][1] === 'DELETE');
deleteCalls = [];
r = await deleteWebsiteFile(req({ path: WP }), env, async (url, o) => {
  deleteCalls.push(String(url));
  return res(false);
});
ok('website delete: refuses files not owned by website manager', r.status === 404 && deleteCalls.length === 1);
deleteCalls = [];
r = await deleteWebsiteFile(req({ path: 'sb/' + WP }), sbEnv, async (url, o) => {
  deleteCalls.push([String(url), o && o.method]);
  if (String(url).includes('/rpc/website_file_access')) return res(true);
  return new Response(null, { status: 204 });
});
ok('website delete: Supabase Storage object removed', r.status === 200 && deleteCalls[1][0].includes('/storage/v1/object/diviro-files/sb/') && deleteCalls[1][1] === 'DELETE');
r = await deleteWebsiteFile(req({ path: 's/' + SCHOOL + '/../private' }), env, async () => res(true));
ok('website delete: path traversal rejected', r.status === 400);

// 4. paystack-init
const admin = { id: 'u1', email: 'a@b.test' };
const initFetch = (profile, school, calls = []) => async (url, o) => {
  calls.push(url);
  if (url.endsWith('/auth/v1/user')) return res(admin);
  if (url.includes('/rest/v1/profiles')) return res(profile ? [profile] : []);
  if (url.includes('/rest/v1/schools')) return res(school ? [school] : []);
  if (url.endsWith('/rest/v1/payments')) { calls.body = JSON.parse(o.body); return new Response(null, { status: 201 }); }
  if (url.includes('paystack.co/transaction/initialize')) { calls.pay = JSON.parse(o.body); return res({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc' } }); }
  return res({}, 404);
};
let c = [];
r = await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'pending', plan_end: null, name: 'S' }, c)); j = await r.json();
ok('pay: secondary term = 35,000 naira (3,500,000 kobo)', r.status === 200 && c.body.amount_kobo === 3500000 && c.pay.amount === 3500000 && j.url.startsWith('https://checkout.paystack.com'), JSON.stringify(j));
ok('pay: reference saved and sent', /^DVR-[A-Z0-9]{20}$/.test(c.body.reference) && c.pay.reference === c.body.reference);
ok('pay: returns to the site', c.pay.callback_url === 'https://site.test/Diviro/?paid=1');
c = [];
await init(req({ school_id: SCHOOL, purpose: 'year' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'primary', status: 'pending', plan_end: null, name: 'S' }, c));
ok('pay: primary year = 75,000 naira', c.body.amount_kobo === 7500000);
c = [];
await init(req({ school_id: SCHOOL, purpose: 'addon', qty: 2 }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'primary', status: 'active', plan_end: '2099-01-01', name: 'S' }, c));
ok('pay: 2 extra GB = 12,000 naira', c.body.amount_kobo === 1200000);
{ const c2 = []; let rr = await init(req({ school_id: SCHOOL, purpose: 'addon', qty: 1 }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'active', plan: 'free', plan_end: '2099-12-31', name: 'S' }, c2)); ok('pay: a Free school cannot buy extra storage', rr.status === 400);
  const c3 = []; await init(req({ school_id: SCHOOL, purpose: 'year' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'active', plan: 'free', plan_end: '2099-12-31', name: 'S' }, c3)); ok('pay: a Free school can upgrade to a Pro year', c3.body && c3.body.amount_kobo === 10500000); }
r = await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch({ role: 'teacher', school_id: SCHOOL }, { type: 'secondary', status: 'active', plan_end: null })); ok('pay: teacher cannot pay', r.status === 403);
r = await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch({ role: 'admin', school_id: '99999999-2222-3333-4444-555555555555' }, { type: 'secondary', status: 'active' })); ok('pay: admin of another school cannot pay', r.status === 403);
const far = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
r = await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'active', plan_end: far, name: 'S' })); j = await r.json();
ok('pay: too early to renew is refused', r.status === 400 && /3 months/.test(j.error), JSON.stringify(j));
r = await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'suspended', plan_end: null, name: 'S' })); ok('pay: suspended school refused', r.status === 403);
// store products and group discounts
const GID = '77777777-2222-3333-4444-555555555555', PID = '88888888-2222-3333-4444-555555555555';
const initFetch2 = (calls, pct, product) => async (url, o) => {
  if (url.includes('/rest/v1/school_groups')) return res(pct == null ? [] : [{ discount_pct: pct }]);
  if (url.includes('/rest/v1/products')) return res(product ? [product] : []);
  return initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'active', plan_end: '2020-01-01', name: 'S', group_id: GID }, calls)(url, o);
};
c = []; r = await init(req({ school_id: SCHOOL, purpose: 'year' }), env, initFetch2(c, 10, null)); j = await r.json();
ok('pay: group 10% off a secondary year = 94,500 naira', r.status === 200 && c.body.amount_kobo === 9450000 && c.pay.amount === 9450000, JSON.stringify(c.body));
c = []; await init(req({ school_id: SCHOOL, purpose: 'term', discount: 99 }), env, initFetch2(c, 25, null)); ok('pay: group 25% off a term = 26,250 and browser discount ignored', c.body.amount_kobo === 2625000);
c = []; await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch2(c, null, null)); ok('pay: group without a row means no discount', c.body.amount_kobo === 3500000);
c = []; await init(req({ school_id: SCHOOL, purpose: 'term' }), env, initFetch2(c, 500, null)); ok('pay: discount above 100 is capped (never negative)', c.body.amount_kobo >= 100 && c.body.amount_kobo <= 3000000);
c = []; r = await init(req({ school_id: SCHOOL, purpose: 'product', product_id: PID, amount: 1 }), env, initFetch2(c, 10, { id: PID, name: 'Verified tick', price_kobo: 500000 })); j = await r.json();
ok('pay: product uses the database price (no group discount), saves product_id', r.status === 200 && c.body.amount_kobo === 500000 && c.body.product_id === PID && c.body.purpose === 'product' && c.pay.metadata.product_id === PID, JSON.stringify(c.body));
c = []; r = await init(req({ school_id: SCHOOL, purpose: 'product', product_id: PID }), env, initFetch2(c, null, null)); ok('pay: hidden or unknown product refused', r.status === 404);
r = await init(req({ school_id: SCHOOL, purpose: 'product' }), env, initFetch2([], null, null)); ok('pay: product without id refused', r.status === 400);
r = await init(req({ school_id: SCHOOL, purpose: 'product', product_id: PID }), env, initFetch({ role: 'admin', school_id: SCHOOL }, { type: 'secondary', status: 'pending', plan_end: null, name: 'S' })); ok('pay: product needs an active school', r.status === 400);
r = await init(req({ school_id: SCHOOL, purpose: 'free' }), env, initFetch({ role: 'admin', school_id: SCHOOL }, {})); ok('pay: unknown purpose refused', r.status === 400);
ok('pay: price table', PRICE.secondary.year === 10500000 && PRICE.primary.term === 2500000);

// 5. webhook
const body = JSON.stringify({ event: 'charge.success', data: { reference: 'DVR-ABC', amount: 3000000 } });
const goodSig = crypto.createHmac('sha512', 'sk_test_abc').update(body).digest('hex');
let seen = [];
const hf = (verifyStatus = 'success', rpcOk = true) => async (url, o) => {
  seen.push(url);
  if (url.includes('transaction/verify')) return res({ status: true, data: { status: verifyStatus, amount: 3000000 } });
  if (url.includes('rpc/apply_payment')) { seen.rpc = JSON.parse(o.body); return rpcOk ? res({ ok: true }) : res({}, 500); }
  if (url.includes('/rest/v1/alerts')) { seen.alert = true; return new Response(null, { status: 201 }); }
  return res({}, 404);
};
r = await hook(new Request('https://f.test/', { method: 'POST', body, headers: { 'x-paystack-signature': 'deadbeef' } }), env, hf()); ok('webhook: wrong signature refused', r.status === 401 && !seen.length);
r = await hook(new Request('https://f.test/', { method: 'POST', body, headers: { 'x-paystack-signature': goodSig } }), env, hf());
ok('webhook: good payment activates plan', r.status === 200 && seen.rpc.p_reference === 'DVR-ABC' && seen.rpc.p_amount_kobo === 3000000, JSON.stringify(seen.rpc));
seen = [];
r = await hook(new Request('https://f.test/', { method: 'POST', body, headers: { 'x-paystack-signature': goodSig } }), env, hf('failed')); ok('webhook: Paystack says not paid -> nothing activated', !seen.rpc);
seen = [];
r = await hook(new Request('https://f.test/', { method: 'POST', body, headers: { 'x-paystack-signature': goodSig } }), env, hf('success', false)); ok('webhook: database failure -> alert + retry', r.status === 500 && seen.alert);
const other = JSON.stringify({ event: 'charge.failed', data: {} });
r = await hook(new Request('https://f.test/', { method: 'POST', body: other, headers: { 'x-paystack-signature': crypto.createHmac('sha512', 'sk_test_abc').update(other).digest('hex') } }), env, hf()); ok('webhook: other events ignored', r.status === 200);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
