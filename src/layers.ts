// Image layers: photos placed on the sweater. Each layer is a rectangle in
// sweater space (centre x/y, uniform scale, rotation in radians) holding an
// <img>, plus a crop rectangle in normalised source coordinates. Drawing, hit
// tests and the selection + crop furniture all live here.

export interface Crop {
  /** Normalised source rectangle, 0..1. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const FULL_CROP: Crop = { x0: 0, y0: 0, x1: 1, y1: 1 };

export interface ImageLayer {
  id: number;
  kind: 'image';
  img: HTMLImageElement;
  /** Centre in sweater space. */
  x: number;
  y: number;
  /** 1 = the longer side of the cropped image spans FIT_SIZE sweater units. */
  scale: number;
  rot: number;
  crop: Crop;
}

export interface TextLayer {
  id: number;
  kind: 'text';
  /** Centre in sweater space. */
  x: number;
  y: number;
  rot: number;
  text: string;
  /** Cap height-ish, in sweater units. */
  size: number;
  colour: string;
}

export type Layer = ImageLayer | TextLayer;

const measureCanvas = document.createElement('canvas');
const maybeMeasureCtx = measureCanvas.getContext('2d');
if (maybeMeasureCtx === null) throw new Error('no 2d context');
const measureCtx: CanvasRenderingContext2D = maybeMeasureCtx;

function textMetrics(l: TextLayer): { w: number; h: number } {
  measureCtx.font = `700 ${l.size}px system-ui, sans-serif`;
  const w = measureCtx.measureText(l.text === '' ? ' ' : l.text).width;
  return { w, h: l.size * 1.16 };
}

/** The longer side of a layer at scale 1, in sweater units. */
export const FIT_SIZE = 340;

export function layerSize(l: Layer): { w: number; h: number } {
  if (l.kind === 'text') return textMetrics(l);
  const natW = l.img.naturalWidth;
  const natH = l.img.naturalHeight;
  const cw = (l.crop.x1 - l.crop.x0) * natW;
  const ch = (l.crop.y1 - l.crop.y0) * natH;
  const longest = Math.max(cw, ch);
  if (longest === 0) return { w: 0, h: 0 };
  const s = (FIT_SIZE / longest) * l.scale;
  return { w: cw * s, h: ch * s };
}

/** Load an image from a data URL or same/CORS-friendly src. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = src;
  });
}

/** Draw the layer (caller has already clipped to the sweater). */
export function drawLayer(ctx: CanvasRenderingContext2D, l: Layer): void {
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.rotate(l.rot);
  if (l.kind === 'text') {
    ctx.fillStyle = l.colour;
    ctx.font = `700 ${l.size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.text, 0, 0);
    ctx.restore();
    return;
  }
  const { w, h } = layerSize(l);
  const natW = l.img.naturalWidth;
  const natH = l.img.naturalHeight;
  ctx.drawImage(
    l.img,
    l.crop.x0 * natW,
    l.crop.y0 * natH,
    (l.crop.x1 - l.crop.x0) * natW,
    (l.crop.y1 - l.crop.y0) * natH,
    -w / 2,
    -h / 2,
    w,
    h,
  );
  ctx.restore();
}

/** Point in layer-local (unrotated, centred) coordinates. */
export function localFromSweater(l: Layer, x: number, y: number): { x: number; y: number } {
  const dx = x - l.x;
  const dy = y - l.y;
  const c = Math.cos(-l.rot);
  const s = Math.sin(-l.rot);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Point-in-layer test in sweater space. */
export function hitLayer(l: Layer, x: number, y: number): boolean {
  const { w, h } = layerSize(l);
  const p = localFromSweater(l, x, y);
  return Math.abs(p.x) <= w / 2 && Math.abs(p.y) <= h / 2;
}

/** The four corners of the layer rectangle, in sweater space, clockwise from top-left. */
export function layerCorners(l: Layer): Array<[number, number]> {
  const { w, h } = layerSize(l);
  return rectCorners(l, -w / 2, -h / 2, w / 2, h / 2);
}

/** The four corners of the crop rectangle as displayed, in sweater space. */
export function cropCorners(l: ImageLayer): Array<[number, number]> {
  const { w, h } = layerSize(l);
  return rectCorners(
    l,
    -w / 2 + l.crop.x0 * w,
    -h / 2 + l.crop.y0 * h,
    -w / 2 + l.crop.x1 * w,
    -h / 2 + l.crop.y1 * h,
  );
}

function rectCorners(
  l: Layer,
  lx0: number,
  ly0: number,
  lx1: number,
  ly1: number,
): Array<[number, number]> {
  const c = Math.cos(l.rot);
  const s = Math.sin(l.rot);
  const out: Array<[number, number]> = [];
  for (const [px, py] of [
    [lx0, ly0],
    [lx1, ly0],
    [lx1, ly1],
    [lx0, ly1],
  ] as Array<[number, number]>) {
    out.push([l.x + px * c - py * s, l.y + px * s + py * c]);
  }
  return out;
}

/** Edge midpoints of the crop rectangle: left, top, right, bottom (sweater space). */
export function cropEdgeMids(l: ImageLayer): Array<[number, number]> {
  const cs = cropCorners(l);
  const mid = (a: [number, number], b: [number, number]): [number, number] => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  return [
    mid(cs[0]!, cs[3]!),
    mid(cs[0]!, cs[1]!),
    mid(cs[1]!, cs[2]!),
    mid(cs[2]!, cs[3]!),
  ];
}

/** A point outside the top edge, where the rotate knob sits. */
export function rotateKnob(l: Layer, dist: number): [number, number] {
  const cs = layerCorners(l);
  const topMid: [number, number] = [(cs[0]![0] + cs[1]![0]) / 2, (cs[0]![1] + cs[1]![1]) / 2];
  const dx = topMid[0] - l.x;
  const dy = topMid[1] - l.y;
  const len = Math.hypot(dx, dy) || 1;
  return [topMid[0] + (dx / len) * dist, topMid[1] + (dy / len) * dist];
}

/** Dashed selection box around the layer. */
export function drawSelection(ctx: CanvasRenderingContext2D, l: Layer): void {
  strokeQuad(ctx, layerCorners(l), '#e2ab2f');
}

/** Dashed crop rectangle inside the layer. */
export function drawCropFrame(ctx: CanvasRenderingContext2D, l: ImageLayer): void {
  strokeQuad(ctx, cropCorners(l), '#f6ecd6');
}

function strokeQuad(
  ctx: CanvasRenderingContext2D,
  corners: Array<[number, number]>,
  colour: string,
): void {
  const first = corners[0];
  if (first === undefined) return;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  for (const [x, y] of corners.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}
