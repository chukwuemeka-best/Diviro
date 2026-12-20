// UI smoke test against a fake backend: every screen must render without script errors or sideways scrolling.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p === '/' || p === '/app/') p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8099);
const S1 = { id: '11111111-1111-1111-1111-111111111111', code: 'BHS', name: 'Baptist High School', type: 'secondary', town: 'Awka', state: 'Anambra', phone: '08030000000', email: 'a@b.c', status: 'active', plan_end: new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10), free_first_year: true, extra_storage_mb: 0, logo_path: null };
const U = { id: '22222222-2222-2222-2222-222222222222', email: 'admin@bhs.test', user_metadata: { full_name: 'Ada Obi', phone: '08031112222' } };
let role = null; // null guest | admin | teacher | student | owner
const prof = () => ({ id: U.id, role: role === 'owner' ? 'student' : role, school_id: S1.id, full_name: 'Ada Obi', phone: '08031112222' });
const note = (i) => ({ id: '3000000' + i + '-0000-0000-0000-000000000000', school_id: S1.id, author_id: U.id, author_name: 'Mr Eze', title: 'Algebra: simple equations ' + i + ' with a very long title that must wrap nicely on a small phone screen', class_level: 'JSS 1', term: 'First term', session: '2026/2027', subject: 'Mathematics', description: 'Worked examples.', file_path: 's/x/y/a.pdf', file_name: 'algebra.pdf', file_bytes: 120000, created_at: new Date().toISOString() });
const T = {
  school_websites: [{ school_id: S1.id, external_url: 'https://example.com/', hidden: false }], school_website_files: [],
  schools: [S1], profiles: [], notes: [note(1), note(2)], notices: [{ id: 'n1', school_id: S1.id, title: 'Resumption date', body: 'School resumes on Monday.', created_at: new Date().toISOString() }],
  library_items: [{ id: 'l1', school_id: S1.id, title: 'WAEC Maths 2023', kind: 'Past_questions', source_url: 'https://example.com', file_bytes: 0, created_by: U.id, created_at: new Date().toISOString() }],
  projects: [{ id: 'p1', school_id: S1.id, author_id: U.id, author_name: 'Chidi', title: 'My poem', body: 'Roses are red', type: 'Poem', likes: 2, hidden: false, created_at: new Date().toISOString() }],
  result_sets: [{ id: 'r1', school_id: S1.id, term_label: '2026/2027 First term', template: 'tiles', subjects: ['Maths', 'English'], visible: true, published_at: new Date().toISOString() }],
  students: [{ id: 's1', school_id: S1.id, seq: 1, student_no: 'BHS-0001', name: 'Chidi Okeke', class_name: 'JSS 1', admission_no: '' }],
  products: [{ id: 'pr1', name: 'Extra storage 1 GB', description: 'More room for notes', kind: 'storage', price_kobo: 600000, storage_mb: 1024, billing: 'yearly', active: true, sort: 1 }], school_products: [], school_gallery: [{ id: 'g1', school_id: S1.id, image_path: 'sb/x/1.jpg', image_bytes: 1000, sort: 1 }, { id: 'g2', school_id: S1.id, image_path: 'sb/x/2.jpg', image_bytes: 1000, sort: 2 }], school_groups: [],
  school_settings: [{ school_id: S1.id, listed: true, show_code: true, join_mode: 'open', show_contact: true, showcase_on: true, showcase_comments: true, push_on_upload: true, motto: 'Light and Truth', session: '2026/2027', term: 'Second term', join_code: 'AB12CD' }],
  invites: [], payments: [{ id: 'pay1', school_id: S1.id, amount_kobo: 9000000, status: 'success', purpose: 'year', reference: 'ref1', created_at: new Date().toISOString() }], alerts: [{ id: 1, kind: 'payment_mismatch', detail: 'x', resolved: false, created_at: new Date().toISOString() }], note_stats: [], result_log: [], platform_owners: [],
};
const RPC = {
  am_owner: () => role === 'owner', ping: () => new Date().toISOString(), track_view: () => null, like_project: () => 3, report_project: () => 1, report_counts: () => [{ project_id: 'p1', reports: 2 }],
  school_usage: () => ({ used_bytes: 300e6, limit_bytes: 1073741824, can_write: true, plan_end: S1.plan_end, status: 'active' }),
  check_result: (a) => (a.p_pin === '1234' ? { ok: true, school: { name: S1.name, code: 'BHS' }, student: { name: 'Chidi Okeke', class: 'JSS 1', student_no: 'BHS-0001' }, sets: [{ term: '2026/2027 First term', template: 'tiles', subjects: ['Maths', 'English'], scores: [78, 55], total: 133, position: 1, of: 30 }] } : { ok: false, error: 'invalid', message: 'We could not find a result with these details.' }),
  publish_results: (a) => ({ set_id: 'r2', kept: 0, new_students: a.p_rows.map((r, i) => ({ id: 'n' + i, student_no: 'BHS-010' + i, name: r.name, class: r.class, pin: '48' + i + '271' })) }),
  export_school_data: () => ({ students: [{ student_no: 'BHS-0001', name: 'A', class: 'JSS 1' }], results: [{ term: 'T', subjects: ['M'], rows: [{ student_no: 'BHS-0001', name: 'A', class: 'JSS 1', scores: [5] }] }] }),
  school_team: () => [{ user_id: U.id, full_name: 'Ada Obi', username: 'ada', phone: '08031112222', granted: 'admin', using_type: 'admin', active_here: true, joined: new Date().toISOString() }, { user_id: '55555555-5555-5555-5555-555555555555', full_name: 'Mr Eze', username: 'eze', phone: '08030000001', granted: 'teacher', using_type: 'teacher', active_here: true, joined: new Date().toISOString() }, { user_id: '66666666-6666-6666-6666-666666666666', full_name: 'Chidi Okeke', username: 'chidi', phone: '', granted: 'student', using_type: 'student', active_here: true, joined: new Date().toISOString() }], set_account_type: (a) => a.p_type, set_member_role: () => null, remove_member: () => null,
  reset_pin: () => ({ student_no: 'BHS-0001', name: 'Chidi Okeke', pin: '112233' }), join_school: () => 'student', school_join_id: () => '48213#', regen_join_id: () => '90210$', register_school: () => S1.id,
};
const errors = []; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const b = await chromium.launch();
async function mk(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => { window.WebSocket = class { constructor() { setTimeout(() => { if (this.onclose) this.onclose(); }, 20); } send() {} close() {} }; }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(w + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(w + ' console: ' + m.text()); });
  await ctx.route('**/*supabase.co/**', async (route) => {
    if (globalThis.__off) return route.abort('connectionfailed');
    const req = route.request(); const u = new URL(req.url()); const j = (s, body, h = {}) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...h }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.pathname.startsWith('/auth/v1/user')) return j(200, U);
    if (u.pathname.startsWith('/auth/v1/token')) return j(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600, user: U });
    if (u.pathname.startsWith('/auth/v1/signup')) return j(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600, user: U });
    if (u.pathname.startsWith('/rest/v1/rpc/')) { const n = u.pathname.split('/').pop(); const f = RPC[n]; return j(200, f ? f(req.postDataJSON() || {}) : null); }
    if (u.pathname.startsWith('/functions/v1/')) return j(200, { url: 'https://example.com/f', path: 's/x/y/z' });
    if (u.pathname.startsWith('/rest/v1/')) {
      const t = u.pathname.split('/').pop(); let rows = (t === 'profiles' ? (role ? [prof()] : []) : T[t] || []).slice();
      for (const [k, v] of u.searchParams) { if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3)); }
      if (req.method() !== 'GET') return j(201, [{}]);
      if ((req.headers().prefer || '').includes('count=exact')) return j(200, [], { 'content-range': `0-0/${rows.length}` });
      return j(200, rows);
    }
    return j(404, {});
  });
  await ctx.route('**/example.com/**', (r) => r.fulfill({ status: 200, body: 'x' }));
  return { ctx, p };
}
async function seeAll(p, label, paths) {
  for (const h of paths) {
    await p.goto('http://localhost:8099/app/#' + h); await p.waitForTimeout(500);
    const bad = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => document.body.innerText.length);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + label.replace(/ /g, '_') + h.replace(/[^a-z0-9]/gi, '_') + '.png' });
    ok(!bad && txt > 40, `${label} ${h} renders, no sideways scroll`);
  }
}
const phone = await mk(390, 800), desk = await mk(1440, 900);
for (const { p, w } of [{ p: phone.p, w: 'phone' }, { p: desk.p, w: 'laptop' }]) {
  role = null; await p.goto('http://localhost:8099/app/#/about'); await p.waitForTimeout(600);
  await seeAll(p, w + ' guest', ['/about', '/schools', '/signin', '/signup', '/signup?as=school', '/reset', '/legal/terms', '/legal/privacy', '/results', '/diagnose', '/account']);
  await p.goto('http://localhost:8099/app/#/s/BHS'); await p.waitForTimeout(600);
  await seeAll(p, w + ' reader', ['/home', '/saved', '/notes', '/note/30000001-0000-0000-0000-000000000000', '/library', '/showcase']);
}
// result check
{ const p = phone.p; await p.goto('http://localhost:8099/app/#/results'); await p.waitForTimeout(400); await p.fill('[name=no]', 'BHS-0001'); await p.fill('[name=pin]', '0000'); await p.click('button[type=submit]'); await p.waitForTimeout(500); ok((await p.textContent('#resout')).includes('could not find'), 'wrong PIN shows friendly error');
  await p.fill('[name=pin]', '1234'); await p.click('button[type=submit]'); await p.waitForTimeout(500); ok((await p.textContent('#resout')).includes('Chidi Okeke'), 'right PIN shows result'); }
