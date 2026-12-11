// The page: a sweater on a canvas, photos you can drop onto it, and the
// toolbar from ui.ts. Rendering is on demand — every change requests a frame.

import { fitSweater, sweaterOutline, drawSweater, SWEATER_W, SWEATER_H, type Fit } from './sweater';
import {
  type ImageLayer,
  type TextLayer,
  type Layer,
  type Crop,
  FULL_CROP,
  loadImage,
  drawLayer,
  hitLayer,
  drawSelection,
  drawCropFrame,
  layerCorners,
  cropEdgeMids,
  rotateKnob,
  localFromSweater,
  layerSize,
} from './layers';
import { initUi, type Ui } from './ui';
import { drawKnit, PALETTES } from './knit';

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
  layers: [] as Layer[],
  selected: null as number | null,
  base: '#b8232f',
};
let nextId = 1;
let fit: Fit = { scale: 1, ox: 0, oy: 0 };
let dpr = 1;
let cw = 1;
let ch = 1;
let rafPending = false;
let cascade = 0;
let cropMode = false;
let knitMode = false;
let paletteIndex = 0;
// 60% of the slider's reach: fine enough to read a face, coarse enough to
// look knitted on the first frame.
let cols = 216;

type Drag =
  | {
      kind: 'move';
      id: number;
      dx: number;
      dy: number;
      wasSelected: boolean;
      startX: number;
      startY: number;
      moved: boolean;
    }
  | { kind: 'scale'; id: number; startScale: number; startSize: number; startDist: number }
  | { kind: 'rotate'; id: number; startRot: number; startAngle: number }
  | {
      kind: 'crop';
      id: number;
      edge: number;
      start: Crop;
      startLocal: { x: number; y: number };
      startW: number;
      startH: number;
    };
let drag: Drag | null = null;

/** The festive workbench: evergreen, bokeh lights, faint knit rows. The same
 *  paint under the page and under the saved PNG. */
function paintBackdrop(c: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = c.createRadialGradient(w * 0.65, h * 0.3, 0, w * 0.65, h * 0.3, Math.max(w, h) * 0.9);
  bg.addColorStop(0, '#16452f');
  bg.addColorStop(0.48, '#0e2e21');
  bg.addColorStop(1, '#071c14');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  const bokeh = (fx: number, fy: number, fr: number, colour: string): void => {
    const r = Math.min(w, h) * fr;
    const g2 = c.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, r);
    g2.addColorStop(0, colour);
    g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = g2;
    c.fillRect(0, 0, w, h);
  };
  bokeh(0.12, 0.16, 0.14, 'rgba(226, 171, 47, 0.20)');
  bokeh(0.88, 0.1, 0.11, 'rgba(184, 35, 47, 0.24)');
  bokeh(0.76, 0.86, 0.09, 'rgba(226, 171, 47, 0.16)');
  bokeh(0.18, 0.88, 0.12, 'rgba(184, 35, 47, 0.18)');
  c.fillStyle = 'rgba(246, 236, 214, 0.035)';
  for (let y = 0; y < h; y += 14) c.fillRect(0, y, w, 2);
}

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

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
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
  paintBackdrop(ctx, cw, ch);

  ctx.translate(fit.ox, fit.oy);
  ctx.scale(fit.scale, fit.scale);

  if (knitMode) {
    // The design, pixel by pixel, squeezed into yarn and repainted as stitches.
    drawKnit(
      ctx,
      (g) => {
        drawSweater(g, state.base, OUTLINE, { shadow: false });
        g.save();
        g.clip(OUTLINE, 'evenodd');
        for (const l of state.layers) drawLayer(g, l);
        g.restore();
      },
      PALETTES[paletteIndex]!,
      cols,
    );
  } else {
    drawSweater(ctx, state.base, OUTLINE);

    // Photos stay on the sweater: clip to the silhouette (neck hole included).
    ctx.save();
    ctx.clip(OUTLINE, 'evenodd');
    for (const l of state.layers) drawLayer(ctx, l);
    ctx.restore();
  }

  const sel = findLayer(state.selected ?? -1);
  if (sel !== undefined) {
    if (cropMode && sel.kind === 'image') {
      // Cropping works over the knit too: you trim what you will wear.
      drawCropFrame(ctx, sel);
      drawCropHandles(ctx, sel);
    } else if (!knitMode) {
      drawSelection(ctx, sel);
      drawTransformHandles(ctx, sel);
    } else {
      drawSelection(ctx, sel);
    }
  }
  if (state.layers.length === 0) drawHint();
}

