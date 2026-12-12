// Diviro premium logo editor: touch-friendly positioning, pinch/slider zoom, rotation and live square preview.
import { sheet, closeSheet } from './ui.js';

const SIZE = 512;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function paint(canvas, image, state) {
  const ctx = canvas.getContext('2d');
  const { zoom, angle, panX, panY } = state;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.save();
  ctx.translate(SIZE / 2 + panX, SIZE / 2 + panY);
  ctx.rotate(angle * Math.PI / 180);
  const fit = Math.min((SIZE * 0.82) / image.width, (SIZE * 0.82) / image.height);
  const w = image.width * fit * zoom;
  const h = image.height * fit * zoom;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
}

// Returns a ready-to-upload square PNG, or null when cancelled.
export async function logoEditor(file) {
  let image;
  try { image = await createImageBitmap(file); }
  catch (_) { throw new Error('That picture could not be opened. Please choose another image.'); }

  return new Promise((resolve) => {
    let finished = false;
    const state = { zoom: 1, angle: 0, panX: 0, panY: 0 };
    const pointers = new Map();
    let dragStart = null;
    let pinchStart = null;

    sheet(`<div class="diviro-logo-editor">
      <div class="diviro-logo-editor-head">
        <div><span class="diviro-logo-kicker">DIVIRO IMAGE STUDIO</span><h3>Position your school logo</h3><p class="muted small">Move, zoom and adjust your logo until it looks right.</p></div>
        <span class="diviro-logo-mark">D</span>
      </div>
      <div class="diviro-logo-stage-wrap">
        <div class="diviro-logo-stage">
          <canvas id="diviroLogoCanvas" width="${SIZE}" height="${SIZE}" aria-label="Logo crop preview"></canvas>
          <span class="diviro-logo-corner tl"></span><span class="diviro-logo-corner tr"></span><span class="diviro-logo-corner bl"></span><span class="diviro-logo-corner br"></span>
        </div>
        <span class="diviro-logo-hint">DRAG TO REPOSITION · PINCH TO ZOOM</span>
      </div>
      <div class="diviro-logo-controls">
        <div class="diviro-logo-control-label"><label for="diviroLogoZoom">Zoom</label><output id="diviroLogoZoomValue">100%</output></div>
        <input id="diviroLogoZoom" type="range" min="50" max="250" value="100" step="1">
        <div class="diviro-logo-actions">
          <button type="button" class="diviro-logo-tool" id="diviroLogoRotate" aria-label="Rotate logo">↻ <span>Rotate</span></button>
          <button type="button" class="diviro-logo-tool" id="diviroLogoReset">↺ <span>Reset</span></button>
        </div>
      </div>
      <div class="diviro-logo-footer">
        <button type="button" class="btn ghost" id="diviroLogoCancel">Cancel</button>
        <button type="button" class="btn" id="diviroLogoApply">Apply logo</button>
      </div>
    </div>
    <style>
      .diviro-logo-editor{color:#241545}
      .diviro-logo-editor-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 16px}
      .diviro-logo-editor-head h3{margin:4px 0;font-size:1.25rem;letter-spacing:-.025em}
      .diviro-logo-editor-head p{margin:0}
      .diviro-logo-kicker{font-size:.66rem;font-weight:850;letter-spacing:.14em;color:#8A6AC0}
      .diviro-logo-mark{width:42px;height:42px;display:grid;place-items:center;border-radius:14px;background:linear-gradient(145deg,#3A1F73,#8453D6);color:#fff;font-weight:900;font-size:1.2rem;box-shadow:0 8px 20px #4a2a8638}
      .diviro-logo-stage-wrap{display:grid;justify-items:center;gap:10px;padding:18px 12px 14px;background:linear-gradient(145deg,#211638,#30224a);border-radius:22px}
      .diviro-logo-stage{position:relative;width:min( min(68vw,300px),100%);aspect-ratio:1;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 14px 35px #10091d80;touch-action:none}
      .diviro-logo-stage canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
      .diviro-logo-stage canvas:active{cursor:grabbing}
      .diviro-logo-corner{position:absolute;width:17px;height:17px;border-color:#FF9A3D;border-style:solid;pointer-events:none}
      .diviro-logo-corner.tl{top:8px;left:8px;border-width:2px 0 0 2px;border-radius:5px 0 0}
      .diviro-logo-corner.tr{top:8px;right:8px;border-width:2px 2px 0 0;border-radius:0 5px 0 0}
      .diviro-logo-corner.bl{bottom:8px;left:8px;border-width:0 0 2px 2px;border-radius:0 0 0 5px}
      .diviro-logo-corner.br{bottom:8px;right:8px;border-width:0 2px 2px 0;border-radius:0 0 5px}
      .diviro-logo-hint{font-size:.62rem;letter-spacing:.12em;font-weight:800;color:#d9ccef}
      .diviro-logo-controls{padding:18px 2px 8px}
      .diviro-logo-control-label{display:flex;justify-content:space-between;align-items:center;font-size:.88rem;font-weight:800}
      .diviro-logo-control-label output{color:#6B3FB8;font-variant-numeric:tabular-nums}
      #diviroLogoZoom{width:100%;accent-color:#6B3FB8;margin:12px 0 8px}
      .diviro-logo-actions{display:flex;gap:9px}
      .diviro-logo-tool{flex:1;min-height:42px;border:1px solid #E8E1F4;border-radius:13px;background:#F6F1FD;color:#4A2A86;font:inherit;font-size:.86rem;font-weight:800}
      .diviro-logo-tool span{margin-left:5px}
      .diviro-logo-footer{display:flex;gap:10px;margin-top:14px}
      .diviro-logo-footer button{flex:1}
      @media(max-width:380px){.diviro-logo-stage{width:min(62vw,260px)}.diviro-logo-stage-wrap{padding:14px 8px}}
    </style>`);

    const canvas = document.getElementById('diviroLogoCanvas');
    const zoom = document.getElementById('diviroLogoZoom');
    const zoomValue = document.getElementById('diviroLogoZoomValue');
    const cancel = document.getElementById('diviroLogoCancel');
    const apply = document.getElementById('diviroLogoApply');
    const rotate = document.getElementById('diviroLogoRotate');
    const reset = document.getElementById('diviroLogoReset');

    const render = () => {
      if (!canvas || finished) return;
      paint(canvas, image, state);
      zoom.value = String(Math.round(state.zoom * 100));
      zoomValue.textContent = Math.round(state.zoom * 100) + '%';
    };
    const finish = (value) => {
      if (finished) return;
      finished = true;
      closeSheet();
      try { image.close(); } catch (_) {}
      resolve(value);
    };

    zoom.addEventListener('input', () => { state.zoom = Number(zoom.value) / 100; render(); });
    rotate.addEventListener('click', () => { state.angle = (state.angle + 90) % 360; render(); });
    reset.addEventListener('click', () => { state.zoom = 1; state.angle = 0; state.panX = 0; state.panY = 0; render(); });
    cancel.addEventListener('click', () => finish(null));
    apply.addEventListener('click', () => {
      apply.disabled = true;
      canvas.toBlob((blob) => {
        if (blob) finish(new File([blob], 'school-logo.png', { type: 'image/png' }));
        else { apply.disabled = false; }
      }, 'image/png');
    });

    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * SIZE / rect.width, y: (event.clientY - rect.top) * SIZE / rect.height };
    };
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, point(event));
      if (pointers.size === 1) dragStart = { point: point(event), panX: state.panX, panY: state.panY };
      if (pointers.size === 2) {
        const pts = [...pointers.values()];
        pinchStart = { distance: distance(pts[0], pts[1]), zoom: state.zoom };
        dragStart = null;
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, point(event));
      if (pointers.size === 2) {
        const pts = [...pointers.values()];
        if (pinchStart) state.zoom = clamp(pinchStart.zoom * distance(pts[0], pts[1]) / Math.max(1, pinchStart.distance), .5, 2.5);
        render();
      } else if (pointers.size === 1 && dragStart) {
        const p = pointers.get(event.pointerId);
        state.panX = dragStart.panX + p.x - dragStart.point.x;
        state.panY = dragStart.panY + p.y - dragStart.point.y;
        render();
      }
    });
    const release = (event) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchStart = null;
      if (pointers.size === 1) {
        const [id, p] = [...pointers.entries()][0];
        dragStart = { point: p, panX: state.panX, panY: state.panY };
      } else dragStart = null;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    render();
  });
}