// no jump to the top when something on the page refreshes
{ const p = phone.p; await p.goto('http://localhost:8099/app/#/library'); await p.waitForTimeout(600); await p.evaluate(() => { document.body.style.minHeight = '4000px'; window.scrollTo(0, 500); });
  await p.evaluate(() => { const b = document.querySelector('[data-act=libtab][data-v=general]'); if (b) b.click(); }); await p.waitForTimeout(700);
  const y = await p.evaluate(() => window.scrollY); ok(y > 400, 'page keeps its place after a refresh (scrollY ' + y + ')');
  const tabs = await p.$$eval('.bottom a', (a) => a.map((x) => x.textContent.trim())); ok(tabs.join(',') === 'Home,Library,Showcase,Account', 'student tabs are Home, Library, Showcase, Account: ' + tabs.join(',')); }
// account type: a student sees three types, the locked ones explain how to get them
{ role = 'student'; const p = phone.p; await p.goto('http://localhost:8099/app/'); await p.evaluate((u) => localStorage.setItem('diviro.session', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3000, user: u })), U); await p.reload(); await p.waitForTimeout(500); await p.goto('http://localhost:8099/app/#/s/BHS'); await p.waitForTimeout(500); await p.goto('http://localhost:8099/app/#/account'); await p.waitForTimeout(700);
  ok((await p.textContent('#view')).includes('Account type'), 'account page has an Account type line');
  await p.click('[data-act=acctype]'); await p.waitForTimeout(300);
  ok((await p.$$('.atype')).length === 3, 'account type sheet lists student, teacher, administrator');
  await p.click('[data-act=settype][data-t=teacher]'); await p.waitForTimeout(300);
  ok(!!(await p.$('[data-form=joinanother] input[name=invite]')), 'a locked type asks for the school teacher password');
  await p.goto('http://localhost:8099/app/#/home'); await p.waitForTimeout(300); await p.goto('http://localhost:8099/app/#/account'); await p.waitForTimeout(500); await p.click('[data-act=acctype]'); await p.click('[data-act=settype][data-t=admin]'); await p.waitForTimeout(300);
  ok((await p.textContent('#sheet')).includes('Make administrator'), 'administrator type explains how to get it'); }