/** Handle sizes in sweater units, so they stay a constant size on screen. */
function handleR(): number {
  return 8 / fit.scale;
}

function drawTransformHandles(c: CanvasRenderingContext2D, l: Layer): void {
  const r = handleR();
  const corners = layerCorners(l);
  // Rotate knob above the top edge, with a stalk.
  const knob = rotateKnob(l, 40 / fit.scale);
  const topMid: [number, number] = [
    (corners[0]![0] + corners[1]![0]) / 2,
    (corners[0]![1] + corners[1]![1]) / 2,
  ];
  c.save();
  c.strokeStyle = '#e2ab2f';
  c.lineWidth = 3 / fit.scale;
  c.beginPath();
  c.moveTo(topMid[0], topMid[1]);
  c.lineTo(knob[0], knob[1]);
  c.stroke();
  c.fillStyle = '#e2ab2f';
  c.beginPath();
  c.arc(knob[0], knob[1], r * 1.15, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#0f3b2d';
  c.lineWidth = 2 / fit.scale;
  c.stroke();
  // Corner handles for scaling.
  c.fillStyle = '#e2ab2f';
  c.strokeStyle = '#0f3b2d';
  for (const [x, y] of corners) {
    c.beginPath();
    c.rect(x - r, y - r, r * 2, r * 2);
    c.fill();
    c.stroke();
  }
  c.restore();
}

function drawCropHandles(c: CanvasRenderingContext2D, l: ImageLayer): void {
  const r = handleR();
  c.save();
  c.fillStyle = '#f6ecd6';
  c.strokeStyle = '#0f3b2d';
  c.lineWidth = 2 / fit.scale;
  for (const [x, y] of cropEdgeMids(l)) {
    c.beginPath();
    c.rect(x - r, y - r, r * 2, r * 2);
    c.fill();
    c.stroke();
  }
  c.restore();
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
  ctx.fillText('or paste / search for one', 500, 536);
  ctx.restore();
}

// --- layers ----------------------------------------------------------------

function findLayer(id: number): Layer | undefined {
  return state.layers.find((l) => l.id === id);
}

function select(id: number | null): void {
  if (id !== state.selected) {
    state.selected = id;
    const l = findLayer(id ?? -1);
    if (id === null || l?.kind === 'text') setCropMode(false);
  }
  ui.setHasSelection(id !== null);
  ui.setCanSave(state.layers.length > 0);
  syncTextEditor();
}

function syncTextEditor(): void {
  const l = findLayer(state.selected ?? -1);
  ui.setTextEditor(
    l !== undefined && l.kind === 'text'
      ? { text: l.text, size: l.size, colour: l.colour }
      : null,
  );
}

function setCropMode(on: boolean): void {
  cropMode = on;
  ui.setCropMode(on);
  requestRender();
}

function addText(): void {
  const layer: TextLayer = {
    id: nextId++,
    kind: 'text',
    x: SWEATER_W / 2,
    y: 640,
    rot: 0,
    text: 'Merry & ugly',
    size: 64,
    colour: '#f6ecd6',
  };
  state.layers.push(layer);
  select(layer.id);
  requestRender();
}

async function addFiles(files: File[], at: { clientX: number; clientY: number } | null): Promise<void> {
  const images = files.filter((f) => f.type.startsWith('image/'));
  for (const f of images) {
    const url = URL.createObjectURL(f);
    try {
      const img = await loadImage(url);
      const n = cascade++ % 6;
      const spot =
        at === null
          ? { x: SWEATER_W / 2 + (n - 2.5) * 40, y: 470 + (n - 2.5) * 30 }
          : toSweater(at.clientX, at.clientY);
      const layer: ImageLayer = {
        id: nextId++,
        kind: 'image',
        img,
        x: clamp(spot.x, 60, SWEATER_W - 60),
        y: clamp(spot.y, 100, SWEATER_H - 40),
        scale: 1,
        rot: 0,
        crop: { ...FULL_CROP },
      };
      state.layers.push(layer);
      select(layer.id);
    } catch {
      URL.revokeObjectURL(url); // not a decodable image
    }
  }
  requestRender();
}

function removeSelected(): void {
  const i = state.layers.findIndex((l) => l.id === state.selected);
  if (i < 0) return;
  const [gone] = state.layers.splice(i, 1);
  if (gone !== undefined && gone.kind === 'image') URL.revokeObjectURL(gone.img.src);
  select(null);
  requestRender();
}

// --- export ----------------------------------------------------------------

/** Render the sweater, knitted or smooth, at twice the sweater-space size. */
function renderExport(transparent: boolean): HTMLCanvasElement | null {
  const scale = 2;
  const out = document.createElement('canvas');
  out.width = SWEATER_W * scale;
  out.height = SWEATER_H * scale;
  const g0 = out.getContext('2d');
  if (g0 === null) return null;
  const g: CanvasRenderingContext2D = g0;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  if (!transparent) paintBackdrop(g, SWEATER_W, SWEATER_H);

  const compose = (c: CanvasRenderingContext2D): void => {
    drawSweater(c, state.base, OUTLINE);
    c.save();
    c.clip(OUTLINE, 'evenodd');
    for (const l of state.layers) drawLayer(c, l);
    c.restore();
  };
  if (knitMode) drawKnit(g, compose, PALETTES[paletteIndex]!, Math.max(cols, 96));
  else compose(g);
  return out;
}

/** Save the sweater as it shows: knitted or smooth, on the paper background. */
function exportPng(): void {
  if (state.layers.length === 0) return;
  const out = renderExport(false);
  if (out === null) return;
  out.toBlob((blob) => {
    if (blob === null) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ugly-sweater.png';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'image/png');
}

// --- pointer ---------------------------------------------------------------

canvas.addEventListener('pointerdown', (e) => {
  const p = toSweater(e.clientX, e.clientY);

  // A bare sweater's chest is a shortcut: tap it and the search opens.
  if (state.layers.length === 0 && p.x >= 310 && p.x <= 690 && p.y >= 336 && p.y <= 560) {
    ui.openSearch();
    return;
  }

  const sel = findLayer(state.selected ?? -1);
  const hr = 18 / fit.scale;

  if (sel !== undefined) {
    if (cropMode && sel.kind === 'image') {
      const mids = cropEdgeMids(sel);
      for (let i = 0; i < mids.length; i++) {
        const m = mids[i]!;
        if (dist(p.x, p.y, m[0], m[1]) <= hr) {
          const size = layerSize(sel);
          drag = {
            kind: 'crop',
            id: sel.id,
            edge: i,
            start: { ...sel.crop },
            startLocal: localFromSweater(sel, p.x, p.y),
            startW: size.w,
            startH: size.h,
          };
          beginCapture(e);
          requestRender();
          return;
        }
      }
    } else if (!knitMode) {
      const corners = layerCorners(sel);
      for (const [cx, cy] of corners) {
        if (dist(p.x, p.y, cx, cy) <= hr * 1.15) {
          drag = {
            kind: 'scale',
            id: sel.id,
            startScale: sel.kind === 'image' ? sel.scale : 1,
            startSize: sel.kind === 'text' ? sel.size : 1,
            startDist: Math.max(dist(p.x, p.y, sel.x, sel.y), 1),
          };
          beginCapture(e);
          requestRender();
          return;
        }
      }
      const knob = rotateKnob(sel, 40 / fit.scale);
      if (dist(p.x, p.y, knob[0], knob[1]) <= hr) {
        drag = {
          kind: 'rotate',
          id: sel.id,
          startRot: sel.rot,
          startAngle: Math.atan2(p.y - sel.y, p.x - sel.x),
        };
        beginCapture(e);
        requestRender();
        return;
      }
    }
  }

  let hitId: number | null = null;
  for (let i = state.layers.length - 1; i >= 0; i--) {
    const l = state.layers[i];
    if (l !== undefined && hitLayer(l, p.x, p.y)) {
      hitId = l.id;
      drag = {
        kind: 'move',
        id: l.id,
        dx: l.x - p.x,
        dy: l.y - p.y,
        wasSelected: state.selected === l.id,
        startX: p.x,
        startY: p.y,
        moved: false,
      };
      break;
    }
  }
  select(hitId);
  if (drag !== null) beginCapture(e);
  canvas.style.cursor = drag !== null ? 'grabbing' : 'default';
  requestRender();
});

function beginCapture(e: PointerEvent): void {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // Inactive pointer: the gesture continues without capture.
  }
}

canvas.addEventListener('pointermove', (e) => {
  const d = drag;
  if (d === null) {
    // Hover cursor.
    const p = toSweater(e.clientX, e.clientY);
    const sel = findLayer(state.selected ?? -1);
    let cursor = 'default';
    if (sel !== undefined) {
      const hr = 18 / fit.scale;
      if (cropMode && sel.kind === 'image') {
        if (cropEdgeMids(sel).some((m) => dist(p.x, p.y, m[0], m[1]) <= hr)) cursor = 'crosshair';
      } else if (!knitMode) {
        const corners = layerCorners(sel);
        const knob = rotateKnob(sel, 40 / fit.scale);
        if (corners.some(([x, y]) => dist(p.x, p.y, x, y) <= hr * 1.15)) cursor = 'nwse-resize';
        else if (dist(p.x, p.y, knob[0], knob[1]) <= hr) cursor = 'grab';
      }
    }
    if (cursor === 'default' && state.layers.some((l) => hitLayer(l, p.x, p.y))) cursor = 'grab';
    canvas.style.cursor = cursor;
    return;
  }

  const l = findLayer(d.id);
  if (l === undefined) return;
  const p = toSweater(e.clientX, e.clientY);
  switch (d.kind) {
    case 'move':
      if (!d.moved && dist(p.x, p.y, d.startX, d.startY) > 6) d.moved = true;
      l.x = clamp(p.x + d.dx, 60, SWEATER_W - 60);
      l.y = clamp(p.y + d.dy, 100, SWEATER_H - 40);
      break;
    case 'scale': {
      const dd = Math.max(dist(p.x, p.y, l.x, l.y), 1);
      if (l.kind === 'text') l.size = clamp((d.startSize * dd) / d.startDist, 16, 220);
      else l.scale = clamp((d.startScale * dd) / d.startDist, 0.15, 6);
      break;
    }
    case 'rotate': {
      const a = Math.atan2(p.y - l.y, p.x - l.x);
      let rot = d.startRot + (a - d.startAngle);
      // Gentle snap every 15 degrees.
      const step = Math.PI / 12;
      const snapped = Math.round(rot / step) * step;
      if (Math.abs(rot - snapped) < 0.035) rot = snapped;
      l.rot = rot;
      break;
    }
    case 'crop': {
      if (l.kind !== 'image') break;
      const local = localFromSweater(l, p.x, p.y);
      const u = d.start.x0 + ((local.x + d.startW / 2) / d.startW) * (d.start.x1 - d.start.x0);
      const v = d.start.y0 + ((local.y + d.startH / 2) / d.startH) * (d.start.y1 - d.start.y0);
      const MIN = 0.06;
      if (d.edge === 0) l.crop.x0 = clamp(u, 0, l.crop.x1 - MIN);
      if (d.edge === 1) l.crop.y0 = clamp(v, 0, l.crop.y1 - MIN);
      if (d.edge === 2) l.crop.x1 = clamp(u, l.crop.x0 + MIN, 1);
      if (d.edge === 3) l.crop.y1 = clamp(v, l.crop.y0 + MIN, 1);
      break;
    }
  }
  requestRender();
});

function endDrag(): void {
  drag = null;
  canvas.style.cursor = 'default';
}
canvas.addEventListener('pointerup', () => {
  // A tap that did not move, on the layer that was already selected, hides
  // it again — and with it the text card.
  const d = drag;
  if (d !== null && d.kind === 'move' && !d.moved && d.wasSelected) select(null);
  endDrag();
});
canvas.addEventListener('pointercancel', endDrag);

// Wheel over a selected photo scales it.
canvas.addEventListener(
  'wheel',
  (e) => {
    const l = findLayer(state.selected ?? -1);
    if (l === undefined) return;
    const p = toSweater(e.clientX, e.clientY);
    if (!hitLayer(l, p.x, p.y)) return;
    e.preventDefault();
    if (l.kind === 'text') l.size = clamp(l.size * Math.exp(-e.deltaY * 0.0012), 16, 220);
    else l.scale = clamp(l.scale * Math.exp(-e.deltaY * 0.0012), 0.15, 6);
    requestRender();
  },
  { passive: false },
);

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
  onCropToggle: () => {
    if (state.selected === null) {
      ui.showToast('Pick a photo or some words first.');
      return;
    }
    setCropMode(!cropMode);
  },
  onKnitToggle: () => {
    knitMode = !knitMode;
    ui.setKnitMode(knitMode);
    requestRender();
  },
  onPalette: (index) => {
    paletteIndex = index;
    ui.setPalette(index);
    requestRender();
  },
  onStitch: (n) => {
    cols = n;
    requestRender();
  },
  onAddText: () => {
    // The text button is a toggle: with its card open, it minimises; with
    // text already on the sweater, it reopens the card instead of stacking
    // another line on top of itself.
    const sel = findLayer(state.selected ?? -1);
    if (sel !== undefined && sel.kind === 'text') {
      select(null);
      return;
    }
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i];
      if (l !== undefined && l.kind === 'text') {
        select(l.id);
        requestRender();
        return;
      }
    }
    addText();
  },
  onTextInput: (value) => {
    const l = findLayer(state.selected ?? -1);
    if (l !== undefined && l.kind === 'text') {
      l.text = value;
      requestRender();
    }
  },
  onTextColor: (hex) => {
    const l = findLayer(state.selected ?? -1);
    if (l !== undefined && l.kind === 'text') {
      l.colour = hex;
      requestRender();
    }
  },
  onTextSize: (size) => {
    const l = findLayer(state.selected ?? -1);
    if (l !== undefined && l.kind === 'text') {
      l.size = size;
      requestRender();
    }
  },
  onAddImage: (url, at) => {
    void loadImage(url)
      .then((img) => {
        const n = cascade++ % 6;
        const spot =
          at === null
            ? { x: SWEATER_W / 2 + (n - 2.5) * 40, y: 470 + (n - 2.5) * 30 }
            : toSweater(at.clientX, at.clientY);
        const layer: ImageLayer = {
          id: nextId++,
          kind: 'image',
          img,
          x: clamp(spot.x, 60, SWEATER_W - 60),
          y: clamp(spot.y, 100, SWEATER_H - 40),
          scale: 1,
          rot: 0,
          crop: { ...FULL_CROP },
        };
        state.layers.push(layer);
        select(layer.id);
        requestRender();
      })
      .catch(() => {
        // The blob did not decode; nothing to add.
      });
  },
  onExport: () => exportPng(),
});

