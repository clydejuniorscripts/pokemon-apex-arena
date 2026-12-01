// Move FX director: maps sim state (action stages, projectiles, events) to the per-type looks
// in ./looks and the signature overrides in ./signature. Battle-agnostic (plain positions + MoveInfo),
// so the gallery can drive it with a mock timeline.

import type { MoveInfo, StatusId } from '../../types';
import { EL, F, L, S, type Vfx, ramp } from './index';
import { PAL, glyphFx, look } from './looks';
import { SIG } from './signature';
import { chain, motifSig } from './motifs';
import { clash, dashTrail, windStorm } from './extras';
import { bolt } from './lightning';
import { TAU, bell, clamp, easeOut, hexA, lighten, rnd, rr } from './util';
import { tpx } from '../textscale';

export interface Actor {
  x: number;
  y: number;
}
export interface ProjLike {
  id: number;
  kind: 'projectile' | 'beam' | 'aoe' | 'rain';
  move: MoveInfo;
  owner: Actor;
  target: Actor;
  x: number;
  y: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  hit: boolean;
  radius: number;
  delay: number;
}
export interface ActionLike {
  move: MoveInfo;
  stage: 'charge' | 'approach' | 'windup' | 'release' | 'recover';
  t: number;
  windup: number;
  ax: number;
  ay: number;
  tx: number;
  ty: number;
}
export interface FighterLike extends Actor {
  status: StatusId | null;
}
export interface ImpactOpts {
  power: number;
  crit?: boolean;
  eff?: number;
  ang?: number;
  feetY?: number;
  /** attacker position (drain moves send motes back) */
  from?: Actor;
  /** the live target (trapping vortexes follow it) */
  target?: Actor;
}

/** Optional per-move overrides. Return true to replace the default behaviour. */
export interface Signature {
  acting?(fx: MoveFx, f: Actor, a: ActionLike, dt: number, top: number): boolean | void;
  telegraph?(fx: MoveFx, f: Actor, a: ActionLike, top: number): boolean | void;
  release?(fx: MoveFx, f: Actor, a: ActionLike, top: number): boolean | void;
  spawn?(fx: MoveFx, p: ProjLike): boolean | void;
  tick?(fx: MoveFx, p: ProjLike, dt: number): boolean | void;
  drawGround?(fx: MoveFx, p: ProjLike): boolean | void;
  drawTop?(fx: MoveFx, p: ProjLike): boolean | void;
  landed?(fx: MoveFx, p: ProjLike): boolean | void;
  impact?(fx: MoveFx, x: number, y: number, m: MoveInfo, o: ImpactOpts): boolean | void;
}

const MUZZLE = 22;
const RIB = 14;
export const RAIN_H = 440;
export const BEAM_W = 13;

export class MoveFx {
  constructor(readonly v: Vfx) {}

  private resolved = new Map<string, Signature | null>();

  /** Bespoke signature (if any) layered over the move's motif hooks; cached per move. */
  private sig(m: MoveInfo): Signature | undefined {
    const key = `${m.id}|${m.type}|${m.fx}`;
    let s = this.resolved.get(key);
    if (s === undefined) {
      s = chain(SIG[m.id], motifSig(m)) ?? null;
      this.resolved.set(key, s);
    }
    return s ?? undefined;
  }

  // ───────────────────────── fighter-driven ─────────────────────────

  /** Per-frame emitters while a fighter is charging / winding up (update pass). */
  acting(f: Actor, a: ActionLike, dt: number, top: number) {
    const s = this.sig(a.move);
    if (s?.acting?.(this, f, a, dt, top)) return;
    const lk = look(a.move.type);
    const fxk = a.move.fx;
    if (a.stage === 'approach') dashTrail(this.v, f, a.move.type, dt, 0.7);
    if (a.stage === 'charge') {
      lk.aura(this.v, f.x, f.y, top, dt, clamp(a.t / 1.3, 0, 1));
      this.gather(f.x, f.y - top * 0.5, a.move.color, dt, 70);
    } else if (a.stage === 'windup') {
      const k = clamp(a.t / Math.max(0.01, a.windup), 0, 1);
      if (fxk === 'melee') {
        dashTrail(this.v, f, a.move.type, dt, 0.6);
        lk.aura(this.v, f.x, f.y, top, dt, k);
        if (rnd() < dt * 30) this.v.p({ x: f.x - a.ax * 10 + rr(-6, 6), y: f.y + rr(-2, 2), vx: -a.ax * rr(40, 120), vy: -rr(10, 40), drag: 3, life: 0.5, size: 5, size1: 12, shape: S.SMOKE, ramp: ramp('#cbbba0'), layer: L.GROUND, alpha: 0.5 });
      } else if (fxk === 'projectile' || fxk === 'beam') {
        const mx = f.x + a.ax * MUZZLE;
        const my = f.y - 14 + a.ay * MUZZLE;
        this.gather(mx, my, a.move.color, dt, fxk === 'beam' ? 46 : 32);
        if (fxk === 'beam') lk.aura(this.v, f.x, f.y, top, dt, k);
      } else {
        lk.aura(this.v, f.x, f.y, top, dt, k);
      }
    }
  }

  /** Converging energy motes. */
  gather(x: number, y: number, col: string, dt: number, r: number) {
    if (rnd() < dt * 40) {
      const ang = rnd() * TAU;
      const d = r * rr(0.8, 1.3);
      this.v.p({ x: x + Math.cos(ang) * d, y: y + Math.sin(ang) * d, vx: -Math.cos(ang) * d * 3, vy: -Math.sin(ang) * d * 3, life: 0.3, size: rr(2.5, 4), size1: 1, shape: S.STREAK, ramp: ramp('#ffffff', col), layer: L.GLOW, flags: F.STRETCH | F.FADEIN });
    }
  }

