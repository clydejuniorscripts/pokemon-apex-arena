// Pooled struct-of-arrays particle engine. Hard cap, swap-remove, zero per-frame allocation.

import { R, TEX_SCALE, rampColors, texRef } from './textures';

export const MAX_PARTICLES = 2500;

// shape ids (mirrors textures.S) for orientation tweaks
const S_DROP = 14;
/** rotation-invariant textures: never pay for a rotated transform */
const ROUND = new Uint8Array(32);
for (const id of [0 /* SOFT */, 1 /* GLOW */, 2 /* DOT */, 13 /* BUBBLE */, 19 /* RING */, 29 /* MOTE */]) ROUND[id] = 1;
const UPRIGHT = new Uint8Array(32);
for (const id of [6 /* FLAME */, 25 /* WISP */, 11 /* SHARD */, 22 /* ARROW */, 10 /* FEATHER */, 28 /* SEED */, 21 /* SCALE */]) UPRIGHT[id] = 1;

/** Render layers */
export const L = {
  GROUND: 0, // under actors, normal blend (floor dust, ripples, ground smoke)
  MAIN: 1, // over actors, normal blend (rocks, leaves, shards, smoke)
  GLOW: 2, // additive, rendered into the bloom layer
  ADD: 3, // additive on the main canvas (crisp); add F.BLOOM to also feed the bloom layer
} as const;

/** Flags */
export const F = {
  STRETCH: 1, // orient + stretch along velocity
  FADEIN: 2,
  FLICKER: 4,
  ORIENT: 8, // rotate to velocity (no stretch)
  BOUNCE: 16, // uses height (h/vh) and bounces on the floor
  SHADOW: 32, // casts a little shadow (with BOUNCE)
  WOBBLE: 64, // sideways sine sway (leaves, petals, feathers)
  IMPORTANT: 128, // impact particles: may evict instead of being refused
  BLOOM: 256, // ADD particles also drawn into the glow layer
} as const;

export interface Spawn {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  /** gravity (px/s²) */
  g?: number;
  /** linear drag per second (0..~8) */
  drag?: number;
  life: number;
  size: number;
  size1?: number;
  rot?: number;
  vr?: number;
  alpha?: number;
  shape: number;
  /** colour ramp id (from textures.ramp) */
  ramp: number;
  layer?: number;
  flags?: number;
  /** height above floor + vertical velocity for BOUNCE particles */
  h?: number;
  vh?: number;
  /** delay before it appears */
  delay?: number;
}

export class Particles {
  n = 0;
  readonly x = new Float32Array(MAX_PARTICLES);
  readonly y = new Float32Array(MAX_PARTICLES);
  readonly vx = new Float32Array(MAX_PARTICLES);
  readonly vy = new Float32Array(MAX_PARTICLES);
  readonly g = new Float32Array(MAX_PARTICLES);
  readonly drag = new Float32Array(MAX_PARTICLES);
  readonly age = new Float32Array(MAX_PARTICLES);
  readonly life = new Float32Array(MAX_PARTICLES);
  readonly s0 = new Float32Array(MAX_PARTICLES);
  readonly s1 = new Float32Array(MAX_PARTICLES);
  readonly rot = new Float32Array(MAX_PARTICLES);
  readonly vr = new Float32Array(MAX_PARTICLES);
  readonly a0 = new Float32Array(MAX_PARTICLES);
  readonly h = new Float32Array(MAX_PARTICLES);
  readonly vh = new Float32Array(MAX_PARTICLES);
  readonly seed = new Float32Array(MAX_PARTICLES);
  readonly shape = new Uint8Array(MAX_PARTICLES);
  readonly layer = new Uint8Array(MAX_PARTICLES);
  readonly flags = new Uint16Array(MAX_PARTICLES);
  readonly rmp = new Uint16Array(MAX_PARTICLES);
  /** spawn budget multiplier (perf governor lowers it under load) */
  quality = 1;
  dropped = 0;

  /** Returns false if the pool refused the particle. */
  spawn(o: Spawn): boolean {
    let i = this.n;
    const important = ((o.flags ?? 0) & F.IMPORTANT) !== 0;
    if (i >= MAX_PARTICLES) {
      if (!important) {
        this.dropped++;
        return false;
      }
      // evict the oldest-ish particle (relative age) among a few samples
      let best = 0;
      let bestK = -1;
      for (let s = 0; s < 8; s++) {
        const j = (Math.random() * this.n) | 0;
        const k = this.age[j] / this.life[j];
        if (k > bestK && (this.flags[j] & F.IMPORTANT) === 0) {
          bestK = k;
          best = j;
        }
      }
      i = best;
    } else this.n++;
    this.x[i] = o.x;
    this.y[i] = o.y;
    this.vx[i] = o.vx ?? 0;
    this.vy[i] = o.vy ?? 0;
    this.g[i] = o.g ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.age[i] = -(o.delay ?? 0);
    this.life[i] = Math.max(0.01, o.life);
    this.s0[i] = o.size;
    this.s1[i] = o.size1 ?? o.size;
    this.rot[i] = o.rot ?? 0;
    this.vr[i] = o.vr ?? 0;
    this.a0[i] = o.alpha ?? 1;
    this.h[i] = o.h ?? 0;
    this.vh[i] = o.vh ?? 0;
    this.seed[i] = Math.random() * 100;
    this.shape[i] = o.shape;
    this.layer[i] = o.layer ?? L.GLOW;
    this.flags[i] = o.flags ?? 0;
    this.rmp[i] = o.ramp;
    return true;
  }

  /** Spawn budget check for ambient/optional emitters. */
  room(frac = 0.8) {
    return this.n < MAX_PARTICLES * frac * this.quality;
  }