resize();

// Debug handle for headless tests (and the curious).
(window as unknown as Record<string, unknown>)['sweater'] = {
  async addDataUrl(dataUrl: string, x?: number, y?: number): Promise<void> {
    const img = await loadImage(dataUrl);
    const layer: ImageLayer = {
      id: nextId++,
      kind: 'image',
      img,
      x: x ?? SWEATER_W / 2,
      y: y ?? 470,
      scale: 1,
      rot: 0,
      crop: { ...FULL_CROP },
    };
    state.layers.push(layer);
    select(layer.id);
    requestRender();
  },
  layers: (): Array<{ id: number; kind: string; x: number; y: number; scale: number; rot: number }> =>
    state.layers.map((l) => ({
      id: l.id,
      kind: l.kind,
      x: l.x,
      y: l.y,
      scale: l.kind === 'text' ? l.size : l.scale,
      rot: l.rot,
    })),
  selected: (): number | null => state.selected,
  base: (): string => state.base,
  cropMode: (): boolean => cropMode,
  knitMode: (): boolean => knitMode,
  cols: (): number => cols,
  palette: (): string => PALETTES[paletteIndex]!.name,
  /** Sweater space -> client pixels, for aiming synthetic pointers. */
  toClient: (x: number, y: number): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + fit.ox + x * fit.scale, y: r.top + fit.oy + y * fit.scale };
  },
  /** The sweater as a PNG data URL, with or without the paper background. */
  exportDataUrl: (transparent: boolean): string | null => {
    if (state.layers.length === 0) return null;
    const out = renderExport(transparent);
    return out === null ? null : out.toDataURL('image/png');
  },
  /** Handle positions in sweater space for the selected layer. */
  handles: (): { corners: Array<[number, number]>; knob: [number, number]; cropMids: Array<[number, number]> } | null => {
    const l = findLayer(state.selected ?? -1);
    if (l === undefined) return null;
    return {
      corners: layerCorners(l) as Array<[number, number]>,
      knob: rotateKnob(l, 40 / fit.scale) as [number, number],
      cropMids: (l.kind === 'image' ? cropEdgeMids(l) : []) as Array<[number, number]>,
    };
  },
};