  /** Ground telegraphs + charge glows during windup/charge (drawn before actors). */
  telegraph(f: Actor, a: ActionLike, top: number) {
    const s = this.sig(a.move);
    if (s?.telegraph?.(this, f, a, top)) return;
    const v = this.v;
    const m = v.main;
    const g = v.g;
    const col = a.move.color;
    const pal = PAL[a.move.type] ?? PAL.Normal;
    const t = v.time;
    if (a.stage === 'charge') {
      const k = clamp(a.t / 1.3, 0, 1);
      v.sprite(g, S.SOFT, pal.mid, f.x, f.y - top * 0.5, 24 + k * 30 * (1 + 0.1 * Math.sin(t * 30)), 0, 0.5 + k * 0.5);
      v.sprite(g, S.GLYPH, pal.mid, f.x, f.y, 40 + k * 10, t * 2, 0.4 + 0.5 * k, 1, 0.5);
      return;
    }
    const k = clamp(a.t / Math.max(0.01, a.windup), 0, 1);
    const fxk = a.move.fx;
    m.save();
    if (fxk === 'beam') {
      // locked aim line: dashed, tightening as it charges
      const x0 = f.x;
      const y0 = f.y;
      const x1 = f.x + a.ax * 1400;
      const y1 = f.y + a.ay * 1400;
      m.strokeStyle = hexA(col, 0.25 + 0.5 * k);
      m.lineWidth = 2 + 22 * (1 - k);
      m.setLineDash([14, 10]);
      m.lineDashOffset = -t * 160;
      m.beginPath();
      m.moveTo(x0, y0);
      m.lineTo(x1, y1);
      m.stroke();
      m.setLineDash([]);
      g.globalAlpha = 0.25 + 0.4 * k;
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.globalAlpha = 1;
      // gathering orb at the muzzle
      const mx = f.x + a.ax * MUZZLE;
      const my = f.y - 14 + a.ay * MUZZLE;
      v.sprite(g, S.SOFT, pal.mid, mx, my, 8 + 22 * k * (1 + 0.15 * Math.sin(t * 40)));
      v.sprite(m, S.SOFT, '#ffffff', mx, my, 3 + 8 * k);
    } else if (fxk === 'rain') {
      // target reticle where it will land
      const pulse = 0.5 + 0.5 * Math.sin(t * 16);
      m.strokeStyle = hexA(col, 0.45 + 0.45 * k);
      m.fillStyle = hexA(col, 0.1 + 0.15 * k);
      m.lineWidth = 3;
      m.beginPath();
      m.ellipse(a.tx, a.ty, 66, 26, 0, 0, TAU);
      m.fill();
      m.stroke();
      m.setLineDash([8, 8]);
      m.lineDashOffset = t * 40;
      m.beginPath();
      m.ellipse(a.tx, a.ty, 66 * (1.3 - 0.3 * k), 26 * (1.3 - 0.3 * k), 0, 0, TAU);
      m.stroke();
      m.setLineDash([]);
      m.strokeStyle = hexA('#ffffff', 0.5 + 0.4 * pulse);
      m.lineWidth = 2;
      m.beginPath();
      m.moveTo(a.tx - 14, a.ty);
      m.lineTo(a.tx + 14, a.ty);
      m.moveTo(a.tx, a.ty - 6);
      m.lineTo(a.tx, a.ty + 6);
      m.stroke();
      v.sprite(g, S.GLOW, col, a.tx, a.ty, 60, 0, 0.3 + 0.3 * k, 1, 0.4);
      // the user flings energy skyward
      v.sprite(g, S.SOFT, pal.mid, f.x, f.y - top - 10 - k * 20, 10 + k * 10);
    } else if (fxk === 'aoe') {
      m.strokeStyle = hexA(col, 0.3 + 0.4 * k);
      m.lineWidth = 2;
      m.setLineDash([10, 8]);
      m.lineDashOffset = -t * 60;
      m.beginPath();
      m.ellipse(f.x, f.y, 260 * k, 156 * k, 0, 0, TAU);
      m.stroke();
      m.setLineDash([]);
      v.sprite(g, S.GLOW, pal.mid, f.x, f.y, 50 + 30 * k, 0, 0.4 + 0.4 * k, 1, 0.45);
    } else if (fxk === 'melee' || fxk === 'projectile') {
      const ang = Math.atan2(a.ay, a.ax);
      const R = fxk === 'melee' ? 90 : 130;
      const gr = m.createRadialGradient(f.x, f.y, 10, f.x, f.y, R);
      gr.addColorStop(0, hexA(col, 0.3 + 0.2 * k));
      gr.addColorStop(1, hexA(col, 0));
      m.fillStyle = gr;
      m.beginPath();
      m.moveTo(f.x, f.y);
      m.arc(f.x, f.y, R, ang - 0.4, ang + 0.4);
      m.closePath();
      m.fill();
      if (fxk === 'projectile') {
        const mx = f.x + a.ax * MUZZLE;
        const my = f.y - 14 + a.ay * MUZZLE;
        v.sprite(g, S.SOFT, pal.mid, mx, my, 6 + 14 * k);
      }
    } else if (fxk === 'self' || fxk === 'field') {
      v.sprite(g, S.GLOW, pal.mid, f.x, f.y, 40 + 20 * k, 0, 0.5 * k + 0.2, 1, 0.45);
    }
    m.restore();
  }

  /** One-shot when an action enters 'release'. */
  release(f: Actor, a: ActionLike, top: number) {
    const s = this.sig(a.move);
    if (s?.release?.(this, f, a, top)) return;
    const v = this.v;
    const m = a.move;
    const lk = look(m.type);
    const ang = Math.atan2(a.ay, a.ax);
    const mx = f.x + a.ax * MUZZLE;
    const my = f.y - 14 + a.ay * MUZZLE;
    switch (m.fx) {
      case 'melee':
        lk.swipe(v, f.x, f.y, ang, top);
        break;
      case 'projectile':
        v.flashOrb(mx, my, 20, lk.pal.mid, 0.16);
        v.sparks(mx, my, 6, lk.pal.mid, 260, ang, 0.5, 0, 0.25);
        break;
      case 'beam':
        v.flashOrb(mx, my, 34, lk.pal.mid, 0.25);
        v.ring(mx, my, 6, 40, 0.25, lk.pal.mid, 5, { squash: 1 });
        break;
      case 'aoe':
        v.flashOrb(f.x, f.y - top * 0.4, 40, lk.pal.mid, 0.3);
        v.ring(f.x, f.y, 10, 90, 0.3, '#ffffff', 6, { layer: EL.GROUND });
        break;
      case 'rain':
        // fling energy into the sky
        v.fx(EL.TOP, 0.35, (k) => {
          const y = f.y - top - easeOut(k) * 420;
          v.sprite(v.g, S.STREAK, lk.pal.mid, f.x, y, 26, Math.PI / 2, 1 - k);
          v.sprite(v.g, S.SOFT, lk.pal.mid, f.x, y, 12, 0, 1 - k);
        });
        v.flashOrb(f.x, f.y - top, 26, lk.pal.mid, 0.2);
        break;
      case 'self':
        this.selfCast(f, m, top);
        break;
      case 'field':
        this.fieldCast(f, a, m, top);
        break;
    }
  }

  // ───────────────────────── projectile-driven ─────────────────────────

  spawn(p: ProjLike) {
    const s = this.sig(p.move);
    if (s?.spawn?.(this, p)) return;
    const v = this.v;
    const lk = look(p.move.type);
    if (p.kind === 'beam') {
      v.requestShake(4);
      const [x0, y0] = this.beamOrigin(p);
      v.flashOrb(x0, y0, 40, lk.pal.mid, 0.3);
    } else if (p.kind === 'aoe') {
      v.flashOrb(p.x, p.y - 20, 50, lk.pal.mid, 0.3);
      if (p.move.type === 'Flying') windStorm(v, p.target.x >= p.x ? 1 : -1, 1.3, 0.9);
      if (p.move.type === 'Ground' || p.move.type === 'Rock') {
        v.requestShake(12);
        crackRing(v, p.x, p.y);
      }
    }
  }