// admin
role = 'admin';
for (const { p, w } of [{ p: phone.p, w: 'phone' }, { p: desk.p, w: 'laptop' }]) {
  await p.goto('http://localhost:8099/app/'); await p.evaluate((u) => localStorage.setItem('diviro.session', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3000, user: u })), U); await p.reload(); await p.waitForTimeout(700);
  await seeAll(p, w + ' admin', ['/admin', '/admin/results', '/admin/results/new', '/admin/notices', '/admin/showcase', '/admin/team', '/admin/website', '/admin/plan', '/admin/settings', '/admin/store', '/admin/gallery', '/admin/uploads', '/upload', '/notes', '/account']);
}
{ const p = desk.p; await p.goto('http://localhost:8099/app/#/admin/results/new'); await p.waitForTimeout(500);
  await p.fill('[name=data]', 'Name\tClass\tMaths\tEnglish\nAda Obi\tJSS 1\t78\t65\nBayo Ade\tJSS 1\t101\t50'); await p.click('button[type=submit]'); await p.waitForTimeout(400);
  ok((await p.textContent('#prev')).includes('not a score'), 'bad score is caught');
  await p.fill('[name=data]', 'Name\tClass\tMaths\tEnglish\nAda Obi\tJSS 1\t78\t65\nBayo Ade\tJSS 1\t90\t50'); await p.click('button[type=submit]'); await p.waitForTimeout(400);
  ok((await p.textContent('#prev')).includes('Publish 20'), 'preview shows publish button');
  await p.click('[data-act=dopublish]'); await p.waitForTimeout(300); await p.click('[data-cf="1"]'); await p.waitForTimeout(500);
  ok((await p.textContent('#view')).includes('PINs for 2 new students'), 'PIN cards shown after publish'); }
