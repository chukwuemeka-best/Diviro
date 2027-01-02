// Free teacher tools: lesson note and report card comments work with no account, no app code, and nothing is sent anywhere.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8114);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const b = await chromium.launch();
for (const w of [390, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); const p = await ctx.newPage(); const errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (!r.url().startsWith('http://localhost')) return; reqs.push(r.url()); });
  await p.goto('http://localhost:8114/teachers/lesson-note-generator/');
  await p.click('#lnForm button[type=submit]'); await p.waitForTimeout(200);
  ok(await p.locator('#lnOut').isHidden(), w + ': needs subject and topic first');
  await p.click('#lnSample'); await p.waitForTimeout(300);
  ok(await p.locator('#lnOut h1').count() === 1 && await p.locator('#lnOut tbody tr').count() === 7, w + ': lesson note has 7 teaching steps');
  const mins = (await p.$$eval('#lnOut tbody td small', (e) => e.map((x) => parseInt(x.textContent, 10)))).reduce((a, c) => a + c, 0);
  ok(mins === 40, w + ': step timings add up to the period (' + mins + ')');
  const txt = await p.locator('#lnOut').textContent(); ok(/pupils should be able to/.test(txt) && /Evaluation/.test(txt) && /Assignment/.test(txt), w + ': has objectives, evaluation and assignment');
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), w + ': no sideways scroll (lesson)');
  await p.goto('http://localhost:8114/teachers/report-card-comments/');
  await p.fill('input[name=name]', 'Ada'); await p.selectOption('select[name=pron]', 'she'); await p.check('input[name=str][value=reading]'); await p.click('#rcForm button[type=submit]'); await p.waitForTimeout(300);
  const c = await p.$$eval('.opt p', (e) => e.map((x) => x.textContent));
  ok(c.length === 3 && new Set(c).size === 3, w + ': three different comments');
  ok(c.every((x) => x.includes('Ada') && !/\bHe\b|\bhe\b/.test(x) && !/\{/.test(x)), w + ': name and pronoun filled correctly');
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), w + ': no sideways scroll (comments)');
  ok(!reqs.some((u) => /\/js\/|\/app\//.test(u)), w + ': no app code loaded');
  ok(errs.length === 0, w + ': no script errors ' + errs.join('|')); await ctx.close();
}
await b.close(); srv.close(); console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