  beamOrigin(p: ProjLike): [number, number, number, number] {
    const ox = p.owner.x;
    const oy = p.owner.y - 14;
    const dx = p.x - ox;
    const dy = p.y - oy;
    const d = Math.hypot(dx, dy) || 1;
    return [ox + (dx / d) * 18, oy + (dy / d) * 18, dx / d, dy / d];
  }

  tick(p: ProjLike, dt: number) {
    const s = this.sig(p.move);
    if (s?.tick?.(this, p, dt)) return;
    const lk = look(p.move.type);
    const v = this.v;
    switch (p.kind) {
      case 'projectile':
        if (!p.hit) {
          lk.trail(v, p.x, p.y, p.vx, p.vy, dt);
          this.pushTrail(p);
        }
        break;
      case 'beam': {
        if (p.t / p.life < 0.75) {
          const [x0, y0] = this.beamOrigin(p);
          lk.beamTick(v, x0, y0, p.x, p.y, dt);
        }
        break;
      }
      case 'aoe':
        if (p.radius < 258) lk.aoeTick(v, p.x, p.y, p.radius, dt);
        break;
      case 'rain':
        break;
    }
  }

  drawGround(p: ProjLike) {
    const s = this.sig(p.move);
    if (s?.drawGround?.(this, p)) return;
    const v = this.v;
    if (p.kind === 'aoe') {
      const k = clamp(p.t / p.life, 0, 1);
      look(p.move.type).aoe(v, p.x, p.y, p.radius, k, p.t);
    } else if (p.kind === 'rain' && p.t < p.delay) {
      const k = clamp(p.t / p.delay, 0, 1);
      const m = v.main;
      m.fillStyle = `rgba(0,0,0,${0.25 + 0.3 * k})`;
      m.beginPath();
      m.ellipse(p.x, p.y, 16 + 40 * k, 6 + 14 * k, 0, 0, TAU);
      m.fill();
    }
  }

  drawTop(p: ProjLike) {
    const s = this.sig(p.move);
    if (s?.drawTop?.(this, p)) return;
    const v = this.v;
    const lk = look(p.move.type);
    switch (p.kind) {
      case 'projectile':
        if (!p.hit) {
          if (lk.ribbon) this.ribbon(p, lk.pal);
          lk.orb(v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 13);
        }
        break;
      case 'beam': {
        const k = clamp(p.t / p.life, 0, 1);
        const [x0, y0] = this.beamOrigin(p);
        // extend quickly, hold, then thin out
        const ext = easeOut(clamp(p.t / 0.07, 0, 1));
        const x1 = x0 + (p.x - x0) * ext;
        const y1 = y0 + (p.y - y0) * ext;
        const w = BEAM_W * (k < 0.06 ? 0.6 + (k / 0.06) * 0.4 : 1) * (1 - Math.pow(k, 2.5));
        lk.beam(v, x0, y0, x1, y1, k, p.t, Math.max(0.5, w), p.id);
        break;
      }
      case 'rain': {
        if (p.t >= p.delay) break;
        const n = rainCount(p.move);
        for (let i = 0; i < n; i++) {
          const st = i * 0.06;
          const f = clamp((p.t - st) / Math.max(0.05, p.delay - st), 0, 1);
          if (f <= 0) continue;
          const ox = n > 1 ? (i - (n - 1) / 2) * 26 + ((i * 37) % 11) - 5 : 0;
          const oy = n > 1 ? ((i * 53) % 17) - 8 : 0;
          const drift = (1 - f) * (p.move.type === 'Dragon' || p.move.type === 'Fire' ? 220 : 0);
          lk.fall(v, p.x + ox + drift, p.y + oy - RAIN_H * (1 - f * f) - 14, f, i, p.t, p.id);
        }
        break;
      }
    }
  }

  // ───────────────────────── ribbons ─────────────────────────

  private trails = new Map<number, { xs: Float32Array; ys: Float32Array; n: number; head: number }>();

  /** Record the projectile's recent path (ring buffer, no per-frame allocation). */
  pushTrail(p: ProjLike) {
    let tr = this.trails.get(p.id);
    if (!tr) {
      if (this.trails.size > 48) this.trails.delete(this.trails.keys().next().value as number);
      tr = { xs: new Float32Array(RIB), ys: new Float32Array(RIB), n: 0, head: 0 };
      this.trails.set(p.id, tr);
    }
    tr.head = (tr.head + 1) % RIB;
    tr.xs[tr.head] = p.x;
    tr.ys[tr.head] = p.y;
    tr.n = Math.min(RIB, tr.n + 1);
  }

