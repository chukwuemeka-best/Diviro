// DIVIRO logo cropper, WhatsApp style: the picture always fills the crop square, drag to move, pinch / wheel / slider to zoom,
// rotate in steps of 90 degrees. Returns a ready-to-upload 512px square PNG, or null when cancelled.
import { sheet, closeSheet } from './ui.js';

const VIEW = 640;            // canvas size
const GUIDE = 512;           // the crop square, centred in the canvas
const OFF = (VIEW - GUIDE) / 2;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function geometry(image, st) {
  const turned = st.angle % 180 !== 0;
  const w = turned ? image.height : image.width, h = turned ? image.width : image.height;
  const base = GUIDE / Math.min(w, h);          // "cover": the shorter side just fills the guide
  const s = base * st.zoom;
  return { s, dw: w * s, dh: h * s, maxX: Math.max(0, (w * s - GUIDE) / 2), maxY: Math.max(0, (h * s - GUIDE) / 2) };
}
function paint(ctx, image, st, withGuideOnly) {
  const g = geometry(image, st);
  st.panX = clamp(st.panX, -g.maxX, g.maxX); st.panY = clamp(st.panY, -g.maxY, g.maxY);
  ctx.clearRect(0, 0, VIEW, VIEW);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, VIEW, VIEW);
  ctx.save();
  ctx.translate(VIEW / 2 + st.panX, VIEW / 2 + st.panY);
  ctx.rotate(st.angle * Math.PI / 180);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, -image.width * g.s / 2, -image.height * g.s / 2, image.width * g.s, image.height * g.s);
  ctx.restore();
}

export async function logoEditor(file) {
  let image;
  try { image = await createImageBitmap(file); }
  catch (_) { throw new Error('That picture could not be opened. Please choose another image.'); }

  return new Promise((resolve) => {
    let finished = false;
    const st = { zoom: 1, angle: 0, panX: 0, panY: 0 };
    const pointers = new Map(); let drag = null, pinch = null;

    sheet(`<div class="lgc">
      <div class="lgc-head"><h3>Crop your school logo</h3><p class="muted small">Drag to move. Pinch or use the slider to zoom.</p></div>
      <div class="lgc-stage"><canvas id="lgcCanvas" width="${VIEW}" height="${VIEW}" aria-label="Logo crop"></canvas><div class="lgc-guide"></div></div>
      <div class="lgc-controls">
        <span class="lgc-ic" aria-hidden="true">−</span><input id="lgcZoom" type="range" min="100" max="500" value="100" step="1" aria-label="Zoom"><span class="lgc-ic" aria-hidden="true">+</span>
      </div>
      <div class="lgc-tools"><button type="button" class="lgc-tool" id="lgcRotate">↻ Rotate</button><button type="button" class="lgc-tool" id="lgcReset">Reset</button></div>
      <div class="lgc-foot"><button type="button" class="btn ghost" id="lgcCancel">Cancel</button><button type="button" class="btn" id="lgcApply">Use this logo</button></div>
    </div>
    <style>
      .lgc-head h3{margin:0 0 4px;font-size:1.2rem;letter-spacing:-.02em}.lgc-head p{margin:0 0 12px}
      .lgc-stage{position:relative;width:min(88vw,380px);aspect-ratio:1;margin:0 auto;border-radius:18px;overflow:hidden;background:#15101f;touch-action:none;user-select:none}
      .lgc-stage canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
      .lgc-guide{position:absolute;left:10%;top:10%;width:80%;height:80%;border-radius:22%;border:2px solid #fff;box-shadow:0 0 0 999px rgba(16,9,29,.62);pointer-events:none;
        background:linear-gradient(#fff6,#fff6) 33.3% 0/1px 100% no-repeat,linear-gradient(#fff6,#fff6) 66.6% 0/1px 100% no-repeat,linear-gradient(#fff6,#fff6) 0 33.3%/100% 1px no-repeat,linear-gradient(#fff6,#fff6) 0 66.6%/100% 1px no-repeat}
      .lgc-controls{display:flex;align-items:center;gap:10px;margin:16px 4px 6px}.lgc-controls input{flex:1;accent-color:#6B3FB8}.lgc-ic{font-weight:800;color:#6B3FB8;width:16px;text-align:center}
      .lgc-tools{display:flex;gap:9px;margin:8px 0}.lgc-tool{flex:1;min-height:42px;border:1px solid #E8E1F4;border-radius:13px;background:#F6F1FD;color:#4A2A86;font:inherit;font-size:.88rem;font-weight:800}
      .lgc-foot{display:flex;gap:10px;margin-top:10px}.lgc-foot button{flex:1}
    </style>`);

    const canvas = document.getElementById('lgcCanvas'), ctx = canvas.getContext('2d');
    const zoom = document.getElementById('lgcZoom'), apply = document.getElementById('lgcApply');
    const render = () => { if (finished) return; paint(ctx, image, st); zoom.value = String(Math.round(st.zoom * 100)); };
    const finish = (v) => { if (finished) return; finished = true; closeSheet(); try { image.close(); } catch (_) { /* ignore */ } resolve(v); };
    const setZoom = (z) => { st.zoom = clamp(z, 1, 5); render(); };

    zoom.addEventListener('input', () => setZoom(Number(zoom.value) / 100));
    document.getElementById('lgcRotate').addEventListener('click', () => { st.angle = (st.angle + 90) % 360; st.panX = 0; st.panY = 0; render(); });
    document.getElementById('lgcReset').addEventListener('click', () => { st.zoom = 1; st.angle = 0; st.panX = 0; st.panY = 0; render(); });
    document.getElementById('lgcCancel').addEventListener('click', () => finish(null));
    apply.addEventListener('click', () => {
      apply.disabled = true;
      paint(ctx, image, st);
      const out = document.createElement('canvas'); out.width = 512; out.height = 512;
      out.getContext('2d').drawImage(canvas, OFF, OFF, GUIDE, GUIDE, 0, 0, 512, 512);
      out.toBlob((b) => { if (b) finish(new File([b], 'school-logo.png', { type: 'image/png' })); else apply.disabled = false; }, 'image/png');
    });

    const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * VIEW / r.width, y: (e.clientY - r.top) * VIEW / r.height }; };
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, pt(e));
      if (pointers.size === 1) drag = { p: pt(e), x: st.panX, y: st.panY };
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: dist(a, b), z: st.zoom }; drag = null; }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return; pointers.set(e.pointerId, pt(e));
      if (pointers.size === 2 && pinch) { const [a, b] = [...pointers.values()]; setZoom(pinch.z * dist(a, b) / Math.max(1, pinch.d)); }
      else if (pointers.size === 1 && drag) { const p = pointers.get(e.pointerId); st.panX = drag.x + p.x - drag.p.x; st.panY = drag.y + p.y - drag.p.y; render(); }
    });
    const up = (e) => {
      pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) { const p = [...pointers.values()][0]; drag = { p, x: st.panX, y: st.panY }; } else drag = null;
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(st.zoom * (e.deltaY < 0 ? 1.08 : 0.92)); }, { passive: false });
    render();
  });
}
