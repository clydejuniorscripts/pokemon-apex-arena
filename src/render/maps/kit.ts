// Crisp pixel-art prop painters for the arenas (half-res canvas, integer coordinates, no anti-aliasing).
// Lighting convention: light from the top-left, drop shadows fall down-right.

import { hash, ramp, type Ramp, vnoise } from './px';

export type Ctx = CanvasRenderingContext2D;

export const SHADOW = 'rgba(8,4,20,0.38)';

export function R(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
export function P(g: Ctx, x: number, y: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}
/** 1px horizontal / vertical lines */
export const HL = (g: Ctx, x0: number, x1: number, y: number, c: string) => R(g, Math.min(x0, x1), y, Math.abs(x1 - x0) + 1, 1, c);
export const VL = (g: Ctx, x: number, y0: number, y1: number, c: string) => R(g, x, Math.min(y0, y1), 1, Math.abs(y1 - y0) + 1, c);

/** Crisp filled ellipse (scanline). */
export function ell(g: Ctx, cx: number, cy: number, rx: number, ry: number, c: string) {
  g.fillStyle = c;
  cx = Math.round(cx); cy = Math.round(cy);
  const RY = Math.max(0, Math.round(ry));
  for (let dy = -RY; dy <= RY; dy++) {
    const t = dy / (ry + 0.5);
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)) - 0.25);
    if (hw < 0) continue;
    g.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1);
  }
}
/** 1px ellipse ring. */
export function ring(g: Ctx, cx: number, cy: number, rx: number, ry: number, c: string) {
  g.fillStyle = c;
  const n = Math.ceil((rx + ry) * 4);
  let lx = 1e9, ly = 1e9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * rx), y = Math.round(cy + Math.sin(a) * ry);
    if (x !== lx || y !== ly) g.fillRect(x, y, 1, 1);
    lx = x; ly = y;
  }
}
export function shadow(g: Ctx, cx: number, cy: number, rx: number, ry: number, c = SHADOW) {
  ell(g, cx, cy, rx, ry, c);
}

/** Crisp polygon fill (even-odd scanline). pts = [x0,y0,x1,y1,...] */
export function poly(g: Ctx, pts: number[], c: string) {
  g.fillStyle = c;
  let y0 = 1e9, y1 = -1e9;
  for (let i = 1; i < pts.length; i += 2) { y0 = Math.min(y0, pts[i]); y1 = Math.max(y1, pts[i]); }
  const n = pts.length / 2;
  const xs: number[] = [];
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
    const yc = y + 0.5;
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2], ay = pts[i * 2 + 1];
      const bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
      if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.round(xs[k]), b = Math.round(xs[k + 1]);
      if (b > a) g.fillRect(a, y, b - a, 1);
    }
  }
}
/** polygon with a 1px outline */
export function polyO(g: Ctx, pts: number[], fill: string, out: string) {
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) poly(g, pts.map((v, i) => v + (i % 2 ? oy : ox)), out);
  poly(g, pts, fill);
}

/** Irregular blob (rock / bush silhouette); same seed → same shape at any size. */
export function blob(g: Ctx, cx: number, cy: number, rx: number, ry: number, seed: number, c: string, rough = 0.25) {
  g.fillStyle = c;
  cx = Math.round(cx); cy = Math.round(cy);
  const RY = Math.round(ry);
  for (let dy = -RY; dy <= RY; dy++) {
    const t = dy / (ry + 0.5);
    const base = rx * Math.sqrt(Math.max(0, 1 - t * t));
    const nl = 1 - rough / 2 + rough * vnoise(t * 6 + 10, 3, 1, seed);
    const nr = 1 - rough / 2 + rough * vnoise(t * 6 + 40, 7, 1, seed);
    const l = Math.round(base * nl), r = Math.round(base * nr);
    if (l + r < 0) continue;
    g.fillRect(cx - l, cy + dy, l + r + 1, 1);
  }
}

/** Shaded boulder / rock lump with outline, 3 tones, highlight, drop shadow. */
export function rock(g: Ctx, cx: number, cy: number, rx: number, ry: number, base: string | Ramp, seed: number, opts: { shadow?: boolean; crack?: boolean; snow?: boolean } = {}) {
  const p = typeof base === 'string' ? ramp(base) : base;
  if (opts.shadow !== false) shadow(g, cx + rx * 0.35, cy + ry * 0.75, rx * 1.05, Math.max(2, ry * 0.45));
  blob(g, cx, cy, rx + 1, ry + 1, seed, p.o);
  blob(g, cx, cy, rx, ry, seed, p.d);
  blob(g, cx - rx * 0.12, cy - ry * 0.15, rx * 0.84, ry * 0.8, seed, p.m);
  blob(g, cx - rx * 0.32, cy - ry * 0.38, rx * 0.42, ry * 0.36, seed + 1, p.l);
  if (rx > 4) {
    P(g, cx - rx * 0.45, cy - ry * 0.5, p.h);
    P(g, cx - rx * 0.35, cy - ry * 0.58, p.h);
  }
  if (opts.crack && rx > 6) {
    let x = cx + rx * 0.1, y = cy - ry * 0.4;
    for (let i = 0; i < ry * 0.9; i++) {
      P(g, x, y, p.o);
      y += 1;
      x += hash(i, seed, 3) < 0.5 ? -1 : 1 * (hash(i, seed, 4) < 0.4 ? 1 : 0);
    }
  }
  if (opts.snow) {
    blob(g, cx - rx * 0.15, cy - ry * 0.55, rx * 0.75, ry * 0.4, seed + 3, '#eef6ff');
    blob(g, cx - rx * 0.3, cy - ry * 0.7, rx * 0.4, ry * 0.2, seed + 4, '#ffffff');
  }
}

/** Crystal shard (hexagonal prism tip). x,y = base centre. */
export function crystal(g: Ctx, x: number, y: number, h: number, w: number, lean: number, p: Ramp) {
  const tipX = x + lean, tipY = y - h;
  const sh = Math.max(2, w * 1.3);
  const midX = x + lean * 0.35;
  const outline = [x - w, y, x - w + lean * 0.75, tipY + sh, tipX, tipY, x + w + lean * 0.75, tipY + sh, x + w, y];
  polyO(g, outline, p.m, p.o);
  // left (lit) facet
  poly(g, [x - w + 1, y, x - w + 1 + lean * 0.75, tipY + sh, tipX, tipY + 1, midX, y], p.l);
  // right (shade) facet
  poly(g, [midX + 1, y, tipX + 0.5, tipY + 1, x + w - 1 + lean * 0.75, tipY + sh, x + w - 1, y], p.d);
  // ridge highlight
  const steps = Math.round(h * 0.8);
  for (let i = 1; i < steps; i++) {
    const t = i / h;
    P(g, midX + (tipX - midX) * t, y - h * t, p.h);
  }
  P(g, tipX, tipY + 1, '#ffffff');
}
/** A cluster of 3-5 crystals plus a baked soft glow. */
export function crystalCluster(g: Ctx, x: number, y: number, s: number, col: string, seed: number, glow = true) {
  const p = ramp(col, 1.3);
  if (glow) softGlow(g, x, y - s * 0.6, s * 2.6, col, 0.28);
  shadow(g, x + 2, y + 1, s * 1.1, Math.max(2, s * 0.35));
  const n = 3 + Math.floor(hash(seed, 1, 9) * 3);
  const parts: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const ox = (hash(seed, i, 1) - 0.5) * s * 1.6;
    const hh = s * (0.9 + hash(seed, i, 2) * 1.5) * (1 - Math.abs(ox) / (s * 1.6));
    const ww = Math.max(1.5, s * (0.28 + hash(seed, i, 3) * 0.18));
    const lean = ox * 0.5 + (hash(seed, i, 4) - 0.5) * s * 0.4;
    parts.push([ox, hh, ww, lean]);
  }
  parts.sort((a, b) => b[1] - a[1]); // tallest at the back
  for (const [ox, hh, ww, lean] of parts) crystal(g, x + ox, y + Math.abs(ox) * 0.2, Math.max(4, hh), ww, lean, p);
}

