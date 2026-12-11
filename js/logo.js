// Logo editor: trims empty borders, centres the logo on a clean square and lets the school see the result before saving.
import { sheet, closeSheet, esc } from './ui.js';

const S = 512;
function trimBox(bmp) {
  const k = Math.min(1, 300 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const px = (i) => [d[i], d[i + 1], d[i + 2], d[i + 3]];
  const corners = [px(0), px((w - 1) * 4), px((h - 1) * w * 4), px(((h - 1) * w + w - 1) * 4)];
  const transparent = corners.every((p) => p[3] < 20);
  const ref = corners.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4, a[2] + p[2] / 4], [0, 0, 0]);
  const flat = corners.every((p) => Math.abs(p[0] - ref[0]) + Math.abs(p[1] - ref[1]) + Math.abs(p[2] - ref[2]) < 40);
  if (!transparent && !flat) return { x: 0, y: 0, w: bmp.width, h: bmp.height };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = (y * w + xx) * 4;
    const fg = transparent ? d[i + 3] > 24 : Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]) > 60 && d[i + 3] > 24;
    if (fg) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0 || x1 - x0 < 8 || y1 - y0 < 8) return { x: 0, y: 0, w: bmp.width, h: bmp.height };
  return { x: Math.floor(x0 / k), y: Math.floor(y0 / k), w: Math.ceil((x1 - x0 + 1) / k), h: Math.ceil((y1 - y0 + 1) / k) };
}
function draw(cv, bmp, box, zoom) {
  const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
  const s = (zoom * S * 0.8) / Math.max(box.w, box.h);
  const dw = box.w * s, dh = box.h * s;
  x.imageSmoothingQuality = 'high'; x.drawImage(bmp, box.x, box.y, box.w, box.h, (S - dw) / 2, (S - dh) / 2, dw, dh);
}
// Resolves with a ready-to-upload File, or null when the school cancels.
export async function logoEditor(file) {
  const bmp = await createImageBitmap(file);
  const trimmed = trimBox(bmp), full = { x: 0, y: 0, w: bmp.width, h: bmp.height };
  const canTrim = trimmed.w < full.w - 4 || trimmed.h < full.h - 4;
  return new Promise((resolve) => {
    sheet(`<h3>Your school logo</h3><p class="muted small">This is how your logo will look everywhere. Move the slider to make it bigger or smaller.</p>
      <div style="display:grid;place-items:center;margin:10px 0"><div class="school-badge school-badge-lg" style="margin:0;border-radius:22%;padding:0"><canvas id="lgcv" width="${S}" height="${S}" style="width:100%;height:100%;border-radius:22%"></canvas></div></div>
      <label class="fld">Size<input id="lgzoom" type="range" min="50" max="140" value="100"></label>
      ${canTrim ? '<label class="row" style="gap:8px;margin:6px 0"><input id="lgtrim" type="checkbox" checked> Remove the empty space around my logo</label>' : ''}
      <div class="row" style="margin-top:12px"><button class="btn grow" id="lgok" type="button">Use this logo</button><button class="btn ghost" id="lgno" type="button">Cancel</button></div>`);
    const cv = document.getElementById('lgcv'), z = document.getElementById('lgzoom'), t = document.getElementById('lgtrim');
    const box = () => (t && t.checked ? trimmed : full);
    const paint = () => draw(cv, bmp, box(), z.value / 100);
    paint(); z.addEventListener('input', paint); if (t) t.addEventListener('change', paint);
    document.getElementById('lgno').addEventListener('click', () => { closeSheet(); resolve(null); });
    document.getElementById('lgok').addEventListener('click', () => {
      cv.toBlob((b) => { closeSheet(); resolve(b ? new File([b], 'logo.png', { type: 'image/png' }) : file); }, 'image/png');
    });
  });
}
