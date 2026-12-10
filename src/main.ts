// The page: a sweater on a canvas, photos you can drop onto it, and the
// toolbar from ui.ts. Rendering is on demand — every change requests a frame.

import { fitSweater, sweaterOutline, drawSweater, SWEATER_W, SWEATER_H, type Fit } from './sweater';
import {
  type ImageLayer,
  loadImage,
  drawLayer,
  hitLayer,
  drawSelection,
} from './layers';
import { initUi, type Ui } from './ui';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const canvas = document.createElement('canvas');
canvas.id = 'stage';
app.appendChild(canvas);
const maybeCtx = canvas.getContext('2d');
if (maybeCtx === null) throw new Error('Canvas 2d unavailable');
const ctx: CanvasRenderingContext2D = maybeCtx; // alias: TS v7 does not carry narrowing into closures

const OUTLINE = sweaterOutline();

const state = {
  layers: [] as ImageLayer[],
  selected: null as number | null,
  base: '#b8232f',
};
let nextId = 1;
let fit: Fit = { scale: 1, ox: 0, oy: 0 };
let dpr = 1;
let cw = 1;
let ch = 1;
let rafPending = false;
let drag: { id: number; dx: number; dy: number } | null = null;
let cascade = 0;

// --- sizing ---------------------------------------------------------------

function resize(): void {
  dpr = window.devicePixelRatio || 1;
  cw = canvas.clientWidth;
  ch = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(cw * dpr));
  canvas.height = Math.max(1, Math.round(ch * dpr));
  fit = fitSweater(cw, ch);
  requestRender();
}

new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize);

// --- coordinate mapping ----------------------------------------------------

function toSweater(clientX: number, clientY: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: (clientX - r.left - fit.ox) / fit.scale, y: (clientY - r.top - fit.oy) / fit.scale };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// --- rendering -------------------------------------------------------------

function requestRender(): void {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    render();
  });
}

function render(): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Warm paper background.
  const bg = ctx.createLinearGradient(0, 0, 0, ch);
  bg.addColorStop(0, '#f7efe1');
  bg.addColorStop(1, '#e7d9bf');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  ctx.translate(fit.ox, fit.oy);
  ctx.scale(fit.scale, fit.scale);

  drawSweater(ctx, state.base, OUTLINE);

  // Photos stay on the sweater: clip to the silhouette (neck hole included).
  ctx.save();
  ctx.clip(OUTLINE, 'evenodd');
  for (const l of state.layers) drawLayer(ctx, l);
  ctx.restore();

  const sel = state.layers.find((l) => l.id === state.selected);
  if (sel !== undefined) drawSelection(ctx, sel);
  if (state.layers.length === 0) drawHint();
}

function drawHint(): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(246, 236, 214, 0.75)';
  ctx.fillStyle = 'rgba(246, 236, 214, 0.92)';
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 12]);
  ctx.beginPath();
  ctx.roundRect(330, 356, 340, 228, 24);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 36px system-ui, sans-serif';
  ctx.fillText('Drop a photo', 500, 430);
  ctx.fillText('onto the sweater', 500, 478);
  ctx.font = '400 25px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(246, 236, 214, 0.7)';
  ctx.fillText('or paste one with Ctrl+V', 500, 536);
  ctx.restore();
}

// --- layers ----------------------------------------------------------------

function findLayer(id: number): ImageLayer | undefined {
  return state.layers.find((l) => l.id === id);
}

function select(id: number | null): void {
  state.selected = id;
  ui.setHasSelection(id !== null);
}