// live update: a new note appears by itself, the page stays put
{ const p = phone.p; await p.goto('http://localhost:8099/app/#/notes'); await p.waitForTimeout(700);
  await p.evaluate(() => { document.body.style.minHeight = '4000px'; window.scrollTo(0, 300); });
  const before = await p.evaluate(() => window.scrollY); T.notes.push({ ...note(3), title: 'Brand new live note' });
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);
  ok((await p.textContent('#view')).includes('Brand new live note'), 'new note appears without refreshing');
  const after = await p.evaluate(() => window.scrollY); ok(Math.abs(after - before) < 5, 'live update keeps scroll place (' + before + ' to ' + after + ')'); }
// website: a school with a website shows "View Website" in the list and on its Home
role = null; { const p = phone.p; await p.goto('http://localhost:8099/app/'); await p.reload(); await p.waitForTimeout(600); await p.goto('http://localhost:8099/app/#/schools'); await p.waitForTimeout(900);
  ok((await p.textContent('#view')).includes('View Website'), 'school list shows View Website for a school with a website'); }
role = 'student'; { const p = phone.p; await p.goto('http://localhost:8099/app/'); await p.reload(); await p.waitForTimeout(600); await p.goto('http://localhost:8099/app/#/s/BHS'); await p.waitForTimeout(500); await p.goto('http://localhost:8099/app/#/home'); await p.waitForTimeout(900);
  ok((await p.textContent('#view')).includes('View Website'), 'school Home shows View Website'); }
// offline: school panel opens from what was last read; changes made offline wait, then are sent
role = 'admin'; { const p = phone.p; await p.goto('http://localhost:8099/app/'); await p.reload(); await p.waitForTimeout(600); await p.goto('http://localhost:8099/app/#/s/BHS'); await p.waitForTimeout(500);
  for (const h of ['/admin', '/admin/team', '/admin/notices', '/admin/settings']) { await p.goto('http://localhost:8099/app/#' + h); await p.waitForTimeout(600); }
  globalThis.__off = true; await phone.ctx.setOffline(true);
  for (const h of ['/admin', '/admin/team', '/admin/notices', '/admin/settings']) { await p.goto('http://localhost:8099/app/#/home'); await p.waitForTimeout(200); await p.goto('http://localhost:8099/app/#' + h); await p.waitForTimeout(700);
    const t = await p.textContent('#view'); ok(!/Could not load this page/.test(t) && t.length > 40, 'offline: ' + h + ' opens from saved data' + (/Could not load/.test(t) ? ' -> ' + t.slice(0, 160) : '')); }
  let posted = 0; p.on('requestfinished', (r) => { if (r.method() === 'POST' && /rest\/v1\/notices/.test(r.url())) posted++; });
  const q = await p.evaluate(async () => { const api = await import('/js/api.js'); const r = await api.from('notices').insert({ school_id: 'x', title: 'Written offline', body: 'b' }); return { queued: !!r.queued, n: await api.queuedCount(), r: JSON.stringify(r).slice(0,80) }; }).catch((e) => ({ err: String(e.message) }));
  ok(q.queued && q.n === 1, 'offline: a notice is kept on the phone'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !document.getElementById('qbar').hidden), 'offline: waiting-changes note is shown');
  globalThis.__off = false; await phone.ctx.setOffline(false); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(1200);
  ok(posted === 1, 'online again: the kept notice was sent (' + posted + ')'); ok(await p.evaluate(() => document.getElementById('qbar').hidden), 'online again: waiting note is gone'); }
role = 'owner'; { const p = desk.p; await p.goto('http://localhost:8099/app/'); await p.reload(); await p.waitForTimeout(600); await seeAll(p, 'laptop owner', ['/owner', '/owner/schools', '/owner/school/' + S1.id, '/owner/payments', '/owner/alerts', '/owner/library', '/owner/ai', '/owner/settings', '/owner/team', '/owner/referrals', '/owner/requests', '/owner/audit', '/owner/sources']); }
console.log(errors.length ? 'SCRIPT ERRORS:\n' + [...new Set(errors)].join('\n') : 'no script errors'); if (errors.length) fails++;
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
