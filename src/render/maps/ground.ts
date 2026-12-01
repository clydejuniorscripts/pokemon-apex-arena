// Per-pixel material shaders for terrain, floors and borders. Each factory returns (x, y) => RGB
// (water also takes the distance from its shore). All are deterministic for a given seed.

import { bayer, fbm, hash, hex, mix, pick, type RGB, vnoise, Voronoi } from './px';

export type Shader = (x: number, y: number) => RGB;
const H = (cs: string[]) => cs.map(hex);

/** Bevelled rock lumps (cave walls, cliffs). pal: outline, dark, mid, light, highlight */
export function caveRock(pal: string[], seed: number, size = 14, squash = 0.8): Shader {
  const P = H(pal);
  const v = new Voronoi(size, seed, 0.9, squash);
  const tones = P.slice(1);
  return (x, y) => {
    const c = v.q(x, y);
    if (c.edge < 1) return P[0];
    const dx = (x - c.cx) / c.r, dy = (y - c.cy) / c.r;
    let lit = 0.5 - (dx * 0.6 + dy * 0.8) * 0.45 + (hash(c.id, 0, seed) - 0.5) * 0.3 + (vnoise(x, y, 3, seed) - 0.5) * 0.18;
    if (c.edge < 2.2) lit += dx + dy > 0 ? -0.35 : 0.25;
    return pick(tones, lit, x, y);
  };
}

/** Large cracked stone slabs. pal: crack, dark, mid, light, highlight */
export function slabs(pal: string[], seed: number, size = 30, opts: { speckle?: number; varAmt?: number; gaps?: number } = {}): Shader {
  const P = H(pal);
  const v = new Voronoi(size, seed, 0.95, 0.75);
  const tones = [P[1], P[2], P[3]];
  const va = opts.varAmt ?? 0.3;
  const sp = opts.speckle ?? 0.06;
  const gaps = opts.gaps ?? 0;
  return (x, y) => {
    const c = v.q(x, y);
    const open = !gaps || vnoise(x, y, 9, seed + 11) > gaps;
    const dx = x - c.cx, dy = y - c.cy;
    if (open && c.edge < 0.8) return P[0];
    if (open && c.edge < 1.8 && dx + dy < 0) return P[3];
    let t = 0.5 + (hash(c.id, 1, seed) - 0.5) * va + (fbm(x, y, 22, seed) - 0.5) * 0.45;
    if (c.edge < 3 && dx + dy > 0) t -= 0.18;
    const s = hash(x, y, seed + 5);
    if (s < sp) return s < sp * 0.4 ? P[4] : P[1];
    return pick(tones, t, x, y);
  };
}

/** Water. d = distance into the water from its shore (px). pal: deep, mid, light, foam */
export function water(pal: string[], seed: number, opts: { foam?: number; waves?: number } = {}): (x: number, y: number, d: number) => RGB {
  const P = H(pal);
  const foam = opts.foam ?? 1.6;
  const wv = opts.waves ?? 1;
  return (x, y, d) => {
    if (d < foam) return P[3];
    if (d < foam + 1.5) return P[2];
    const n = vnoise(x * 0.5, y * 2, 6, seed);
    const w = Math.sin(x * 0.22 + y * 0.12 + n * 7);
    if (w > 0.94 - 0.04 * wv && hash(x >> 2, y, seed) < 0.7) return P[2];
    const depth = Math.min(1, (d - foam) / 14);
    const t = 0.72 - depth * 0.55 + (n - 0.5) * 0.3;
    return pick([P[0], P[1]], t, x, y, 0.9);
  };
}

