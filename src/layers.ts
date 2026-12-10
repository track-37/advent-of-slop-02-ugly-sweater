// Image layers: photos placed on the sweater. Each layer is a rectangle in
// sweater space (centre x/y, uniform scale, rotation in radians) holding an
// <img>. Drawing, hit tests and the selection box all live here.

export interface ImageLayer {
  id: number;
  img: HTMLImageElement;
  /** Centre in sweater space. */
  x: number;
  y: number;
  /** 1 = the longer side spans FIT_SIZE sweater units. */
  scale: number;
  /** Radians; 0 for now, transforms arrive next round. */
  rot: number;
}

/** The longer side of a layer at scale 1, in sweater units. */
export const FIT_SIZE = 340;

export function layerSize(l: ImageLayer): { w: number; h: number } {
  const natW = l.img.naturalWidth;
  const natH = l.img.naturalHeight;
  const longest = Math.max(natW, natH);
  if (longest === 0) return { w: 0, h: 0 };
  const s = (FIT_SIZE / longest) * l.scale;
  return { w: natW * s, h: natH * s };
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
export function drawLayer(ctx: CanvasRenderingContext2D, l: ImageLayer): void {
  const { w, h } = layerSize(l);
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.rotate(l.rot);
  ctx.drawImage(l.img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Point-in-layer test in sweater space. */
export function hitLayer(l: ImageLayer, x: number, y: number): boolean {
  const { w, h } = layerSize(l);
  const dx = x - l.x;
  const dy = y - l.y;
  const c = Math.cos(-l.rot);
  const s = Math.sin(-l.rot);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2;
}

/** The four corners of the layer rectangle, in sweater space. */
export function layerCorners(l: ImageLayer): Array<[number, number]> {
  const { w, h } = layerSize(l);
  const c = Math.cos(l.rot);
  const s = Math.sin(l.rot);
  const out: Array<[number, number]> = [];
  for (const [px, py] of [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ] as Array<[number, number]>) {
    out.push([l.x + px * c - py * s, l.y + px * s + py * c]);
  }
  return out;
}

/** Dashed selection box around the layer. */
export function drawSelection(ctx: CanvasRenderingContext2D, l: ImageLayer): void {
  const corners = layerCorners(l);
  const first = corners[0];
  if (first === undefined) return;
  ctx.save();
  ctx.strokeStyle = '#e2ab2f';
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  for (const [x, y] of corners.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}
