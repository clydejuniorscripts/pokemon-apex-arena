// Shared composition helpers for arena designs.

import { F, FR, H, W, type MapCtx } from './core';
import { hash, sdRect, type Rect } from './px';
import { crackLine, type Ctx } from './kit';

export { F, FR, H, W };

/** World-space spectator spots: top row (feet at world y=ty) and bottom row (world y=by). */
export function spots(top: number[], bottom: number[], ty = 146, by = 686, extra: { x: number; y: number }[] = []) {
  return [...top.map((x) => ({ x, y: ty })), ...bottom.map((x) => ({ x, y: by })), ...extra];
}

/** Distance from the floor rect (negative inside), with rounded corners. */
export const dFloor = (x: number, y: number, rad = 0) => sdRect(x, y, FR, rad);

export function vignette(g: Ctx, a = 0.5, inner = 0.42, col = '0,0,0') {
  const vg = g.createRadialGradient(W / 2, H / 2 + 10, H * inner, W / 2, H / 2, W * 0.66);
  vg.addColorStop(0, `rgba(${col},0)`);
  vg.addColorStop(1, `rgba(${col},${a})`);
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

/** Soft light falloff over the floor (top-lit room / sunlit field). */
export function floorLight(g: Ctx, a = 0.12, col = '255,255,255') {
  const gr = g.createRadialGradient(F.cx, F.cy - 30, 10, F.cx, F.cy, 300);
  gr.addColorStop(0, `rgba(${col},${a})`);
  gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr;
  g.fillRect(F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0);
}

/** Collect n random pixels satisfying a test (for shimmer / glints). Deterministic via m.r. */
export function sample(m: MapCtx, n: number, test: (x: number, y: number) => boolean, area: Rect = { x0: 0, y0: 0, x1: W, y1: H }, tries = n * 40) {
  const out: [number, number][] = [];
  for (let i = 0; i < tries && out.length < n; i++) {
    const x = Math.floor(m.r.range(area.x0, area.x1)), y = Math.floor(m.r.range(area.y0, area.y1));
    if (test(x, y)) out.push([x, y]);
  }
  return out;
}

export function shimmerOn(m: MapCtx, n: number, test: (x: number, y: number) => boolean, c = '#ffffff', area?: Rect) {
  for (const [x, y] of sample(m, n, test, area)) m.anim.shimmer.push({ x, y, len: 2 + Math.floor(hash(x, y, 1) * 4), ph: m.r.range(0, 6.28), c });
}

/** Hairline cracks across the floor (flat decals). */
export function floorCracks(m: MapCtx, n: number, dark: string, lip?: string, len: [number, number] = [5, 12], keepTrainers = true) {
  const b = { x0: F.x0 + 3, y0: F.y0 + 3, x1: F.x1 - 3, y1: F.y1 - 3 };
  for (let i = 0; i < n; i++) {
    const x = m.r.range(F.x0 + 10, F.x1 - 10), y = m.r.range(F.y0 + 8, F.y1 - 8);
    if (keepTrainers && Math.abs(y - F.cy) < 22 && (x < F.x0 + 34 || x > F.x1 - 34)) continue;
    crackLine(m.g, x, y, m.r.int(len[0], len[1]), m.seed * 101 + i, dark, lip, b);
  }
}

/** Radial impact crack (spider-web) decal. */
export function impact(g: Ctx, x: number, y: number, r: number, seed: number, dark: string, lip?: string) {
  const n = 5 + Math.floor(hash(seed, 0, 1) * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(seed, i, 2) * 0.6;
    let px = x, py = y;
    const len = r * (0.6 + hash(seed, i, 3) * 0.5);
    for (let k = 0; k < len; k++) {
      px += Math.cos(a + Math.sin(k * 0.7 + i) * 0.25);
      py += Math.sin(a + Math.sin(k * 0.7 + i) * 0.25) * 0.75;
      if (lip) { g.fillStyle = lip; g.fillRect(Math.round(px) + 1, Math.round(py) + 1, 1, 1); }
      g.fillStyle = dark;
      g.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
  }
  g.fillStyle = dark;
  g.fillRect(x - 1, y - 1, 3, 2);
}

/** Point is clear of the trainer stand spots and the floor (for prop placement checks). */
export const offFloor = (x: number, y: number, pad = 6) => dFloor(x, y) > pad;

/**
 * Battle-field markings painted into the buffer (call at the end of ground()): an inset boundary line,
 * a centre line + circle, and trainer boxes at both ends. Flat decals only.
 */
export function fieldLines(m: MapCtx, col: string, opts: { inset?: number; circle?: number; centre?: boolean; boxes?: boolean; ball?: boolean; w?: number; alpha?: number } = {}) {
  const c = parseInt(col.slice(1), 16);
  const ins = opts.inset ?? 6, lw = opts.w ?? 2, r = opts.circle ?? 34;
  const x0 = F.x0 + ins, x1 = F.x1 - ins, y0 = F.y0 + ins, y1 = F.y1 - ins;
  const bw = 52, bh = 74;
  const a = opts.alpha ?? 1;
  m.buf.shade(F.x0, F.y0, F.x1, F.y1, (x, y) => {
    let on = false;
    const inX = x >= x0 && x < x1, inY = y >= y0 && y < y1;
    if (inY && (x - x0 < lw && x >= x0 || x1 - x <= lw && x < x1)) on = true;
    if (inX && (y - y0 < lw && y >= y0 || y1 - y <= lw && y < y1)) on = true;
    if (opts.centre !== false && inY && Math.abs(x + 0.5 - F.cx) <= lw / 2) on = true;
    if (opts.circle !== 0) {
      const d = Math.abs(Math.sqrt((x + 0.5 - F.cx) ** 2 + ((y + 0.5 - F.cy) * 1.25) ** 2) - r);
      if (d < lw / 2 + 0.2) on = true;
      if (opts.ball && Math.sqrt((x + 0.5 - F.cx) ** 2 + ((y + 0.5 - F.cy) * 1.25) ** 2) < 6) on = true;
    }
    if (opts.boxes) {
      for (const bx of [x0, x1 - bw]) {
        const lx = x - bx, ly = y - (F.cy - bh / 2);
        if (lx >= 0 && lx < bw && ly >= 0 && ly < bh && (lx < lw || lx >= bw - lw || ly < lw || ly >= bh - lw)) on = true;
      }
    }
    if (!on) return -1;
    if (a >= 1) return c;
    return mixRGB(m.buf.get(x, y), c, a);
  });
}
function mixRGB(a: number, b: number, t: number) {
  const ar = a >> 16, ag = (a >> 8) & 255, ab = a & 255;
  return (Math.round(ar + ((b >> 16) - ar) * t) << 16) | (Math.round(ag + (((b >> 8) & 255) - ag) * t) << 8) | Math.round(ab + ((b & 255) - ab) * t);
}
