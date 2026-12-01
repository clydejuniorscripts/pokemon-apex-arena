// Arena map builder: runs a design's ground (per-pixel) + props (canvas) passes into a half-res
// background, an optional foreground overlay and a list of cheap animated features.

import { Rng } from '../../sim/rng';
import { FLOOR, WORLD } from '../../sim/arena';
import { Buf, hash, type Rect } from './px';
import { glowSprite, type Ctx } from './kit';

export const PX = 2;
export const W = WORLD.w / PX; // 640
export const H = WORLD.h / PX; // 380
/** FLOOR in half-res art pixels */
export const F = { x0: FLOOR.x0 / PX, y0: FLOOR.y0 / PX, x1: FLOOR.x1 / PX, y1: FLOOR.y1 / PX, cx: (FLOOR.x0 + FLOOR.x1) / 2 / PX, cy: (FLOOR.y0 + FLOOR.y1) / 2 / PX } as const;
export const FR: Rect = { x0: F.x0, y0: F.y0, x1: F.x1, y1: F.y1 };

/** Animated features, in half-res art pixel coordinates. */
export interface AnimSpec {
  shimmer: { x: number; y: number; len: number; ph: number; c: string }[];
  glints: { x: number; y: number; c: string; ph: number }[];
  glows: { x: number; y: number; r: number; c: string; ph: number; spd: number; lo: number; hi: number }[];
  flames: { x: number; y: number; s: number; ph: number; hue?: 'fire' | 'blue' | 'purple' }[];
  beams: { x: number; y: number; tx: number; ty: number; w: number; c: string; ph: number }[];
  fog: { y: number; h: number; c: string; a: number; spd: number; n: number }[];
  stars: { x: number; y: number; ph: number; c: string }[];
  sparks: { x: number; y: number; r: number; ph: number; c: string }[];
  ripples: { x: number; y: number; r: number; ph: number; c: string }[];
  pulses: { x: number; y: number; w: number; h: number; c: string; ph: number; spd: number; a: number }[];
  rings: { x: number; y: number; rx: number; ry: number; c: string; ph: number }[];
  bubbles: { x: number; y: number; ph: number; c: string }[];
  /** moving streaks that wrap inside a rect: river current, rain, drifting wave crests (half-res px/sec) */
  streaks: { x0: number; y0: number; x1: number; y1: number; n: number; vx: number; vy: number; len: number; c: string; a: number }[];
}
export const emptyAnim = (): AnimSpec => ({ shimmer: [], glints: [], glows: [], flames: [], beams: [], fog: [], stars: [], sparks: [], ripples: [], pulses: [], rings: [], bubbles: [], streaks: [] });

export interface MapCtx {
  buf: Buf;
  /** background ctx (half-res) — props pass only */
  g: Ctx;
  /** foreground overlay ctx (half-res, transparent) — things that overlap actors */
  fg: Ctx;
  seed: number;
  r: Rng;
  anim: AnimSpec;
  /** call when something is drawn on fg */
  useFg(): void;
}

export interface Design {
  ground(m: MapCtx): void;
  props(m: MapCtx): void;
}

export interface Built {
  bg: HTMLCanvasElement;
  fg: HTMLCanvasElement | null;
  anim: AnimSpec;
  ms: number;
  /** painted from a generated backdrop image rather than the procedural map */
  backdrop: boolean;
}

export function build(design: Design, seed: number): Built {
  const t0 = performance.now();
  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const g = bg.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const fgc = document.createElement('canvas');
  fgc.width = W;
  fgc.height = H;
  const fg = fgc.getContext('2d')!;
  fg.imageSmoothingEnabled = false;
  let used = false;
  const m: MapCtx = { buf: new Buf(W, H), g, fg, seed, r: new Rng(seed * 7919 + 13), anim: emptyAnim(), useFg: () => (used = true) };
  design.ground(m);
  g.putImageData(m.buf.img, 0, 0);
  design.props(m);
  return { bg, fg: used ? fgc : null, anim: m.anim, ms: performance.now() - t0, backdrop: false };
}

