// The sweater itself: one flat-lay sweater drawn in a fixed 1000x900 "sweater space".
// Everything else (layers, hit tests, export) works in sweater space too, and the
// fit transform maps it onto whatever canvas box we happen to have.

export const SWEATER_W = 1000;
export const SWEATER_H = 900;

export interface Fit {
  scale: number;
  ox: number;
  oy: number;
}

/** Contain-fit the sweater space into a canvas box (CSS pixels), centred. */
export function fitSweater(cw: number, ch: number, margin = 28): Fit {
  const s = Math.min((cw - margin * 2) / SWEATER_W, (ch - margin * 2) / SWEATER_H);
  return { scale: s, ox: (cw - SWEATER_W * s) / 2, oy: (ch - SWEATER_H * s) / 2 };
}

/**
 * The sweater outline: body, sleeves, and the neck opening as a hole.
 * Fill and clip it with the even-odd rule.
 */
export function sweaterOutline(): Path2D {
  const p = new Path2D();
  p.moveTo(410, 170);
  p.quadraticCurveTo(336, 174, 262, 198); // left shoulder
  p.quadraticCurveTo(172, 412, 96, 628); // left sleeve, outer edge
  p.quadraticCurveTo(138, 666, 208, 680); // left cuff opening
  p.quadraticCurveTo(266, 556, 320, 438); // left sleeve, inner edge
  p.quadraticCurveTo(304, 618, 290, 790); // left body side
  p.quadraticCurveTo(500, 826, 710, 790); // hem
  p.quadraticCurveTo(696, 618, 680, 438); // right body side
  p.quadraticCurveTo(734, 556, 792, 680); // right sleeve, inner edge
  p.quadraticCurveTo(862, 666, 904, 628); // right cuff opening
  p.quadraticCurveTo(828, 412, 738, 198); // right sleeve, outer edge
  p.quadraticCurveTo(664, 174, 590, 170); // right shoulder
  p.quadraticCurveTo(500, 150, 410, 170); // shoulder line behind the neck
  p.closePath();
  const hole = new Path2D();
  hole.ellipse(500, 202, 82, 26, 0, 0, Math.PI * 2);
  p.addPath(hole);
  return p;
}

// --- colour helpers -------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
  );
}

/** Mix a hex colour towards black (amount < 0) or white (amount > 0). */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return rgbToHex([r + (target - r) * t, g + (target - g) * t, b + (target - b) * t]);
}

// --- ribbed bands ----------------------------------------------------------

const NECK = { cx: 500, cy: 202, rx: 82, ry: 26 };
const COLLAR = { cx: 500, cy: 202, rx: 114, ry: 54 };

/** The collar as a ring: outer ellipse minus the neck opening. */
function collarRing(): Path2D {
  const ring = new Path2D();
  ring.ellipse(COLLAR.cx, COLLAR.cy, COLLAR.rx, COLLAR.ry, 0, 0, Math.PI * 2);
  ring.ellipse(NECK.cx, NECK.cy, NECK.rx, NECK.ry, 0, 0, Math.PI * 2);
  return ring;
}

function quad(...pts: Array<[number, number]>): Path2D {
  const p = new Path2D();
  const first = pts[0];
  if (first === undefined) throw new Error('empty quad');
  p.moveTo(first[0], first[1]);
  for (let i = 1; i < pts.length; i++) {
    const pt = pts[i];
    if (pt === undefined) continue;
    p.lineTo(pt[0], pt[1]);
  }
  p.closePath();
  return p;
}

interface Band {
  path: Path2D;
  /** Rib stripe segments: x1 y1 x2 y2. */
  stripes: number[][];
  /** Optional edge line to stroke across the band: x1 y1 x2 y2. */
  edge?: number[];
}

function verticalStripes(x0: number, x1: number, y0: number, y1: number, step: number): number[][] {
  const out: number[][] = [];
  for (let x = x0; x <= x1; x += step) out.push([x, y0, x, y1]);
  return out;
}

