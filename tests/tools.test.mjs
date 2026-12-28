// Notes writer and calculator in a real browser (no backend needed).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname); const PORT = 8103;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p === '/' || p === '/app/') p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(PORT);
let fails = 0; const errors = []; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('PASS', m); };
const b = await chromium.launch();
for (const [w, h] of [[360, 740], [1280, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => { window.WebSocket = class { constructor() { setTimeout(() => this.onclose && this.onclose(), 10); } send() {} close() {} }; });
  await ctx.route('**/*supabase.co/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(w + ': ' + e.message));
  const base = `http://localhost:${PORT}/app/`;
  await p.goto(base + '#/tools'); await p.waitForTimeout(500);
  const noX = async () => !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
  ok(/Notes/.test(await p.innerText('body')) && await noX(), `${w}px tools hub`);
  // calculator
  await p.goto(base + '#/tools/calc'); await p.waitForTimeout(500);
  for (const k of ['7', '×', '8']) await p.click(`[data-act=ckey][data-v="${k}"]`);
  ok(/56/.test(await p.innerText('#cres')), `${w}px 7×8 shows 56`);
  await p.click('[data-act=ckey][data-v="="]'); ok((await p.innerText('#cexp')).trim() === '56', `${w}px = puts 56 in the line`);
  await p.click('[data-act=ckey][data-v=C]');
  for (const k of ['0', '.', '1', '+', '0', '.', '2']) await p.click(`[data-act=ckey][data-v="${k}"]`);
  ok(/0\.3$/.test((await p.innerText('#cres')).trim()), `${w}px 0.1+0.2 shows 0.3`);
  await p.click('[data-act=ckey][data-v=C]'); await p.click('[data-v="1"]'); await p.click('[data-v="÷"]'); await p.click('[data-v="0"]'); await p.click('[data-v="="]');
  ok(/zero|divide/i.test(await p.innerText('#cres')), `${w}px divide by zero shows a clear message`);
  await p.click('[data-v=C]'); await p.keyboard.press('3'); await p.keyboard.press('*'); await p.keyboard.press('4'); await p.keyboard.press('Enter');
  ok((await p.innerText('#cexp')).trim() === '12', `${w}px keyboard 3*4=12`);
  ok(await noX(), `${w}px calculator fits, no sideways scroll`);
  { const r = await p.evaluate(() => { const e = document.querySelector('[data-v="="]').getBoundingClientRect(), n = document.querySelector('.bottom'); return { eq: e.bottom, nav: n && n.offsetParent !== null ? n.getBoundingClientRect().top : innerHeight, vis: e.bottom <= innerHeight }; }); ok(r.vis && r.eq <= r.nav + 1, `${w}px = key is on screen without scrolling, above the menu bar ` + JSON.stringify(r)); }
  await p.click('[data-v=C]'); await p.click('[data-v="2nd"]'); ok((await p.innerText('[data-v="sin("]')).trim() === 'sin⁻¹', `${w}px 2nd shows sin⁻¹`);
  await p.click('[data-v="sin("]'); await p.click('[data-v="1"]'); ok((await p.innerText('#cexp')).trim() === 'asin(1', `${w}px 2nd then sin types asin(`); ok((await p.innerText('[data-v="sin("]')).trim() === 'sin', `${w}px 2nd turns itself off after one key: ` + (await p.innerText('[data-v="sin("]')));
  await p.click('[data-v=C]');
  // notes
  await p.goto(base + '#/tools/notes'); await p.waitForTimeout(600);
  await p.click('[data-act=nnew]'); await p.waitForTimeout(200); await p.click('#ned'); await p.keyboard.type('Biology: cells'); await p.waitForTimeout(700);
  await p.goto(base + '#/tools'); await p.goto(base + '#/tools/notes'); await p.waitForTimeout(700);
  ok(/Biology: cells/.test(await p.innerText('body')), `${w}px note is saved and listed after reload`);
  ok(await noX(), `${w}px notes no sideways scroll`);
  if (w < 900) { await p.click('.nrow'); await p.waitForTimeout(200); }
  ok(/Biology: cells/.test(await p.innerText('#ned')), `${w}px note opens in the editor`);
  const cl = await p.evaluate(async () => { const m = await import('/js/tools.js'); return m.clean('<p onclick="x()">hi</p><img src=x onerror="y()"><script>z()<\/script><a href="javascript:q()">l</a>'); });
  ok(!/script|onerror|onclick|javascript:/i.test(cl) && /hi/.test(cl), `${w}px unsafe pasted code is cleaned`);
  const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await p.click('[data-act=nmenu]'); await p.click('[data-act=nact][data-do=ndoc]'); })()]); ok(/\.doc$/.test(dl.suggestedFilename()), `${w}px download as .doc`);
  await p.click('[data-act=nmenu]'); await p.click('[data-act=nact][data-do=ndel]'); await p.click('[data-cf="1"]'); await p.waitForTimeout(400);
  ok(!/Biology: cells/.test(await p.innerText('body')), `${w}px delete removes the note`);
  // comfort settings
  await p.goto(base + '#/account'); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelectorAll('details.fold').forEach((d) => { d.open = true; }); });
  await p.click('[data-act=font][data-v=classic]'); await p.click('[data-act=theme][data-v=green]');
  ok(await p.evaluate(() => document.documentElement.dataset.font === 'classic' && document.documentElement.dataset.theme === 'green'), `${w}px font and theme apply`);
  await p.reload(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.documentElement.dataset.font === 'classic' && document.documentElement.dataset.theme === 'green'), `${w}px font and theme persist`);
  await p.click('input[data-pref=datasaver] >> nth=0', { force: true }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.documentElement.classList.contains('datasaver') && window.__datasaver === true), `${w}px data saver turns on`);
  ok(await noX(), `${w}px account no sideways scroll`);
  await ctx.close();
}
console.log(errors.length ? 'SCRIPT ERRORS:\n' + [...new Set(errors)].join('\n') : 'no script errors'); if (errors.length) fails++;
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