/** Short grass with tufts and optional mowing stripes. pal: dark, mid, light, highlight */
export function grass(pal: string[], seed: number, opts: { stripes?: number; stripeDir?: 'v' | 'h'; tufts?: number } = {}): Shader {
  const P = H(pal);
  const tuftP = opts.tufts ?? 0.28;
  return (x, y) => {
    let t = 0.5 + (fbm(x, y, 24, seed) - 0.5) * 0.7;
    if (opts.stripes) {
      const k = Math.floor((opts.stripeDir === 'h' ? y : x) / opts.stripes) & 1;
      t += k ? 0.16 : -0.08;
    }
    // tuft marks on a 6x5 lattice
    const cx = Math.floor(x / 6), cy = Math.floor(y / 5);
    const hv = hash(cx, cy, seed);
    if (hv < tuftP) {
      const tx = cx * 6 + 1 + Math.floor(hash(cx, cy, seed + 1) * 4), ty = cy * 5 + 2;
      if (y === ty && (x === tx - 1 || x === tx + 1)) return P[0];
      if (y === ty - 1 && (x === tx - 1 || x === tx + 1)) return t > 0.5 ? P[3] : P[2];
    }
    return pick([P[0], P[1], P[2]], t * 0.9 + 0.08, x, y, 0.5);
  };
}

/** Gen 4-ish tall grass (dense blade clumps, staggered rows). pal: outline, dark, mid, light */
const TG = [
  '....l...',
  '...lm.l.',
  '.l.md.ml',
  'lm.mdlmd',
  'mdlddmdd',
  'dddoddoo',
];
export function tallGrass(pal: string[], seed: number): Shader {
  const P = H(pal);
  const m: Record<string, RGB> = { o: P[0], d: P[1], m: P[2], l: P[3] };
  return (x, y) => {
    const row = Math.floor(y / 6);
    const ox = (row & 1) * 4 + Math.floor(hash(row, 0, seed) * 3);
    const ch = TG[y - row * 6][(((x + ox) % 8) + 8) % 8];
    if (ch === '.') return P[1];
    return m[ch];
  };
}

/** Packed earth / dirt with pebbles. pal: dark, mid, light, pebble-hi */
export function dirt(pal: string[], seed: number, pebbles = 0.012): Shader {
  const P = H(pal);
  return (x, y) => {
    const hv = hash(x, y, seed);
    if (hv < pebbles) return P[3];
    if (hv < pebbles * 1.6 && y > 0) return P[0];
    const t = 0.5 + (fbm(x, y, 18, seed) - 0.5) * 0.9 + (vnoise(x, y, 3, seed + 9) - 0.5) * 0.25;
    return pick([P[0], P[1], P[2]], t, x, y, 0.7);
  };
}

/** Sand with wind ripples. pal: dark, mid, light */
export function sand(pal: string[], seed: number): Shader {
  const P = H(pal);
  return (x, y) => {
    const n = fbm(x, y, 30, seed);
    const r = Math.sin(y * 0.55 + x * 0.08 + n * 9);
    if (r > 0.9) return P[2];
    if (r < -0.95) return P[0];
    return pick([P[0], P[1], P[2]], 0.5 + (n - 0.5) * 0.6, x, y, 0.5);
  };
}

/** Snow field with soft drifts and sparkles. pal: shadow, mid, light, white */
export function snow(pal: string[], seed: number): Shader {
  const P = H(pal);
  return (x, y) => {
    if (hash(x, y, seed) < 0.004) return 0xffffff;
    const n = fbm(x, y, 40, seed, 4);
    const ridge = Math.sin((x * 0.04 + y * 0.11) + n * 6);
    const t = 0.55 + (n - 0.5) * 1.1 + ridge * 0.12;
    return pick([P[0], P[1], P[2], P[3]], t, x, y, 0.7);
  };
}

/** Glossy ice with reflection streaks and fine cracks. pal: deep, mid, light, shine */
export function ice(pal: string[], seed: number): Shader {
  const P = H(pal);
  const v = new Voronoi(34, seed, 0.9, 0.8);
  return (x, y) => {
    const c = v.q(x, y);
    if (c.edge < 0.7 && hash(c.id, 3, seed) < 0.7) return P[2];
    const s = (x + y * 1.6 + vnoise(x, y, 20, seed) * 30) % 60;
    if (s < 1.5) return P[3];
    if (s < 4) return P[2];
    const t = 0.55 + (fbm(x, y, 40, seed) - 0.5) * 0.8;
    return pick([P[0], P[1], P[2]], t, x, y, 0.6);
  };
}

