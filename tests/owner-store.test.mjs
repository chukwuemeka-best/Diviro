// Owner store screens against a fake backend: render, no script errors, no sideways scroll, correct requests.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' };
const PORT = 8101;
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p === '/' || p === '/app/') p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(PORT);
const now = new Date().toISOString();
const S1 = { id: '11111111-1111-1111-1111-111111111111', code: 'BHS', name: 'Baptist High School', type: 'secondary', town: 'Awka', state: 'Anambra', phone: '08030000000', email: 'a@b.c', status: 'active', plan_end: new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10), free_first_year: true, extra_storage_mb: 0, group_id: 'g1' };
const S2 = { ...S1, id: '33333333-3333-3333-3333-333333333333', code: 'STM', name: 'St Mary Primary School with a very long name to test wrapping on phones', type: 'primary', group_id: null };
const U = { id: '22222222-2222-2222-2222-222222222222', email: 'o@x.test', user_metadata: {} };
const T = {
  schools: [S1, S2], profiles: [], payments: [], alerts: [],
  school_groups: [{ id: 'g1', name: 'Grace Schools', discount_pct: 15, created_at: now }],
  products: [{ id: 'p1', name: 'Verified badge', description: 'Shows a badge on your school page.', kind: 'badge', price_kobo: 500000, storage_mb: 0, billing: 'yearly', active: true, sort: 1 }, { id: 'p2', name: '5 GB storage', description: '', kind: 'storage', price_kobo: 600000, storage_mb: 5120, billing: 'once', active: true, sort: 2 }],
  school_products: [{ id: 'sp1', school_id: S1.id, product_id: 'p1', status: 'active', granted_by: 'owner', granted_at: now, expires_at: null }],
  school_ratings: [{ school_id: S1.id, rater: 'r1', stars: 5, comment: 'Lovely app for our teachers', created_at: now }, { school_id: S1.id, rater: 'r2', stars: 4, comment: '', created_at: now }],
};
const RPC = { am_owner: () => true, am_worker: () => false, school_usage: () => ({ used_bytes: 1e6, limit_bytes: 1073741824 }), ping: () => now };
const log = []; const errors = []; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const b = await chromium.launch();
async function mk(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((u) => { window.WebSocket = class { constructor() { setTimeout(() => { if (this.onclose) this.onclose(); }, 20); } send() {} close() {} }; localStorage.setItem('diviro.session', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3000, user: u })); }, U);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(w + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(w + ' console: ' + m.text()); });
  await ctx.route('**/*supabase.co/**', async (route) => {
    const req = route.request(); const u = new URL(req.url()); const j = (s, body, h = {}) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...h }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.pathname.startsWith('/auth/v1/')) return j(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600, user: U, ...U });
    if (u.pathname.startsWith('/rest/v1/rpc/')) { const n = u.pathname.split('/').pop(); log.push({ m: 'RPC', t: n, body: req.postDataJSON() }); const f = RPC[n]; return j(200, f ? f(req.postDataJSON() || {}) : null); }
    if (u.pathname.startsWith('/rest/v1/')) {
      const t = u.pathname.split('/').pop();
      if (req.method() !== 'GET') { log.push({ m: req.method(), t, q: u.search, body: req.postDataJSON() }); return j(201, [{}]); }
      let rows = (t === 'profiles' ? [] : T[t] || []).slice();
      for (const [k, v] of u.searchParams) if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
      return j(200, rows);
    }
    return j(404, {});
  });
  return p;
}
const base = 'http://localhost:' + PORT + '/app/';
const phone = await mk(360, 800), desk = await mk(1280, 900);
const routes = ['/owner', '/owner/groups', '/owner/products', '/owner/ratings', '/owner/school/' + S1.id, '/owner/school/' + S2.id];
for (const [p, w] of [[phone, 360], [desk, 1280]]) {
  await p.goto(base); await p.waitForTimeout(500);
  for (const h of routes) {
    await p.goto(base + '#' + h); await p.waitForTimeout(500);
    const bad = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => document.body.innerText);
    ok(!bad && txt.length > 60 && !/Could not load/.test(txt), `${w}px ${h} renders, no sideways scroll`);
    if (h === '/owner') ok(/Groups/.test(txt) && /Products/.test(txt) && /Ratings/.test(txt), `${w}px dashboard has the new tiles`);
    if (h === '/owner/groups') ok(/Grace Schools/.test(txt) && /15% off/.test(txt) && /₦89,250\/yr/.test(txt) && /₦29,750\/term/.test(txt) && /₦63,750\/yr/.test(txt), `${w}px group prices discounted`);
    if (h === '/owner/products') ok(/₦5,000/.test(txt) && /1 school bought/.test(txt) && !/verified tick/i.test(txt), `${w}px products show price and buyers`);
    if (h === '/owner/ratings') ok(/4\.5/.test(txt) && /Lovely app/.test(txt), `${w}px ratings average and comment`);
    if (h.endsWith(S1.id)) ok(/Store and extras/.test(txt) && /Verified badge/.test(txt) && /Given by DIVIRO/.test(txt), `${w}px school card lists products`);
  }
}
const p = desk;
// create group
await p.goto(base + '#/owner/groups'); await p.waitForTimeout(400);
await p.click('[data-act=grpnew]'); await p.fill('[name=name]', 'Hope Schools'); await p.fill('[name=pct]', '20'); await p.click('form[data-form=grpsave] button[type=submit]'); await p.waitForTimeout(300);
await p.click('[data-cf="1"]'); await p.waitForTimeout(500);
let r = log.find((x) => x.m === 'POST' && x.t === 'school_groups'); ok(r && r.body.name === 'Hope Schools' && r.body.discount_pct === 20, 'create group sends POST school_groups {name, discount_pct}');
// assign school
await p.click('[data-act=grpadd]'); await p.waitForTimeout(200); await p.click('[data-cf="1"]'); await p.waitForTimeout(400);
r = log.find((x) => x.m === 'PATCH' && x.t === 'schools'); ok(r && r.body.group_id === 'g1' && r.q.includes('id=eq.' + S2.id), 'assign school PATCHes schools.group_id');
// bad discount blocked by validation
await p.click('[data-act=grpnew]'); await p.fill('[name=name]', 'Bad'); await p.evaluate(() => { document.querySelector('[name=pct]').removeAttribute('max'); }); await p.fill('[name=pct]', '150'); const n0 = log.length; await p.click('form[data-form=grpsave] button[type=submit]'); await p.waitForTimeout(300);
ok(log.length === n0 && !(await p.$('[data-cf]')), 'discount over 100 is refused');
// create product
await p.goto(base + '#/owner/products'); await p.waitForTimeout(400);
await p.click('[data-act=prodnew]'); await p.fill('[name=name]', 'Extra 10 GB'); await p.fill('form[data-form=prodsave] [name=description]', 'More room'); await p.selectOption('[name=kind]', 'storage'); await p.fill('[name=naira]', '12500.5'); await p.fill('[name=storage_mb]', '10240'); await p.selectOption('[name=billing]', 'yearly');
await p.click('form[data-form=prodsave] button[type=submit]'); await p.waitForTimeout(300); await p.click('[data-cf="1"]'); await p.waitForTimeout(500);
r = log.find((x) => x.m === 'POST' && x.t === 'products'); ok(r && r.body.price_kobo === 1250050 && r.body.kind === 'storage' && r.body.storage_mb === 10240 && r.body.billing === 'yearly' && r.body.active === true, 'create product stores price_kobo = naira*100');
// grant / revoke
await p.goto(base + '#/owner/school/' + S1.id); await p.waitForTimeout(500);
await p.click('[data-act=spgrant]'); await p.waitForTimeout(200); await p.click('[data-cf="1"]'); await p.waitForTimeout(400);
r = log.find((x) => x.m === 'RPC' && x.t === 'owner_grant_product'); ok(r && r.body.p_school === S1.id && r.body.p_product === 'p2', 'grant calls owner_grant_product');
await p.click('[data-act=sprevoke]'); await p.waitForTimeout(200); await p.click('[data-cf="1"]'); await p.waitForTimeout(400);
r = log.find((x) => x.m === 'RPC' && x.t === 'owner_revoke_product'); ok(r && r.body.p_product === 'p1', 'revoke calls owner_revoke_product');
console.log(errors.length ? 'SCRIPT ERRORS:\n' + [...new Set(errors)].join('\n') : 'no script errors'); if (errors.length) fails++;
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