const glowCache = new Map<string, HTMLCanvasElement>();
/** Pre-rendered radial glow sprite (64x64). */
export function glowSprite(col: string): HTMLCanvasElement {
  let c = glowCache.get(col);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, col);
  gr.addColorStop(0.35, col + '88');
  gr.addColorStop(1, col + '00');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  glowCache.set(col, c);
  return c;
}
export function softGlow(g: Ctx, x: number, y: number, r: number, col: string, a = 0.4) {
  g.save();
  g.globalAlpha = a;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(glowSprite(col.length === 7 ? col : '#ffffff'), x - r, y - r, r * 2, r * 2);
  g.restore();
}

// ── vegetation ──

export interface TreePal { leaf: string; trunk: string; spread?: number }
/** Round-canopy tree (HGSS style). x,y = trunk base on the ground; s ≈ canopy radius. */
export function tree(g: Ctx, x: number, y: number, s: number, pal: TreePal, seed: number, part: 'all' | 'trunk' | 'canopy' = 'all') {
  const L = ramp(pal.leaf, pal.spread ?? 1.15);
  const T = ramp(pal.trunk);
  const trunkH = Math.round(s * 0.55);
  const cy = y - trunkH - s * 0.7;
  if (part !== 'canopy') {
    shadow(g, x + s * 0.35, y, s * 1.0, Math.max(3, s * 0.38));
    R(g, x - 3, y - trunkH - 2, 6, trunkH + 2, T.o);
    R(g, x - 2, y - trunkH - 2, 4, trunkH + 1, T.m);
    R(g, x - 2, y - trunkH - 2, 1, trunkH + 1, T.l);
    R(g, x + 1, y - trunkH - 2, 1, trunkH + 1, T.d);
    R(g, x - 4, y - 1, 2, 1, T.o);
    R(g, x + 2, y - 1, 2, 1, T.o);
  }
  if (part === 'trunk') return;
  const lobes: [number, number, number][] = [
    [0, 0.05, 0.78], [-0.52, 0.22, 0.56], [0.52, 0.22, 0.56], [-0.32, -0.38, 0.55], [0.3, -0.36, 0.55], [0, 0.4, 0.6], [0, -0.55, 0.45],
  ];
  const jit = (i: number, k: number) => (hash(seed, i, k) - 0.5) * 0.12;
  for (const [i, [dx, dy, rr]] of lobes.entries()) blob(g, x + (dx + jit(i, 1)) * s, cy + (dy + jit(i, 2)) * s, rr * s + 1, rr * s * 0.92 + 1, seed + i, L.o, 0.18);
  for (const [i, [dx, dy, rr]] of lobes.entries()) blob(g, x + (dx + jit(i, 1)) * s, cy + (dy + jit(i, 2)) * s, rr * s, rr * s * 0.92, seed + i, L.d, 0.18);
  for (const [i, [dx, dy, rr]] of lobes.entries()) blob(g, x + (dx + jit(i, 1)) * s - 1, cy + (dy + jit(i, 2)) * s - 2, rr * s * 0.8, rr * s * 0.72, seed + i, L.m, 0.2);
  for (const [i, [dx, dy, rr]] of lobes.entries()) if (dy < 0.1) blob(g, x + (dx + jit(i, 1)) * s - rr * s * 0.3, cy + (dy + jit(i, 2)) * s - rr * s * 0.42, rr * s * 0.42, rr * s * 0.32, seed + i + 9, L.l, 0.3);
  // leaf texture
  const S = Math.ceil(s * 1.1);
  for (let yy = -S; yy <= S; yy += 2)
    for (let xx = -S; xx <= S; xx += 2) {
      const hv = hash(xx + seed * 3, yy, 77);
      if (hv < 0.1 && xx + yy < -s * 0.2 && xx * xx + yy * yy < s * s * 0.6) P(g, x + xx + (yy & 2 ? 1 : 0), cy + yy, L.h);
      else if (hv > 0.93 && xx * xx + yy * yy < s * s * 0.7) {
        P(g, x + xx, cy + yy, L.d);
        P(g, x + xx + 1, cy + yy - 1, L.d);
      }
    }
}

/** Conifer. x,y = trunk base; s = half width of the lowest tier. */
export function pine(g: Ctx, x: number, y: number, s: number, leaf: string, seed: number, snow = false) {
  const L = ramp(leaf, 1.2);
  shadow(g, x + s * 0.5, y, s * 1.0, Math.max(2, s * 0.35));
  R(g, x - 2, y - 5, 4, 5, '#3a2416');
  R(g, x - 1, y - 5, 1, 5, '#5c3a22');
  const tiers = 4;
  const H = s * 3;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < tiers; i++) {
      const w = s * (1 - i * 0.2);
      const by = y - 3 - i * (H / tiers) * 0.85;
      const ty = by - H / tiers * 1.35;
      const jag = (hash(seed, i, 1) - 0.5) * 2;
      const pts = [x - w, by, x, ty, x + w, by, x + w * 0.5, by - 1 + jag, x, by + 1, x - w * 0.5, by - 1 - jag];
      if (pass === 0) polyO(g, pts, L.d, L.o);
      else {
        poly(g, [x - w + 1, by - 1, x, ty + 1, x, by], L.m);
        poly(g, [x - w * 0.55, by - 2, x - 1, ty + 2, x - 1, by - 2], L.l);
        if (snow) {
          poly(g, [x - w * 0.45, ty + (by - ty) * 0.55, x, ty + 0.5, x + w * 0.35, ty + (by - ty) * 0.6, x, ty + (by - ty) * 0.42], '#f4f9ff');
          P(g, x - w + 2, by - 2, '#e6f0ff');
          P(g, x - w + 3, by - 2, '#ffffff');
        }
      }
    }
}

/** Trimmed hedge block (top face + front face). */
export function hedge(g: Ctx, x: number, y: number, w: number, h: number, leaf: string, seed: number, face = 5) {
  const L = ramp(leaf, 1.15);
  R(g, x + 2, y + h, w, 3, SHADOW);
  R(g, x - 1, y - 1, w + 2, h + 2, L.o);
  R(g, x, y, w, h, L.d);
  R(g, x, y, w, h - face, L.m);
  // bumpy top edge highlight
  for (let i = 0; i < w; i++) {
    const n = hash(i >> 1, seed, 5);
    if (n < 0.55) P(g, x + i, y + 1 + (n < 0.2 ? 1 : 0), L.l);
    if (hash(i, seed, 6) < 0.15) P(g, x + i, y + 2 + Math.floor(hash(i, seed, 8) * Math.max(1, h - face - 3)), L.h);
  }
  for (let i = 0; i < w; i += 3) for (let j = h - face + 1; j < h; j += 2) if (hash(i, j + seed, 4) < 0.5) P(g, x + i + (j & 1), y + j, L.o);
  HL(g, x, x + w - 1, y + h - face, L.o);
}

