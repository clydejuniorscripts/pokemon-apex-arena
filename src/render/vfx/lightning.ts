// Branching lightning via midpoint displacement into a reusable buffer (no per-frame allocation).
// Seeded so a bolt holds its shape for a few frames and then re-strikes (flicker at ~20-30 Hz).

import { seeded } from './util';

const MAXP = 129;
const bx = new Float32Array(MAXP);
const by = new Float32Array(MAXP);

export interface BoltOpts {
  seed: number;
  /** displacement as a fraction of length */
  jag?: number;
  /** subdivision depth (2^depth segments) */
  depth?: number;
  /** branch count */
  branches?: number;
  width?: number;
  color: string;
  core?: string;
  alpha?: number;
}

function gen(x0: number, y0: number, x1: number, y1: number, depth: number, jag: number, rnd: () => number): number {
  const n = (1 << depth) + 1;
  bx[0] = x0;
  by[0] = y0;
  bx[n - 1] = x1;
  by[n - 1] = y1;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const nx = -(y1 - y0) / (len || 1);
  const ny = (x1 - x0) / (len || 1);
  let step = n - 1;
  let amp = len * jag;
  while (step > 1) {
    const half = step >> 1;
    for (let i = half; i < n - 1; i += step) {
      const d = (rnd() - 0.5) * 2 * amp;
      bx[i] = (bx[i - half] + bx[i + half]) / 2 + nx * d;
      by[i] = (by[i - half] + by[i + half]) / 2 + ny * d;
    }
    step = half;
    amp *= 0.55;
  }
  return n;
}

function stroke(ctx: CanvasRenderingContext2D, n: number) {
  ctx.beginPath();
  ctx.moveTo(bx[0], by[0]);
  for (let i = 1; i < n; i++) ctx.lineTo(bx[i], by[i]);
  ctx.stroke();
}

/**
 * Draws a bolt: thick coloured glow into `glow` (additive layer) and a crisp bright core into `main`.
 * Either context may be null.
 */
export function bolt(
  main: CanvasRenderingContext2D | null, glow: CanvasRenderingContext2D | null,
  x0: number, y0: number, x1: number, y1: number, o: BoltOpts,
) {
  const rnd = seeded(o.seed);
  const depth = o.depth ?? 5;
  const jag = o.jag ?? 0.16;
  const w = o.width ?? 3;
  const a = o.alpha ?? 1;
  const n = gen(x0, y0, x1, y1, depth, jag, rnd);
  // remember branch roots before the buffer is reused
  const nb = o.branches ?? 2;
  const roots: number[] = [];
  for (let b = 0; b < nb; b++) {
    const i = 2 + ((rnd() * (n - 4)) | 0);
    const len = Math.hypot(x1 - x0, y1 - y0) * (0.18 + rnd() * 0.25);
    const ang = Math.atan2(y1 - y0, x1 - x0) + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6);
    roots.push(bx[i], by[i], bx[i] + Math.cos(ang) * len, by[i] + Math.sin(ang) * len);
  }
  for (const ctx of [glow, main]) {
    if (!ctx) continue;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  if (glow) {
    glow.globalAlpha = a * 0.55;
    glow.strokeStyle = o.color;
    glow.lineWidth = w * 4;
    stroke(glow, n);
    glow.globalAlpha = a;
    glow.lineWidth = w * 1.6;
    stroke(glow, n);
  }
  if (main) {
    main.globalAlpha = a;
    main.strokeStyle = o.core ?? '#ffffff';
    main.lineWidth = Math.max(1, w * 0.55);
    stroke(main, n);
  }
  for (let b = 0; b < nb; b++) {
    const m = gen(roots[b * 4], roots[b * 4 + 1], roots[b * 4 + 2], roots[b * 4 + 3], Math.max(2, depth - 2), jag * 1.3, rnd);
    if (glow) {
      glow.globalAlpha = a * 0.6;
      glow.lineWidth = w * 1.4;
      stroke(glow, m);
    }
    if (main) {
      main.globalAlpha = a * 0.85;
      main.lineWidth = Math.max(0.8, w * 0.3);
      stroke(main, m);
    }
  }
  if (glow) glow.globalAlpha = 1;
  if (main) main.globalAlpha = 1;
}
