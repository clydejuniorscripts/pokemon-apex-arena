// Spectators on the arena rim: real trainers (overworld sheets or Showdown art) facing the arena,
// stepping/hopping with "!" / "..." bubbles when something big happens, nameplates on hover.
// They also live a little: shuffle along the rim, sometimes wander off and come back, and back away (with a "!")
// when a Pokémon or a big hit gets too close. All of this is cosmetic and reads battle positions only.

import { isCrossOrigin, localTrainerArt } from '../../data/trainer-art';
import * as OW from '../../data/overworlds';
import type { OverworldSheet } from '../../data/overworlds';
import { FLOOR, WORLD } from '../../sim/arena';
import { Rng } from '../../sim/rng';
import { roundRect } from './util';
import { tpx } from '../textscale';

const PIXEL_FONT = '"Pixelify Sans", "Silkscreen", monospace';
const BASE = import.meta.env.BASE_URL;

/** What we need from `spectators()` (being added to overworlds.ts by another agent). */
export interface SpectatorSrc {
  id: string;
  name: string;
  sheet?: OverworldSheet;
  art?: string;
}

type Facing = 'down' | 'left' | 'right' | 'up';

interface Spec {
  x: number;
  y: number;
  name: string;
  sheet: OverworldSheet | null;
  art: string | null;
  facing: Facing;
  phase: number;
  bubble: number;
  bubbleText: string;
  excite: number;
  hop: number;
  hopV: number;
  stepT: number;
  /** seat facing (towards the arena) */
  home: Facing;
  /** offset from the seat; tx/ty = where they're walking to */
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  /** seconds until the next idle shuffle / walk-off decision */
  idleT: number;
  /** 'seat' | walking off ('leave') | away | coming back ('return') */
  mode: 'seat' | 'leave' | 'away' | 'return';
  awayT: number;
  alpha: number;
  /** cooldown so one close Pokémon doesn't spam bubbles */
  scareT: number;
  // chibi fallback
  body: string;
  hat: string;
  skin: string;
}

/** Minimal shape of the theme fields we read (all optional so arena.ts can evolve). */
export interface CrowdTheme {
  id: string;
  crowd?: string[];
  crowdKeys?: string[];
  crowdSpots?: { x: number; y: number }[];
}

const images = new Map<string, HTMLImageElement>();
function loadImg(src: string, alt?: string): HTMLImageElement {
  let im = images.get(src);
  if (!im) {
    im = new Image();
    if (alt) {
      const fallback = alt;
      im.onerror = () => {
        if (im && !im.src.endsWith(fallback)) im.src = fallback;
      };
    }
    // trainer art from our own origin; other cross-origin images load with CORS so the canvas is never tainted
    const url = localTrainerArt(src);
    if (isCrossOrigin(url)) im.crossOrigin = 'anonymous';
    im.src = url;
    images.set(src, im);
  }
  return im;
}
const ready = (im: HTMLImageElement) => im.complete && im.naturalWidth > 0;

function keySheet(key: string): OverworldSheet {
  const src = key.includes('/') || key.endsWith('.png') ? key : `${BASE}overworlds/${key}.png`;
  return { src, cols: 4, rows: 4, dirRow: { down: 0, left: 1, right: 2, up: 3 }, fw: 64, fh: 64 };
}

/** Rim spots when the arena doesn't provide any. */
function fallbackSpots(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const r = new Rng(99);
  for (let x = FLOOR.x0 + 40; x < FLOOR.x1 - 30; x += r.range(80, 150)) {
    if (Math.abs(x - WORLD.w / 2) >= 140) out.push({ x: Math.round(x), y: FLOOR.y0 - 30 + Math.round(r.range(-5, 5)) });
  }
  for (let x = FLOOR.x0 + 30; x < FLOOR.x1 - 20; x += r.range(80, 150)) out.push({ x: Math.round(x), y: FLOOR.y1 + 58 + Math.round(r.range(-5, 5)) });
  for (const y of [FLOOR.y0 + 80, FLOOR.y1 - 60]) {
    out.push({ x: FLOOR.x0 - 52, y });
    out.push({ x: FLOOR.x1 + 52, y });
  }
  return out;
}