/** Small flower (3x3) */
export function flower(g: Ctx, x: number, y: number, petal: string, center = '#ffe86a') {
  const p = ramp(petal);
  P(g, x, y - 1, p.l); P(g, x - 1, y, p.m); P(g, x + 1, y, p.m); P(g, x, y + 1, p.d);
  P(g, x, y, center);
}
export function flowerBed(g: Ctx, x: number, y: number, w: number, h: number, colors: string[], seed: number, density = 0.5) {
  for (let yy = 1; yy < h - 1; yy += 3)
    for (let xx = 1; xx < w - 1; xx += 3) {
      const hv = hash(xx + seed, yy, 31);
      if (hv > density) continue;
      const ox = (yy / 3) & 1 ? 1 : 0;
      P(g, x + xx + ox - 1, y + yy + 2, '#2f6b2a');
      flower(g, x + xx + ox, y + yy, colors[Math.floor(hash(xx, yy + seed, 32) * colors.length)]);
    }
}
/** grass tuft (overlay on ground) */
export function tuft(g: Ctx, x: number, y: number, leaf: string) {
  const L = ramp(leaf);
  P(g, x - 2, y - 1, L.l); P(g, x - 1, y, L.d); P(g, x, y - 2, L.l); P(g, x, y - 1, L.m); P(g, x + 1, y, L.d); P(g, x + 2, y - 1, L.l);
}

// ── architecture ──

/** Column. x = centre, y = base (ground); w = shaft width. */
export function pillar(g: Ctx, x: number, y: number, w: number, h: number, stone: string, opts: { broken?: number; cap?: string; seed?: number; band?: string } = {}) {
  const p = ramp(stone);
  const cap = opts.cap ? ramp(opts.cap) : p;
  const seed = opts.seed ?? 1;
  const top = y - h;
  // shadow cast down-right
  poly(g, [x - w / 2, y, x + w / 2 + 2, y, x + w / 2 + 2 + h * 0.35, y + h * 0.18, x - w / 2 + h * 0.35, y + h * 0.18], SHADOW);
  // plinth
  R(g, x - w / 2 - 3, y - 4, w + 6, 5, p.o);
  R(g, x - w / 2 - 2, y - 4, w + 4, 3, p.l);
  R(g, x - w / 2 - 2, y - 2, w + 4, 2, p.d);
  // shaft
  const st = opts.broken ? top + opts.broken : top + 4;
  R(g, x - w / 2 - 1, st, w + 2, y - 4 - st, p.o);
  R(g, x - w / 2, st, w, y - 4 - st, p.m);
  R(g, x - w / 2, st, Math.max(1, Math.round(w / 4)), y - 4 - st, p.l);
  R(g, x - w / 2 + 1, st, 1, y - 4 - st, p.h);
  R(g, x + w / 2 - Math.max(1, Math.round(w / 4)), st, Math.max(1, Math.round(w / 4)), y - 4 - st, p.d);
  for (let fx = x - w / 2 + 3; fx < x + w / 2 - 2; fx += 3) VL(g, fx, st + 1, y - 5, p.d);
  if (opts.band) {
    const b = ramp(opts.band);
    R(g, x - w / 2 - 1, st + Math.round((y - st) * 0.45), w + 2, 2, b.m);
    HL(g, x - w / 2 - 1, x + w / 2, st + Math.round((y - st) * 0.45), b.h);
  }
  if (opts.broken) {
    // jagged broken top
    for (let i = 0; i <= w; i++) {
      const jy = Math.round(hash(i >> 1, seed, 2) * 4);
      R(g, x - w / 2 + i - 1, st - jy - 1, 1, jy + 1, p.o);
      R(g, x - w / 2 + i - 1, st - jy, 1, jy + 1, i < w / 3 ? p.l : p.m);
    }
    R(g, x - w / 2, st - 1, w, 1, p.h);
  } else {
    // capital
    R(g, x - w / 2 - 3, top, w + 6, 5, cap.o);
    R(g, x - w / 2 - 2, top + 1, w + 4, 3, cap.m);
    R(g, x - w / 2 - 2, top + 1, w + 4, 1, cap.h);
    R(g, x - w / 2 - 2, top + 3, w + 4, 1, cap.d);
  }
}

/** Gym guardian statue (original design). x = centre, y = ground. */
export function statue(g: Ctx, x: number, y: number, stone = '#9aa0ae', plate = '#d8b23a', kind: 'beast' | 'head' = 'beast') {
  // an original stone guardian: a seated maned beast (or a great beast head) on a plinth
  const p = ramp(stone);
  shadow(g, x + 4, y + 1, 10, 3);
  R(g, x - 9, y - 9, 18, 10, p.o);
  R(g, x - 8, y - 9, 16, 4, p.l);
  R(g, x - 8, y - 5, 16, 5, p.d);
  R(g, x - 3, y - 4, 6, 2, plate);
  const by = y - 9;
  if (kind === 'head') {
    blob(g, x, by - 9, 8, 9, 21, p.o, 0.15);
    blob(g, x, by - 9, 7, 8, 21, p.d, 0.15);
    blob(g, x - 1, by - 10, 5, 6, 21, p.m, 0.15);
    poly(g, [x - 6, by - 15, x - 9, by - 24, x - 3, by - 17], p.l);
    poly(g, [x + 6, by - 15, x + 9, by - 24, x + 3, by - 17], p.m);
    R(g, x - 5, by - 4, 10, 4, p.o);
    for (let i = -4; i < 5; i += 2) P(g, x + i, by - 3, p.h);
    R(g, x - 4, by - 11, 2, 2, '#ff6a2a');
    R(g, x + 2, by - 11, 2, 2, '#ff6a2a');
    return;
  }
  // haunch + curled tail
  blob(g, x + 3, by - 5, 6, 5, 3, p.o, 0.1);
  blob(g, x + 3, by - 5, 5, 4, 3, p.d, 0.1);
  ring(g, x + 9, by - 9, 2, 2, p.d);
  // chest + forelegs
  blob(g, x - 2, by - 8, 5, 7, 4, p.o, 0.1);
  blob(g, x - 2, by - 8, 4, 6, 4, p.m, 0.1);
  R(g, x - 5, by - 5, 2, 5, p.l);
  R(g, x - 2, by - 5, 2, 5, p.m);
  HL(g, x - 6, x - 1, by - 1, p.o);
  // maned head facing left
  blob(g, x - 1, by - 15, 6, 5, 7, p.o, 0.25);
  blob(g, x - 1, by - 15, 5, 4, 7, p.d, 0.25);
  blob(g, x - 3, by - 15, 3, 3, 8, p.m, 0.1);
  R(g, x - 8, by - 15, 4, 3, p.m);
  R(g, x - 8, by - 15, 4, 1, p.h);
  poly(g, [x, by - 18, x + 1, by - 22, x + 3, by - 18], p.l);
  P(g, x - 4, by - 16, '#1a1a22');
}