/**
 * Generated-art path: the backdrop (WORLD-sized, e.g. 1280x760) IS the whole base image. Only
 * layout-independent extras are added: an optional floor texture, a faint FLOOR-edge glow and a vignette.
 * Animation keeps only layout-independent ambience (fog bands) from the procedural design.
 */
export function buildFromBackdrop(layers: { backdrop?: HTMLImageElement; floor?: HTMLImageElement }, rim: string | null, procedural: AnimSpec): Built {
  const t0 = performance.now();
  // native resolution (normally WORLD-sized 1280x760); overlays below are drawn in half-res art units via scale k
  const bw = layers.backdrop?.naturalWidth || W * PX, bh = layers.backdrop?.naturalHeight || H * PX;
  const bg = document.createElement('canvas');
  bg.width = bw;
  bg.height = bh;
  const g = bg.getContext('2d')!;
  if (layers.backdrop) g.drawImage(layers.backdrop, 0, 0, bw, bh);
  g.imageSmoothingEnabled = false;
  g.scale(bw / W, bh / H);
  if (layers.floor) {
    const pat = g.createPattern(layers.floor, 'repeat');
    if (pat) {
      pat.setTransform(new DOMMatrix().scale(0.5));
      g.fillStyle = pat;
      g.fillRect(F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0);
    }
  }
  if (rim) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rim;
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = 0.06 - i * 0.015;
      g.lineWidth = 2;
      g.strokeRect(F.x0 + 1 + i * 2, F.y0 + 1 + i * 2, F.x1 - F.x0 - 2 - i * 4, F.y1 - F.y0 - 2 - i * 4);
    }
    g.restore();
  }
  const vg = g.createRadialGradient(W / 2, H / 2 + 10, H * 0.45, W / 2, H / 2, W * 0.66);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const anim = emptyAnim();
  anim.fog = procedural.fog.slice();
  // full-screen streaks (rain) are layout-independent too
  anim.streaks = procedural.streaks.filter((st) => st.x0 <= 0 && st.y0 <= 0 && st.x1 >= W && st.y1 >= H);
  return { bg, fg: null, anim, ms: performance.now() - t0, backdrop: true };
}

// ───────────────────────── per-frame drawing (world coordinates) ─────────────────────────