/** Stripe segments running along the sleeve axis, across a cuff band. */
function cuffStripes(
  t0: [number, number],
  t1: [number, number],
  b0: [number, number],
  b1: [number, number],
  count: number,
): number[][] {
  const out: number[][] = [];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    out.push([
      t0[0] + (t1[0] - t0[0]) * t,
      t0[1] + (t1[1] - t0[1]) * t,
      b0[0] + (b1[0] - b0[0]) * t,
      b0[1] + (b1[1] - b0[1]) * t,
    ]);
  }
  return out;
}

function bands(): Band[] {
  const list: Band[] = [];

  // Hem: a rectangle past the hem edge; the silhouette clip trims it.
  const hem = new Path2D();
  hem.rect(258, 740, 484, 92);
  list.push({ path: hem, stripes: verticalStripes(271, 729, 740, 832, 13), edge: [258, 740, 742, 740] });

  // Cuffs: quads at the sleeve ends, stripes along the sleeve axis.
  const cuffL = quad([120, 573], [232, 625], [208, 680], [96, 628]);
  list.push({
    path: cuffL,
    stripes: cuffStripes([120, 573], [232, 625], [96, 628], [208, 680], 10),
    edge: [120, 573, 232, 625],
  });
  const cuffR = quad([880, 573], [768, 625], [792, 680], [904, 628]);
  list.push({
    path: cuffR,
    stripes: cuffStripes([880, 573], [768, 625], [904, 628], [792, 680], 10),
    edge: [880, 573, 768, 625],
  });

  return list;
}

const BANDS = bands();
const COLLAR_STRIPES: number[][] = (() => {
  const out: number[][] = [];
  for (let x = COLLAR.cx - COLLAR.rx; x <= COLLAR.cx + COLLAR.rx; x += 12) {
    out.push([x, COLLAR.cy - COLLAR.ry, x, COLLAR.cy + COLLAR.ry]);
  }
  return out;
})();

// --- drawing ---------------------------------------------------------------

/** Draw the whole sweater: shadow, body, shading, ribbed bands, outline. */
export function drawSweater(
  ctx: CanvasRenderingContext2D,
  base: string,
  outline: Path2D,
  opts: { shadow?: boolean } = {},
): void {
  const shadow = opts.shadow ?? true;
  const ribFill = shade(base, -0.16);
  const ribLine = shade(base, -0.34);
  const outlineCol = shade(base, -0.45);

  ctx.save();
  if (shadow) {
    // Drop shadow, then the body in the base yarn colour.
    ctx.shadowColor = 'rgba(60, 30, 10, 0.30)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 14;
  }
  ctx.fillStyle = base;
  ctx.fill(outline, 'evenodd');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Everything below stays inside the sweater (and out of the neck hole).
  ctx.clip(outline, 'evenodd');

  // Soft roundness: light in the middle, shade towards the edges.
  const glow = ctx.createRadialGradient(500, 430, 80, 500, 460, 620);
  glow.addColorStop(0, 'rgba(255, 252, 240, 0.14)');
  glow.addColorStop(0.62, 'rgba(255, 252, 240, 0)');
  glow.addColorStop(1, 'rgba(30, 10, 5, 0.18)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SWEATER_W, SWEATER_H);

  // Ribbed bands: hem and cuffs.
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (const band of BANDS) {
    ctx.fillStyle = ribFill;
    ctx.fill(band.path, 'evenodd');
    ctx.strokeStyle = ribLine;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of band.stripes) {
      ctx.moveTo(x1!, y1!);
      ctx.lineTo(x2!, y2!);
    }
    ctx.stroke();
    if (band.edge !== undefined) {
      const [x1, y1, x2, y2] = band.edge;
      ctx.beginPath();
      ctx.moveTo(x1!, y1!);
      ctx.lineTo(x2!, y2!);
      ctx.stroke();
    }
  }

  // The collar sits on top and must not spill past the sweater edge.
  const ring = collarRing();
  ctx.save();
  ctx.clip(ring, 'evenodd');
  ctx.fillStyle = ribFill;
  ctx.fill(ring, 'evenodd');
  ctx.strokeStyle = ribLine;
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of COLLAR_STRIPES) {
    ctx.moveTo(x1!, y1!);
    ctx.lineTo(x2!, y2!);
  }
  ctx.stroke();
  ctx.restore();

  // Outline last, over everything.
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke(outline);
  ctx.restore();
}