/** Wooden planks. pal: gap, dark, mid, light; horizontal planks of height ph, origin ox/oy. */
export function planks(pal: string[], seed: number, ph = 6, ox = 0, oy = 0, vertical = false): Shader {
  const P = H(pal);
  return (x0, y0) => {
    const x = (vertical ? y0 - oy : x0 - ox), y = (vertical ? x0 - ox : y0 - oy);
    const row = Math.floor(y / ph);
    const ly = y - row * ph;
    if (ly === 0) return P[0];
    const off = Math.floor(hash(row, 0, seed) * 40);
    const len = 28 + Math.floor(hash(row, 1, seed) * 22);
    const seg = Math.floor((x + off) / len);
    const lx = (x + off) - seg * len;
    if (lx === 0) return P[0];
    if (lx === 2 && (ly === 2 || ly === ph - 2)) return P[1];
    const grain = vnoise(x * 0.25, y * 2.2, 3, seed + seg * 3 + row);
    let t = 0.55 + (hash(seg, row, seed) - 0.5) * 0.35 + (grain - 0.5) * 0.55;
    if (ly === 1) t += 0.3;
    if (ly === ph - 1) t -= 0.25;
    return pick([P[1], P[2], P[3]], t, x, y, 0.4);
  };
}

/** Square tiles with grout and bevel; alternate tile colours via B (checker) or per-tile pick. */
export function tiles(A: string[], seed: number, size = 16, opts: { B?: string[]; grout?: string; ox?: number; oy?: number; noise?: number; bevel?: boolean } = {}): Shader {
  const a = H(A); // dark, mid, light
  const b = opts.B ? H(opts.B) : a;
  const grout = opts.grout ? hex(opts.grout) : mix(a[0], 0, 0.35);
  const ox = opts.ox ?? 0, oy = opts.oy ?? 0;
  const nz = opts.noise ?? 0.15;
  const bev = opts.bevel ?? true;
  return (x, y) => {
    const tx = Math.floor((x - ox) / size), ty = Math.floor((y - oy) / size);
    const lx = x - ox - tx * size, ly = y - oy - ty * size;
    if (lx === 0 || ly === 0) return grout;
    const pal = (tx + ty) & 1 ? b : a;
    if (bev && (lx === 1 || ly === 1)) return pal[2];
    if (bev && (lx === size - 1 || ly === size - 1)) return pal[0];
    const t = 0.5 + (hash(tx, ty, seed) - 0.5) * 0.2 + (vnoise(x, y, 5, seed) - 0.5) * nz * 2;
    return t > 0.72 ? pal[2] : t < 0.3 ? pal[0] : pal[1];
  };
}

/** Polished marble with veins, laid in large slabs. pal: grout, vein, mid, light, shine */
export function marble(pal: string[], seed: number, size = 32, ox = 0, oy = 0): Shader {
  const P = H(pal);
  return (x, y) => {
    const lx = (((x - ox) % size) + size) % size, ly = (((y - oy) % size) + size) % size;
    if (lx === 0 || ly === 0) return P[0];
    const tx = Math.floor((x - ox) / size), ty = Math.floor((y - oy) / size);
    const ang = hash(tx, ty, seed) * 3;
    const v = Math.abs(Math.sin((x * Math.cos(ang) + y * Math.sin(ang)) * 0.06 + fbm(x, y, 26, seed + tx * 7 + ty, 3) * 9));
    if (v < 0.05) return P[1];
    if (v < 0.12 && bayer(x, y) < 0.5) return mix(P[1], P[2], 0.5);
    if (lx === 1 || ly === 1) return P[4];
    const t = 0.55 + (fbm(x, y, 40, seed) - 0.5) * 0.5;
    return pick([P[2], P[3]], t, x, y, 0.5);
  };
}