/** Gravestone (Pokémon Tower). x = centre, y = base. */
export function grave(g: Ctx, x: number, y: number, variant: number, stone = '#8d8aa0') {
  const p = ramp(stone);
  R(g, x - 4, y - 1, 12, 3, SHADOW);
  const w = variant === 2 ? 10 : 8;
  const h = variant === 1 ? 9 : 11;
  // base slab
  R(g, x - w / 2 - 2, y - 3, w + 4, 4, p.o);
  R(g, x - w / 2 - 1, y - 3, w + 2, 2, p.l);
  R(g, x - w / 2 - 1, y - 1, w + 2, 1, p.d);
  // stone
  const top = y - 3 - h;
  if (variant === 2) {
    // cross
    R(g, x - 2, top - 2, 4, h + 2, p.o);
    R(g, x - 5, top + 1, 10, 4, p.o);
    R(g, x - 1, top - 1, 2, h, p.m);
    R(g, x - 4, top + 2, 8, 2, p.m);
    R(g, x - 1, top - 1, 1, h, p.l);
    R(g, x - 4, top + 2, 8, 1, p.l);
  } else {
    ell(g, x, top + 3, w / 2 + 1, 4, p.o);
    R(g, x - w / 2 - 1, top + 3, w + 2, h - 3, p.o);
    ell(g, x, top + 3, w / 2, 3, p.m);
    R(g, x - w / 2, top + 3, w, h - 3, p.m);
    R(g, x - w / 2, top + 2, 2, h - 2, p.l);
    R(g, x + w / 2 - 2, top + 4, 2, h - 4, p.d);
    // engraving
    HL(g, x - 2, x + 1, top + 5, p.d);
    HL(g, x - 2, x + 1, top + 7, p.d);
    VL(g, x - 1, top + 3, top + 8, p.d);
  }
}

/** Wooden fence run (horizontal). y = ground line. */
export function fenceH(g: Ctx, x0: number, x1: number, y: number, wood = '#b98a52', post = 8) {
  const p = ramp(wood);
  R(g, x0, y + 1, x1 - x0 + 2, 2, SHADOW);
  for (const ry of [y - 7, y - 3]) {
    R(g, x0, ry - 1, x1 - x0 + 1, 3, p.o);
    R(g, x0, ry, x1 - x0 + 1, 1, p.l);
  }
  for (let x = x0; x <= x1; x += post) {
    R(g, x - 1, y - 10, 4, 11, p.o);
    R(g, x, y - 9, 2, 9, p.m);
    P(g, x, y - 9, p.h);
    P(g, x + 1, y - 9, p.l);
  }
}
export function fenceV(g: Ctx, x: number, y0: number, y1: number, wood = '#b98a52', post = 8) {
  const p = ramp(wood);
  R(g, x - 1, y0, 3, y1 - y0, p.o);
  R(g, x, y0, 1, y1 - y0, p.l);
  for (let y = y0; y <= y1; y += post) {
    R(g, x - 2, y - 9, 5, 10, p.o);
    R(g, x - 1, y - 8, 3, 8, p.m);
    P(g, x - 1, y - 8, p.h);
  }
}

/** Signpost. x = centre, y = ground. */
export function sign(g: Ctx, x: number, y: number, wood = '#a7774a') {
  const p = ramp(wood);
  shadow(g, x + 3, y, 6, 2);
  R(g, x - 1, y - 6, 3, 7, p.o);
  R(g, x, y - 6, 1, 6, p.m);
  R(g, x - 7, y - 14, 15, 9, p.o);
  R(g, x - 6, y - 13, 13, 7, p.m);
  R(g, x - 6, y - 13, 13, 1, p.h);
  R(g, x - 6, y - 7, 13, 1, p.d);
  HL(g, x - 4, x + 3, y - 11, p.d);
  HL(g, x - 4, x + 1, y - 9, p.d);
}

/** One-way ledge lip (Gen 4). */
export function ledge(g: Ctx, x0: number, x1: number, y: number, ground: string) {
  const p = ramp(ground);
  R(g, x0, y, x1 - x0, 1, p.h);
  R(g, x0, y + 1, x1 - x0, 2, p.l);
  R(g, x0, y + 3, x1 - x0, 2, p.d);
  R(g, x0, y + 5, x1 - x0, 1, p.o);
  R(g, x0, y + 6, x1 - x0, 2, SHADOW);
  R(g, x0 - 1, y + 1, 1, 4, p.o);
  R(g, x1, y + 1, 1, 4, p.o);
}

/** House in Gen 4 top-down 3/4 view. x,y = top-left of roof; w,h = full footprint. */
export function house(g: Ctx, x: number, y: number, w: number, h: number, roof: string, wall = '#efe4cf', opts: { door?: string; windows?: number; chimney?: boolean } = {}) {
  const Rf = ramp(roof), Wl = ramp(wall);
  const roofH = Math.round(h * 0.58);
  R(g, x + 3, y + h, w, 4, SHADOW);
  R(g, x + w, y + 4, 4, h, SHADOW);
  // wall
  R(g, x, y + roofH - 2, w, h - roofH + 2, Wl.o);
  R(g, x + 1, y + roofH, w - 2, h - roofH - 1, Wl.m);
  R(g, x + 1, y + roofH, w - 2, 1, Wl.d);
  R(g, x + 1, y + h - 3, w - 2, 2, Wl.d);
  // windows
  const nw = opts.windows ?? 2;
  for (let i = 0; i < nw; i++) {
    const wx = x + Math.round(((i + 0.5) / nw) * w) - 4 + (i < nw / 2 ? -4 : 4);
    if (Math.abs(wx + 4 - (x + w / 2)) < 7) continue;
    R(g, wx, y + roofH + 3, 9, 7, Wl.o);
    R(g, wx + 1, y + roofH + 4, 7, 5, '#7fc4e8');
    R(g, wx + 1, y + roofH + 4, 3, 2, '#d8f2ff');
    R(g, wx + 4, y + roofH + 4, 1, 5, Wl.o);
  }
  // door
  const dx = x + Math.round(w / 2) - 4;
  R(g, dx, y + h - 13, 9, 12, Wl.o);
  R(g, dx + 1, y + h - 12, 7, 11, opts.door ?? '#8a5a34');
  R(g, dx + 1, y + h - 12, 7, 1, '#b07a4a');
  P(g, dx + 6, y + h - 7, '#f4d35e');
  R(g, dx - 1, y + h - 1, 11, 2, Wl.d);
  // roof
  R(g, x - 2, y - 1, w + 4, roofH + 2, Rf.o);
  R(g, x - 1, y, w + 2, roofH, Rf.m);
  for (let ry = y + 3; ry < y + roofH - 1; ry += 3) {
    HL(g, x - 1, x + w, ry, Rf.d);
    for (let rx = x + ((ry / 3) & 1 ? 2 : 5); rx < x + w; rx += 6) P(g, rx, ry + 1, Rf.l);
  }
  R(g, x - 1, y, w + 2, 2, Rf.h);
  R(g, x - 1, y + roofH - 2, w + 2, 2, Rf.d);
  R(g, x - 1, y, 2, roofH, Rf.l);
  if (opts.chimney) {
    R(g, x + w - 14, y - 6, 7, 8, '#5b4a44');
    R(g, x + w - 13, y - 6, 5, 2, '#8a7268');
  }
}

