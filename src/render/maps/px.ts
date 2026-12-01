// Low-level pixel helpers for the arena painters: a 32-bit pixel buffer for per-pixel terrain shaders,
// deterministic hash / value noise / Voronoi, Bayer dithering and hue-shifted colour ramps.

export type RGB = number; // 0xRRGGBB

export const hex = (s: string): RGB => parseInt(s.slice(1, 7), 16);
export const css = (c: RGB): string => '#' + c.toString(16).padStart(6, '0');

export function mix(a: RGB, b: RGB, t: number): RGB {
  const ar = a >> 16, ag = (a >> 8) & 255, ab = a & 255;
  const br = b >> 16, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

// ── HSL helpers (hue-shifted ramps: shadows lean cool, highlights lean warm) ──
function toHsl(c: RGB): [number, number, number] {
  const r = (c >> 16) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function fromHsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const q = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255)));
  return (q(r) << 16) | (q(g) << 8) | q(b);
}

/** Shift lightness by dl (-1..1) with a hue nudge toward blue (dark) or yellow (light). */
export function tone(c: RGB, dl: number): RGB {
  const [h, s, l] = toHsl(c);
  // hue shift: toward 240 when darkening, toward 60 when lightening (skip greys)
  const target = dl < 0 ? 240 : 55;
  let dh = ((target - h + 540) % 360) - 180;
  const shift = s < 0.08 ? 0 : Math.min(Math.abs(dh), Math.abs(dl) * 40) * Math.sign(dh);
  return fromHsl(h + shift, Math.min(1, s * (dl < 0 ? 1.05 : 0.95)), Math.max(0, Math.min(1, l + dl)));
}

export interface Ramp { o: string; d: string; m: string; l: string; h: string; oN: RGB; dN: RGB; mN: RGB; lN: RGB; hN: RGB }
const rampCache = new Map<string, Ramp>();
/** Five-tone ramp from a base colour: outline, dark, mid, light, highlight. */
export function ramp(base: string | RGB, spread = 1): Ramp {
  const key = `${base}|${spread}`;
  let r = rampCache.get(key);
  if (r) return r;
  const c = typeof base === 'string' ? hex(base) : base;
  const oN = tone(c, -0.3 * spread), dN = tone(c, -0.12 * spread), lN = tone(c, 0.1 * spread), hN = tone(c, 0.22 * spread);
  r = { o: css(oN), d: css(dN), m: css(c), l: css(lN), h: css(hN), oN, dN, mN: c, lN, hN };
  rampCache.set(key, r);
  return r;
}

