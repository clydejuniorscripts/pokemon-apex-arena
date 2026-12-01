// VFX facade: particles + timed effects + decals + glow/bloom + screen effects.
// Battle-agnostic: the renderer and the gallery both drive it with plain positions and MoveInfo.

import { Decals } from './decals';
import { GlowLayer } from './glow';
import { F, L, Particles, type Spawn } from './particles';
import { ScreenFx } from './screenfx';
import { R, S, TEX_SCALE, colorId, ramp, texRef } from './textures';
import { TAU, easeOut, hexA, rr } from './util';

export { F, L, S, ramp };

/** Effect layers */
export const EL = {
  GROUND: 0, // after decals, before actors
  TOP: 1, // after actors (main + glow)
} as const;

export interface Effect {
  t: number;
  life: number;
  layer: number;
  draw: (k: number, t: number) => void;
  /** drawn at least once (short one-shot effects must never be skipped by a big dt) */
  drawn: boolean;
}

export interface EmitOpts {
  x: number;
  y: number;
  n: number;
  shape: number;
  ramp: number;
  speed?: [number, number];
  life?: [number, number];
  size?: [number, number];
  /** end size as a multiple of start size */
  grow?: number;
  /** emission direction (radians) and half-spread; default: full circle */
  dir?: number;
  spread?: number;
  /** spawn radius */
  r?: number;
  /** vertical squash for spawn ring / velocities (floor perspective) */
  squash?: number;
  g?: number;
  drag?: number;
  layer?: number;
  flags?: number;
  alpha?: number;
  spin?: number;
  /** add to vy (e.g. upward bias) */
  up?: number;
  /** for BOUNCE particles: initial height and upward speed range */
  h?: number;
  vh?: [number, number];
  delay?: [number, number];
  /** inherit velocity */
  ivx?: number;
  ivy?: number;
}

const MAX_EFFECTS = 220;
const scratch: Spawn = { x: 0, y: 0, life: 1, size: 1, shape: 0, ramp: 0 };

export class Vfx {
  readonly parts = new Particles();
  readonly decals = new Decals();
  readonly glow = new GlowLayer();
  readonly screen = new ScreenFx();
  effects: Effect[] = [];
  time = 0;
  /** main ctx + its world transform (set by the owner each frame) */
  main!: CanvasRenderingContext2D;
  z = 1;
  ox = 0;
  oy = 0;
  /** shake requested by effects since the last frame (owner consumes it) */
  shake = 0;
  /** extra zoom punch request {x,y,zoom,dur} */
  punchReq: { x: number; y: number; zoom: number; dur: number } | null = null;
  /** 0..1, lowered by the perf governor */
  quality = 1;
  /** arena-event environment levels (0..1) that move looks can react to */
  env = { flood: 0, freeze: 0, eruption: 0, storm: 0, meteor: 0, overgrowth: 0 };

  get g() {
    return this.glow.ctx;
  }

  clear() {
    this.parts.clear();
    this.effects.length = 0;
    this.decals.clear();
    this.screen.clear();
  }

  // ───────────────────────── frame ─────────────────────────

  update(dt: number) {
    this.time += dt;
    this.parts.quality = this.quality;
    this.parts.update(dt);
    this.decals.update(dt);
    let w = 0;
    for (let i = 0; i < this.effects.length; i++) {
      const e = this.effects[i];
      e.t += dt;
      if (e.t < e.life || (!e.drawn && e.t >= 0)) this.effects[w++] = e;
    }
    this.effects.length = w;
  }

  /** Call after setting `main` + transform. Prepares the glow layer. */
  begin(main: CanvasRenderingContext2D, z: number, ox: number, oy: number, cw: number, ch: number) {
    this.main = main;
    this.z = z;
    this.ox = ox;
    this.oy = oy;
    this.glow.resize(cw, ch);
    this.glow.begin(z, ox, oy);
  }

  /** decals + ground particles + ground effects (before actors) */
  drawGround(afterDecals?: () => void) {
    const m = this.main;
    this.decals.draw(m);
    if (this.decals.drawGlow(this.g, this.time)) this.glow.dirty = true;
    if (afterDecals) {
      afterDecals();
      m.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
      m.globalAlpha = 1;
      m.globalCompositeOperation = 'source-over';
      this.glow.world();
    }
    this.parts.drawShadows(m);
    this.parts.draw(m, L.GROUND, this.z, this.ox, this.oy, this.time);
    m.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
    this.runEffects(EL.GROUND);
  }

