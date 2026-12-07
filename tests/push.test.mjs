import { handle } from '../supabase/functions/push-send/index.ts';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const SCH = 'aaaaaaaa-2222-3333-4444-555555555555';
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc' };
const req = (b, auth = 'Bearer t') => new Request('https://f.test', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(b) });
const subs = [1, 2, 3].map((i) => ({ endpoint: 'https://push.example/' + i, p256dh: 'p'.repeat(30), auth: 'a'.repeat(12) }));
function mk({ can = true, used = 0 } = {}) {
  const log = [], deleted = [];
  const f = async (u, o = {}) => {
    u = String(u);
    if (u.includes('/rpc/can_push')) return new Response(JSON.stringify(can), { status: 200 });
    if (u.includes('push_log?school_id')) return new Response('[]', { status: 200, headers: { 'content-range': `0-0/${used}` } });
    if (u.includes('push_subscriptions?school_id')) return new Response(JSON.stringify(subs), { status: 200 });
    if (u.includes('push_subscriptions?endpoint') && o.method === 'DELETE') { deleted.push(decodeURIComponent(u.split('eq.')[1])); return new Response(null, { status: 204 }); }
    if (u.endsWith('/push_log')) { log.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
    return new Response('{}', { status: 404 });
  };
  return { f, log, deleted };
}
const sent = []; const sender = async (s, p) => { if (s.endpoint.endsWith('/3')) { const e = new Error('gone'); e.statusCode = 410; throw e; } sent.push([s.endpoint, JSON.parse(p)]); };
let m = mk(), r = await handle(req({ school_id: SCH, title: 'Exam timetable', body: 'See notices', url: '#/home' }), env, m.f, sender), j = await r.json();
ok('sends to every device', r.status === 200 && j.sent === 2 && j.failed === 1 && j.devices === 3, JSON.stringify(j));
ok('payload carries title and safe url', sent[0][1].title === 'Exam timetable' && sent[0][1].url === '#/home');
ok('dead device is removed', m.deleted.length === 1 && m.deleted[0].endsWith('/3'));
ok('send is logged', m.log.length === 1 && m.log[0].sent === 2);
m = mk(); r = await handle(req({ school_id: SCH, title: 'Hi there', url: 'https://evil.example' }), env, m.f, async () => {}); ok('outside link is replaced', r.status === 200);
const p2 = []; m = mk(); await handle(req({ school_id: SCH, title: 'Hi there', url: 'javascript:alert(1)' }), env, m.f, async (s, p) => { p2.push(JSON.parse(p)); }); ok('unsafe url becomes home', p2[0].url === '#/home');
m = mk({ can: false }); r = await handle(req({ school_id: SCH, title: 'Hello' }), env, m.f, sender); ok('non-staff refused', r.status === 403);
m = mk({ used: 30 }); r = await handle(req({ school_id: SCH, title: 'Hello' }), env, m.f, sender); ok('daily limit', r.status === 429);
r = await handle(req({ school_id: SCH, title: 'Hello' }, ''), env, mk().f, sender); ok('needs sign in', r.status === 401);
r = await handle(req({ school_id: 'x', title: 'Hello' }), env, mk().f, sender); ok('bad school id', r.status === 400);
r = await handle(req({ school_id: SCH, title: 'Hello' }), { ...env }, mk().f); ok('no VAPID keys -> not switched on', r.status === 503);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