// ── deterministic noise ──
export function hash(x: number, y: number, s = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const sstep = (t: number) => t * t * (3 - 2 * t);
// one shared 256x256 hash lattice (wrapping); the seed just offsets into it
const LAT = new Float32Array(65536);
for (let i = 0; i < 65536; i++) LAT[i] = hash(i & 255, i >> 8, 1013);
export function vnoise(x: number, y: number, scale: number, s = 0): number {
  const fx = x / scale + ((s * 73) & 255), fy = y / scale + ((s * 151 + (s >> 8) * 37) & 255);
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = sstep(fx - ix), ty = sstep(fy - iy);
  const x0 = ix & 255, x1 = (ix + 1) & 255, y0 = (iy & 255) << 8, y1 = ((iy + 1) & 255) << 8;
  const a = LAT[y0 | x0], b = LAT[y0 | x1], c = LAT[y1 | x0], d = LAT[y1 | x1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
export function fbm(x: number, y: number, scale: number, s = 0, oct = 3): number {
  let v = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    v += vnoise(x, y, scale, s + i * 17) * amp;
    tot += amp;
    scale /= 2;
    amp /= 2;
  }
  return v / tot;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16);
export const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];

/** Pick from a palette by v in 0..1 with ordered dithering at band boundaries. */
export function pick(pal: RGB[], v: number, x: number, y: number, dither = 0.6): RGB {
  const n = pal.length;
  let i = Math.floor(v * n + (bayer(x, y) - 0.5) * dither);
  if (i < 0) i = 0;
  else if (i >= n) i = n - 1;
  return pal[i];
}

// ── Voronoi (jittered grid) ──
export interface Cell { d1: number; edge: number; id: number; cx: number; cy: number; r: number }
export class Voronoi {
  private out: Cell = { d1: 0, edge: 0, id: 0, cx: 0, cy: 0, r: 0 };
  private sx: Float64Array;
  private sy: Float64Array;
  private gw: number;
  private gh: number;
  private inv: number;
  private invY: number;
  constructor(size: number, seed: number, jitter = 0.85, squash = 1) {
    this.inv = 1 / size;
    this.invY = 1 / (size * squash);
    // site table covering the canvas plus a margin (cells -3..)
    this.gw = Math.ceil(700 / size) + 7;
    this.gh = Math.ceil(440 / (size * squash)) + 7;
    this.sx = new Float64Array(this.gw * this.gh);
    this.sy = new Float64Array(this.gw * this.gh);
    for (let j = 0; j < this.gh; j++)
      for (let i = 0; i < this.gw; i++) {
        const ix = i - 3, iy = j - 3;
        this.sx[j * this.gw + i] = (ix + 0.5 + (hash(ix, iy, seed) - 0.5) * jitter) * size;
        this.sy[j * this.gw + i] = (iy + 0.5 + (hash(ix, iy, seed + 1) - 0.5) * jitter) * size * squash;
      }
  }
  /** nearest site, distance to the cell border (edge), cell id */
  q(x: number, y: number): Cell {
    const gw = this.gw, gh = this.gh, SX = this.sx, SY = this.sy;
    let ix = Math.floor(x * this.inv) + 3, iy = Math.floor(y * this.invY) + 3;
    ix = ix < 1 ? 1 : ix > gw - 2 ? gw - 2 : ix;
    iy = iy < 1 ? 1 : iy > gh - 2 ? gh - 2 : iy;
    let b1 = 1e9, b2 = 1e9, p1x = 0, p1y = 0, p2x = 0, p2y = 0, id = 0;
    for (let j = iy - 1; j <= iy + 1; j++) {
      const row = j * gw;
      for (let i = ix - 1; i <= ix + 1; i++) {
        const k = row + i;
        const px = SX[k], py = SY[k];
        const d = (px - x) * (px - x) + (py - y) * (py - y);
        if (d < b1) {
          b2 = b1; p2x = p1x; p2y = p1y;
          b1 = d; p1x = px; p1y = py; id = k;
        } else if (d < b2) {
          b2 = d; p2x = px; p2y = py;
        }
      }
    }
    const ex = p2x - p1x, ey = p2y - p1y;
    const sep = Math.sqrt(ex * ex + ey * ey) || 1;
    const o = this.out;
    o.d1 = Math.sqrt(b1);
    o.edge = (b2 - b1) / (2 * sep);
    o.id = id;
    o.cx = p1x;
    o.cy = p1y;
    o.r = sep / 2;
    return o;
  }
}

// ── signed distances (negative inside) ──
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export function sdRect(x: number, y: number, r: Rect, rad = 0): number {
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const hx = (r.x1 - r.x0) / 2 - rad, hy = (r.y1 - r.y0) / 2 - rad;
  const qx = Math.abs(x + 0.5 - cx) - hx, qy = Math.abs(y + 0.5 - cy) - hy;
  const ax = qx > 0 ? qx : 0, ay = qy > 0 ? qy : 0;
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - rad;
}
export function sdEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
  return (Math.sqrt(dx * dx + dy * dy) - 1) * Math.min(rx, ry);
}
export const grow = (r: Rect, n: number): Rect => ({ x0: r.x0 - n, y0: r.y0 - n, x1: r.x1 + n, y1: r.y1 + n });

// ── pixel buffer ──
export class Buf {
  readonly img: ImageData;
  readonly d: Uint32Array;
  constructor(readonly w: number, readonly h: number) {
    this.img = new ImageData(w, h);
    this.d = new Uint32Array(this.img.data.buffer);
  }
  set(x: number, y: number, c: RGB) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
  }
  get(x: number, y: number): RGB {
    const v = this.d[y * this.w + x];
    return ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255);
  }
  /** Run a shader over a rect; return -1 to leave a pixel untouched. */
  shade(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => number) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(this.w, Math.ceil(x1)); y1 = Math.min(this.h, Math.ceil(y1));
    const d = this.d, w = this.w;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const c = fn(x, y);
        if (c >= 0) d[y * w + x] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
      }
  }
  all(fn: (x: number, y: number) => number) {
    this.shade(0, 0, this.w, this.h, fn);
  }
  /** Multiply-darken (k<1) or lighten toward white (k>1) existing pixels inside a shader mask. */
  tint(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => number) {
    this.shade(x0, y0, x1, y1, (x, y) => {
      const k = fn(x, y);
      if (k === 1 || k < 0) return -1;
      const c = this.get(x, y);
      return k < 1 ? mix(0, c, k) : mix(c, 0xffffff, Math.min(1, k - 1));
    });
  }
}
