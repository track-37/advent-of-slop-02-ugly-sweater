// The knit renderer: the design is drawn small (one pixel per stitch), the
// pixels are squeezed into a yarn palette, and every cell is repainted as a
// little knitted V — with a hand-knit wobble, because machines are not ugly
// enough.

import { SWEATER_W, SWEATER_H } from './sweater';

export interface Palette {
  name: string;
  colors: string[];
}

export const PALETTES: Palette[] = [
  {
    name: 'Christmas classic',
    colors: ['#b8232f', '#1e6b3a', '#f6ecd6', '#e2ab2f', '#3a2a20'],
  },
  {
    name: 'Neon ugly',
    colors: ['#ff2d95', '#00e5ff', '#ccff00', '#ff8a00', '#7b2dff', '#ffffff'],
  },
  {
    name: 'Pastel nap',
    colors: ['#f7cad0', '#ffd6a5', '#caffbf', '#bdb2ff', '#f6f6f2'],
  },
  {
    name: 'Granny square',
    colors: ['#e07a5f', '#81b29a', '#f2cc8f', '#3d405b', '#f4f1de'],
  },
];

/** Device pixels per stitch in the knitted bitmap. A phone refuses canvases
 *  past roughly 16 megapixels and 4096 px across, so the sprite shrinks to
 *  keep the bitmap inside those limits however fine the slider goes. */
const SPRITE_FINE = 24;
const SPRITE_MIN = 4;

function spriteFor(cols: number, rows: number): number {
  const byWidth = 4096 / cols;
  const byPixels = Math.sqrt(12_000_000 / (cols * rows));
  return Math.max(SPRITE_MIN, Math.min(SPRITE_FINE, Math.floor(Math.min(byWidth, byPixels))));
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function sprite(hex: string, size: number): HTMLCanvasElement {
  const key = `${hex}:${size}`;
  const cached = spriteCache.get(key);
  if (cached !== undefined) return cached;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g === null) throw new Error('no 2d context');
  const S = size;
  // The groove between columns of knitting.
  g.fillStyle = shade(hex, -0.32);
  g.fillRect(0, 0, S, S);
  // The stitch itself: a V with a lighter crest.
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = hex;
  g.lineWidth = S * 0.34;
  g.beginPath();
  g.moveTo(S * 0.2, S * 0.08);
  g.lineTo(S * 0.5, S * 0.8);
  g.lineTo(S * 0.8, S * 0.08);
  g.stroke();
  g.strokeStyle = shade(hex, 0.22);
  g.lineWidth = S * 0.1;
  g.beginPath();
  g.moveTo(S * 0.24, S * 0.1);
  g.lineTo(S * 0.5, S * 0.62);
  g.lineTo(S * 0.76, S * 0.1);
  g.stroke();
  spriteCache.set(key, c);
  return c;
}

function shade(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const gg = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  const mix = (v: number): number => Math.round(v + (target - v) * t);
  return `rgb(${mix(r)}, ${mix(gg)}, ${mix(b)})`;
}

/** Redmean colour distance: cheap, and far kinder to reds than plain RGB. */
function redmean(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number,
): number {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + dg * dg + (2 + (255 - rm) / 256) * db * db);
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parsePalette(colors: string[]): Rgb[] {
  return colors.map((hex) => {
    const h = hex.replace('#', '');
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  });
}

function nearest(rgb: Rgb, palette: Rgb[]): Rgb {
  let best = palette[0]!;
  let bestD = Infinity;
  for (const p of palette) {
    const d = redmean(rgb.r, rgb.g, rgb.b, p.r, p.g, p.b);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Scratch bitmaps, reused across frames.
let gridCanvas: HTMLCanvasElement | null = null;
let knitCanvas: HTMLCanvasElement | null = null;

function ensure(w: number, h: number, which: 'grid' | 'knit'): CanvasRenderingContext2D {
  let c = which === 'grid' ? gridCanvas : knitCanvas;
  if (c === null || c.width !== w || c.height !== h) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    if (which === 'grid') gridCanvas = c;
    else knitCanvas = c;
  }
  const g = c.getContext('2d');
  if (g === null) throw new Error('no 2d context');
  g.setTransform(1, 0, 0, 1, 0, 0);
  return g;
}

/** Deterministic little wobble per stitch. */
function jitter(col: number, row: number, sp: number): { jx: number; jy: number; rot: number } {
  const h = (col * 73856093) ^ (row * 19349663) ^ ((col + row) * 83492791);
  const a = ((h >>> 3) & 255) / 255 - 0.5;
  const b = ((h >>> 11) & 255) / 255 - 0.5;
  const c = ((h >>> 19) & 255) / 255 - 0.5;
  return { jx: a * sp * 0.08, jy: b * sp * 0.08, rot: c * 0.06 };
}

/**
 * Draw the knitted version of the sweater into `ctx` (sweater space).
 * `compose` draws the smooth design (sweater + layers) in sweater space.
 */
export function drawKnit(
  ctx: CanvasRenderingContext2D,
  compose: (g: CanvasRenderingContext2D) => void,
  palette: Palette,
  cols: number,
): void {
  const rows = Math.max(8, Math.round((cols * SWEATER_H) / SWEATER_W));

  // 1. The design, one pixel per stitch.
  const grid = ensure(cols, rows, 'grid');
  grid.clearRect(0, 0, cols, rows);
  grid.save();
  grid.scale(cols / SWEATER_W, rows / SWEATER_H);
  compose(grid);
  grid.restore();

  const data = grid.getImageData(0, 0, cols, rows).data;

  // 2. Squeeze into yarn, 3. repaint as stitches.
  const sp = spriteFor(cols, rows);
  const yarn = parsePalette(palette.colors);
  const knit = ensure(cols * sp, rows * sp, 'knit');
  knit.clearRect(0, 0, cols * sp, rows * sp);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = (row * cols + col) * 4;
      const a = data[i + 3]!;
      if (a < 100) continue; // off the sweater: leave the hole
      const yarnRgb = nearest({ r: data[i]!, g: data[i + 1]!, b: data[i + 2]! }, yarn);
      const img = sprite(rgbToHex(yarnRgb), sp);
      const { jx, jy, rot } = jitter(col, row, sp);
      // One matrix per stitch instead of save/translate/rotate/restore:
      // at 240 columns that is the difference between a breath and a stutter.
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      knit.setTransform(
        cos,
        sin,
        -sin,
        cos,
        col * sp + sp / 2 + jx,
        row * sp + sp / 2 + jy,
      );
      knit.drawImage(img, -sp / 2, -sp / 2, sp, sp);
    }
  }
  knit.setTransform(1, 0, 0, 1, 0, 0);

  ctx.drawImage(knitCanvas!, 0, 0, SWEATER_W, SWEATER_H);
}

function rgbToHex(rgb: Rgb): string {
  const hx = (v: number): string =>
    Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
  return `#${hx(rgb.r)}${hx(rgb.g)}${hx(rgb.b)}`;
}
