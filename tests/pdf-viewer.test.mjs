// PDF reader: opens, pages, zoom, fit, offline (reader cached + file already on the phone), errors.
// Needs test PDFs in PDFT (default /tmp/claude-0/pdft: long.pdf, land.pdf, bad.pdf).
import { createRequire } from 'node:module'; const require = createRequire('/opt/npm-tools/node_modules/'); const { chromium } = require('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
if (!fs.existsSync((process.env.PDFT || '/tmp/claude-0/pdft') + '/long.pdf')) { console.log('skipped: no test PDFs'); process.exit(0); }
const root = new URL('..', import.meta.url).pathname; const PDFT = process.env.PDFT || '/tmp/claude-0/pdft';
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.pdf': 'application/pdf' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; const base = p.startsWith('/t/') ? PDFT : root; if (p.startsWith('/t/')) p = p.slice(2); const f = path.join(base, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8097);
let fail = 0; const ok = (c, n) => { if (!c) { fail++; console.log('FAIL', n); } else console.log('ok  ', n); };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 }); await ctx.route(/fonts\./, (r) => r.abort());
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:8097/help.html'); for (const f of ['app', 'brand', 'design', 'pdf-viewer']) await p.addStyleTag({ url: '/css/' + f + '.css' }); await p.evaluate(() => document.documentElement.setAttribute('data-font', 'default'));
const open = (file, extra = '') => p.evaluate(async ([f, x]) => { const m = await import('/js/pdf-viewer.js'); window._bytes = window._bytes || {}; const get = async () => { if (x === 'offline-fail') throw new Error('x'); if (window._bytes[f]) return window._bytes[f].slice(0); const r = await fetch('/t/' + f); const ab = await r.arrayBuffer(); window._bytes[f] = ab; return ab.slice(0); }; window._vp = m.openPdf({ title: 'Algebra: simple equations for JSS 1 with a long title', getBytes: get, onDownload: () => { window._dl = (window._dl || 0) + 1; } }); }, [file, extra]);
const txt = (s) => p.locator(s).first().innerText();
// 1 first run: reader must be downloaded once
await open('long.pdf');
await p.waitForSelector('#pvgo'); ok(/One quick download/.test(await txt('.pv-card')), 'reader card shown first time');
await p.screenshot({ path: '/tmp/claude-0/pdft/s-card.png' });
await p.click('#pvgo'); await p.waitForSelector('.pv-c', { timeout: 20000 }); await p.waitForTimeout(1500);
ok(await p.evaluate(() => document.querySelectorAll('.pv-c').length) === 12, '12 pages laid out');
ok(await p.evaluate(() => document.querySelector('.pv-c').width > 300 && !document.querySelector('.pv-c').classList.contains('ld')), 'first page drawn');
ok(/Page 1 of 12/.test(await txt('#pvsub')), 'header says Page 1 of 12');
ok(await p.evaluate(() => document.getElementById('pvdock').getBoundingClientRect().width <= innerWidth && document.documentElement.scrollWidth <= innerWidth), 'no sideways overflow on 360px phone');
ok(await p.locator('[data-x=prev]').isDisabled(), 'previous disabled on page 1');
await p.screenshot({ path: '/tmp/claude-0/pdft/s-m1.png' });
// pages
await p.click('[data-x=next]'); await p.waitForTimeout(900); ok(/2 \/ 12/.test(await txt('#pvpg')), 'next goes to page 2');
await p.click('[data-x=jump]'); await p.fill('.pv-jin', '7'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200); ok(/7 \/ 12/.test(await txt('#pvpg')), 'jump to page 7');
// zoom
await p.click('[data-x=in]'); await p.waitForTimeout(600); ok((await txt('#pvz')) === '125%', 'zoom in shows 125%');
await p.click('[data-x=fit]'); await p.waitForTimeout(600); ok((await txt('#pvz')) === 'Fit', 'tap % returns to Fit');
for (let i = 0; i < 2; i++) await p.click('[data-x=out]'); await p.waitForTimeout(400); ok(await p.locator('[data-x=out]').isDisabled(), 'zoom out disabled at minimum'); await p.click('[data-x=fit]');
await p.evaluate(() => document.getElementById('pvbody').scrollTo(0, document.getElementById('pvbody').scrollHeight)); await p.waitForTimeout(1200);
ok(await p.locator('[data-x=next]').isDisabled(), 'next disabled on last page');
const last = await p.evaluate(() => { const c = [...document.querySelectorAll('.pv-c')].pop(); return c.width > 300; }); ok(last, 'last page drawn when scrolled to');
// close and reopen keeps working (no internet needed for the reader: cached)
await p.click('[data-x=close]'); ok(!(await p.$('#pdfv')), 'closes');
// 2 OFFLINE: reader is cached, file already on the phone (bytes in memory stand in for the saved copy)
await ctx.setOffline(true);
await open('long.pdf'); await p.waitForSelector('.pv-c', { timeout: 15000 }); await p.waitForTimeout(1200);
ok(!(await p.$('#pvgo')), 'offline: reader not asked for again'); ok(await p.evaluate(() => !document.querySelector('.pv-c').classList.contains('ld')), 'offline: downloaded PDF renders');
await p.click('[data-x=close]');
// offline and file not on phone
await open('long.pdf', 'offline-fail'); await p.waitForSelector('.pv-state b'); ok(/not saved on your phone/.test(await txt('.pv-state')), 'offline + not downloaded: friendly message'); ok(!/Error|undefined|stage/.test(await txt('.pv-state')), 'no technical text shown');
await p.screenshot({ path: '/tmp/claude-0/pdft/s-off.png' }); await p.click('[data-x=close]'); await ctx.setOffline(false);
// 3 corrupted file
await open('bad.pdf'); await p.waitForSelector('.pv-state b'); ok(/cannot be shown/.test(await txt('.pv-state')), 'bad PDF: friendly message'); ok(await p.locator('.pv-state [data-x=dl]').count() === 1, 'bad PDF: Save button offered');
await p.click('.pv-state [data-x=dl]'); ok(await p.evaluate(() => window._dl) === 1, 'Save calls the existing download'); await p.screenshot({ path: '/tmp/claude-0/pdft/s-bad.png' }); await p.click('[data-x=close]');
// 4 landscape
await open('land.pdf'); await p.waitForSelector('.pv-c'); await p.waitForTimeout(1200);
ok(await p.evaluate(() => { const c = document.querySelector('.pv-c'); return c.getBoundingClientRect().width <= innerWidth && c.width > c.height; }), 'landscape page fits and is wider than tall'); await p.screenshot({ path: '/tmp/claude-0/pdft/s-land.png' }); await p.click('[data-x=close]');
// 5 desktop
await p.setViewportSize({ width: 1280, height: 800 }); await open('long.pdf'); await p.waitForSelector('.pv-c'); await p.waitForTimeout(1500);
ok(await p.evaluate(() => { const w = document.querySelector('.pv-c').getBoundingClientRect().width; return w <= 900 && w >= 600; }), 'desktop: comfortable reading width'); await p.screenshot({ path: '/tmp/claude-0/pdft/s-d1.png' });
await p.keyboard.press('Escape'); ok(!(await p.$('#pdfv')), 'Escape closes');
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); srv.close(); console.log(fail ? 'FAILED ' + fail : 'ALL PASS'); process.exit(fail ? 1 : 0);