/** Gym / building wall face band: horizontal wall with trim. */
export function wallBand(g: Ctx, x0: number, x1: number, y0: number, y1: number, wall: string, trim?: string) {
  const p = ramp(wall);
  R(g, x0, y0, x1 - x0, y1 - y0, p.m);
  R(g, x0, y0, x1 - x0, 2, p.l);
  R(g, x0, y1 - 3, x1 - x0, 3, p.d);
  R(g, x0, y1, x1 - x0, 1, p.o);
  if (trim) {
    const t = ramp(trim);
    R(g, x0, y0 + 3, x1 - x0, 2, t.m);
    HL(g, x0, x1 - 1, y0 + 3, t.h);
  }
}

/** Fire bowl on a stand (flame itself is animated). */
export function brazier(g: Ctx, x: number, y: number, metal = '#6f6a7a') {
  const p = ramp(metal);
  shadow(g, x + 3, y, 6, 2);
  R(g, x - 1, y - 8, 3, 8, p.o);
  R(g, x, y - 8, 1, 8, p.l);
  R(g, x - 4, y - 1, 9, 2, p.o);
  R(g, x - 6, y - 12, 13, 5, p.o);
  R(g, x - 5, y - 12, 11, 3, p.m);
  R(g, x - 5, y - 12, 11, 1, p.h);
  R(g, x - 4, y - 13, 9, 1, '#ffb347');
  R(g, x - 3, y - 13, 7, 1, '#fff1a8');
}

/** Generator / transformer box with coils. x,y = top-left, w,h = size. */
export function generator(g: Ctx, x: number, y: number, w: number, h: number, body = '#7d8796') {
  const p = ramp(body);
  R(g, x + 3, y + h, w, 4, SHADOW);
  R(g, x + w, y + 4, 3, h, SHADOW);
  R(g, x - 1, y - 1, w + 2, h + 2, p.o);
  const top = Math.round(h * 0.4);
  R(g, x, y, w, top, p.l);
  R(g, x, y, w, 1, p.h);
  R(g, x, y + top, w, h - top, p.m);
  R(g, x, y + top, w, 1, p.d);
  for (let vy = y + top + 3; vy < y + h - 5; vy += 2) HL(g, x + 3, x + w - 4, vy, p.d);
  // warning stripes at the base
  for (let i = 0; i < w; i++) R(g, x + i, y + h - 3, 1, 3, ((i >> 1) & 1) ? '#26221c' : '#f2c230');
  // coils on top
  const n = Math.max(1, Math.floor(w / 10));
  for (let i = 0; i < n; i++) {
    const cx = x + Math.round(((i + 0.5) / n) * w);
    ell(g, cx, y + top / 2, 3, 2, '#3a2a18');
    for (let k = 0; k < 4; k++) {
      R(g, cx - 3, y + top / 2 - 2 - k * 2, 7, 1, k % 2 ? '#b8682a' : '#e3a050');
    }
    ell(g, cx, y + top / 2 - 9, 2, 1, '#d8d8e8');
  }
  // indicator lamps
  R(g, x + 3, y + top + 2, 2, 2, '#ff5050');
  R(g, x + 6, y + top + 2, 2, 2, '#60ff70');
}

/** Pipe (horizontal) with flanges. */
export function pipeH(g: Ctx, x0: number, x1: number, y: number, metal = '#8a96a6', r = 3) {
  const p = ramp(metal);
  R(g, x0, y - r - 1, x1 - x0, r * 2 + 2, p.o);
  R(g, x0, y - r, x1 - x0, r * 2, p.m);
  R(g, x0, y - r, x1 - x0, 1, p.h);
  R(g, x0, y - r + 1, x1 - x0, 1, p.l);
  R(g, x0, y + r - 1, x1 - x0, 1, p.d);
  R(g, x0, y + r + 1, x1 - x0, 2, SHADOW);
  for (let x = x0 + 6; x < x1 - 2; x += 22) {
    R(g, x, y - r - 2, 3, r * 2 + 4, p.o);
    R(g, x + 1, y - r - 1, 1, r * 2 + 2, p.l);
  }
}
export function pipeV(g: Ctx, x: number, y0: number, y1: number, metal = '#8a96a6', r = 3) {
  const p = ramp(metal);
  R(g, x - r - 1, y0, r * 2 + 2, y1 - y0, p.o);
  R(g, x - r, y0, r * 2, y1 - y0, p.m);
  R(g, x - r, y0, 1, y1 - y0, p.h);
  R(g, x - r + 1, y0, 1, y1 - y0, p.l);
  R(g, x + r - 1, y0, 1, y1 - y0, p.d);
  R(g, x + r + 1, y0 + 2, 2, y1 - y0, SHADOW);
}

/** Computer terminal / quiz machine. x,y top-left. */
export function machine(g: Ctx, x: number, y: number, w: number, h: number, body = '#c9ccd6', screen = '#4ad0ff') {
  const p = ramp(body);
  R(g, x + 2, y + h, w, 3, SHADOW);
  R(g, x - 1, y - 1, w + 2, h + 2, p.o);
  R(g, x, y, w, h, p.m);
  R(g, x, y, w, 2, p.h);
  R(g, x, y + h - 3, w, 3, p.d);
  R(g, x + 2, y + 3, w - 4, Math.round(h * 0.45), '#1c2430');
  R(g, x + 3, y + 4, w - 6, Math.round(h * 0.45) - 2, screen);
  R(g, x + 3, y + 4, w - 6, 1, '#ffffff');
  for (let i = 0; i < w - 6; i += 3) P(g, x + 3 + i, y + Math.round(h * 0.6) + 2, i % 6 ? '#e04848' : '#48e070');
}

export function trashcan(g: Ctx, x: number, y: number) {
  const p = ramp('#8f99a8');
  shadow(g, x + 2, y + 1, 6, 2);
  R(g, x - 5, y - 11, 11, 12, p.o);
  R(g, x - 4, y - 9, 9, 9, p.m);
  R(g, x - 4, y - 9, 2, 9, p.l);
  R(g, x + 3, y - 9, 2, 9, p.d);
  for (let i = -2; i <= 2; i += 2) VL(g, x + i, y - 8, y - 2, p.d);
  ell(g, x, y - 11, 5, 2, p.o);
  ell(g, x, y - 11, 4, 1, p.l);
  R(g, x - 1, y - 13, 3, 1, p.d);
}