  clear() {
    this.n = 0;
  }

  update(dt: number) {
    let i = 0;
    while (i < this.n) {
      const age = this.age[i] + dt;
      if (age >= this.life[i]) {
        this.kill(i);
        continue;
      }
      this.age[i] = age;
      if (age < 0) {
        i++;
        continue;
      }
      const d = this.drag[i];
      if (d > 0) {
        const k = Math.max(0, 1 - d * dt);
        this.vx[i] *= k;
        this.vy[i] *= k;
      }
      const fl = this.flags[i];
      if (fl & F.BOUNCE) {
        this.vh[i] -= this.g[i] * dt;
        let h = this.h[i] + this.vh[i] * dt;
        if (h < 0) {
          h = 0;
          this.vh[i] = -this.vh[i] * 0.38;
          this.vx[i] *= 0.6;
          this.vy[i] *= 0.6;
          this.vr[i] *= 0.6;
          if (Math.abs(this.vh[i]) < 30) this.vh[i] = 0;
        }
        this.h[i] = h;
      } else this.vy[i] += this.g[i] * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.rot[i] += this.vr[i] * dt;
      i++;
    }
  }

  private kill(i: number) {
    const j = --this.n;
    if (i === j) return;
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.g[i] = this.g[j];
    this.drag[i] = this.drag[j];
    this.age[i] = this.age[j];
    this.life[i] = this.life[j];
    this.s0[i] = this.s0[j];
    this.s1[i] = this.s1[j];
    this.rot[i] = this.rot[j];
    this.vr[i] = this.vr[j];
    this.a0[i] = this.a0[j];
    this.h[i] = this.h[j];
    this.vh[i] = this.vh[j];
    this.seed[i] = this.seed[j];
    this.shape[i] = this.shape[j];
    this.layer[i] = this.layer[j];
    this.flags[i] = this.flags[j];
    this.rmp[i] = this.rmp[j];
  }

  /** Little contact shadows for bouncing debris (draw on the ground pass). */
  drawShadows(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    for (let i = 0; i < this.n; i++) {
      if (!(this.flags[i] & F.SHADOW) || this.age[i] < 0) continue;
      const k = this.age[i] / this.life[i];
      const s = (this.s0[i] + (this.s1[i] - this.s0[i]) * k) * (1 - Math.min(0.7, this.h[i] / 300));
      ctx.moveTo(this.x[i] + s, this.y[i]);
      ctx.ellipse(this.x[i], this.y[i], s, s * 0.4, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  /**
   * Draws one layer. `z, ox, oy` is the world→canvas transform of the target context
   * (uniform scale + translation); we set full transforms per particle so no save/restore is needed.
   */
  draw(ctx: CanvasRenderingContext2D, layer: number, z: number, ox: number, oy: number, time: number) {
    const n = this.n;
    let lastA = -1;
    let world = false;
    for (let i = 0; i < n; i++) {
      const ly = this.layer[i];
      if (ly !== layer && !(layer === L.GLOW && ly === L.ADD && this.flags[i] & F.BLOOM)) continue;
      const age = this.age[i];
      if (age < 0) continue;
      const life = this.life[i];
      const k = age / life;
      const fl = this.flags[i];
      let a = this.a0[i];
      if (fl & F.FADEIN) a *= Math.min(1, k * 6) * (1 - k);
      else a *= k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (fl & F.FLICKER) a *= 0.55 + 0.45 * Math.sin(time * 40 + this.seed[i] * 7);
      if (a <= 0.01) continue;
      const cols = rampColors(this.rmp[i]);
      const ci = cols.length === 1 ? cols[0] : cols[Math.min(cols.length - 1, (k * cols.length) | 0)];
      const t = texRef(this.shape[i], ci);
      const size = (this.s0[i] + (this.s1[i] - this.s0[i]) * k) * TEX_SCALE;
      let x = this.x[i];
      let y = this.y[i] - this.h[i];
      if (fl & F.WOBBLE) x += Math.sin(time * 3 + this.seed[i]) * 6;
      let sx = size;
      let sy = size;
      let r = this.rot[i];
      if (fl & (F.STRETCH | F.ORIENT)) {
        const vx = this.vx[i];
        const vy = this.vy[i] - (fl & F.BOUNCE ? this.vh[i] : 0);
        r = Math.atan2(vy, vx);
        // upright textures (tip at -y) point along their motion; drops trail their tip behind
        const sh = this.shape[i];
        if (sh === S_DROP) r -= Math.PI / 2;
        else if (UPRIGHT[sh]) r += Math.PI / 2;
        if (fl & F.STRETCH) {
          const sp = Math.sqrt(vx * vx + vy * vy);
          sx = size * Math.min(6, 1 + sp / 160);
          sy = size * 0.9;
        }
      }
      if (a !== lastA) {
        ctx.globalAlpha = a > 1 ? 1 : a;
        lastA = a;
      }
      if (r === 0 || (ROUND[this.shape[i]] && !(fl & (F.STRETCH | F.ORIENT)))) {
        // no rotation: stay in the world transform (no per-particle setTransform)
        if (!world) {
          ctx.setTransform(z, 0, 0, z, ox, oy);
          world = true;
        }
        ctx.drawImage(t.img, t.sx, t.sy, t.w, t.h, x - sx, y - sy, sx * 2, sy * 2);
      } else {
        const c = Math.cos(r) * z;
        const s = Math.sin(r) * z;
        ctx.setTransform(c, s, -s, c, ox + x * z, oy + y * z);
        world = false;
        ctx.drawImage(t.img, t.sx, t.sy, t.w, t.h, -sx, -sy, sx * 2, sy * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
}

export { R };