async function addFiles(files: File[], at: { clientX: number; clientY: number } | null): Promise<void> {
  const images = files.filter((f) => f.type.startsWith('image/'));
  for (const f of images) {
    const url = URL.createObjectURL(f);
    try {
      const img = await loadImage(url);
      const n = cascade++ % 6;
      const spot = at === null ? toSweaterCenter() : toSweater(at.clientX, at.clientY);
      const layer: ImageLayer = {
        id: nextId++,
        img,
        x: at === null ? clamp(spot.x + (n - 2.5) * 40, 120, SWEATER_W - 120) : clamp(spot.x, 60, SWEATER_W - 60),
        y: at === null ? clamp(spot.y + (n - 2.5) * 30, 160, SWEATER_H - 80) : clamp(spot.y, 100, SWEATER_H - 40),
        scale: 1,
        rot: 0,
      };
      state.layers.push(layer);
      select(layer.id);
    } catch {
      URL.revokeObjectURL(url); // not a decodable image
    }
  }
  requestRender();
}

function toSweaterCenter(): { x: number; y: number } {
  // Centre of the chest, roughly.
  return { x: SWEATER_W / 2, y: 470 };
}

function removeSelected(): void {
  const i = state.layers.findIndex((l) => l.id === state.selected);
  if (i < 0) return;
  const [gone] = state.layers.splice(i, 1);
  if (gone !== undefined) URL.revokeObjectURL(gone.img.src);
  select(null);
  requestRender();
}

// --- pointer ---------------------------------------------------------------

canvas.addEventListener('pointerdown', (e) => {
  const p = toSweater(e.clientX, e.clientY);
  let hitId: number | null = null;
  for (let i = state.layers.length - 1; i >= 0; i--) {
    const l = state.layers[i];
    if (l !== undefined && hitLayer(l, p.x, p.y)) {
      hitId = l.id;
      drag = { id: l.id, dx: l.x - p.x, dy: l.y - p.y };
      break;
    }
  }
  select(hitId);
  if (drag !== null) {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Inactive pointer: the gesture continues without capture.
    }
    canvas.style.cursor = 'grabbing';
  }
  requestRender();
});

canvas.addEventListener('pointermove', (e) => {
  const d = drag;
  if (d !== null) {
    const p = toSweater(e.clientX, e.clientY);
    const l = findLayer(d.id);
    if (l !== undefined) {
      l.x = clamp(p.x + d.dx, 60, SWEATER_W - 60);
      l.y = clamp(p.y + d.dy, 100, SWEATER_H - 40);
    }
    requestRender();
    return;
  }
  // Hover cursor.
  const p = toSweater(e.clientX, e.clientY);
  const over = state.layers.some((l) => hitLayer(l, p.x, p.y));
  canvas.style.cursor = over ? 'grab' : 'default';
});

function endDrag(): void {
  drag = null;
  canvas.style.cursor = 'default';
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
  if (state.selected !== null) {
    e.preventDefault();
    removeSelected();
  }
});

// --- ui --------------------------------------------------------------------

const ui: Ui = initUi({
  onFiles: (files, at) => void addFiles(files, at),
  onRemove: () => removeSelected(),
  onBaseColor: (hex) => {
    state.base = hex;
    ui.setBaseColor(hex);
    requestRender();
  },
});

resize();

// Debug handle for headless tests (and the curious).
(window as unknown as Record<string, unknown>)['sweater'] = {
  async addDataUrl(dataUrl: string, x?: number, y?: number): Promise<void> {
    const img = await loadImage(dataUrl);
    const layer: ImageLayer = {
      id: nextId++,
      img,
      x: x ?? SWEATER_W / 2,
      y: y ?? 470,
      scale: 1,
      rot: 0,
    };
    state.layers.push(layer);
    select(layer.id);
    requestRender();
  },
  layers: (): Array<{ id: number; x: number; y: number; scale: number }> =>
    state.layers.map((l) => ({ id: l.id, x: l.x, y: l.y, scale: l.scale })),
  selected: (): number | null => state.selected,
  base: (): string => state.base,
  /** Sweater space -> client pixels, for aiming synthetic pointers. */
  toClient: (x: number, y: number): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + fit.ox + x * fit.scale, y: r.top + fit.oy + y * fit.scale };
  },
};