const SKIN = ['#f3c9a0', '#d9a77c', '#a8724f', '#f6d7b8', '#7a4e32'];
const HAIR = ['#2a1a10', '#5a3a1a', '#e8c060', '#1a1a22', '#a83a20', '#d8d8e0'];
/** Bleacher stands filling a rect. dir 'up' = rows rise toward the top of the screen (stands above the field). */
export function bleachers(g: Ctx, x: number, y: number, w: number, h: number, seats: string[], dir: 'up' | 'down', seed: number, frame = '#5a6070', fill = 0, shirts: string[] = []) {
  const F = ramp(frame);
  const rowH = 9;
  const rows = Math.floor(h / rowH);
  R(g, x, y, w, h, F.o);
  for (let i = 0; i < rows; i++) {
    const ry = dir === 'up' ? y + h - (i + 1) * rowH : y + i * rowH;
    // step tread + riser
    R(g, x, ry, w, rowH, F.m);
    R(g, x, ry, w, 1, F.l);
    R(g, x, ry + rowH - 3, w, 3, F.d);
    // seats
    for (let sx = x + 2 + ((i & 1) * 3); sx < x + w - 5; sx += 6) {
      const c = ramp(seats[Math.floor(hash(sx, i, seed) * seats.length) % seats.length]);
      R(g, sx, ry + 1, 5, 4, c.o);
      R(g, sx, ry + 1, 4, 3, c.m);
      R(g, sx, ry + 1, 4, 1, c.h);
      R(g, sx + 1, ry + 4, 3, 2, c.d);
      if (fill && hash(sx, i, seed + 77) < fill) {
        // a tiny seated fan: shirt, head, hair
        const sh = ramp(shirts[Math.floor(hash(sx, i, seed + 78) * shirts.length)] ?? '#d04040');
        const skin = SKIN[Math.floor(hash(sx, i, seed + 79) * SKIN.length)];
        const hair = HAIR[Math.floor(hash(sx, i, seed + 80) * HAIR.length)];
        const up = hash(sx, i, seed + 81) < 0.15 ? 1 : 0;
        R(g, sx, ry + 2 - up, 4, 3, sh.m);
        R(g, sx, ry + 2 - up, 1, 3, sh.l);
        R(g, sx + 1, ry - 1 - up, 2, 3, skin);
        R(g, sx + 1, ry - 2 - up, 2, 1, hair);
        if (up) { P(g, sx - 1, ry - 2, skin); P(g, sx + 4, ry - 2, skin); }
      }
    }
  }
}

/** Floodlight tower. x = pole base centre, y = ground; lampY = lamp top. */
export function floodlight(g: Ctx, x: number, y: number, lampY: number) {
  const p = ramp('#7c8494');
  R(g, x + 1, y, 6, 2, SHADOW);
  R(g, x - 2, lampY + 8, 4, y - lampY - 8, p.o);
  R(g, x - 1, lampY + 8, 1, y - lampY - 8, p.l);
  R(g, x, lampY + 8, 1, y - lampY - 8, p.d);
  for (let yy = lampY + 14; yy < y - 2; yy += 6) HL(g, x - 2, x + 1, yy, p.o);
  R(g, x - 9, lampY - 1, 18, 10, p.o);
  R(g, x - 8, lampY, 16, 8, '#3a3f4c');
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    R(g, x - 7 + c * 4, lampY + 1 + r * 4, 3, 3, '#fffbe0');
    P(g, x - 7 + c * 4, lampY + 1 + r * 4, '#ffffff');
  }
}

/** Hanging banner with a generic emblem (roundel / stripe / heraldic crest). x,y top-left. */
export function banner(g: Ctx, x: number, y: number, w: number, h: number, cloth: string, emblem: 'orb' | 'stripe' | 'crest' | 'none' = 'orb', trim = '#e8c050') {
  const p = ramp(cloth), t = ramp(trim);
  R(g, x + 2, y + 2, w, h, SHADOW);
  R(g, x - 2, y - 2, w + 4, 2, t.o);
  R(g, x - 2, y - 1, w + 4, 1, t.h);
  R(g, x - 1, y, w + 2, h, p.o);
  R(g, x, y, w, h - 3, p.m);
  R(g, x, y, 1, h - 3, p.l);
  R(g, x + w - 1, y, 1, h - 3, p.d);
  // swallowtail
  poly(g, [x, y + h - 3, x + w / 2, y + h - 7, x + w, y + h - 3, x + w, y + h + 1, x + w / 2, y + h - 4, x, y + h + 1], p.m);
  HL(g, x, x + w - 1, y + 2, t.m);
  const cx = x + w / 2 - 0.5, cy = y + h * 0.45;
  if (emblem === 'orb') {
    // generic roundel: trim ring around a two-tone disc
    ell(g, cx, cy, 4, 4, t.o);
    ell(g, cx, cy, 3, 3, t.m);
    ell(g, cx, cy, 2, 2, p.d);
    R(g, cx - 2, cy - 2, 2, 2, t.h);
  } else if (emblem === 'stripe') {
    R(g, x + 1, cy - 2, w - 2, 4, t.m);
    R(g, x + 1, cy - 2, w - 2, 1, t.h);
  } else if (emblem === 'crest') {
    // heraldic shield with a chevron
    poly(g, [cx - 4, cy - 5, cx + 5, cy - 5, cx + 5, cy, cx + 0.5, cy + 5, cx - 4, cy], t.o);
    poly(g, [cx - 3, cy - 4, cx + 4, cy - 4, cx + 4, cy, cx + 0.5, cy + 4, cx - 3, cy], t.m);
    poly(g, [cx - 3, cy + 1, cx + 0.5, cy - 2, cx + 4, cy + 1, cx + 4, cy + 2, cx + 0.5, cy - 1, cx - 3, cy + 2], p.d);
  }
}

/** Stalagmite cone. */
export function stalagmite(g: Ctx, x: number, y: number, w: number, h: number, stone: string) {
  const p = ramp(stone);
  shadow(g, x + 2, y, w + 1, 2);
  polyO(g, [x - w, y, x - 1, y - h, x + 1, y - h, x + w, y], p.m, p.o);
  poly(g, [x - w + 1, y - 1, x - 1, y - h + 1, x, y - 1], p.l);
  poly(g, [x + 1, y - 1, x + 1, y - h + 2, x + w - 1, y - 1], p.d);
}

/** Wooden shrine (Dragon's Den). x = centre, y = ground. */
export function shrine(g: Ctx, x: number, y: number) {
  const W = ramp('#8a5634'), Rf = ramp('#3f4a6a');
  shadow(g, x + 5, y + 1, 18, 4);
  R(g, x - 15, y - 3, 30, 4, '#6e6a62');
  R(g, x - 15, y - 3, 30, 1, '#9a958a');
  R(g, x - 11, y - 20, 22, 17, W.o);
  R(g, x - 10, y - 19, 20, 16, W.m);
  R(g, x - 10, y - 19, 2, 16, W.l);
  R(g, x - 4, y - 14, 8, 11, '#2a1a10');
  R(g, x - 3, y - 13, 6, 2, '#f4d35e');
  // roof
  poly(g, [x - 19, y - 18, x - 13, y - 30, x + 13, y - 30, x + 19, y - 18], Rf.o);
  poly(g, [x - 17, y - 19, x - 12, y - 29, x + 12, y - 29, x + 17, y - 19], Rf.m);
  HL(g, x - 12, x + 11, y - 29, Rf.h);
  for (let ry = y - 26; ry < y - 19; ry += 3) HL(g, x - 15 + (y - 19 - ry) / 2, x + 14 - (y - 19 - ry) / 2, ry, Rf.d);
  R(g, x - 20, y - 18, 40, 2, Rf.o);
}