/** Riveted metal plates. pal: seam, dark, mid, light, rivet */
export function metal(pal: string[], seed: number, size = 16, ox = 0, oy = 0): Shader {
  const P = H(pal);
  return (x, y) => {
    const lx = (((x - ox) % size) + size) % size, ly = (((y - oy) % size) + size) % size;
    if (lx === 0 || ly === 0) return P[0];
    if ((lx === 2 || lx === size - 2) && (ly === 2 || ly === size - 2)) return P[4];
    if ((lx === 2 || lx === size - 2) && (ly === 3 || ly === size - 1)) return P[1];
    if (lx === 1 || ly === 1) return P[3];
    if (lx === size - 1 || ly === size - 1) return P[1];
    const brush = vnoise(x * 0.15, y * 3, 2, seed);
    const tx = Math.floor((x - ox) / size), ty = Math.floor((y - oy) / size);
    const t = 0.5 + (brush - 0.5) * 0.5 + (hash(tx, ty, seed) - 0.5) * 0.25;
    return pick([P[1], P[2], P[3]], t, x, y, 0.4);
  };
}

/** Diagonal hazard stripes. */
export function hazard(a = '#f2c230', b = '#26221c', w = 4): Shader {
  const A = hex(a), B = hex(b);
  return (x, y) => ((Math.floor((x + y) / w) & 1) ? B : A);
}

/** Lava with floating crust plates. pal: crust-dark, crust, red, orange, yellow */
export function lava(pal: string[], seed: number, crust = 0.45): Shader {
  const P = H(pal);
  const v = new Voronoi(16, seed, 0.9, 0.8);
  return (x, y) => {
    const c = v.q(x, y);
    const isCrust = hash(c.id, 7, seed) < crust;
    if (isCrust && c.edge > 1.6) {
      const t = 0.5 - ((x - c.cx) + (y - c.cy)) / (c.r * 3) + (hash(x, y, seed) - 0.5) * 0.3;
      return t > 0.62 ? P[1] : P[0];
    }
    const f = fbm(x + Math.sin(y * 0.1) * 4, y, 18, seed + 3);
    const heat = f + (isCrust ? 0.25 : 0) + (c.edge < 2 ? 0.2 : 0);
    return pick([P[2], P[3], P[4]], heat, x, y, 0.8);
  };
}

/** Stone bricks (Spear Pillar floor, castle walls). pal: mortar, dark, mid, light, highlight */
export function bricks(pal: string[], seed: number, bw = 16, bh = 8, ox = 0, oy = 0): Shader {
  const P = H(pal);
  return (x0, y0) => {
    const x = x0 - ox, y = y0 - oy;
    const row = Math.floor(y / bh);
    const xx = x + (row & 1 ? bw / 2 : 0);
    const col = Math.floor(xx / bw);
    const lx = xx - col * bw, ly = y - row * bh;
    if (lx === 0 || ly === 0) return P[0];
    if (ly === 1 || lx === 1) return P[4];
    if (ly === bh - 1 || lx === bw - 1) return P[1];
    const hv = hash(col, row, seed);
    if (hv < 0.12 && hash(x, y, seed) < 0.3) return P[1];
    const t = 0.5 + (hv - 0.5) * 0.45 + (vnoise(x, y, 4, seed) - 0.5) * 0.35;
    return pick([P[1], P[2], P[3]], t, x0, y0, 0.5);
  };
}

/** Starry cosmic sky (Spear Pillar void). pal: deep, mid, nebulaA, nebulaB */
export function cosmos(pal: string[], seed: number): Shader {
  const P = H(pal);
  return (x, y) => {
    const s = hash(x, y, seed);
    if (s < 0.0025) return 0xffffff;
    if (s < 0.005) return 0xbfd8ff;
    const n = fbm(x, y, 70, seed, 4);
    const m = fbm(x + 300, y, 50, seed + 4, 3);
    let c = pick([P[0], P[1]], 0.3 + y / 600 + (n - 0.5) * 0.6, x, y, 0.9);
    if (n > 0.6) c = mix(c, P[2], Math.min(1, (n - 0.6) * 3) * (bayer(x, y) < 0.75 ? 1 : 0.5));
    if (m > 0.64) c = mix(c, P[3], Math.min(0.8, (m - 0.64) * 3));
    return c;
  };
}

/** Flat colour with gentle noise — walls, carpets. pal: dark, mid, light */
export function flat(pal: string[], seed: number, amt = 0.4, scale = 12): Shader {
  const P = H(pal);
  return (x, y) => pick(P, 0.5 + (vnoise(x, y, scale, seed) - 0.5) * amt, x, y, 0.5);
}