  /** Tapered glowing ribbon along the recorded path + a thin bright core. */
  ribbon(p: ProjLike, pal: { core: string; mid: string; edge: string }, width = 12) {
    const tr = this.trails.get(p.id);
    if (!tr || tr.n < 3) return;
    const g = this.v.g;
    const m = this.v.main;
    g.lineCap = m.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      const ctx = pass ? m : g;
      for (let i = 1; i < tr.n; i++) {
        const a = (tr.head - i + 1 + RIB) % RIB;
        const b = (tr.head - i + RIB) % RIB;
        const k = 1 - i / tr.n;
        ctx.globalAlpha = k * (pass ? 0.5 : 0.6);
        ctx.strokeStyle = pass ? pal.mid : i < tr.n * 0.4 ? pal.mid : pal.edge;
        ctx.lineWidth = pass ? Math.max(1, width * 0.2 * k) : width * (0.2 + 0.7 * k);
        ctx.beginPath();
        ctx.moveTo(tr.xs[a], tr.ys[a]);
        ctx.lineTo(tr.xs[b], tr.ys[b]);
        ctx.stroke();
      }
    }
    g.globalAlpha = m.globalAlpha = 1;
  }

  projEnd(p: ProjLike) {
    this.trails.delete(p.id);
    // fizzle / pop where a shot ends (hits also get the full impact via the hit event)
    const lk = look(p.move.type);
    this.v.flashOrb(p.x, p.y, 16, lk.pal.mid, 0.16);
    this.v.sparks(p.x, p.y, 6, lk.pal.mid, 200);
  }

  landed(p: ProjLike) {
    const s = this.sig(p.move);
    if (s?.landed?.(this, p)) return;
    look(p.move.type).land(this.v, p.x, p.y, 0.8 + Math.min(0.6, p.move.basePower / 200));
  }

  // ───────────────────────── event-driven ─────────────────────────

  impact(x: number, y: number, m: MoveInfo, o: ImpactOpts) {
    const v = this.v;
    const feetY = o.feetY ?? y + 22;
    const ang = o.ang ?? 0;
    let power = o.power;
    const s = this.sig(m);
    if (s?.impact?.(this, x, y, m, o)) return;
    const lk = look(m.type);
    if ((o.eff ?? 1) > 1) {
      // super effective: bigger, more saturated, a second ring
      power *= 1.15;
      v.ring(x, y, 10, 90 + power * 40, 0.35, lk.pal.edge, 9, { squash: 1, delay: 0.03 });
      v.flashOrb(x, y, 60 + power * 20, lk.pal.edge, 0.3);
    }
    if ((o.eff ?? 1) < 1) power *= 0.8;
    // flooded arena: Water moves hit with a much bigger splash
    if (m.type === 'Water' && v.env.flood > 0.5) {
      power *= 1.3;
      this.splash(x, feetY, 1.2);
    }
    lk.impact(v, x, y, ang, power, feetY);
    if (o.crit) {
      v.rays(x, y, 16, 120 + power * 40, '#ffffff', 0.25, 6);
      v.flashOrb(x, y, 90, lighten(lk.pal.mid, 0.4), 0.3);
    }
    if (m.drain && o.from) drainMotes(v, x, y, o.from.x, o.from.y - 24, m.type === 'Bug' ? '#d8ff6a' : '#7dffb0');
  }

  residual(x: number, y: number, reason: string, frac: number) {
    const v = this.v;
    const r = reason.toLowerCase();
    if (r.includes('burn')) v.emit({ x, y, n: 12, shape: S.FLAME, ramp: ramp('#fff0a0', '#ff8a1a', '#c02a0a'), speed: [20, 90], life: [0.3, 0.6], size: [6, 10], grow: 0.3, g: -200, layer: L.GLOW, flags: F.ORIENT });
    else if (r.includes('poison') || r.includes('sludge')) v.emit({ x, y, n: 10, shape: S.BUBBLE, ramp: ramp('#c070f0'), speed: [20, 90], life: [0.4, 0.8], size: [2, 5], up: -40, drag: 2, layer: L.MAIN });
    else if (r.includes('sand')) v.emit({ x, y, n: 10, shape: S.DOT, ramp: ramp('#d9b77a'), speed: [100, 260], dir: 0, spread: 0.4, life: [0.3, 0.6], size: [1.5, 2.5], layer: L.MAIN });
    else if (r.includes('seed')) {
      v.emit({ x, y, n: 10, shape: S.LEAF, ramp: ramp('#6cc24a'), speed: [30, 120], life: [0.5, 0.9], size: [3, 5], spin: 8, drag: 2, layer: L.MAIN });
      v.emit({ x, y, n: 8, shape: S.MOTE, ramp: ramp('#7dffb0'), speed: [10, 60], life: [0.6, 1], size: [2, 3], up: -50, layer: L.GLOW });
    } else v.emit({ x, y, n: 8, shape: S.MOTE, ramp: ramp('#ff9a9a'), speed: [40, 140], life: [0.3, 0.5], size: [2, 3], layer: L.GLOW });
    v.flashOrb(x, y, 14 + frac * 30, '#ff8080', 0.18);
  }

  heal(x: number, y: number, top: number) {
    const v = this.v;
    v.pillar(x, y, 22, top + 50, '#7dffb0', 0.7, 0, 0.2);
    v.emit({ x, y: y - top * 0.3, n: 18, shape: S.MOTE, ramp: ramp('#c8ffd8', '#7dffb0'), speed: [5, 30], life: [0.7, 1.2], size: [2.5, 4], r: 26, squash: 0.6, up: -70, layer: L.GLOW, flags: F.FADEIN });
    v.emit({ x, y: y - top * 0.3, n: 6, shape: S.STAR4, ramp: ramp('#ffffff', '#7dffb0'), speed: [5, 20], life: [0.6, 1], size: [4, 7], r: 24, up: -50, layer: L.GLOW, flags: F.FLICKER });
    // floating plus signs
    for (let i = 0; i < 4; i++) {
      const ox = rr(-24, 24);
      const st = rr(0, 0.3);
      v.fx(EL.TOP, 0.8, (k) => {
        const a = bell(k);
        const px = x + ox;
        const py = y - top * 0.4 - k * 50;
        const m = v.main;
        m.globalAlpha = a;
        m.fillStyle = '#e8fff0';
        m.fillRect(px - 5, py - 1.5, 10, 3);
        m.fillRect(px - 1.5, py - 5, 3, 10);
        v.sprite(v.g, S.GLOW, '#7dffb0', px, py, 10, 0, a);
      }, st);
    }
    v.ring(x, y, 6, 50, 0.6, '#7dffb0', 4, { layer: EL.GROUND });
  }

  boost(x: number, y: number, top: number, amount: number) {
    const v = this.v;
    const up = amount > 0;
    const col = up ? '#ff7a3d' : '#4aa8ff';
    const n = 6 + Math.min(3, Math.abs(amount)) * 4;
    for (let i = 0; i < n; i++) {
      const ox = rr(-26, 26);
      v.p({
        x: x + ox, y: up ? y + rr(-4, 6) : y - top - rr(0, 20), vx: 0, vy: up ? -rr(90, 150) : rr(90, 150),
        life: rr(0.6, 0.9), size: rr(5, 8), rot: up ? 0 : Math.PI, shape: S.ARROW, ramp: ramp(col), layer: L.MAIN, flags: F.FADEIN, delay: rr(0, 0.35),
      });
      v.p({ x: x + ox, y: up ? y : y - top, vx: 0, vy: up ? -200 : 200, life: 0.35, size: 4, shape: S.STREAK, ramp: ramp('#ffffff', col), layer: L.GLOW, flags: F.STRETCH, delay: rr(0, 0.3) });
    }
    v.ring(x, y, 8, 46, 0.5, col, 5, { layer: EL.GROUND });
    v.ring(x, y, 8, 46, 0.5, col, 4, { layer: EL.GROUND, delay: 0.15 });
    v.pillar(x, y, 18, top + 30, col, 0.45, 0, 0.15);
  }

  statusOn(x: number, y: number, top: number, st: StatusId) {
    const v = this.v;
    const cy = y - top * 0.5;
    switch (st) {
      case 'brn':
        v.emit({ x, y: cy, n: 24, shape: S.FLAME, ramp: ramp('#fff0a0', '#ff8a1a', '#c02a0a'), speed: [40, 160], life: [0.4, 0.7], size: [8, 13], grow: 0.3, g: -260, r: 14, layer: L.GLOW, flags: F.ORIENT });
        v.flashOrb(x, cy, 40, '#ff6a2a', 0.3);
        break;
      case 'par':
        for (let i = 0; i < 4; i++) {
          const seed = (rnd() * 1e6) | 0;
          const a = (i / 4) * TAU;
          v.fx(EL.TOP, 0.3, (k, t) => bolt(v.main, v.g, x, cy, x + Math.cos(a) * 40, cy + Math.sin(a) * 32, { seed: seed + Math.floor(t * 30), color: '#fff15a', width: 2, depth: 4, branches: 1, alpha: 1 - k }), i * 0.05);
        }
        v.ring(x, y, 6, 50, 0.4, '#ffe24a', 5, { layer: EL.GROUND });
        break;
      case 'psn':
      case 'tox':
        v.emit({ x, y: cy, n: 20, shape: S.BUBBLE, ramp: ramp(st === 'tox' ? '#a040e0' : '#c070f0'), speed: [20, 120], life: [0.5, 1], size: [3, 6], up: -50, drag: 2, layer: L.MAIN });
        v.emit({ x, y: cy, n: 6, shape: S.SMOKE, ramp: ramp('#7a3aa0'), speed: [10, 50], life: [0.8, 1.2], size: [10, 16], grow: 1.8, layer: L.MAIN, alpha: 0.5 });
        break;
      case 'slp':
        v.emit({ x, y: cy, n: 8, shape: S.SMOKE, ramp: ramp('#aab4d8'), speed: [10, 40], life: [0.8, 1.2], size: [10, 14], grow: 1.6, layer: L.MAIN, alpha: 0.4 });
        this.zzz(x + 16, y - top - 6);
        break;
      case 'frz':
        v.emit({ x, y: cy, n: 14, shape: S.SHARD, ramp: ramp('#bff4ff'), speed: [80, 220], life: [0.4, 0.7], size: [4, 7], drag: 3, layer: L.MAIN, flags: F.ORIENT });
        v.flashOrb(x, cy, 50, '#9fe6ff', 0.35);
        v.decals.add('frost', x, y + 2, 1.1);
        break;
    }
  }

  private zzz(x: number, y: number) {
    const v = this.v;
    v.fx(EL.TOP, 1.6, (k) => {
      const m = v.main;
      const a = bell(k);
      const px = x + k * 18 + Math.sin(k * 8) * 4;
      const py = y - k * 34;
      m.save();
      m.globalAlpha = a;
      m.font = `bold ${tpx(10 + k * 8)}px "Pixelify Sans", monospace`;
      m.textAlign = 'center';
      m.textBaseline = 'middle';
      m.lineWidth = 4;
      m.strokeStyle = '#14101f';
      m.strokeText('z', px, py);
      m.fillStyle = '#dfe8ff';
      m.fillText('z', px, py);
      m.restore();
    });
  }

  private auraT = new Map<number, number>();
  /** Continuous status ambience (update pass). */
  statusAura(f: FighterLike & { uid?: number }, dt: number, top: number, asleep: boolean, frozen: boolean) {
    const v = this.v;
    if (asleep) {
      const key = f.uid ?? 0;
      const t = (this.auraT.get(key) ?? 0) - dt;
      if (t <= 0) {
        this.zzz(f.x + 14, f.y - top - 4);
        this.auraT.set(key, 0.75);
      } else this.auraT.set(key, t);
    }
    if (frozen && rnd() < dt * 6) v.p({ x: f.x + rr(-20, 20), y: f.y - rr(0, top), life: 0.4, size: rr(4, 7), shape: S.STAR4, ramp: ramp('#ffffff', '#bff4ff'), layer: L.GLOW });
    switch (f.status) {
      case 'brn':
        if (rnd() < dt * 9) v.p({ x: f.x + rr(-16, 16), y: f.y - rr(0, top * 0.7), vx: rr(-10, 10), vy: -rr(40, 80), g: -40, life: rr(0.4, 0.7), size: rr(4, 7), size1: 1, shape: S.FLAME, ramp: ramp('#fff0a0', '#ff8a1a', '#c02a0a'), layer: L.GLOW, flags: F.ORIENT });
        if (rnd() < dt * 6) v.p({ x: f.x + rr(-16, 16), y: f.y - rr(0, top), vx: rr(-20, 20), vy: -rr(30, 60), life: 0.9, size: 2, shape: S.MOTE, ramp: ramp('#ffb060'), layer: L.GLOW, flags: F.FLICKER });
        break;
      case 'par':
        if (rnd() < dt * 3.5) {
          const seed = (rnd() * 1e6) | 0;
          const a = rnd() * TAU;
          const cx = f.x + Math.cos(a) * 10;
          const cy = f.y - top * 0.5 + Math.sin(a) * 12;
          v.fx(EL.TOP, 0.12, (k) => bolt(v.main, v.g, cx, cy, cx + Math.cos(a) * 24, cy + Math.sin(a) * 20, { seed, color: '#fff15a', width: 1.6, depth: 3, branches: 1, alpha: 1 - k }));
        }
        break;
      case 'psn':
      case 'tox':
        if (rnd() < dt * 5) v.p({ x: f.x + rr(-14, 14), y: f.y - rr(0, top * 0.6), vx: rr(-8, 8), vy: -rr(20, 40), life: rr(0.6, 1), size: rr(2, 4), shape: S.BUBBLE, ramp: ramp(f.status === 'tox' ? '#a040e0' : '#c070f0'), layer: L.MAIN });
        break;
    }
  }

  ko(x: number, cy: number, feetY: number, typeCol: string) {
    const v = this.v;
    v.flashOrb(x, cy, 80, '#ffffff', 0.45);
    v.rays(x, cy, 18, 220, lighten(typeCol, 0.4), 0.4, 8);
    v.rays(x, cy, 10, 140, '#ffffff', 0.3, 5, 0.3, 0.05);
    v.ring(x, feetY, 12, 200, 0.6, '#ffffff', 10, { layer: EL.GROUND });
    v.ring(x, cy, 10, 120, 0.4, typeCol, 8, { squash: 1, delay: 0.05 });
    v.emit({ x, y: cy, n: 40, shape: S.STREAK, ramp: ramp('#ffffff', lighten(typeCol, 0.3)), speed: [200, 620], life: [0.4, 0.8], size: [3, 5], drag: 2, layer: L.GLOW, flags: F.STRETCH | F.IMPORTANT });
    v.emit({ x, y: cy, n: 18, shape: S.STAR4, ramp: ramp('#ffffff'), speed: [80, 300], life: [0.5, 1], size: [4, 9], drag: 2.5, layer: L.GLOW, flags: F.FLICKER | F.IMPORTANT });
    v.dust(x, feetY, 12, '#d8d0c0', 1.3);
    v.requestShake(14);
  }

  abilityPop(x: number, y: number, top: number, col: string) {
    const v = this.v;
    v.ring(x, y, 10, 60, 0.45, col, 5, { layer: EL.GROUND });
    v.pillar(x, y, 20, top + 30, col, 0.4);
    v.emit({ x, y: y - top * 0.5, n: 12, shape: S.STAR4, ramp: ramp('#ffffff', col), speed: [40, 160], life: [0.4, 0.7], size: [3, 6], drag: 3, layer: L.GLOW });
  }

  sendOutBurst(x: number, y: number, top: number) {
    const v = this.v;
    v.pillar(x, y, 26, top + 70, '#cfeaff', 0.45, 0, 0.08);
    v.ring(x, y, 10, 80, 0.45, '#ffffff', 6, { layer: EL.GROUND });
    v.emit({ x, y: y - top * 0.5, n: 22, shape: S.STAR4, ramp: ramp('#ffffff', '#bfe6ff'), speed: [80, 260], life: [0.4, 0.8], size: [3, 7], drag: 3, layer: L.GLOW, flags: F.FLICKER });
    v.emit({ x, y, n: 8, shape: S.SMOKE, ramp: ramp('#e8e8f0'), speed: [40, 120], life: [0.5, 0.9], size: [8, 12], grow: 1.8, squash: 0.4, drag: 3, layer: L.MAIN, alpha: 0.5 });
  }

  /** Hexagonal Protect shield (drawn over the fighter each frame while active). */
  shield(x: number, y: number, top: number, left: number) {
    const v = this.v;
    const g = v.g;
    const m = v.main;
    const t = v.time;
    const cy = y - top * 0.5;
    const R = Math.max(36, top * 0.75);
    const appear = clamp((1.1 - left) / 0.12, 0, 1);
    const fade = clamp(left / 0.2, 0, 1);
    const a = appear * fade;
    const sc = 0.6 + 0.4 * easeOut(appear);
    const RR = R * sc;
    // body
    v.sprite(g, S.GLOW, '#5fe8ff', x, cy, RR * 1.1, 0, 0.35 * a);
    m.save();
    m.globalAlpha = 0.18 * a;
    m.fillStyle = '#9ff0ff';
    m.beginPath();
    m.arc(x, cy, RR, 0, TAU);
    m.fill();
    m.clip();
    // hex lattice
    const hs = 9;
    m.globalAlpha = 0.5 * a;
    m.strokeStyle = '#d8fbff';
    m.lineWidth = 1;
    m.beginPath();
    for (let row = -6; row <= 6; row++) {
      for (let col = -6; col <= 6; col++) {
        const hx = x + col * hs * 1.5;
        const hy = cy + row * hs * 1.732 + (col & 1 ? hs * 0.866 : 0);
        if (Math.hypot(hx - x, hy - cy) > RR + hs) continue;
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * TAU;
          const px = hx + Math.cos(an) * hs;
          const py = hy + Math.sin(an) * hs;
          if (i === 0) m.moveTo(px, py);
          else m.lineTo(px, py);
        }
        m.closePath();
      }
    }
    m.stroke();
    // shimmer band sweeping across
    const sw = ((t * 1.6) % 2) - 0.5;
    const gr = m.createLinearGradient(x - RR, cy - RR, x + RR, cy + RR);
    gr.addColorStop(clamp(sw - 0.15, 0, 1), 'rgba(255,255,255,0)');
    gr.addColorStop(clamp(sw, 0, 1), 'rgba(255,255,255,0.8)');
    gr.addColorStop(clamp(sw + 0.15, 0, 1), 'rgba(255,255,255,0)');
    m.globalAlpha = 0.6 * a;
    m.fillStyle = gr;
    m.fillRect(x - RR, cy - RR, RR * 2, RR * 2);
    m.restore();
    g.globalAlpha = a;
    g.strokeStyle = '#5fe8ff';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(x, cy, RR, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
    m.globalAlpha = a;
    m.strokeStyle = '#ffffff';
    m.lineWidth = 1.5;
    m.beginPath();
    m.arc(x, cy, RR, 0, TAU);
    m.stroke();
    m.globalAlpha = 1;
  }

  /** Crystal shell over a frozen fighter. */
  iceShell(x: number, y: number, top: number) {
    const v = this.v;
    const m = v.main;
    const h = top + 8;
    const w = Math.max(26, top * 0.55);
    m.save();
    m.globalAlpha = 0.42;
    m.fillStyle = '#bff4ff';
    m.beginPath();
    m.moveTo(x - w, y + 2);
    m.lineTo(x - w * 1.05, y - h * 0.55);
    m.lineTo(x - w * 0.55, y - h);
    m.lineTo(x + w * 0.2, y - h * 1.05);
    m.lineTo(x + w * 0.95, y - h * 0.7);
    m.lineTo(x + w, y + 2);
    m.closePath();
    m.fill();
    m.globalAlpha = 0.85;
    m.strokeStyle = '#ffffff';
    m.lineWidth = 1.5;
    m.stroke();
    m.globalAlpha = 0.6;
    m.beginPath();
    m.moveTo(x - w * 0.55, y - h);
    m.lineTo(x - w * 0.2, y - h * 0.4);
    m.lineTo(x + w * 0.95, y - h * 0.7);
    m.moveTo(x - w * 0.2, y - h * 0.4);
    m.lineTo(x - w * 0.3, y + 2);
    m.stroke();
    m.fillStyle = '#ffffff';
    m.globalAlpha = 0.7;
    m.fillRect(x - w * 0.7, y - h * 0.75, 3, h * 0.3);
    m.restore();
    v.sprite(v.g, S.GLOW, '#9fe6ff', x, y - h * 0.5, w * 1.4, 0, 0.35);
  }

  // ───────────────────────── afterimages / clash ─────────────────────────

  private after = new Map<object, { start: number; color: string; dur: number }>();
  private afterBuf: { x: number; y: number; a: number }[] = Array.from({ length: 6 }, () => ({ x: 0, y: 0, a: 0 }));

  /** 4-6 translucent copies of the actor's own sprite orbit/flicker around it, then collapse in. */
  startAfterimages(actor: object, color: string, dur = 1.2) {
    this.after.set(actor, { start: this.v.time, color, dur });
  }

  /** Offsets + alpha for the afterimage copies of `actor` this frame (null when none). Reuses a buffer. */
  afterimages(actor: object): { list: { x: number; y: number; a: number }[]; n: number; color: string } | null {
    const st = this.after.get(actor);
    if (!st) return null;
    const age = this.v.time - st.start;
    if (age > st.dur) {
      this.after.delete(actor);
      return null;
    }
    const k = age / st.dur;
    const collapse = k > 0.75 ? easeOut((k - 0.75) / 0.25) : 0;
    const spread = easeOut(Math.min(1, k * 5)) * (1 - collapse);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU + age * 5;
      const o = this.afterBuf[i];
      o.x = Math.cos(ang) * 44 * spread;
      o.y = Math.sin(ang) * 18 * spread;
      o.a = (0.35 + 0.2 * Math.sin(age * 30 + i * 2)) * (1 - collapse * 0.7);
    }
    return { list: this.afterBuf, n, color: st.color };
  }

  /** A big splash on open water (flood events: KOs, belly flops, boosted Water moves). */
  splash(x: number, y: number, power = 1) {
    const v = this.v;
    v.emit({ x, y: y - 6, n: 40 * power, shape: S.DROP, ramp: ramp('#bfeaff'), speed: [80, 260 + 120 * power], dir: -Math.PI / 2, spread: 1.3, life: [0.6, 1.1], size: [3, 6], g: 900, up: -160 * power, layer: L.MAIN, flags: F.ORIENT | F.IMPORTANT });
    v.emit({ x, y, n: 10, shape: S.SMOKE, ramp: ramp('#f0faff'), speed: [40, 140], life: [0.8, 1.3], size: [10, 16], grow: 2, squash: 0.4, drag: 2, layer: L.MAIN, alpha: 0.7 });
    v.pillar(x, y, 18 * power, 90 * power, '#cfeaff', 0.45, 0, 0.06);
    for (let i = 0; i < 3; i++) v.ring(x, y, 6, (50 + i * 30) * power, 0.7 + i * 0.15, '#eaf8ff', 4, { layer: EL.GROUND, delay: i * 0.1 });
  }

  clash(x: number, y: number, typeA: string, typeB: string, winner: number | null) {
    clash(this.v, x, y, typeA, typeB, winner);
  }

  // ───────────────────────── Mega Evolution ─────────────────────────

  /** Rainbow keystone light + DNA-helix swirl wrapping the (white) sprite. Resolve comes ~0.75 s later. */
  megaStart(f: Actor, top: number) {
    const v = this.v;
    const cy = f.y - top * 0.5;
    const RAINBOW = ['#ff5a5a', '#ffb03a', '#fff05a', '#6aff7a', '#5ad8ff', '#8a6aff', '#ff6ae0'];
    v.screen.flash('#ffffff', 0.35, 2);
    v.screen.pulse('#c070ff', 0.9);
    // keystone: a rainbow star that blooms above, then streams down onto the body
    v.fx(EL.TOP, 0.75, (k, t) => {
      const a = bell(Math.min(1, k * 1.3));
      for (let i = 0; i < RAINBOW.length; i++) {
        const an = t * 3 + (i / RAINBOW.length) * TAU;
        v.sprite(v.g, S.STREAK, RAINBOW[i], f.x + Math.cos(an) * 18, cy - top * 0.9 + Math.sin(an) * 18, 26, an, a);
      }
      v.sprite(v.g, S.STAR4, '#ffffff', f.x, cy - top * 0.9, 26 + 10 * Math.sin(t * 20), t, a);
    });
    // DNA helix: two counter-rotating strands climbing around the body
    v.fx(EL.TOP, 0.85, (k, t) => {
      const a = bell(Math.min(1, k * 1.1));
      const H = top + 50;
      const R = Math.max(26, top * 0.5) * (1 - 0.35 * easeOut(k));
      for (let s = 0; s < 2; s++) {
        for (let j = 0; j < 14; j++) {
          const h = j / 13;
          const an = t * 7 + h * 7 + s * Math.PI;
          const x = f.x + Math.cos(an) * R;
          const y = f.y + 6 - h * H + Math.sin(an) * R * 0.25;
          const col = RAINBOW[(j + s * 3) % RAINBOW.length];
          v.sprite(v.g, S.SOFT, col, x, y, 6, 0, a * (Math.sin(an) > 0 ? 1 : 0.5));
          if (j % 3 === 0 && s === 0) {
            // rungs between the strands
            const x2 = f.x + Math.cos(an + Math.PI) * R;
            v.g.globalAlpha = a * 0.5;
            v.g.strokeStyle = '#ffffff';
            v.g.lineWidth = 1.5;
            v.g.beginPath();
            v.g.moveTo(x, y);
            v.g.lineTo(x2, f.y + 6 - h * H + Math.sin(an + Math.PI) * R * 0.25);
            v.g.stroke();
            v.g.globalAlpha = 1;
          }
        }
      }
    });
    for (let i = 0; i < RAINBOW.length; i++) {
      v.emit({ x: f.x, y: cy, n: 5, shape: S.STAR4, ramp: ramp('#ffffff', RAINBOW[i]), speed: [40, 120], life: [0.6, 1], size: [3, 6], r: 40, up: -40, drag: 2, layer: L.GLOW, flags: F.FLICKER | F.IMPORTANT, delay: [0, 0.5] });
    }
    v.pillar(f.x, f.y, 18, top + 120, '#e8d0ff', 0.7, 0, 0.2);
    glyphFx(v, f.x, f.y, 70, '#c070ff', 1.6, EL.GROUND);
  }

  megaResolve(f: Actor, top: number) {
    const v = this.v;
    const cy = f.y - top * 0.5;
    v.screen.impactFrame(0.22, 1.2);
    v.screen.flash('#ffffff', 0.7, 2.4);
    v.flashOrb(f.x, cy, 90, '#e8d0ff', 0.45);
    v.rays(f.x, cy, 20, 220, '#ffd0ff', 0.45, 9);
    v.ring(f.x, f.y, 14, 260, 0.7, '#ffffff', 12, { layer: EL.GROUND });
    v.ring(f.x, cy, 14, 160, 0.5, '#c070ff', 9, { squash: 1, delay: 0.04 });
    v.emit({ x: f.x, y: cy, n: 50, shape: S.STREAK, ramp: ramp('#ffffff', '#e0b0ff', '#8a6aff'), speed: [200, 640], life: [0.4, 0.8], size: [3, 5], drag: 2, layer: L.GLOW, flags: F.STRETCH | F.IMPORTANT });
    v.dust(f.x, f.y, 14, '#d8d0e8', 1.5);
    v.requestShake(16);
    v.decals.add('rune', f.x, f.y + 2, 1.6, '#c070ff', 10);
  }

  // ───────────────────────── status / self moves ─────────────────────────

  selfCast(f: Actor, m: MoveInfo, top: number) {
    const v = this.v;
    const pal = PAL[m.type] ?? PAL.Normal;
    if (m.heal || /^(recover|roost|synthesis|moonlight|morningsun|softboiled|slackoff|shoreup|milkdrink|rest|wish|healorder|junglehealing|lifedew|strengthsap)$/.test(m.id)) {
      this.heal(f.x, f.y, top);
      return;
    }
    if (m.weather) {
      // summon the weather: column of energy into the sky
      v.pillar(f.x, f.y, 24, 360, pal.mid, 0.6);
      v.flashOrb(f.x, f.y - top * 0.5, 50, pal.mid, 0.35);
      return;
    }
    // generic stat-up: aura column, rotating glyph, rising motes
    v.pillar(f.x, f.y, 26, top + 50, pal.mid, 0.6, 0, 0.2);
    glyphFx(v, f.x, f.y, 46, pal.mid, 0.9);
    v.emit({ x: f.x, y: f.y - top * 0.3, n: 20, shape: S.MOTE, ramp: ramp(pal.core, pal.mid), speed: [5, 30], life: [0.6, 1], size: [2.5, 4], r: 26, up: -80, layer: L.GLOW, flags: F.FADEIN });
  }

  fieldCast(f: Actor, a: ActionLike, m: MoveInfo, top: number) {
    const v = this.v;
    const pal = PAL[m.type] ?? PAL.Normal;
    if (m.weather) {
      this.selfCast(f, m, top);
      return;
    }
    const sx = f.x;
    const sy = f.y - top * 0.5;
    const tx = a.tx;
    const ty = a.ty - 24;
    const id = m.id;
    const travel = (life: number, draw: (x: number, y: number, k: number, t: number) => void, arc = 40) =>
      v.fx(EL.TOP, life, (k, t) => {
        const e = easeOut(k);
        draw(sx + (tx - sx) * e, sy + (ty - sy) * e - Math.sin(k * Math.PI) * arc, k, t);
      });
    if (id === 'willowisp') {
      for (let i = 0; i < 3; i++) {
        const ph = (i / 3) * TAU;
        v.fx(EL.TOP, 0.6, (k, t) => {
          const e = easeOut(k);
          const x = sx + (tx - sx) * e + Math.cos(t * 10 + ph) * 16;
          const y = sy + (ty - sy) * e + Math.sin(t * 10 + ph) * 10 - Math.sin(k * Math.PI) * 30;
          v.sprite(v.g, S.FLAME, '#6a8aff', x, y, 12, 0, 1);
          v.sprite(v.g, S.SOFT, '#a0c0ff', x, y, 8);
        });
      }
      v.fx(EL.TOP, 0.01, () => undefined, 0.6);
      return;
    }
    if (id === 'thunderwave' || id === 'glare' || id === 'nuzzle') {
      for (let i = 0; i < 3; i++) v.ring(sx, sy, 6, 60, 0.4, '#fff15a', 4, { squash: 0.9, delay: i * 0.08 });
      const seed = (rnd() * 1e6) | 0;
      v.fx(EL.TOP, 0.35, (k, t) => bolt(v.main, v.g, sx, sy, tx, ty, { seed: seed + Math.floor(t * 30), color: '#fff15a', width: 2.5, depth: 5, branches: 2, alpha: 1 - k }), 0.1);
      return;
    }
    if (/powder|spore/.test(id)) {
      const col = id === 'stunspore' ? '#ffe24a' : id === 'poisonpowder' ? '#c070f0' : id === 'spore' ? '#d8a070' : '#a8e080';
      travel(0.45, (x, y) => v.emit({ x, y, n: 3, shape: S.DOT, ramp: ramp(col), speed: [10, 40], life: [0.8, 1.4], size: [1.2, 2], g: 20, layer: L.MAIN }), 20);
      v.emit({ x: tx, y: ty - 20, n: 40, shape: S.DOT, ramp: ramp(col), speed: [10, 60], life: [1, 1.6], size: [1.2, 2.2], g: 25, r: 30, layer: L.MAIN, delay: [0.35, 0.6] });
      return;
    }
    if (id === 'leechseed') {
      for (let i = 0; i < 3; i++) {
        v.fx(EL.TOP, 0.55, (k, t) => {
          const e = easeOut(k);
          const x = sx + (tx + (i - 1) * 16 - sx) * e;
          const y = sy + (ty - sy) * e - Math.sin(k * Math.PI) * 70;
          v.sprite(v.main, S.SEED, '#9a7a30', x, y, 6, t * 10);
        }, i * 0.06);
      }
      return;
    }
    if (/stealthrock|spikes|toxicspikes|stickyweb|ceaselessedge|stoneaxe/.test(id)) {
      const isRock = id === 'stealthrock';
      for (let i = 0; i < 5; i++) {
        const px = tx + rr(-90, 90);
        const py = a.ty + rr(-40, 40);
        v.fx(EL.TOP, 0.6, (k, t) => {
          const e = easeOut(k);
          const x = sx + (px - sx) * e;
          const y = sy + (py - sy) * e - Math.sin(k * Math.PI) * 90;
          v.sprite(v.main, isRock ? S.ROCK : S.SPIKE, isRock ? '#a89870' : id === 'toxicspikes' ? '#a050d0' : '#9ab0c4', x, y, 7, t * 8);
        }, i * 0.05);
        v.fx(EL.GROUND, 0.01, () => v.decals.add(isRock ? 'rubble' : 'stain', px, py, 0.5, isRock ? '#a89870' : '#606878', 14), 0.6 + i * 0.05);
      }
      return;
    }
    if (id === 'toxic') {
      travel(0.45, (x, y) => v.emit({ x, y, n: 2, shape: S.BUBBLE, ramp: ramp('#a040e0'), speed: [10, 40], life: [0.4, 0.7], size: [3, 5], layer: L.MAIN }), 10);
      return;
    }
    // generic: a coloured mote travels to the foe and pops
    travel(0.4, (x, y, k) => {
      v.sprite(v.g, S.SOFT, pal.mid, x, y, 12, 0, 1 - k * 0.3);
      v.sprite(v.main, S.SOFT, '#ffffff', x, y, 4);
    });
    v.fx(EL.TOP, 0.01, () => v.flashOrb(tx, ty, 30, pal.mid, 0.25), 0.4);
  }
}