/** Throne. x = centre, y = ground. */
export function throne(g: Ctx, x: number, y: number, gold = '#d9a93a', cushion = '#6b2fa0') {
  const G = ramp(gold), C = ramp(cushion);
  shadow(g, x + 5, y + 1, 14, 4);
  // back
  R(g, x - 10, y - 34, 20, 26, G.o);
  R(g, x - 9, y - 33, 18, 24, G.m);
  R(g, x - 6, y - 30, 12, 20, C.m);
  R(g, x - 6, y - 30, 2, 20, C.l);
  poly(g, [x - 10, y - 34, x, y - 42, x + 10, y - 34], G.o);
  poly(g, [x - 8, y - 34, x, y - 40, x + 8, y - 34], G.l);
  P(g, x, y - 38, '#ff5a8a');
  // seat + arms
  R(g, x - 13, y - 12, 26, 12, G.o);
  R(g, x - 12, y - 11, 24, 10, G.m);
  R(g, x - 12, y - 11, 24, 1, G.h);
  R(g, x - 8, y - 11, 16, 5, C.m);
  R(g, x - 8, y - 11, 16, 1, C.h);
  R(g, x - 12, y - 4, 24, 3, G.d);
}

/** Cave altar with carved concentric rings (glow added by the anim layer). */
export function altar(g: Ctx, cx: number, cy: number, rx: number, ry: number, stone: string, glow: string) {
  const p = ramp(stone);
  shadow(g, cx + 4, cy + ry * 0.7, rx + 4, ry * 0.7);
  ell(g, cx, cy + 3, rx + 2, ry + 2, p.o);
  ell(g, cx, cy + 3, rx + 1, ry + 1, p.d);
  ell(g, cx, cy, rx + 1, ry + 1, p.o);
  ell(g, cx, cy, rx, ry, p.m);
  ell(g, cx - 2, cy - 1, rx - 4, ry - 2, p.l);
  ell(g, cx, cy, rx * 0.72, ry * 0.72, p.d);
  ell(g, cx, cy, rx * 0.68, ry * 0.68, p.m);
  softGlow(g, cx, cy, rx * 1.2, glow, 0.25);
  for (const k of [0.25, 0.48, 0.68]) ring(g, cx, cy, rx * k, ry * k, glow);
  ring(g, cx, cy, rx * 0.88, ry * 0.88, p.o);
  ell(g, cx, cy, 2, 1, '#ffffff');
}

/** Pixel stamp from string art; '.' = transparent. Cached per (art, palette). */
const stampCache = new Map<string, HTMLCanvasElement>();
export function stamp(g: Ctx, x: number, y: number, art: string[], pal: Record<string, string>) {
  const key = art.join('|') + JSON.stringify(pal);
  let c = stampCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = art[0].length;
    c.height = art.length;
    const x2 = c.getContext('2d')!;
    art.forEach((row, yy) => [...row].forEach((ch, xx) => {
      if (ch !== '.' && pal[ch]) {
        x2.fillStyle = pal[ch];
        x2.fillRect(xx, yy, 1, 1);
      }
    }));
    stampCache.set(key, c);
  }
  g.drawImage(c, Math.round(x), Math.round(y));
}

/** Pixel random-walk crack (crisp). */
export function crackLine(g: Ctx, x: number, y: number, steps: number, seed: number, dark: string, lip?: string, bounds?: { x0: number; y0: number; x1: number; y1: number }) {
  let a = hash(seed, 0, 11) * Math.PI * 2;
  for (let i = 0; i < steps; i++) {
    a += (hash(seed, i, 12) - 0.5) * 1.6;
    const len = 2 + Math.floor(hash(seed, i, 13) * 4);
    for (let k = 0; k < len; k++) {
      x += Math.cos(a);
      y += Math.sin(a);
      if (bounds && (x < bounds.x0 + 2 || x > bounds.x1 - 3 || y < bounds.y0 + 2 || y > bounds.y1 - 3)) return;
      if (lip) P(g, x + 1, y + 1, lip);
      P(g, x, y, dark);
    }
    if (hash(seed, i, 14) < 0.15 && steps > 4) crackLine(g, x, y, Math.floor(steps / 3), seed * 31 + i, dark, lip, bounds);
  }
}

/** Side stands: bleachers rotated 90° (rows rise toward the screen edge). */
export function bleachersV(g: Ctx, x: number, y: number, w: number, h: number, seats: string[], side: 'left' | 'right', seed: number, frame = '#5a6070', fill = 0, shirts: string[] = []) {
  g.save();
  if (side === 'left') {
    g.translate(x + w, y);
    g.rotate(Math.PI / 2);
  } else {
    g.translate(x, y + h);
    g.rotate(-Math.PI / 2);
  }
  bleachers(g, 0, 0, h, w, seats, 'up', seed, frame, fill, shirts);
  g.restore();
}

// ── extra props (Johto set) ──

/** Palm tree. x,y = trunk base. */
export function palm(g: Ctx, x: number, y: number, h: number, seed: number) {
  const T = ramp('#9a7448'), L = ramp('#3aa040', 1.2);
  shadow(g, x + h * 0.4, y, h * 0.6, 3);
  const lean = (hash(seed, 1, 1) - 0.5) * 8;
  for (let i = 0; i < h; i++) {
    const t = i / h;
    const px = x + lean * t * t;
    R(g, px - 2, y - i, 4, 1, i % 3 === 0 ? T.d : T.m);
    P(g, px - 2, y - i, T.l);
  }
  const tx = x + lean, ty = y - h;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + hash(seed, k, 2) * 0.4;
    const len = 10 + hash(seed, k, 3) * 5;
    for (let s = 0; s < len; s++) {
      const fx = tx + Math.cos(a) * s, fy = ty + Math.sin(a) * s * 0.6 + (s * s) / (len * 2.2);
      R(g, fx - 1, fy - 1, 3, 2, L.o);
    }
    for (let s = 0; s < len - 1; s++) {
      const fx = tx + Math.cos(a) * s, fy = ty + Math.sin(a) * s * 0.6 + (s * s) / (len * 2.2);
      P(g, fx, fy - 1, s < len * 0.6 ? L.l : L.m);
      P(g, fx + 1, fy, L.d);
    }
  }
  ell(g, tx, ty, 2, 2, '#6a4a2a');
}

/** Cog wheel. */
export function gear(g: Ctx, x: number, y: number, r: number, metal = '#9aa4b4') {
  const p = ramp(metal);
  shadow(g, x + 2, y + 2, r + 1, r * 0.8 + 1);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    R(g, x + Math.cos(a) * r - 1.5, y + Math.sin(a) * r * 0.8 - 1.5, 4, 4, p.o);
  }
  ell(g, x, y, r, r * 0.8, p.o);
  ell(g, x, y, r - 1, r * 0.8 - 1, p.m);
  ell(g, x - 1, y - 1, r * 0.55, r * 0.45, p.l);
  ell(g, x, y, r * 0.3, r * 0.25, p.o);
}

/** Ice block (cube). x,y = top-left, s = size. */
export function iceBlock(g: Ctx, x: number, y: number, s: number) {
  R(g, x + 2, y + s, s, 3, SHADOW);
  R(g, x - 1, y - 1, s + 2, s + 2, '#4a7aa8');
  R(g, x, y, s, s * 0.4, '#e8f6ff');
  R(g, x, y + s * 0.4, s, s * 0.6, '#9fd0f0');
  R(g, x + 1, y + 1, 2, s * 0.3, '#ffffff');
  for (let i = 2; i < s - 2; i += 4) P(g, x + i, y + s * 0.6 + (i % 3), '#c8ecff');
}