  /** effects + particles drawn over the actors */
  drawTop() {
    this.runEffects(EL.TOP);
    const m = this.main;
    this.parts.draw(m, L.MAIN, this.z, this.ox, this.oy, this.time);
    m.globalCompositeOperation = 'lighter';
    this.parts.draw(m, L.ADD, this.z, this.ox, this.oy, this.time);
    m.globalCompositeOperation = 'source-over';
    m.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    this.parts.draw(g, L.GLOW, this.glow.z, this.glow.ox, this.glow.oy, this.time);
    this.glow.world();
    if (this.parts.n > 0) this.glow.dirty = true;
  }

  composite(cw: number, ch: number) {
    this.glow.composite(this.main, cw, ch);
    this.main.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
  }

  private runEffects(layer: number) {
    const m = this.main;
    for (let i = 0; i < this.effects.length; i++) {
      const e = this.effects[i];
      if (e.layer !== layer || e.t < 0) continue;
      m.globalAlpha = 1;
      m.globalCompositeOperation = 'source-over';
      this.g.globalAlpha = 1;
      this.g.globalCompositeOperation = 'lighter';
      e.draw(Math.min(1, e.t / e.life), e.t);
      e.drawn = true;
      this.glow.dirty = true;
    }
    m.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
    m.globalAlpha = 1;
    m.globalCompositeOperation = 'source-over';
    this.glow.world();
    this.g.globalAlpha = 1;
  }

  // ───────────────────────── primitives ─────────────────────────

  fx(layer: number, life: number, draw: (k: number, t: number) => void, delay = 0) {
    if (this.effects.length >= MAX_EFFECTS) this.effects.shift();
    this.effects.push({ t: -delay, life, layer, draw, drawn: false });
  }

  p(o: Spawn) {
    return this.parts.spawn(o);
  }

  /** Generic radial/cone emitter. */
  emit(o: EmitOpts) {
    const n = Math.max(0, Math.round(o.n * (o.flags && o.flags & F.IMPORTANT ? 1 : this.quality)));
    const sq = o.squash ?? 1;
    const s = scratch;
    for (let i = 0; i < n; i++) {
      const a = o.dir === undefined ? Math.random() * TAU : o.dir + (Math.random() * 2 - 1) * (o.spread ?? 0.4);
      const sp = o.speed ? rr(o.speed[0], o.speed[1]) : 0;
      const rad = o.r ? Math.random() * o.r : 0;
      const ra = Math.random() * TAU;
      s.x = o.x + Math.cos(ra) * rad;
      s.y = o.y + Math.sin(ra) * rad * sq;
      s.vx = Math.cos(a) * sp + (o.ivx ?? 0);
      s.vy = Math.sin(a) * sp * sq + (o.up ?? 0) + (o.ivy ?? 0);
      s.g = o.g ?? 0;
      s.drag = o.drag ?? 0;
      s.life = o.life ? rr(o.life[0], o.life[1]) : 0.5;
      s.size = o.size ? rr(o.size[0], o.size[1]) : 4;
      s.size1 = s.size * (o.grow ?? 1);
      s.rot = Math.random() * TAU;
      s.vr = o.spin ? (Math.random() * 2 - 1) * o.spin : 0;
      s.alpha = o.alpha ?? 1;
      s.shape = o.shape;
      s.ramp = o.ramp;
      s.layer = o.layer ?? L.GLOW;
      s.flags = o.flags ?? 0;
      s.h = o.h ?? 0;
      s.vh = o.vh ? rr(o.vh[0], o.vh[1]) : 0;
      s.delay = o.delay ? rr(o.delay[0], o.delay[1]) : 0;
      if (!this.parts.spawn(s)) break;
    }
  }

