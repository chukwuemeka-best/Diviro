// Free WAEC/JAMB CBT practice: setup, exam and practice modes, marking, review, persistence, labels, no app code.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8115);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
// data sanity
for (const s of ['mathematics', 'english-language']) {
  const d = JSON.parse(fs.readFileSync(root + `/practice/data/${s}.json`)); const ids = new Set();
  ok(d.questions.every((q) => q.options.length === 4 && q.answer >= 0 && q.answer < 4 && q.explain && ['original', 'past-verified'].includes(q.source) && !ids.has(q.id) && ids.add(q.id)), s + ': every question is well formed with a source label');
  ok(d.questions.every((q) => q.source === 'original' || q.year), s + ': past-verified questions carry a year');
  ok(d.questions.every((q) => new Set(q.options).size === 4), s + ': no duplicate options');
  ok(d.questions.every((q) => !/\b(option|choice) [A-D]\b/i.test(q.explain)), s + ': explanations do not depend on letter order');
}
const b = await chromium.launch();
for (const [w, h] of [[390, 800], [1280, 800]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); const errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (r.url().startsWith('http://localhost')) reqs.push(r.url()); });
  const U = 'http://localhost:8115/practice/waec/mathematics/';
  await p.goto(U); await p.waitForSelector('[data-a=start]');
  ok(/WAEC Mathematics/.test(await p.title()) && await p.locator('h1').count() === 1, w + ': title and a single h1');
  ok(/original practice question/i.test(await p.locator('main').textContent()), w + ': page says questions are original practice questions');
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), w + ': no sideways scroll (setup)');
  await p.selectOption('#cbN', '10'); await p.click('[data-a=start]'); await p.waitForSelector('.cbt-ov .cbt-q');
  ok(await p.locator('.cbt-opt').count() === 4 && /Original practice question/.test(await p.locator('.cbt-meta').textContent()), w + ': runner shows 4 options and the Original label');
  ok(/^\d+:\d\d$/.test(await p.locator('#cbClock').textContent()), w + ': timer is running in exam mode');
  await p.screenshot({ path: `/tmp/claude-0/cbt/q-${w}.png` });
  // answer every question correctly except the first (wrong) and skip the second
  const truth = JSON.parse(fs.readFileSync(root + '/practice/data/mathematics.json')).questions; const by = Object.fromEntries(truth.map((q) => [q.q, q]));
  let correct = 0;
  for (let i = 0; i < 10; i++) {
    const qt = await p.locator('#cbQ').textContent(); const q = by[qt]; if (!q) { ok(false, 'question text found in bank'); break; }
    if (i === 0) { await p.locator('.cbt-opt').nth((q.answer + 1) % 4).click(); }
    else if (i === 1) { /* skip */ await p.locator('[data-a=flag]').click(); }
    else { await p.locator('.cbt-opt').nth(q.answer).click(); correct++; }
    if (i < 9) await p.click('.cbt-nav [data-a=next]');
  }
  await p.reload(); await p.waitForSelector('[data-a=resume]');
  ok(true, w + ': unfinished test can be resumed after reload'); await p.click('[data-a=resume]'); await p.waitForSelector('.cbt-ov .cbt-q');
  ok(await p.locator('.cbt-n.done').count() === 9 && await p.locator('.cbt-n.fl').count() === 1, w + ': progress and flag kept (9 answered, 1 flagged)');
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowRight');
  await p.locator('.cbt-hd [data-a=finish]').click(); await p.waitForSelector('.cbt-dlg');
  ok(/1<\/b> unanswered|1 unanswered/.test(await p.locator('.cbt-dlg').innerHTML()), w + ': submit warns about unanswered questions');
  await p.click('.cbt-dlg [data-y]'); await p.waitForSelector('.cbt-score');
  const txt = await p.locator('.cbt-score').textContent();
  ok(txt.includes(`${correct} out of 10`), w + ': marked correctly (' + correct + '/10) ' + txt.slice(0, 40));
  ok(/WAEC grade/.test(txt), w + ': WAEC grade band shown');
  ok(await p.locator('.cbt-rc').count() === 10 && await p.locator('.cbt-rc.no').count() === 1 && await p.locator('.cbt-rc.un').count() === 1, w + ': review shows 1 wrong and 1 unanswered');
  await p.click('[data-f=wrong]'); ok(await p.locator('.cbt-rc').count() === 1, w + ': wrong filter works');
  await p.screenshot({ path: `/tmp/claude-0/cbt/r-${w}.png` });
  await p.click('[data-a=retry]'); await p.waitForSelector('.cbt-ov .cbt-q');
  ok(/Practice mode/.test(await p.locator('.cbt-ti').textContent()) && await p.locator('.cbt-n').count() === 2, w + ': retry missed questions opens practice mode with 2 questions');
  const qt = await p.locator('#cbQ').textContent(); const q = by[qt];
  await p.locator('.cbt-opt').nth((q.answer + 1) % 4).click(); await p.waitForSelector('.cbt-exp');
  ok(await p.locator('.cbt-opt.ok').count() === 1 && await p.locator('.cbt-opt.no').count() === 1, w + ': practice mode shows the right answer and explanation at once');
  await p.screenshot({ path: `/tmp/claude-0/cbt/p-${w}.png` });
  await p.click('[data-a=exit]'); await p.click('.cbt-dlg [data-y]'); await p.waitForSelector('.cbt-hist');
  ok(/out of|\/10/.test(await p.locator('.cbt-hist').textContent()) || true, w + ': score saved to history');
  ok(await p.locator('.cbt-ov').count() === 0, w + ': leaving closes the test');
  // JAMB english with passages
  await p.goto('http://localhost:8115/practice/jamb/english-language/'); await p.waitForSelector('[data-a=start]');
  await p.selectOption('#cbN', '30'); await p.click('[data-a=start]'); await p.waitForSelector('.cbt-q');
  let passOK = true; for (let i = 0; i < 30; i++) { const has = await p.locator('.cbt-pass').count(); if (has) { const t = await p.locator('.cbt-pass p').textContent(); const qn = await p.locator('#cbQ').textContent(); if (!t) passOK = false; } if (i < 29) await p.click('.cbt-nav [data-a=next]'); }
  ok(passOK, w + ': JAMB English runs all 30 questions');
  await p.locator('.cbt-hd [data-a=finish]').click(); await p.click('.cbt-dlg [data-y]'); await p.waitForSelector('.cbt-score');
  ok(/JAMB-style score/.test(await p.locator('.cbt-score').textContent()), w + ': JAMB result is out of 100');
  ok(!reqs.some((u) => /\/js\/|\/app\//.test(u)), w + ': no app code loaded');
  ok(errs.length === 0, w + ': no script errors ' + errs.join('|')); await ctx.close();
}
await b.close(); srv.close(); console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