function facingFor(x: number, y: number): Facing {
  const cx = (FLOOR.x0 + FLOOR.x1) / 2;
  const cy = (FLOOR.y0 + FLOOR.y1) / 2;
  const hw = (FLOOR.x1 - FLOOR.x0) / 2;
  const hh = (FLOOR.y1 - FLOOR.y0) / 2;
  const dx = (x - cx) / hw;
  const dy = (y - cy) / hh;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'right' : 'left';
  return dy < 0 ? 'down' : 'up';
}

export class Crowd {
  specs: Spec[] = [];
  private rng = new Rng(4242);
  /** world-space mouse for hover nameplates (null when not over the canvas) */
  hover: { x: number; y: number } | null = null;

  build(theme: CrowdTheme, era: string, trainerIds: string[]) {
    const r = new Rng(hashStr(theme.id + era));
    const allSpots = theme.crowdSpots?.length ? theme.crowdSpots : fallbackSpots();
    // Attendance varies per battle (35–100% of the seats), so arenas aren't always packed. Purely cosmetic:
    // Math.random is fine here because the crowd never feeds the sim or the lockstep hash.
    const fill = 0.35 + Math.random() * 0.65;
    const keep = Math.max(2, Math.round(allSpots.length * fill));
    const spots = allSpots
      .map((p) => ({ p, k: Math.random() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, keep)
      .map((e) => e.p);
    // 1) real trainers from the roster
    let pool: SpectatorSrc[] = [];
    const specFn = (OW as unknown as { spectators?: (era: string, exclude: string[]) => SpectatorSrc[] }).spectators;
    if (typeof specFn === 'function') {
      try {
        pool = specFn(era, trainerIds).filter((s) => s.sheet || s.art);
      } catch {
        pool = [];
      }
    }
    // 2) arena crowd keys, 3) per-arena crowd pool
    if (!pool.length && theme.crowdKeys?.length) pool = theme.crowdKeys.map((k) => ({ id: k, name: prettyKey(k), sheet: keySheet(k) }));
    if (!pool.length) pool = OW.crowdPool(theme.id).map((s) => ({ id: s.src, name: prettyKey(s.src), sheet: s }));
    // seeded shuffle → distinct trainers, one per spot (repeat only if the pool is smaller than the spots)
    const order = pool.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r.next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const skins = ['#f3c9a0', '#d9a77c', '#a8724f', '#f6d7b8'];
    const outfits = theme.crowd?.length ? theme.crowd : ['#2b2b33', '#3a3a44', '#7a1f2b', '#34495e'];
    this.specs = spots.map((p, i) => {
      const src = order.length ? order[i % order.length] : null;
      return {
        x: p.x, y: p.y, name: src?.name ?? '', sheet: src?.sheet ?? null, art: src?.sheet ? null : src?.art ?? null,
        facing: facingFor(p.x, p.y), home: facingFor(p.x, p.y), ox: 0, oy: 0, tx: 0, ty: 0,
        idleT: 4 + Math.random() * 14, mode: 'seat' as const, awayT: 0, alpha: 1, scareT: 0, phase: r.range(0, 6), bubble: 0, bubbleText: '!', excite: 0, hop: 0, hopV: 0, stepT: r.range(0, 4),
        body: outfits[i % outfits.length], hat: r.pick(['#1b1b22', '#2d2d38', '#5a3b22']), skin: r.pick(skins),
      };
    });
    if (order.length > spots.length || !order.length) {
      /* fine: subset or chibis */
    }
    for (const s of this.specs) {
      if (s.sheet) loadImg(s.sheet.src, s.sheet.src.replace(/overworlds\/(?!crowd-)/, 'overworlds/crowd-'));
      if (s.art) loadImg(s.art);
    }
    this.specs.sort((a, b) => a.y - b.y);
  }

  /** Big moments: hits (strength 0..1), KOs, wins. Optional world x to bias who reacts. */
  react(strength: number, text = '!', x?: number) {
    for (const s of this.specs) {
      const near = x === undefined ? 1 : Math.max(0.35, 1 - Math.abs(s.x - x) / 900);
      if (this.rng.next() < (0.25 + strength * 0.55) * near) {
        s.bubble = 1.1 + this.rng.next() * 0.5;
        s.bubbleText = this.rng.chance(78) ? text : '...';
        s.excite = Math.max(s.excite, 0.8 + strength * 1.6);
        if (s.hop <= 0.5) s.hopV = 90 + strength * 120 + this.rng.next() * 40;
      }
    }
  }

  /** A blast at (x, y): spectators within `radius` back away from it. */
  disturb(x: number, y: number, radius = 150) {
    for (const s of this.specs) this.scare(s, x, y, radius, 1);
  }

  private scare(s: Spec, x: number, y: number, radius: number, strength: number) {
    if (s.mode === 'away' || s.alpha < 0.3) return;
    const sx = s.x + s.ox;
    const sy = s.y + s.oy;
    const d = Math.hypot(sx - x, sy - y);
    if (d > radius) return;
    // step back along the rim's outward direction, plus sideways away from the threat
    const out = outward(s.home);
    const side = sx >= x ? 1 : -1;
    const push = (1 - d / radius) * 46 * strength + 14;
    const along = out.x === 0 ? side : 0; // top/bottom rows slide sideways; side columns slide up/down
    const alongY = out.y === 0 ? (sy >= y ? 1 : -1) : 0;
    s.tx = clampOff(s.ox + out.x * push * 0.6 + along * push);
    s.ty = clampOff(s.oy + out.y * push * 0.6 + alongY * push);
    if (s.mode === 'leave' || s.mode === 'return') s.mode = 'return';
    if (s.scareT <= 0) {
      s.scareT = 2.5 + this.rng.next() * 1.5;
      s.bubble = 1.2;
      s.bubbleText = '!';
      s.excite = Math.max(s.excite, 1.2);
      if (s.hop <= 0.5) s.hopV = 150;
      s.idleT = Math.max(s.idleT, 3); // stay out of the way for a bit before drifting back
    }
  }

  /** actors: active Pokémon (world feet positions) — anyone too close shuffles out of the way. */
  update(dt: number, actors: readonly { x: number; y: number }[] = []) {
    for (const s of this.specs) {
      s.scareT = Math.max(0, s.scareT - dt);
      for (const a of actors) this.scare(s, a.x, a.y, 120, 0.7);
      this.wander(s, dt);
      s.phase += dt;
      s.bubble = Math.max(0, s.bubble - dt);
      s.excite = Math.max(0, s.excite - dt);
      s.stepT -= dt;
      if (s.hop > 0 || s.hopV > 0) {
        s.hopV -= 900 * dt;
        s.hop += s.hopV * dt;
        if (s.hop <= 0) {
          s.hop = 0;
          s.hopV = s.excite > 0.3 ? 70 + this.rng.next() * 60 : 0; // keep bouncing while excited
        }
      }
    }
  }

  private wander(s: Spec, dt: number) {
    const out = outward(s.home);
    s.idleT -= dt;
    if (s.mode === 'seat' && s.idleT <= 0) {
      const roll = this.rng.next();
      if (roll < 0.12) {
        // wander off (snack run) and come back later
        s.mode = 'leave';
        s.tx = out.x * 90;
        s.ty = out.y * 90;
      } else if (roll < 0.75) {
        // shuffle a few steps along the rim
        const amt = (this.rng.next() * 2 - 1) * 30;
        s.tx = out.x === 0 ? amt : s.ox * 0.3;
        s.ty = out.y === 0 ? amt : s.oy * 0.3;
      } else {
        // drift back to the seat
        s.tx = 0;
        s.ty = 0;
      }
      s.idleT = 5 + this.rng.next() * 16;
    }
    if (s.mode === 'away') {
      s.awayT -= dt;
      if (s.awayT <= 0) {
        s.mode = 'return';
        s.tx = 0;
        s.ty = 0;
      }
    }
    // walk towards the target at ~45 px/s, facing the way they walk
    const dx = s.tx - s.ox;
    const dy = s.ty - s.oy;
    const dist = Math.hypot(dx, dy);
    const speed = (s.mode === 'leave' || s.mode === 'return' ? 40 : 46) * (s.excite > 0.6 ? 1.8 : 1);
    if (dist > 0.6) {
      const k = Math.min(1, (speed * dt) / dist);
      s.ox += dx * k;
      s.oy += dy * k;
      s.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      s.stepT = 0; // keep the walk cycle going
    } else {
      s.ox = s.tx;
      s.oy = s.ty;
      if (s.mode === 'leave') {
        s.mode = 'away';
        s.awayT = 8 + this.rng.next() * 22;
      } else if (s.mode === 'return') s.mode = 'seat';
      if (s.mode !== 'away') s.facing = s.home;
    }
    // fade out while walking off, back in on the way back
    const awayFrac = Math.min(1, Math.hypot(s.ox, s.oy) / 90);
    const fading = s.mode === 'leave' || s.mode === 'away' || (s.mode === 'return' && awayFrac > 0.45);
    s.alpha = fading ? Math.max(0, 1 - Math.max(0, awayFrac - 0.35) / 0.65) : Math.min(1, s.alpha + dt * 3);
  }

  /** front=false: everyone standing above the bottom rim (drawn before actors); front=true: bottom rim. */
  draw(ctx: CanvasRenderingContext2D, front: boolean, zoom: number) {
    for (const s of this.specs) {
      if (front !== s.y > FLOOR.y1) continue;
      this.drawOne(ctx, s, zoom);
    }
  }

  private drawOne(ctx: CanvasRenderingContext2D, s: Spec, zoom: number) {
    if (s.alpha <= 0.02) return;
    ctx.save();
    ctx.globalAlpha *= s.alpha;
    this.drawBody(ctx, s, zoom);
    ctx.restore();
  }

  private drawBody(ctx: CanvasRenderingContext2D, s: Spec, zoom: number) {
    const fx = s.x + s.ox;
    const fy = s.y + s.oy;
    const x = Math.round(fx);
    const y = Math.round(fy - s.hop);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(x, fy + 1, 13 * (1 - Math.min(0.4, s.hop / 60)), 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    let top = y - 52;
    const stepping = s.excite > 0 || s.stepT < 0.5;
    if (s.stepT < -0.1) s.stepT = 3 + ((s.phase * 1000) % 5);
    const sheet = s.sheet;
    const im = sheet ? loadImg(sheet.src) : s.art ? loadImg(s.art) : null;
    if (sheet && im && ready(im)) {
      const row = sheet.dirRow[s.facing] ?? 0;
      const cols = Math.max(1, sheet.cols);
      const col = stepping ? ((Math.floor(s.phase * (s.excite > 0 ? 8 : 4)) % 2) * 2 + 1) % cols : 0;
      const sc = 64 / Math.max(sheet.fw, sheet.fh) >= 1 ? 1 : 64 / Math.max(sheet.fw, sheet.fh);
      // feet sit ~3% above the bottom of the frame on these charsets
      const w = sheet.fw * sc;
      const h = sheet.fh * sc;
      ctx.drawImage(im, col * sheet.fw, row * sheet.fh, sheet.fw, sheet.fh, Math.round(x - w / 2), Math.round(y - h + 2 * sc), w, h);
      top = y - h * 0.86;
    } else if (s.art && im && ready(im)) {
      // Showdown trainer art faces the viewer's left: mirror only when the spot should face right
      const target = 58;
      const sc = target / (im.naturalHeight * 0.82);
      const w = im.naturalWidth * sc;
      const h = im.naturalHeight * sc;
      ctx.save();
      ctx.translate(x, 0);
      if (s.facing === 'right') ctx.scale(-1, 1);
      if (s.facing === 'up') ctx.filter = 'brightness(0.8)';
      ctx.drawImage(im, Math.round(-w / 2), Math.round(y - h * 0.94), w, h);
      ctx.restore();
      top = y - target;
    } else {
      this.chibi(ctx, s, x, y);
      top = y - 40;
    }
    if (s.bubble > 0) {
      const pop = Math.min(1, (1.6 - s.bubble) * 8);
      const bw = s.bubbleText === '!' ? 16 : 24;
      ctx.save();
      ctx.translate(x + 8, top - 14);
      ctx.scale(pop, pop);
      ctx.fillStyle = '#fff';
      roundRect(ctx, -bw / 2, -10, bw, 18, 5);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4, 7);
      ctx.lineTo(-8, 13);
      ctx.lineTo(2, 7);
      ctx.fill();
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 2;
      roundRect(ctx, -bw / 2, -10, bw, 18, 5);
      ctx.stroke();
      ctx.fillStyle = s.bubbleText === '!' ? '#e23b3b' : '#222';
      ctx.font = `bold ${tpx(14)}px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.bubbleText, 0, 0);
      ctx.restore();
    }
    // nameplate: on hover, or small and always-on when the camera is zoomed in
    if (s.name) {
      const hovered = s.alpha > 0.6 && !!this.hover && Math.abs(this.hover.x - fx) < 16 && this.hover.y < fy + 6 && this.hover.y > fy - 60;
      if (hovered || zoom >= 1.6) {
        const fs = hovered ? 11 : 7;
        ctx.save();
        ctx.font = `bold ${tpx(fs)}px ${PIXEL_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(s.name).width + 8;
        const py = fy + (s.y > FLOOR.y1 ? 10 : 9);
        ctx.globalAlpha = hovered ? 0.95 : 0.7;
        ctx.fillStyle = 'rgba(14,12,24,0.85)';
        roundRect(ctx, x - tw / 2, py - fs * 0.75, tw, fs * 1.5, 3);
        ctx.fill();
        ctx.fillStyle = hovered ? '#f2d675' : '#ffffff';
        ctx.fillText(s.name, x, py);
        ctx.restore();
      }
    }
  }

  private chibi(ctx: CanvasRenderingContext2D, s: Spec, x: number, y: number) {
    ctx.fillStyle = s.body;
    roundRect(ctx, x - 9, y - 22, 18, 20, 5);
    ctx.fill();
    ctx.fillStyle = s.skin;
    ctx.beginPath();
    ctx.arc(x, y - 30, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.hat;
    ctx.beginPath();
    ctx.arc(x, y - 32, 8.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x - 10, y - 33, 20, 3);
    if (s.facing !== 'up') {
      ctx.fillStyle = '#111';
      ctx.fillRect(x - 4, y - 30, 2, 3);
      ctx.fillRect(x + 2, y - 30, 2, 3);
    }
  }
}

/** unit step away from the arena for a seat facing `f` */
function outward(f: Facing): { x: number; y: number } {
  return f === 'down' ? { x: 0, y: -1 } : f === 'up' ? { x: 0, y: 1 } : f === 'right' ? { x: -1, y: 0 } : { x: 1, y: 0 };
}

/** keep shuffles near the seat so nobody walks into the arena or a neighbour's lap */
const clampOff = (v: number) => Math.max(-48, Math.min(48, v));

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function prettyKey(k: string) {
  const base = k.split('/').pop()!.replace(/\.png$/, '').replace(/^crowd-/, '');
  return base
    .split('-')
    .filter((w) => w.length > 1 || /\d/.test(w))
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}