  /** Draw a cached texture into ctx (world space), centred, with rotation and alpha. */
  sprite(ctx: CanvasRenderingContext2D, shape: number, color: string, x: number, y: number, size: number, rot = 0, alpha = 1, sx = 1, sy = 1) {
    const t = texRef(shape, colorId(color));
    const s = size * TEX_SCALE;
    ctx.globalAlpha = alpha;
    if (rot === 0 && sx === 1 && sy === 1) {
      ctx.drawImage(t.img, t.sx, t.sy, t.w, t.h, x - s, y - s, s * 2, s * 2);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(sx, sy);
      ctx.drawImage(t.img, t.sx, t.sy, t.w, t.h, -s, -s, s * 2, s * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Crisp additive sprite on the main canvas (bright shapes that should stay sharp). */
  spriteAdd(shape: number, color: string, x: number, y: number, size: number, rot = 0, alpha = 1, sx = 1, sy = 1) {
    const m = this.main;
    m.globalCompositeOperation = 'lighter';
    this.sprite(m, shape, color, x, y, size, rot, alpha, sx, sy);
    m.globalCompositeOperation = 'source-over';
  }

  /** Soft glow blob into the bloom layer. */
  bloom(x: number, y: number, r: number, color: string, a = 1, white = true) {
    this.sprite(this.g, white ? S.SOFT : S.GLOW, color, x, y, r, 0, a);
    this.glow.dirty = true;
  }

  /** Expanding ellipse ring (floor-squashed by default). */
  ring(x: number, y: number, r0: number, r1: number, life: number, color: string, width = 6, o: { squash?: number; layer?: number; delay?: number; core?: boolean; ease?: (k: number) => number } = {}) {
    const sq = o.squash ?? 0.6;
    const ease = o.ease ?? easeOut;
    this.fx(o.layer ?? EL.TOP, life, (k) => {
      const r = r0 + (r1 - r0) * ease(k);
      const a = 1 - k;
      const g = this.g;
      g.globalAlpha = a;
      g.strokeStyle = color;
      g.lineWidth = width * (1 - k * 0.6) * 2;
      g.beginPath();
      g.ellipse(x, y, Math.max(0.1, r), Math.max(0.1, r * sq), 0, 0, TAU);
      g.stroke();
      if (o.core !== false) {
        const m = this.main;
        m.globalAlpha = a * 0.9;
        m.strokeStyle = '#ffffff';
        m.lineWidth = Math.max(1, width * 0.35 * (1 - k));
        m.beginPath();
        m.ellipse(x, y, Math.max(0.1, r), Math.max(0.1, r * sq), 0, 0, TAU);
        m.stroke();
      }
    }, o.delay ?? 0);
  }

  /** Bright flash orb that pops and fades. */
  flashOrb(x: number, y: number, r: number, color: string, life = 0.25, delay = 0) {
    this.fx(EL.TOP, life, (k) => {
      const a = 1 - k;
      this.sprite(this.g, S.GLOW, color, x, y, r * (0.7 + 0.6 * easeOut(k)), 0, a * 0.7);
      this.sprite(this.g, S.SOFT, color, x, y, r * 0.5 * (1 - k * 0.5), 0, a * 0.6);
      if (k < 0.25) this.sprite(this.main, S.SOFT, '#ffffff', x, y, Math.min(26, r * 0.3) * (1 - k), 0, (0.25 - k) * 3);
    }, delay);
  }

  /** Starburst rays (impact spikes). */
  rays(x: number, y: number, n: number, len: number, color: string, life = 0.22, width = 5, rot = Math.random() * TAU, delay = 0) {
    const lens: number[] = [];
    for (let i = 0; i < n; i++) lens.push(len * (0.55 + Math.random() * 0.45));
    this.fx(EL.TOP, life, (k) => {
      const e = easeOut(Math.min(1, k * 2.2));
      const a = 1 - k;
      for (const ctx of [this.g, this.main]) {
        const isMain = ctx === this.main;
        ctx.fillStyle = isMain ? '#ffffff' : color;
        ctx.globalAlpha = isMain ? a * 0.95 : a;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const ang = rot + (i / n) * TAU;
          const L0 = lens[i] * e * 0.25;
          const L1 = lens[i] * e;
          const w = (isMain ? width * 0.35 : width) * (1 - k);
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          ctx.moveTo(x + c * L0 - s * w, y + s * L0 + c * w);
          ctx.lineTo(x + c * L1, y + s * L1);
          ctx.lineTo(x + c * L0 + s * w, y + s * L0 - c * w);
          ctx.closePath();
        }
        ctx.fill();
      }
    }, delay);
  }

  /** Sweeping crescent slash arc centred at (x,y), facing `ang`. */
  slash(x: number, y: number, ang: number, radius: number, color: string, life = 0.24, width = 10, flip = false, delay = 0, arc = 2.2) {
    this.fx(EL.TOP, life, (k) => {
      const sweep = easeOut(Math.min(1, k * 2.5));
      const fade = k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6;
      const a0 = ang - arc / 2;
      const head = a0 + arc * sweep;
      const tail = Math.max(a0, head - arc * 0.8);
      const draw = (ctx: CanvasRenderingContext2D, w: number, col: string, al: number) => {
        ctx.save();
        ctx.translate(x, y);
        if (flip) ctx.scale(1, -1);
        ctx.globalAlpha = al * fade;
        ctx.fillStyle = col;
        ctx.beginPath();
        const steps = 12;
        for (let i = 0; i <= steps; i++) {
          const t = tail + (head - tail) * (i / steps);
          const ww = w * Math.sin((i / steps) * Math.PI) * 0.9 + 0.5;
          ctx.lineTo(Math.cos(t) * (radius + ww), Math.sin(t) * (radius + ww) * 0.8);
        }
        for (let i = steps; i >= 0; i--) {
          const t = tail + (head - tail) * (i / steps);
          const ww = w * Math.sin((i / steps) * Math.PI) * 0.9 + 0.5;
          ctx.lineTo(Math.cos(t) * (radius - ww * 0.4), Math.sin(t) * (radius - ww * 0.4) * 0.8);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      draw(this.g, width * 1.6, color, 1);
      draw(this.main, width * 0.6, '#ffffff', 1);
    }, delay);
  }

  /** Vertical light column (Solar Beam pillars, heals, sky strikes). */
  pillar(x: number, y: number, w: number, h: number, color: string, life = 0.6, delay = 0, rise = 0.12) {
    this.fx(EL.TOP, life, (k, t) => {
      const grow = Math.min(1, t / rise);
      const a = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const ww = w * (k < 0.15 ? 0.4 + 0.6 * (k / 0.15) : 1 - (k - 0.15) * 0.5);
      const top = y - h * easeOut(grow);
      const g = this.g;
      const gr = g.createLinearGradient(x - ww, 0, x + ww, 0);
      gr.addColorStop(0, hexA(color, 0));
      gr.addColorStop(0.5, hexA(color, a));
      gr.addColorStop(1, hexA(color, 0));
      g.fillStyle = gr;
      g.fillRect(x - ww * 1.6, top, ww * 3.2, y - top);
      const m = this.main;
      const gm = m.createLinearGradient(x - ww * 0.5, 0, x + ww * 0.5, 0);
      gm.addColorStop(0, 'rgba(255,255,255,0)');
      gm.addColorStop(0.5, `rgba(255,255,255,${0.95 * a})`);
      gm.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = gm;
      m.fillRect(x - ww * 0.5, top, ww, y - top);
      // base splash on the floor
      this.sprite(g, S.GLOW, color, x, y, ww * 2.2, 0, a, 1, 0.45);
    }, delay);
  }

  /** Bouncing rubble with shadows. */
  debris(x: number, y: number, n: number, color: string, power = 1, shape: number = S.ROCK) {
    this.emit({
      x, y, n, shape, ramp: ramp(color), speed: [40 * power, 170 * power], life: [0.9, 1.6], size: [3, 7 * Math.min(1.6, power)],
      squash: 0.6, g: 900, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: 6, vh: [140 * power, 360 * power], spin: 10, drag: 0.6,
    });
  }

  /** Billowing dust/smoke cloud on the ground. */
  dust(x: number, y: number, n: number, color = '#c8b8a0', power = 1, layer: number = L.MAIN) {
    this.emit({
      x, y, n, shape: S.SMOKE, ramp: ramp(color), speed: [30 * power, 120 * power], life: [0.6, 1.2], size: [8 * power, 14 * power], grow: 2.2,
      squash: 0.45, drag: 3, up: -14, layer, alpha: 0.75, spin: 1, r: 8,
    });
  }

  /** Glowing streak sparks. */
  sparks(x: number, y: number, n: number, color: string, speed = 320, dir?: number, spread = 0.6, g = 0, life = 0.4) {
    this.emit({
      x, y, n, shape: S.STREAK, ramp: ramp('#ffffff', color, color), speed: [speed * 0.35, speed], life: [life * 0.5, life], size: [2.5, 4.5],
      dir, spread, g, drag: 2.5, layer: L.ADD, flags: F.STRETCH | F.BLOOM,
    });
  }

  /** Device-pixel ratio of the main canvas (set by the owner) so world points map to CSS px. */
  dpr = 1;

  /** Manga speed lines focused on a world point. */
  speedLinesAt(x: number, y: number, len = 0.3, color = '#ffffff') {
    this.screen.speedLines((x * this.z + this.ox) / this.dpr, (y * this.z + this.oy) / this.dpr, len, color);
  }

  requestShake(amount: number) {
    this.shake = Math.max(this.shake, amount);
  }

  requestPunch(x: number, y: number, zoom: number, dur: number) {
    if (!this.punchReq || this.punchReq.zoom < zoom) this.punchReq = { x, y, zoom, dur };
  }
}

export { R };