/** Paper lantern hanging from a post or beam (glow added by caller). */
export function paperLantern(g: Ctx, x: number, y: number, col = '#f05a3a') {
  const p = ramp(col);
  VL(g, x, y - 6, y - 4, '#3a2414');
  ell(g, x, y, 4, 4, p.o);
  ell(g, x, y, 3, 3, p.m);
  R(g, x - 3, y - 1, 7, 1, p.d);
  R(g, x - 3, y + 1, 7, 1, p.d);
  P(g, x - 1, y - 2, p.h);
  R(g, x - 2, y - 5, 5, 1, '#2a1a0a');
  R(g, x - 2, y + 4, 5, 1, '#2a1a0a');
}

/** Park bench (facing down). */
export function bench(g: Ctx, x: number, y: number, w = 22) {
  R(g, x + 2, y + 1, w, 2, SHADOW);
  R(g, x, y - 8, w, 3, '#5a3a1e');
  R(g, x, y - 8, w, 1, '#a8784a');
  R(g, x, y - 4, w, 3, '#7a5232');
  R(g, x, y - 4, w, 1, '#c8945a');
  R(g, x + 1, y - 1, 2, 2, '#2a2a30');
  R(g, x + w - 3, y - 1, 2, 2, '#2a2a30');
}

/** Lamp post (lamp glow added by caller). Returns the lamp position. */
export function lampPost(g: Ctx, x: number, y: number, h = 26) {
  R(g, x + 1, y, 5, 2, SHADOW);
  R(g, x - 1, y - h, 3, h, '#2a2e3a');
  P(g, x - 1, y - h + 2, '#6a7080');
  R(g, x - 3, y - 2, 7, 2, '#2a2e3a');
  R(g, x - 3, y - h - 5, 7, 6, '#2a2e3a');
  R(g, x - 2, y - h - 4, 5, 4, '#fff2b0');
  return { x, y: y - h - 2 };
}

/** Round stone fountain with a basin of water (shimmer added by caller). */
export function fountain(g: Ctx, x: number, y: number, r = 18) {
  shadow(g, x + 3, y + 4, r + 2, r * 0.55 + 2);
  ell(g, x, y + 2, r + 1, r * 0.55 + 2, '#6a6a72');
  ell(g, x, y, r + 1, r * 0.55 + 1, '#9a9aa4');
  ell(g, x, y, r - 1, r * 0.55 - 1, '#c8c8d0');
  ell(g, x, y, r - 3, r * 0.55 - 2, '#3a8ad8');
  ell(g, x - 2, y - 1, r - 8, r * 0.3, '#6ab0f0');
  R(g, x - 2, y - 10, 5, 10, '#8a8a94');
  R(g, x - 2, y - 10, 2, 10, '#c8c8d0');
  ell(g, x, y - 11, 5, 2, '#9a9aa4');
  ell(g, x, y - 12, 2, 1, '#bfe8ff');
}

/** Wooden crate. */
export function crate(g: Ctx, x: number, y: number, s = 14, wood = '#9a6a3a') {
  const p = ramp(wood);
  R(g, x + 2, y + s, s, 3, SHADOW);
  R(g, x - 1, y - 1, s + 2, s + 2, p.o);
  R(g, x, y, s, s, p.m);
  R(g, x, y, s, 2, p.h);
  R(g, x, y + s - 2, s, 2, p.d);
  for (let i = 0; i < s; i++) {
    P(g, x + i, y + i, p.d);
    P(g, x + s - 1 - i, y + i, p.d);
  }
  R(g, x, y + Math.floor(s / 2), s, 1, p.o);
}

/** Fallen log (horizontal). */
export function log(g: Ctx, x: number, y: number, len: number) {
  const p = ramp('#7a5232');
  R(g, x + 2, y + 5, len, 2, SHADOW);
  R(g, x - 1, y - 4, len + 2, 9, p.o);
  R(g, x, y - 3, len, 7, p.m);
  R(g, x, y - 3, len, 2, p.l);
  for (let i = 3; i < len; i += 7) HL(g, x + i, x + i + 3, y, p.d);
  ell(g, x + len, y, 3, 4, p.o);
  ell(g, x + len, y, 2, 3, '#c8a070');
  P(g, x + len, y, p.d);
}

/** Small mushroom cluster (glow optional, added by caller). */
export function mushroom(g: Ctx, x: number, y: number, cap = '#e04a4a') {
  const p = ramp(cap);
  for (const [ox, oy, s] of [[0, 0, 3], [4, 1, 2], [-3, 2, 2]] as const) {
    R(g, x + ox, y + oy - s, 1, s + 1, '#f4ecd8');
    ell(g, x + ox, y + oy - s, s, Math.max(1, s - 1), p.o);
    ell(g, x + ox, y + oy - s - 0.5, s - 1, Math.max(0, s - 2), p.m);
    P(g, x + ox - 1, y + oy - s - 1, '#ffffff');
  }
}

/** Hanging bronze bell. */
export function bell(g: Ctx, x: number, y: number, s = 6, metal = '#d8a83a') {
  const p = ramp(metal);
  VL(g, x, y - s - 4, y - s, '#3a2414');
  poly(g, [x - s, y, x - s * 0.6, y - s, x + s * 0.6, y - s, x + s, y], p.o);
  poly(g, [x - s + 1, y - 1, x - s * 0.6 + 1, y - s + 1, x + s * 0.6 - 1, y - s + 1, x + s - 1, y - 1], p.m);
  VL(g, x - s * 0.4, y - s + 2, y - 2, p.h);
  R(g, x - s, y, s * 2 + 1, 1, p.d);
  P(g, x, y + 1, p.o);
}

/** Puffy cloud. */
export function cloud(g: Ctx, x: number, y: number, s: number, col = '#ffffff', shade = '#d8e4f4') {
  ell(g, x, y + 2, s * 1.6, s * 0.6, shade);
  ell(g, x - s * 0.6, y, s * 0.8, s * 0.6, col);
  ell(g, x + s * 0.5, y - 1, s, s * 0.7, col);
  ell(g, x, y + 1, s * 1.4, s * 0.5, col);
}

/** Wooden gate posts with a crossbeam (shrine gate). */
export function gatePosts(g: Ctx, x: number, y: number, w: number, h: number, wood = '#a83a2a') {
  const p = ramp(wood);
  shadow(g, x + w / 2 + 4, y + 1, w / 2 + 4, 3);
  for (const px of [x, x + w - 4]) {
    R(g, px - 1, y - h, 6, h, p.o);
    R(g, px, y - h, 4, h, p.m);
    R(g, px, y - h, 1, h, p.l);
  }
  R(g, x - 6, y - h - 4, w + 12, 5, p.o);
  R(g, x - 5, y - h - 3, w + 10, 3, p.m);
  R(g, x - 5, y - h - 3, w + 10, 1, p.h);
  R(g, x - 2, y - h + 4, w + 4, 3, p.d);
}

/** Wrapped wooden training post. */
export function trainingPost(g: Ctx, x: number, y: number) {
  shadow(g, x + 3, y + 1, 5, 2);
  R(g, x - 3, y - 18, 7, 18, '#3a2414');
  R(g, x - 2, y - 18, 5, 17, '#9a6a3a');
  R(g, x - 2, y - 18, 1, 17, '#c8945a');
  for (let k = 4; k < 15; k += 3) R(g, x - 3, y - 18 + k, 7, 1, '#e8dcc0');
  ell(g, x, y - 18, 3, 1, '#c8945a');
}