function rainCount(m: MoveInfo) {
  if (m.type === 'Rock') return 4;
  if (m.type === 'Ice' || m.type === 'Steel') return 3;
  if (m.type === 'Dragon' || m.type === 'Fire') return 2;
  if (m.type === 'Electric' || m.type === 'Flying' || m.type === 'Psychic') return 1;
  return 2;
}

export function drainMotes(v: Vfx, x: number, y: number, tx: number, ty: number, col: string) {
  for (let i = 0; i < 10; i++) {
    const ox = rr(-20, 20);
    const oy = rr(-20, 20);
    const arc = rr(-60, 60);
    v.fx(EL.TOP, 0.6, (k) => {
      const e = easeOut(k);
      const px = x + ox + (tx - x - ox) * e + Math.sin(k * Math.PI) * arc * 0.3;
      const py = y + oy + (ty - y - oy) * e - Math.sin(k * Math.PI) * Math.abs(arc);
      v.sprite(v.g, S.SOFT, col, px, py, 6, 0, 1 - k * 0.5);
    }, i * 0.04 + 0.1);
  }
}

/** Arena-wide crack ring for quakes: dark fissures radiating out + crack decals. */
export function crackRing(v: Vfx, x: number, y: number, scale = 1) {
  // one big fault pattern splitting out from the epicentre, then broken plates where the wave lands
  v.decals.add('fissure', x, y + 2, 1.05 * scale, '#000000', 10);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rr(-0.4, 0.4);
    const d = rr(150, 240) * scale;
    v.fx(EL.GROUND, 0.01, () => v.decals.add('crater', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, rr(0.55, 0.8), '#000000', 9), d / 600);
  }
}
