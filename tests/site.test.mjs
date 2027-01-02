// Website test: the public home page is plain HTML (no app code), looks right, and old/app links are forwarded to /app/.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8097);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const b = await chromium.launch();
async function page(w, h, extra = {}) { const ctx = await b.newContext({ viewport: { width: w, height: h }, ...extra }); const p = await ctx.newPage(); const errs = [], reqs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => reqs.push(r.url())); await ctx.route(/fonts\.|supabase\.co/, (r) => r.abort()); return { p, errs, reqs }; }
for (const [w, n] of [[1280, 'laptop'], [390, 'phone']]) {
  const { p, errs, reqs } = await page(w, 800);
  await p.goto('http://localhost:8097/'); await p.waitForTimeout(500);
  ok(await p.locator('.lp h1').count() === 1, n + ': home page is already in the HTML');
  ok(!reqs.some((u) => /\/js\//.test(u)), n + ': no app JavaScript is loaded');
  ok(!reqs.some((u) => /css\/(app|brand|showcase|library|home|prefs|tools|community|student-premium|compact|pdf-viewer)\.css/.test(u)), n + ': no app CSS is loaded');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), n + ': no sideways scroll');
  const hrefs = await p.$$eval('.lp a', (as) => as.map((a) => a.getAttribute('href')));
  ok(hrefs.every((h) => !h.startsWith('#/')), n + ': no old hash links');
  ok(hrefs.filter((h) => h.startsWith('/app/')).length >= 5, n + ': app links go to /app/');
  for (let y = 0; y < 12000; y += 300) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(40); } await p.waitForTimeout(700);
  ok(await p.evaluate(() => [...document.querySelectorAll('.rv')].every((e) => e.classList.contains('shw'))), n + ': sections appear when scrolled to');
  ok(hrefs.includes('/app/?install=1') && hrefs.includes('/app/'), n + ': has Install app and Open in browser');
  ok(errs.length === 0, n + ': no script errors ' + errs.join('|'));
  await p.addStyleTag({ content: '.lp .rv{opacity:1!important;transform:none!important}' }); await p.screenshot({ path: '/tmp/claude-0/sp/site-' + n + '.png', fullPage: true });
}
// forwarding
for (const [from, to] of [['/#/s/BHS', '/app/#/s/BHS'], ['/?paid=1', '/app/?paid=1'], ['/#access_token=abc&type=recovery', '/app/#access_token=abc&type=recovery'], ['/#/signin', '/app/#/signin']]) {
  const { p } = await page(390, 800); await p.goto('http://localhost:8097' + from); await p.waitForTimeout(500);
  ok(p.url().startsWith('http://localhost:8097/app/'), 'forwards ' + from + ' to the app (' + p.url() + ')');
}
{ const { p } = await page(390, 800); await p.goto('http://localhost:8097/#price'); await p.waitForTimeout(400); ok(p.url().includes('localhost:8097/#price'), '#price stays on the website'); }
{ const { p } = await page(390, 800); await p.emulateMedia?.({}); await p.addInitScript(() => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => /standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q); }); await p.goto('http://localhost:8097/'); await p.waitForTimeout(500); ok(p.url().startsWith('http://localhost:8097/app/'), 'installed app opening the website goes to /app/ (' + p.url() + ')'); }
{ const { p } = await page(390, 800); await p.goto('http://localhost:8097/app/?install=1'); await p.waitForSelector('#sheet', { timeout: 8000 }).catch(() => {}); ok(await p.locator('#sheet [data-act=install]').count() === 1, 'install page shows the Install box'); ok(!p.url().includes('install=1'), 'install flag removed from the address'); }
// inner pages
for (const pg of ['about.html', 'services.html', 'contact.html', 'help.html', 'privacy.html', 'terms.html', 'practice/', 'practice/waec/', 'practice/jamb/', 'practice/waec/mathematics/', 'practice/jamb/english-language/', 'teachers/', 'teachers/lesson-note-generator/', 'teachers/report-card-comments/', 'articles/', 'articles/check-school-result-online.html', '404.html']) {
  for (const w of [390, 1280]) {
    const { p, errs, reqs } = await page(w, 800); await p.goto('http://localhost:8097/' + pg); await p.waitForTimeout(250);
    ok(await p.locator('.top .brand').count() === 1 && await p.locator('h1').count() === 1, pg + ' @' + w + ': header and one title');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pg + ' @' + w + ': no sideways scroll');
    ok(!reqs.some((u) => /\/js\//.test(u)) && errs.length === 0, pg + ' @' + w + ': no app code, no errors');
  }
}
{ const { p } = await page(390, 800); await p.goto('http://localhost:8097/help.html'); ok(await p.locator('details').count() >= 15, 'help has the questions'); await p.click('summary >> nth=0'); ok(await p.locator('details[open]').count() === 1, 'help answer opens'); }
// the app page is not indexable and has no landing
const app = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
ok(/noindex/.test(app) && !/canonical/.test(app), 'app page is noindex, no canonical');
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
ok(/rel="canonical" href="https:\/\/diviro.com.ng\/"/.test(home) && !/manifest/.test(home) && !/noindex/.test(home), 'website has canonical, no manifest, indexable');
const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
ok(man.start_url === '/app/#/' && man.scope === '/app/' && man.id === '/', 'manifest points at /app/');
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