const FLAME = {
  fire: ['#ff4a1c', '#ff9a2a', '#ffe17a', '#fffbe0'],
  blue: ['#2a5cff', '#4aa8ff', '#a8e4ff', '#ffffff'],
  purple: ['#7a2aff', '#b04aff', '#e0a8ff', '#ffffff'],
};
let fogSprite: HTMLCanvasElement | null = null;
function fogTex(): HTMLCanvasElement {
  if (fogSprite) return fogSprite;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 48;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const gx = 18 + i * 11 + Math.sin(i * 2.3) * 8, gy = 24 + Math.cos(i * 1.7) * 6, r = 16 + (i % 3) * 5;
    const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 48);
  }
  fogSprite = c;
  return c;
}
const tinted = new Map<string, HTMLCanvasElement>();
function fogTinted(col: string): HTMLCanvasElement {
  let c = tinted.get(col);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 128;
  c.height = 48;
  const x = c.getContext('2d')!;
  x.drawImage(fogTex(), 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = col;
  x.fillRect(0, 0, 128, 48);
  tinted.set(col, c);
  return c;
}

export function drawAnim(ctx: CanvasRenderingContext2D, a: AnimSpec, t: number) {
  const S = PX;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  // pulsing glows (additive)
  ctx.globalCompositeOperation = 'lighter';
  for (const gl of a.glows) {
    const k = 0.5 + 0.5 * Math.sin(t * gl.spd + gl.ph);
    ctx.globalAlpha = gl.lo + (gl.hi - gl.lo) * k;
    const r = gl.r * S * (0.92 + 0.08 * k);
    ctx.drawImage(glowSprite(gl.c), gl.x * S - r, gl.y * S - r, r * 2, r * 2);
  }
  // warp panels / light pulses
  for (const p of a.pulses) {
    const k = Math.max(0, Math.sin(t * p.spd + p.ph));
    if (k <= 0.02) continue;
    ctx.globalAlpha = k * p.a;
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x * S, p.y * S, p.w * S, p.h * S);
  }
  // floodlight beams
  for (const b of a.beams) {
    const sway = Math.sin(t * 0.4 + b.ph) * 18;
    ctx.globalAlpha = 0.045 + 0.02 * Math.sin(t * 1.3 + b.ph);
    ctx.fillStyle = b.c;
    ctx.beginPath();
    ctx.moveTo(b.x * S - 6, b.y * S);
    ctx.lineTo(b.x * S + 6, b.y * S);
    ctx.lineTo((b.tx + b.w) * S + sway, b.ty * S);
    ctx.lineTo((b.tx - b.w) * S + sway, b.ty * S);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;
  // altar / rune rings
  ctx.lineWidth = 2;
  for (const r of a.rings) {
    const k = (t * 0.35 + r.ph) % 1;
    ctx.globalAlpha = (1 - k) * 0.7;
    ctx.strokeStyle = r.c;
    ctx.beginPath();
    ctx.ellipse(r.x * S, r.y * S, r.rx * S * (0.3 + k * 0.7), r.ry * S * (0.3 + k * 0.7), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // water ripples
  for (const r of a.ripples) {
    const k = (t * 0.45 + r.ph) % 1;
    ctx.globalAlpha = (1 - k) * 0.55;
    ctx.strokeStyle = r.c;
    ctx.beginPath();
    ctx.ellipse(r.x * S, r.y * S, r.r * S * k + 2, r.r * S * k * 0.5 + 1, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // water shimmer dashes
  for (const s of a.shimmer) {
    const k = Math.sin(t * 1.7 + s.ph);
    if (k < 0.35) continue;
    ctx.globalAlpha = Math.min(1, (k - 0.35) * 2);
    ctx.fillStyle = s.c;
    const dx = Math.sin(t * 0.8 + s.ph * 3) * 3;
    ctx.fillRect(Math.round(s.x + dx) * S, s.y * S, s.len * S, S);
  }
  // bubbles (lava / water)
  for (const b of a.bubbles) {
    const k = (t * 0.6 + b.ph) % 1;
    if (k > 0.5) continue;
    const r = Math.round(1 + k * 6);
    ctx.globalAlpha = 1 - k * 2;
    ctx.fillStyle = b.c;
    ctx.fillRect((b.x - r) * S, (b.y - r * 0.5) * S, r * 2 * S, S);
    ctx.fillRect((b.x - r) * S, (b.y + r * 0.5) * S, r * 2 * S, S);
    ctx.fillRect((b.x - r - 1) * S, (b.y - r * 0.5 + 1) * S, S, Math.max(1, r - 1) * S);
    ctx.fillRect((b.x + r) * S, (b.y - r * 0.5 + 1) * S, S, Math.max(1, r - 1) * S);
  }
  // flames
  for (const f of a.flames) {
    const C = FLAME[f.hue ?? 'fire'];
    const fl = Math.sin(t * 13 + f.ph) * 0.5 + Math.sin(t * 7.3 + f.ph * 2) * 0.5;
    const h = f.s * (1 + fl * 0.18);
    ctx.globalAlpha = 1;
    const x = f.x * S, y = f.y * S, s = f.s * S;
    for (let i = 0; i < 4; i++) {
      const k = 1 - i * 0.24;
      ctx.fillStyle = C[i];
      const wob = Math.sin(t * 9 + f.ph + i) * s * 0.08;
      const hw = Math.max(S, Math.round((s * 0.5 * k) / S) * S);
      const hh = Math.round((h * S * 1.6 * k) / S) * S;
      ctx.fillRect(Math.round((x - hw + wob) / S) * S, y - hh, hw * 2, hh);
      ctx.fillRect(Math.round((x - hw * 0.5 + wob * 2) / S) * S, y - hh - S * 2, hw, S * 2);
    }
  }
  // crystal glints (4-point twinkle)
  for (const gl of a.glints) {
    const k = Math.sin(t * 1.3 + gl.ph);
    if (k < 0.7) continue;
    const a2 = (k - 0.7) / 0.3;
    ctx.globalAlpha = a2;
    ctx.fillStyle = gl.c;
    const x = gl.x * S, y = gl.y * S, L = Math.round(1 + a2 * 3) * S;
    ctx.fillRect(x - L, y, L * 2 + S, S);
    ctx.fillRect(x, y - L, S, L * 2 + S);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, S, S);
  }
  // twinkling stars
  for (const s of a.stars) {
    const k = 0.5 + 0.5 * Math.sin(t * 2.1 + s.ph);
    ctx.globalAlpha = 0.25 + k * 0.75;
    ctx.fillStyle = s.c;
    ctx.fillRect(s.x * S, s.y * S, S, S);
    if (k > 0.9) {
      ctx.globalAlpha = (k - 0.9) * 8;
      ctx.fillRect((s.x - 1) * S, s.y * S, S * 3, S);
      ctx.fillRect(s.x * S, (s.y - 1) * S, S, S * 3);
    }
  }
  // electric sparks (zig-zag arcs, on ~25% of the time)
  for (const sp of a.sparks) {
    const slot = Math.floor(t * 9 + sp.ph * 7);
    if (hash(slot, Math.round(sp.ph * 100), 5) > 0.3) continue;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = sp.c;
    let x = sp.x, y = sp.y;
    const ang = hash(slot, 3, Math.round(sp.ph * 100)) * Math.PI * 2;
    for (let i = 0; i < sp.r; i++) {
      x += Math.cos(ang) + (hash(slot, i, 7) - 0.5) * 2;
      y += Math.sin(ang) + (hash(slot, i, 8) - 0.5) * 2;
      ctx.fillRect(Math.round(x) * S, Math.round(y) * S, S, S);
    }
  }
  // moving streaks (current / rain / wave crests)
  for (const st of a.streaks) {
    const w = st.x1 - st.x0, h = st.y1 - st.y0;
    const sp = Math.hypot(st.vx, st.vy) || 1;
    const ux = st.vx / sp, uy = st.vy / sp;
    ctx.globalAlpha = st.a;
    ctx.fillStyle = st.c;
    for (let i = 0; i < st.n; i++) {
      const bx = hash(i, 1, 41) * w, by = hash(i, 2, 41) * h;
      const sp2 = 0.75 + hash(i, 3, 41) * 0.5;
      const x = st.x0 + ((((bx + st.vx * sp2 * t) % w) + w) % w);
      const y = st.y0 + ((((by + st.vy * sp2 * t) % h) + h) % h);
      if (Math.abs(ux) >= Math.abs(uy)) ctx.fillRect(Math.round(x) * S, Math.round(y) * S, st.len * S, S);
      else ctx.fillRect(Math.round(x + ux * st.len) * S, Math.round(y) * S, S, st.len * S);
    }
  }
  // drifting fog bands
  ctx.imageSmoothingEnabled = true;
  for (const f of a.fog) {
    const tex = fogTinted(f.c);
    ctx.globalAlpha = f.a;
    for (let i = 0; i < f.n; i++) {
      const span = W + 260;
      const x = ((((i / f.n) * span + t * f.spd * (i % 2 ? 1 : 0.7)) % span) + span) % span - 130;
      const y = f.y + Math.sin(i * 2.7 + t * 0.2) * f.h * 0.3;
      ctx.drawImage(tex, x * S, (y - f.h / 2) * S, 128 * S * 1.2, f.h * S);
    }
  }
  ctx.restore();
}

export function drawFg(ctx: CanvasRenderingContext2D, fg: HTMLCanvasElement | null) {
  if (!fg) return;
  const s = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(fg, 0, 0, fg.width * PX, fg.height * PX);
  ctx.imageSmoothingEnabled = s;
}
