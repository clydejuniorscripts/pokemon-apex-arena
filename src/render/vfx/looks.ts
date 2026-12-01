// Per-type signature looks. Each type gets a palette plus overrides of the generic look for:
// projectile head + trail, impact burst + decal, beam body, aoe front, falling (rain) object + landing,
// charge aura and melee swipe. Everything is drawn into the main ctx (crisp) and/or the glow ctx (bloom).

import type { TypeName } from '../../types';
import { EL, F, L, S, type Vfx, ramp } from './index';
import { bolt } from './lightning';
import { TAU, bell, darken, easeOut, hexA, lighten, noise1, rnd, rr } from './util';

export interface Pal {
  core: string;
  mid: string;
  edge: string;
  dark: string;
}

export interface Look {
  pal: Pal;
  /** draw a glowing ribbon behind projectiles (off for rocks, mud, sludge, swarms, shadows) */
  ribbon: boolean;
  /** projectile head; r ≈ 10 */
  orb(v: Vfx, x: number, y: number, ang: number, t: number, id: number, r: number): void;
  trail(v: Vfx, x: number, y: number, vx: number, vy: number, dt: number): void;
  impact(v: Vfx, x: number, y: number, ang: number, power: number, feetY: number): void;
  /** beam body, k = 0..1 over the beam life, w = width */
  beam(v: Vfx, x0: number, y0: number, x1: number, y1: number, k: number, t: number, w: number, id: number): void;
  beamTick(v: Vfx, x0: number, y0: number, x1: number, y1: number, dt: number): void;
  aoe(v: Vfx, x: number, y: number, R: number, k: number, t: number): void;
  aoeTick(v: Vfx, x: number, y: number, R: number, dt: number): void;
  /** falling rain object, fall = 0 (top) .. 1 (landed) */
  fall(v: Vfx, x: number, y: number, fall: number, i: number, t: number, id: number): void;
  land(v: Vfx, x: number, y: number, power: number): void;
  /** charge-up emission around a body (x, feet y, body top height) */
  aura(v: Vfx, x: number, y: number, top: number, dt: number, k: number): void;
  swipe(v: Vfx, x: number, y: number, ang: number, top: number): void;
}

export const PAL: Record<string, Pal> = {
  Normal: { core: '#ffffff', mid: '#efe9dc', edge: '#bdb6a6', dark: '#6a665c' },
  Fire: { core: '#fff3b0', mid: '#ffae2a', edge: '#ff4a12', dark: '#8a1a06' },
  Water: { core: '#eafaff', mid: '#5ac8ff', edge: '#1f6fe0', dark: '#0b2d7a' },
  Electric: { core: '#ffffff', mid: '#fff15a', edge: '#ffc400', dark: '#8a6a00' },
  Grass: { core: '#eaffc8', mid: '#8fe04a', edge: '#3fa129', dark: '#1b5a12' },
  Ice: { core: '#ffffff', mid: '#c4f6ff', edge: '#5fd8f5', dark: '#1e7fa8' },
  Fighting: { core: '#fff2d0', mid: '#ffb050', edge: '#ff7000', dark: '#8a3a00' },
  Poison: { core: '#f2c8ff', mid: '#c070f0', edge: '#8a3ac8', dark: '#3c0f5a' },
  Ground: { core: '#fff0c8', mid: '#e0b070', edge: '#a8742e', dark: '#5a3a14' },
  Flying: { core: '#ffffff', mid: '#dcefff', edge: '#9cc8f5', dark: '#4a7ab0' },
  Psychic: { core: '#fff0f8', mid: '#ff8ac8', edge: '#ef4179', dark: '#7a1040' },
  Bug: { core: '#f4ffc0', mid: '#cde84a', edge: '#91a119', dark: '#4a5a08' },
  Rock: { core: '#fff4d8', mid: '#d8cca0', edge: '#a89870', dark: '#5a4c30' },
  Ghost: { core: '#f0d8ff', mid: '#a070e0', edge: '#6a3aa8', dark: '#1e0c30' },
  Dragon: { core: '#eef2ff', mid: '#8aa0ff', edge: '#5a5cf0', dark: '#24127a' },
  Dark: { core: '#e6d8ff', mid: '#9a7ac0', edge: '#4a3060', dark: '#0e0812' },
  Steel: { core: '#ffffff', mid: '#e2ecf4', edge: '#9ab0c4', dark: '#46586a' },
  Fairy: { core: '#ffffff', mid: '#ffc4ee', edge: '#ff7ad8', dark: '#a0307a' },
};

const foamColor = '#e8fbff';

// ───────────────────────── generic look ─────────────────────────

function base(p: Pal): Look {
  const glowR = ramp(p.core, p.mid, p.edge);
  const moteR = ramp(p.mid);
  return {
    pal: p,
    ribbon: true,
    orb(v, x, y, _ang, t, _id, r) {
      const pulse = 1 + 0.12 * Math.sin(t * 30);
      v.sprite(v.g, S.GLOW, p.edge, x, y, r * 2.4 * pulse, 0, 0.9);
      v.spriteAdd(S.SOFT, p.mid, x, y, r * 1.2 * pulse, 0, 0.9);
      v.sprite(v.main, S.SOFT, p.core, x, y, r * 0.55);
    },
    trail(v, x, y, vx, vy, dt) {
      if (rnd() < dt * 50)
        v.p({ x: x + rr(-3, 3), y: y + rr(-3, 3), vx: -vx * 0.08 + rr(-20, 20), vy: -vy * 0.08 + rr(-20, 20), life: rr(0.2, 0.4), size: rr(4, 7), size1: 1, shape: S.SOFT, ramp: glowR, layer: L.GLOW });
      if (rnd() < dt * 30)
        v.p({ x, y, vx: rr(-60, 60), vy: rr(-60, 60), drag: 3, life: rr(0.3, 0.5), size: 2.5, shape: S.MOTE, ramp: moteR, layer: L.GLOW, flags: F.FLICKER });
    },
    impact(v, x, y, ang, power) {
      v.flashOrb(x, y, 26 + power * 30, p.mid, 0.28);
      v.rays(x, y, 10, 40 + power * 50, p.mid, 0.22, 5);
      v.sparks(x, y, Math.round(10 + power * 12), p.mid, 380, ang, 1.1, 0, 0.4);
    },
    beam(v, x0, y0, x1, y1, k, t, w) {
      beamCore(v, x0, y0, x1, y1, w, p, k, t);
    },
    beamTick(v, x0, y0, x1, y1, dt) {
      alongBeam(v, x0, y0, x1, y1, dt * 60, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-60, 60), vy: ny * rr(-60, 60), drag: 2, life: rr(0.2, 0.4), size: rr(2, 4), shape: S.MOTE, ramp: moteR, layer: L.GLOW }));
    },
    aoe(v, x, y, R, k, t) {
      aoeRing(v, x, y, R, k, t, p);
    },
    aoeTick(v, x, y, R, dt) {
      aroundRing(v, x, y, R, dt * 70, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: nx * rr(40, 120), vy: ny * rr(20, 60) - rr(30, 90), drag: 2, life: rr(0.25, 0.5), size: rr(3, 6), size1: 1, shape: S.SOFT, ramp: glowR, layer: L.GLOW }));
    },
    fall(v, x, y, _fall, i, t) {
      v.sprite(v.g, S.STREAK, p.mid, x, y - 34, 30, Math.PI / 2, 0.8);
      v.spriteAdd(S.STREAK, p.core, x, y - 22, 18, Math.PI / 2, 0.7);
      this.orb(v, x, y, Math.PI / 2, t, i, 13);
    },
    land(v, x, y, power) {
      v.flashOrb(x, y - 10, 30 + power * 24, p.mid, 0.3);
      v.ring(x, y, 8, 70 + power * 30, 0.4, p.mid, 6, { layer: EL.GROUND });
      v.sparks(x, y - 6, 14, p.mid, 300, -Math.PI / 2, 1.2, 600, 0.45);
      v.dust(x, y, 5, lighten(p.dark, 0.5), 0.8);
    },
    aura(v, x, y, top, dt, k) {
      // motes converge into the body
      if (rnd() < dt * (20 + 40 * k)) {
        const a = rnd() * TAU;
        const d = rr(40, 80);
        const cx = x;
        const cy = y - top * 0.5;
        v.p({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.7, vx: -Math.cos(a) * d * 2.6, vy: -Math.sin(a) * d * 1.8, life: 0.38, size: rr(2, 4), size1: 1, shape: S.MOTE, ramp: moteR, layer: L.GLOW, flags: F.FADEIN });
      }
    },
    swipe(v, x, y, ang, top) {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5 + Math.sin(ang) * 8, ang, 30, p.mid, 0.22, 9);
    },
  };
}

// ───────────────────────── shared drawing helpers ─────────────────────────

/** Layered beam: soft outer glow, coloured body, white-hot core, with a little wobble. */
export function beamCore(v: Vfx, x0: number, y0: number, x1: number, y1: number, w: number, p: Pal, k: number, t: number, wobble = 0.12) {
  const g = v.g;
  const m = v.main;
  const ww = w * (1 + wobble * Math.sin(t * 60));
  g.lineCap = 'round';
  g.globalAlpha = 0.55;
  g.strokeStyle = p.edge;
  g.lineWidth = ww * 2.6;
  strokeLine(g, x0, y0, x1, y1);
  g.globalAlpha = 1;
  g.strokeStyle = p.mid;
  g.lineWidth = ww * 1.2;
  strokeLine(g, x0, y0, x1, y1);
  m.lineCap = 'round';
  m.globalAlpha = 0.95 * (1 - k * 0.5);
  m.strokeStyle = p.core;
  m.lineWidth = Math.max(1.5, ww * 0.42);
  strokeLine(m, x0, y0, x1, y1);
  m.globalAlpha = 1;
  // energy pulses racing down the beam + a darker edge seam for definition
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len > 1) {
    const dx = (x1 - x0) / len;
    const dy = (y1 - y0) / len;
    const a = 1 - k * 0.7;
    for (let d = (t * 900) % 56; d < len; d += 56) {
      v.spriteAdd(S.STREAK, p.core, x0 + dx * d, y0 + dy * d, ww * 1.5, Math.atan2(dy, dx), a * 0.8);
    }
    m.globalAlpha = 0.35 * a;
    m.strokeStyle = p.dark;
    m.lineWidth = 1;
    const nx = -dy * ww * 0.62;
    const ny = dx * ww * 0.62;
    strokeLine(m, x0 + nx, y0 + ny, x1 + nx, y1 + ny);
    strokeLine(m, x0 - nx, y0 - ny, x1 - nx, y1 - ny);
    m.globalAlpha = 1;
  }
  // muzzle + end glows
  v.sprite(g, S.GLOW, p.mid, x0, y0, Math.min(40, ww * 2.4));
  v.sprite(g, S.SOFT, p.mid, x1, y1, Math.min(44, ww * 2.4) * (1 + 0.2 * Math.sin(t * 40)));
}

export function strokeLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Call fn at ~n random points along a segment with the segment's unit normal. */
export function alongBeam(v: Vfx, x0: number, y0: number, x1: number, y1: number, n: number, fn: (x: number, y: number, nx: number, ny: number, k: number) => void) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  let c = n * v.quality;
  while (c > 0) {
    if (c < 1 && rnd() > c) break;
    const k = rnd();
    fn(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, nx, ny, k);
    c--;
  }
}

/** Call fn at ~n random points on a floor ellipse with the outward normal. */
export function aroundRing(v: Vfx, x: number, y: number, R: number, n: number, fn: (x: number, y: number, nx: number, ny: number) => void) {
  let c = n * v.quality;
  while (c > 0) {
    if (c < 1 && rnd() > c) break;
    const a = rnd() * TAU;
    fn(x + Math.cos(a) * R, y + Math.sin(a) * R * 0.6, Math.cos(a), Math.sin(a) * 0.6);
    c--;
  }
}

export function aoeRing(v: Vfx, x: number, y: number, R: number, k: number, _t: number, p: Pal, width = 14) {
  const a = 1 - k;
  const g = v.g;
  g.globalAlpha = a;
  g.strokeStyle = p.edge;
  g.lineWidth = width * 2 * a + 2;
  g.beginPath();
  g.ellipse(x, y, Math.max(1, R), Math.max(1, R * 0.6), 0, 0, TAU);
  g.stroke();
  g.strokeStyle = p.mid;
  g.lineWidth = width * a + 1;
  g.stroke();
  const m = v.main;
  m.globalAlpha = a * 0.25;
  const gr = m.createRadialGradient(x, y, R * 0.4, x, y, Math.max(1, R));
  gr.addColorStop(0, hexA(p.mid, 0));
  gr.addColorStop(1, hexA(p.mid, 0.9));
  m.fillStyle = gr;
  m.beginPath();
  m.ellipse(x, y, Math.max(1, R), Math.max(1, R * 0.6), 0, 0, TAU);
  m.fill();
  m.globalAlpha = a;
  m.strokeStyle = p.core;
  m.lineWidth = Math.max(1, width * 0.3 * a);
  m.stroke();
  m.globalAlpha = 1;
  g.globalAlpha = 1;
}

/** Draws a crescent of colour (Dark/Flying slashes) directly. */
function crescent(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, ang: number, fill: string, thick = 0.35) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.arc(-r * thick, 0, r * 0.92, Math.PI * 0.45, -Math.PI * 0.45, true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ───────────────────────── the 18 types ─────────────────────────

function make(): Record<string, Look> {
  const L_: Record<string, Look> = {};
  for (const k of Object.keys(PAL)) L_[k] = base(PAL[k]);

  // FIRE — layered flame licks, flickering ember trail, smoke, scorch marks
  {
    const p = PAL.Fire;
    const flameR = ramp('#fff2b0', '#ffc838', '#ff8a1a', '#f04a12', '#b0200a', '#3a1a14');
    const emberR = ramp('#ffe08a', '#ff8a2a', '#ff4a12');
    const smokeR = ramp('#3a302c');
    const o = L_.Fire;
    o.orb = (v, x, y, ang, t, id, r) => {
      // three tongues of flame trailing the head
      for (let i = 0; i < 3; i++) {
        const f = Math.sin(t * 25 + i * 2 + id) * 0.18;
        const L = r * (2.4 - i * 0.5);
        v.spriteAdd(S.FLAME, i === 0 ? p.edge : i === 1 ? p.mid : p.core, x - Math.cos(ang) * L * 0.4, y - Math.sin(ang) * L * 0.4, L, ang - Math.PI / 2 + f, 0.95);
      }
      v.sprite(v.g, S.GLOW, p.edge, x, y, r * 1.7);
      v.sprite(v.main, S.SOFT, '#fff6d0', x, y, r * 0.5);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      const n = dt * 90;
      for (let i = 0; i < n; i++)
        v.p({ x: x + rr(-5, 5), y: y + rr(-5, 5), vx: -vx * 0.15 + rr(-30, 30), vy: -vy * 0.15 + rr(-30, 10), g: -120, drag: 2, life: rr(0.25, 0.45), size: rr(7, 13), size1: 2, rot: rnd() * TAU, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 });
      if (rnd() < dt * 40) v.p({ x, y, vx: rr(-50, 50), vy: rr(-80, -20), g: -40, life: rr(0.5, 0.9), size: 2, shape: S.MOTE, ramp: emberR, layer: L.GLOW, flags: F.FLICKER });
      if (rnd() < dt * 12) v.p({ x, y, vx: -vx * 0.05, vy: -40, drag: 1, life: 0.8, size: 6, size1: 16, shape: S.SMOKE, ramp: smokeR, layer: L.MAIN, alpha: 0.35 });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 34 + power * 30, p.mid, 0.3);
      v.emit({ x, y, n: 26 + power * 20, shape: S.FLAME, ramp: flameR, speed: [60, 260 * power + 80], life: [0.3, 0.6], size: [8, 16], grow: 0.3, g: -260, drag: 2.5, layer: L.MAIN, flags: F.ORIENT });
      v.emit({ x, y, n: 18, shape: S.MOTE, ramp: emberR, speed: [120, 380], life: [0.5, 1.1], size: [2, 3], g: 220, drag: 1, layer: L.GLOW, flags: F.FLICKER, up: -80 });
      v.emit({ x, y, n: 6, shape: S.SMOKE, ramp: smokeR, speed: [20, 60], life: [0.8, 1.4], size: [10, 16], grow: 2, up: -40, drag: 1, layer: L.MAIN, alpha: 0.45 });
      v.ring(x, feetY, 10, 60 + power * 40, 0.35, p.edge, 7, { layer: EL.GROUND });
      v.decals.add('scorch', x + Math.cos(ang) * 8, feetY + 2, 0.8 + power * 0.5);
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 120, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-80, 80), vy: ny * rr(-80, 80) - 40, g: -200, drag: 2, life: rr(0.25, 0.45), size: rr(7, 12), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 }));
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 160, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: nx * 40, vy: ny * 20 - rr(60, 160), g: -100, drag: 1, life: rr(0.3, 0.55), size: rr(8, 14), size1: 3, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 }));
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (30 + k * 60))
        v.p({ x: x + rr(-18, 18), y: y - rr(0, top * 0.8), vx: rr(-15, 15), vy: rr(-120, -60), g: -60, life: rr(0.3, 0.55), size: rr(6, 11), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 });
    };
    o.land = (v, x, y, power) => {
      o.impact(v, x, y - 14, -Math.PI / 2, power, y);
      v.decals.add('crater', x, y, 0.8);
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 32, p.edge, 0.26, 12);
      o.aura(v, x + Math.cos(ang) * 28, y, top, 0.2, 1);
    };
  }

  // WATER — droplet streams, splash crowns, foam rings, puddles
  {
    const p = PAL.Water;
    const dropR = ramp('#9fe0ff');
    const foamR = ramp('#eafcff');
    const bubR = ramp('#8fd8ff');
    const o = L_.Water;
    o.orb = (v, x, y, ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.4, 0, 0.8);
      const sq = 1 + 0.15 * Math.sin(t * 22);
      v.sprite(v.main, S.BUBBLE, p.mid, x, y, r * 1.15, ang, 1, sq, 2 - sq);
      v.sprite(v.main, S.SOFT, '#ffffff', x - r * 0.25, y - r * 0.3, r * 0.45, 0, 0.9);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 60) v.p({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: -vx * 0.1 + rr(-40, 40), vy: -vy * 0.1 + rr(-60, 10), g: 600, life: rr(0.3, 0.55), size: rr(2.5, 4.5), shape: S.DROP, ramp: dropR, layer: L.MAIN, flags: F.ORIENT });
      if (rnd() < dt * 25) v.p({ x, y, vx: rr(-20, 20), vy: rr(-30, 0), drag: 2, life: 0.5, size: rr(2, 4), shape: S.BUBBLE, ramp: bubR, layer: L.MAIN });
      if (rnd() < dt * 40) v.p({ x, y, vx: -vx * 0.2, vy: -vy * 0.2, life: 0.25, size: 6, size1: 2, shape: S.SOFT, ramp: ramp(p.mid), layer: L.GLOW });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 24 + power * 22, p.mid, 0.22);
      // splash crown: droplets thrown up and out, falling back
      v.emit({ x, y, n: 30 + power * 24, shape: S.DROP, ramp: dropR, speed: [80, 260 + power * 120], dir: -Math.PI / 2, spread: 1.4, life: [0.5, 0.9], size: [2.5, 5], g: 900, layer: L.MAIN, flags: F.ORIENT, up: -120 });
      v.emit({ x, y, n: 10, shape: S.BUBBLE, ramp: bubR, speed: [30, 120], life: [0.4, 0.8], size: [2, 5], drag: 2, layer: L.MAIN });
      v.sparks(x, y, 10, p.mid, 360, ang, 0.9, 200, 0.35);
      v.ring(x, feetY, 6, 55 + power * 30, 0.45, foamColor, 5, { layer: EL.GROUND });
      v.ring(x, feetY, 4, 35 + power * 20, 0.6, foamColor, 3, { layer: EL.GROUND, delay: 0.1 });
      v.decals.add('puddle', x, feetY + 3, 0.7 + power * 0.4, '#3f8ae0');
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      // turbulent water jet: a wavy body plus the regular layered core
      beamCore(v, x0, y0, x1, y1, w, p, k, t, 0.2);
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = -(y1 - y0) / len;
      const ny = (x1 - x0) / len;
      const m = v.main;
      for (let s = 0; s < 2; s++) {
        m.strokeStyle = s ? '#ffffff' : p.mid;
        m.globalAlpha = s ? 0.7 : 0.85;
        m.lineWidth = s ? 2 : w * 0.5;
        m.beginPath();
        for (let i = 0; i <= 24; i++) {
          const kk = i / 24;
          const off = Math.sin(kk * 18 - t * 40 + s * 2) * w * 0.45 * Math.min(1, kk * 4);
          m.lineTo(x0 + (x1 - x0) * kk + nx * off, y0 + (y1 - y0) * kk + ny * off);
        }
        m.stroke();
      }
      m.globalAlpha = 1;
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 90, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-120, 120), vy: ny * rr(-120, 120) - 60, g: 700, life: rr(0.3, 0.5), size: rr(2, 4), shape: S.DROP, ramp: dropR, layer: L.MAIN, flags: F.ORIENT }));
      v.emit({ x: x1, y: y1, n: dt * 80, shape: S.DROP, ramp: dropR, speed: [100, 300], life: [0.3, 0.6], size: [2.5, 5], g: 800, up: -150, layer: L.MAIN, flags: F.ORIENT });
    };
    o.aoe = (v, x, y, R, k, t) => {
      aoeRing(v, x, y, R, k, t, p, 18);
      // foam crest
      const m = v.main;
      m.globalAlpha = 1 - k;
      m.strokeStyle = '#ffffff';
      m.setLineDash([6, 8]);
      m.lineDashOffset = -t * 60;
      m.lineWidth = 3;
      m.beginPath();
      m.ellipse(x, y, Math.max(1, R - 6), Math.max(1, (R - 6) * 0.6), 0, 0, TAU);
      m.stroke();
      m.setLineDash([]);
      m.globalAlpha = 1;
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 120, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: nx * rr(30, 90), vy: ny * 30 - rr(80, 220), g: 800, life: rr(0.35, 0.6), size: rr(2.5, 4.5), shape: S.DROP, ramp: dropR, layer: L.MAIN, flags: F.ORIENT }));
    };
    o.land = (v, x, y, power) => {
      o.impact(v, x, y - 10, -Math.PI / 2, power, y);
      v.pillar(x, y, 16, 120, p.mid, 0.35);
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 30) {
        const a = rnd() * TAU;
        v.p({ x: x + Math.cos(a) * 30, y: y - top * 0.5 + Math.sin(a) * 26, vx: -Math.sin(a) * 90, vy: Math.cos(a) * 70 - 30, drag: 1, life: 0.5, size: rr(2, 4), shape: S.BUBBLE, ramp: bubR, layer: L.MAIN });
      }
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 30, p.mid, 0.24, 10);
      v.emit({ x: x + Math.cos(ang) * 30, y: y - top * 0.5, n: 14, shape: S.DROP, ramp: dropR, speed: [80, 240], dir: ang, spread: 0.8, life: [0.3, 0.6], size: [2.5, 4], g: 800, layer: L.MAIN, flags: F.ORIENT });
    };
  }

  // ELECTRIC — branching lightning with glow, sparks arcing to the ground, white flash
  {
    const p = PAL.Electric;
    const sparkR = ramp('#ffffff', '#fff15a', '#ffc400');
    const o = L_.Electric;
    o.orb = (v, x, y, _ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.6 * (1 + 0.2 * Math.sin(t * 50)), 0, 0.9);
      v.sprite(v.main, S.SOFT, '#ffffff', x, y, r * 0.9);
      const seed = id * 31 + Math.floor(t * 24);
      for (let i = 0; i < 3; i++) {
        const a = ((seed * 1.37 + i * 2.1) % TAU);
        bolt(v.main, v.g, x, y, x + Math.cos(a) * r * 2.4, y + Math.sin(a) * r * 2.4, { seed: seed + i, color: p.mid, width: 1.6, depth: 3, branches: 0, jag: 0.3 });
      }
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 50) v.p({ x, y, vx: rr(-160, 160) - vx * 0.1, vy: rr(-160, 160) - vy * 0.1, drag: 4, life: rr(0.15, 0.3), size: rr(2.5, 4), shape: S.STREAK, ramp: sparkR, layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      if (rnd() < dt * 20) v.p({ x, y, vx: rr(-60, 60), vy: rr(-40, 40), g: 500, life: 0.5, size: 2, shape: S.MOTE, ramp: sparkR, layer: L.GLOW, flags: F.FLICKER });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.screen.flash('#fffbe0', 0.18 + power * 0.12, 6);
      v.flashOrb(x, y, 34 + power * 30, p.mid, 0.25);
      const seed = (rnd() * 1e6) | 0;
      const n = 4 + Math.round(power * 3);
      const lens: number[] = [];
      for (let i = 0; i < n; i++) lens.push(rr(40, 80 + power * 40));
      v.fx(EL.TOP, 0.28, (k, t) => {
        const s = seed + Math.floor(t * 30);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + seed;
          bolt(v.main, v.g, x, y, x + Math.cos(a) * lens[i], y + Math.sin(a) * lens[i] * 0.8, { seed: s + i * 7, color: p.mid, width: 2.4, depth: 4, branches: 1, alpha: 1 - k });
        }
      });
      // sparks arcing to the ground
      v.emit({ x, y, n: 18 + power * 10, shape: S.STREAK, ramp: sparkR, speed: [150, 420], life: [0.4, 0.8], size: [2.5, 4], g: 900, up: -160, drag: 0.5, layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      v.ring(x, feetY, 6, 60 + power * 30, 0.3, p.mid, 5, { layer: EL.GROUND });
      v.decals.add('zap', x, feetY + 2, 0.8 + power * 0.4);
      void ang;
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w, id) => {
      const s = id * 13 + Math.floor(t * 28);
      const a = 1 - k * 0.6;
      bolt(v.main, v.g, x0, y0, x1, y1, { seed: s, color: p.mid, width: w * 0.35 + 2, depth: 6, branches: 4, jag: 0.12, alpha: a });
      bolt(v.main, v.g, x0, y0, x1, y1, { seed: s + 99, color: p.edge, width: w * 0.2 + 1.5, depth: 6, branches: 2, jag: 0.16, alpha: a * 0.7 });
      v.sprite(v.g, S.SOFT, p.mid, x0, y0, w * 2.5);
      v.sprite(v.g, S.SOFT, p.mid, x1, y1, w * 3);
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 50, (x, y) =>
        v.p({ x, y, vx: rr(-200, 200), vy: rr(-200, 100), g: 900, drag: 1, life: rr(0.2, 0.45), size: rr(2.5, 4), shape: S.STREAK, ramp: sparkR, layer: L.ADD, flags: F.STRETCH | F.BLOOM }));
    };
    o.aoe = (v, x, y, R, k, t) => {
      aoeRing(v, x, y, R, k, t, p, 8);
      const s = Math.floor(t * 30);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + s * 0.3;
        bolt(v.main, v.g, x, y - 20, x + Math.cos(a) * R, y + Math.sin(a) * R * 0.6, { seed: s * 17 + i, color: p.mid, width: 2.2, depth: 5, branches: 1, alpha: 1 - k });
      }
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 60, (px, py) =>
        v.p({ x: px, y: py, vx: rr(-120, 120), vy: rr(-260, -80), g: 900, life: rr(0.3, 0.5), size: 3, shape: S.STREAK, ramp: sparkR, layer: L.ADD, flags: F.STRETCH | F.BLOOM }));
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (14 + 30 * k)) {
        const seed = (rnd() * 1e6) | 0;
        const a = rnd() * TAU;
        const cx = x + Math.cos(a) * 16;
        const cy = y - top * 0.5 + Math.sin(a) * 18;
        v.fx(EL.TOP, 0.08, (kk) => bolt(v.main, v.g, cx, cy, cx + Math.cos(a) * 26, cy + Math.sin(a) * 22, { seed, color: p.mid, width: 1.6, depth: 3, branches: 0, alpha: 1 - kk }));
      }
      if (rnd() < dt * 30) v.p({ x: x + rr(-20, 20), y: y - rr(0, top), vx: rr(-80, 80), vy: rr(-120, 20), g: 600, life: 0.35, size: 2.5, shape: S.STREAK, ramp: sparkR, layer: L.ADD, flags: F.STRETCH | F.BLOOM });
    };
    o.fall = () => undefined; // thunder is a sky bolt (handled in land/telegraph)
    o.land = (v, x, y, power) => {
      const seed = (rnd() * 1e6) | 0;
      const top = y - 560;
      v.screen.flash('#ffffff', 0.45, 4);
      v.requestShake(10 * power);
      v.fx(EL.TOP, 0.35, (k, t) => {
        const s = seed + Math.floor(t * 30);
        bolt(v.main, v.g, x + 30, top, x, y - 6, { seed: s, color: p.mid, width: 7 * (1 - k * 0.6), depth: 6, branches: 5, jag: 0.1 });
        bolt(v.main, v.g, x + 30, top, x, y - 6, { seed: s + 5, color: '#ffffff', width: 3, depth: 6, branches: 1, jag: 0.12, alpha: 1 - k });
      });
      o.impact(v, x, y - 20, -Math.PI / 2, power + 0.4, y);
      v.pillar(x, y, 26, 400, p.mid, 0.3);
      v.decals.add('scorch', x, y, 1.1);
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 30, p.mid, 0.2, 9);
      o.aura(v, x + Math.cos(ang) * 30, y, top, 0.3, 1);
    };
  }

  // GRASS — spinning leaves, petal swirls, seed bursts, leaf litter
  {
    const p = PAL.Grass;
    const leafR = ramp('#6cc24a');
    const leafR2 = ramp('#3f9a2f');
    const petalR = ramp('#ff9ec7');
    const glowR = ramp('#d8ff9a', '#8fe04a');
    const o = L_.Grass;
    o.orb = (v, x, y, _ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.4, 0, 0.75);
      v.sprite(v.g, S.SOFT, p.mid, x, y, r);
      for (let i = 0; i < 5; i++) {
        const a = t * 12 + (i / 5) * TAU + id;
        v.sprite(v.main, S.LEAF, i % 2 ? '#6cc24a' : '#3f9a2f', x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 0.8, r * 0.8, a + Math.PI / 2);
      }
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: -vx * 0.08 + rr(-40, 40), vy: -vy * 0.08 + rr(-40, 20), g: 40, drag: 1.5, life: rr(0.5, 0.9), size: rr(4, 6), rot: rnd() * TAU, vr: rr(-10, 10), shape: S.LEAF, ramp: rnd() < 0.5 ? leafR : leafR2, layer: L.MAIN, flags: F.WOBBLE });
      if (rnd() < dt * 30) v.p({ x, y, vx: rr(-30, 30), vy: rr(-30, 30), life: 0.4, size: 3, shape: S.MOTE, ramp: glowR, layer: L.GLOW });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 24 + power * 24, p.mid, 0.25);
      v.emit({ x, y, n: 22 + power * 16, shape: S.LEAF, ramp: leafR, speed: [100, 300], life: [0.6, 1.1], size: [4, 7], g: 120, drag: 2.5, spin: 14, layer: L.MAIN, flags: F.WOBBLE });
      v.emit({ x, y, n: 10, shape: S.LEAF, ramp: leafR2, speed: [60, 220], life: [0.6, 1.1], size: [4, 6], g: 120, drag: 2.5, spin: 14, layer: L.MAIN, flags: F.WOBBLE });
      v.emit({ x, y, n: 8, shape: S.SEED, ramp: ramp('#c8a050'), speed: [150, 300], life: [0.4, 0.7], size: [2, 3], g: 700, up: -100, layer: L.MAIN });
      v.slash(x, y, ang + 0.6, 22, p.mid, 0.2, 7);
      v.slash(x, y, ang - 0.6, 22, p.mid, 0.2, 7, true);
      v.ring(x, feetY, 6, 50 + power * 30, 0.35, p.mid, 5, { layer: EL.GROUND });
      v.decals.add('leaves', x, feetY + 2, 0.8 + power * 0.3);
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 50, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-80, 80), vy: ny * rr(-80, 80), drag: 2, life: rr(0.4, 0.7), size: rr(3, 5), rot: rnd() * TAU, vr: rr(-8, 8), shape: S.LEAF, ramp: leafR, layer: L.MAIN, flags: F.WOBBLE }));
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 90, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: -ny * 160 + nx * 40, vy: nx * 100 - 60, drag: 1, life: rr(0.5, 0.9), size: rr(4, 6), rot: rnd() * TAU, vr: rr(-10, 10), shape: rnd() < 0.4 ? S.PETAL : S.LEAF, ramp: rnd() < 0.4 ? petalR : leafR, layer: L.MAIN, flags: F.WOBBLE }));
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (16 + 30 * k)) {
        const a = rnd() * TAU;
        const d = rr(30, 60);
        v.p({ x: x + Math.cos(a) * d, y: y - top * 0.4 + Math.sin(a) * d * 0.6, vx: -Math.sin(a) * 120, vy: Math.cos(a) * 80 - 40, drag: 1.5, life: 0.6, size: rr(3, 5), rot: a, vr: 8, shape: S.LEAF, ramp: leafR, layer: L.MAIN });
      }
    };
    o.fall = (v, x, y, _f, i, t) => {
      v.sprite(v.g, S.SOFT, p.mid, x, y, 14);
      v.sprite(v.main, S.SEED, '#7a9a30', x, y, 9, t * 6 + i);
    };
    o.land = (v, x, y, power) => {
      o.impact(v, x, y - 12, -Math.PI / 2, power, y);
      v.pillar(x, y, 18, 90, p.mid, 0.4);
    };
    o.swipe = (v, x, y, ang, top) => {
      // leaf blade: a long green crescent + leaves
      v.slash(x + Math.cos(ang) * 16, y - top * 0.5, ang, 36, p.mid, 0.26, 11);
      v.emit({ x: x + Math.cos(ang) * 34, y: y - top * 0.5, n: 10, shape: S.LEAF, ramp: leafR, speed: [80, 200], dir: ang, spread: 1, life: [0.4, 0.7], size: [3, 5], drag: 2, spin: 12, layer: L.MAIN });
    };
  }

  // ICE — crystalline shards, frost spread, cold mist, sparkles
  {
    const p = PAL.Ice;
    const shardR = ramp('#bff4ff');
    const sparkleR = ramp('#ffffff', '#bff4ff');
    const mistR = ramp('#d8f6ff');
    const o = L_.Ice;
    o.orb = (v, x, y, ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.4, 0, 0.75);
      v.sprite(v.main, S.SHARD, '#bff4ff', x, y, r * 1.4, ang + Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = t * 8 + (i / 3) * TAU + id;
        v.sprite(v.g, S.STAR4, '#ffffff', x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, r * 0.6 * (0.6 + 0.4 * Math.sin(t * 20 + i)));
      }
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: -vx * 0.05, vy: -vy * 0.05, drag: 2, life: rr(0.3, 0.6), size: rr(3, 5), shape: S.STAR4, ramp: sparkleR, layer: L.GLOW, flags: F.FLICKER });
      if (rnd() < dt * 18) v.p({ x, y, vx: -vx * 0.1, vy: -vy * 0.1 + 10, drag: 2, life: 0.7, size: 6, size1: 14, shape: S.SMOKE, ramp: mistR, layer: L.MAIN, alpha: 0.4 });
      if (rnd() < dt * 20) v.p({ x, y, vx: rr(-40, 40), vy: rr(-20, 40), g: 60, life: 0.8, size: rr(2, 3), rot: rnd() * TAU, vr: 3, shape: S.FLAKE, ramp: ramp('#ffffff'), layer: L.MAIN });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 26 + power * 26, p.mid, 0.25);
      v.emit({ x, y, n: 16 + power * 12, shape: S.SHARD, ramp: shardR, speed: [120, 320], life: [0.6, 1.2], size: [3, 7], squash: 0.7, g: 900, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: y < feetY ? feetY - y : 0, vh: [60, 260], spin: 12, drag: 1 });
      v.emit({ x, y, n: 16, shape: S.STAR4, ramp: sparkleR, speed: [40, 200], life: [0.4, 0.9], size: [3, 6], drag: 3, layer: L.GLOW, flags: F.FLICKER });
      v.emit({ x, y, n: 6, shape: S.SMOKE, ramp: mistR, speed: [20, 80], life: [0.7, 1.2], size: [10, 16], grow: 1.8, drag: 2, layer: L.MAIN, alpha: 0.45 });
      v.rays(x, y, 6, 50 + power * 40, p.edge, 0.25, 5, ang);
      v.decals.add('frost', x, feetY + 2, 0.8 + power * 0.5);
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w, id) => {
      beamCore(v, x0, y0, x1, y1, w, p, k, t, 0.06);
      // ice crystals crystallising along the beam
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const a = Math.atan2(y1 - y0, x1 - x0);
      const n = Math.min(26, Math.floor(len / 28));
      for (let i = 1; i <= n; i++) {
        const kk = i / (n + 1);
        const grow = Math.min(1, Math.max(0, (t * 5 - kk * 0.8)));
        if (grow <= 0) continue;
        const side = (i * 7 + id) % 2 ? 1 : -1;
        const s = (6 + ((i * 13 + id) % 5)) * grow * (1 - k * 0.6);
        v.sprite(v.main, S.SHARD, '#d8f8ff', x0 + (x1 - x0) * kk, y0 + (y1 - y0) * kk, s, a + side * (0.7 + (i % 3) * 0.2), 0.95);
      }
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 70, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-40, 40), vy: ny * rr(-40, 40), drag: 2, life: rr(0.3, 0.6), size: rr(3, 5), shape: S.STAR4, ramp: sparkleR, layer: L.GLOW, flags: F.FLICKER }));
      if (rnd() < dt * 20) v.p({ x: x1, y: y1, vx: 0, vy: 0, life: 0.6, size: 10, size1: 20, shape: S.SMOKE, ramp: mistR, layer: L.MAIN, alpha: 0.4 });
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 80, (px, py, nx, ny) => {
        v.p({ x: px, y: py, vx: nx * 60, vy: ny * 30 - 20, drag: 2, life: rr(0.5, 0.9), size: rr(8, 14), size1: 20, shape: S.SMOKE, ramp: mistR, layer: L.MAIN, alpha: 0.35 });
        if (rnd() < 0.5) v.p({ x: px, y: py, vx: nx * 80, vy: -rr(40, 120), g: 120, life: 0.8, size: rr(2, 4), rot: rnd() * TAU, vr: 4, shape: S.FLAKE, ramp: ramp('#ffffff'), layer: L.MAIN });
      });
    };
    o.fall = (v, x, y, _f, i) => {
      // icicle: long shard pointing down
      v.sprite(v.g, S.SOFT, p.edge, x, y, 14, 0, 0.6);
      v.sprite(v.main, S.SHARD, '#d8f8ff', x, y, 16 - (i % 2) * 4, 0);
    };
    o.land = (v, x, y, power) => {
      o.impact(v, x, y - 10, -Math.PI / 2, power, y);
      v.decals.add('frost', x, y, 1.2);
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 30) v.p({ x: x + rr(-26, 26), y: y - rr(0, top), vx: 0, vy: rr(-30, -10), life: 0.6, size: rr(3, 5), shape: S.STAR4, ramp: sparkleR, layer: L.GLOW, flags: F.FLICKER });
      if (rnd() < dt * 8) v.p({ x: x + rr(-20, 20), y, vx: rr(-30, 30), vy: -5, drag: 1, life: 1, size: 8, size1: 18, shape: S.SMOKE, ramp: mistR, layer: L.GROUND, alpha: 0.3 });
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 30, p.edge, 0.24, 9);
      v.emit({ x: x + Math.cos(ang) * 30, y: y - top * 0.5, n: 8, shape: S.SHARD, ramp: shardR, speed: [100, 220], dir: ang, spread: 0.7, life: [0.3, 0.5], size: [3, 5], drag: 2, layer: L.MAIN, flags: F.ORIENT });
    };
  }

  // FIGHTING — impact rings, speed lines, fist burst stars, shockwaves
  {
    const p = PAL.Fighting;
    const o = L_.Fighting;
    const streakR = ramp('#ffffff', p.mid, p.edge);
    o.orb = (v, x, y, ang, t, _id, r) => {
      // aura sphere: bright core, pulsing ring, speed streaks behind
      v.sprite(v.g, S.GLOW, p.edge, x, y, r * 2.2, 0, 0.8);
      v.spriteAdd(S.SOFT, p.edge, x, y, r * 1.1);
      v.sprite(v.main, S.SOFT, '#fff0d0', x, y, r * 0.55);
      v.spriteAdd(S.RING, p.mid, x, y, r * (1.25 + 0.25 * Math.sin(t * 30)), 0, 0.95);
      v.spriteAdd(S.RING, '#ffffff', x, y, r * (0.9 + 0.2 * Math.sin(t * 30 + 2)), 0, 0.6);
      for (let i = 0; i < 3; i++) v.sprite(v.g, S.STREAK, p.mid, x - Math.cos(ang) * r * (1.6 + i * 0.8), y - Math.sin(ang) * r * (1.6 + i * 0.8) + (i - 1) * 4, r * 1.2, ang, 0.7 - i * 0.2);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 50) v.p({ x: x + rr(-8, 8), y: y + rr(-8, 8), vx: -vx * 0.3, vy: -vy * 0.3, life: 0.2, size: rr(3, 5), shape: S.STREAK, ramp: streakR, layer: L.GLOW, flags: F.STRETCH });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 30 + power * 30, p.mid, 0.22);
      v.rays(x, y, 12, 60 + power * 60, p.mid, 0.2, 6, ang);
      // comic fist-burst stars
      v.emit({ x, y, n: 4 + Math.round(power * 3), shape: S.STAR5, ramp: ramp(p.edge), speed: [120, 260], life: [0.35, 0.55], size: [7, 12], grow: 0.4, drag: 4, layer: L.MAIN, spin: 6, flags: F.IMPORTANT });
      v.ring(x, y, 10, 50 + power * 40, 0.25, '#ffffff', 6, { squash: 1 });
      v.ring(x, feetY, 12, 90 + power * 50, 0.4, p.mid, 8, { layer: EL.GROUND });
      v.sparks(x, y, 14, p.mid, 460, ang, 0.7, 0, 0.3);
      v.dust(x, feetY, 5, '#cbbba0', 0.8);
      v.requestShake(4 + power * 6);
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 40, (px, py) => v.dust(px, py, 1, '#cbbba0', 0.6, L.GROUND));
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (20 + 40 * k))
        v.p({ x: x + rr(-20, 20), y: y - rr(0, top * 0.6), vx: 0, vy: rr(-160, -90), life: 0.3, size: rr(3, 5), shape: S.STREAK, ramp: streakR, layer: L.GLOW, flags: F.STRETCH });
    };
    o.swipe = (v, x, y, ang, top) => {
      const fx = x + Math.cos(ang) * 26;
      const fy = y - top * 0.5 + Math.sin(ang) * 10;
      v.flashOrb(fx, fy, 22, p.mid, 0.15);
      v.rays(fx, fy, 8, 34, p.mid, 0.16, 4, ang);
    };
  }

  // POISON — bubbling sludge globs that splat, purple smoke
  {
    const p = PAL.Poison;
    const slimeR = ramp('#a84ad8');
    const bubR = ramp('#d090ff');
    const smokeR = ramp('#7a3aa0');
    const o = L_.Poison;
    o.orb = (v, x, y, ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.2, 0, 0.7);
      const sq = 1 + 0.18 * Math.sin(t * 18);
      v.sprite(v.main, S.SLIME, '#a84ad8', x, y, r * 1.25, ang + t * 2, 1, sq, 2 - sq);
      v.sprite(v.main, S.BUBBLE, '#e0a8ff', x + Math.cos(t * 9) * r * 0.5, y - r * 0.4, r * 0.35);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 30) v.p({ x: x + rr(-5, 5), y: y + rr(-3, 5), vx: -vx * 0.05, vy: 20, g: 500, life: 0.5, size: rr(2.5, 4.5), shape: S.SLIME, ramp: slimeR, layer: L.MAIN });
      if (rnd() < dt * 25) v.p({ x, y, vx: rr(-20, 20), vy: rr(-40, -10), drag: 1, life: 0.6, size: rr(2, 4), shape: S.BUBBLE, ramp: bubR, layer: L.MAIN });
      if (rnd() < dt * 14) v.p({ x, y, vx: -vx * 0.05, vy: -20, drag: 1, life: 0.9, size: 6, size1: 16, shape: S.SMOKE, ramp: smokeR, layer: L.MAIN, alpha: 0.4 });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 22 + power * 20, p.mid, 0.22);
      v.emit({ x, y, n: 16 + power * 12, shape: S.SLIME, ramp: slimeR, speed: [80, 280], life: [0.5, 1], size: [3, 7], squash: 0.7, g: 900, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: Math.max(0, feetY - y), vh: [80, 260], drag: 1 });
      v.emit({ x, y, n: 10, shape: S.BUBBLE, ramp: bubR, speed: [20, 90], life: [0.5, 1], size: [2, 5], up: -40, drag: 2, layer: L.MAIN });
      v.emit({ x, y, n: 8, shape: S.SMOKE, ramp: smokeR, speed: [20, 70], life: [0.9, 1.5], size: [10, 16], grow: 2, up: -30, drag: 1, layer: L.MAIN, alpha: 0.5 });
      v.decals.add('slime', x + Math.cos(ang) * 6, feetY + 3, 0.8 + power * 0.5, '#8a3fc4');
    };
    o.aoe = (v, x, y, R, k, t) => {
      aoeRing(v, x, y, R, k, t, p, 18);
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 80, (px, py, nx) =>
        v.p({ x: px, y: py, vx: nx * 50, vy: -rr(80, 200), g: 700, life: 0.5, size: rr(3, 5), shape: S.SLIME, ramp: slimeR, layer: L.MAIN }));
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 26) v.p({ x: x + rr(-20, 20), y: y - rr(0, top * 0.6), vx: rr(-10, 10), vy: rr(-50, -20), life: 0.7, size: rr(2, 4), shape: S.BUBBLE, ramp: bubR, layer: L.MAIN });
    };
    o.land = (v, x, y, power) => o.impact(v, x, y - 10, -Math.PI / 2, power, y);
  }

  // GROUND — floor cracks, dust clouds, debris arcs, shake
  {
    const p = PAL.Ground;
    const o = L_.Ground;
    const dustC = '#c8a878';
    o.orb = (v, x, y, _ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 1.8, 0, 0.5);
      v.sprite(v.main, S.ROCK, '#8a6438', x, y, r * 1.1, t * 8);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 26) v.p({ x, y, vx: -vx * 0.1 + rr(-20, 20), vy: -vy * 0.1 + rr(-20, 0), drag: 2, life: 0.6, size: 5, size1: 12, shape: S.SMOKE, ramp: ramp(dustC), layer: L.MAIN, alpha: 0.6 });
      if (rnd() < dt * 20) v.p({ x, y, vx: rr(-40, 40), vy: rr(-60, 0), g: 700, life: 0.5, size: 2, shape: S.DOT, ramp: ramp('#7a5a30'), layer: L.MAIN });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 18 + power * 18, p.mid, 0.2);
      v.dust(x, feetY, 10 + power * 8, dustC, 1 + power * 0.5);
      v.debris(x, feetY, 8 + power * 8, '#8a6a44', 0.8 + power * 0.5);
      v.ring(x, feetY, 10, 70 + power * 40, 0.4, p.mid, 7, { layer: EL.GROUND });
      v.decals.add(power > 0.9 ? 'crater' : 'crack', x, feetY + 2, 0.7 + power * 0.4);
      v.requestShake(5 + power * 8);
      void ang;
    };
    o.aoe = (v, x, y, R, k) => {
      // ground swell: a dusty ring with a darker shadow band
      const m = v.main;
      m.globalAlpha = (1 - k) * 0.5;
      m.strokeStyle = 'rgba(40,24,10,0.9)';
      m.lineWidth = 10 * (1 - k) + 2;
      m.beginPath();
      m.ellipse(x, y + 3, Math.max(1, R), Math.max(1, R * 0.6), 0, 0, TAU);
      m.stroke();
      m.globalAlpha = 1 - k;
      m.strokeStyle = lighten(p.mid, 0.2);
      m.lineWidth = 4 * (1 - k) + 1;
      m.beginPath();
      m.ellipse(x, y, Math.max(1, R), Math.max(1, R * 0.6), 0, 0, TAU);
      m.stroke();
      m.globalAlpha = 1;
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 50, (px, py, nx, ny) => {
        v.p({ x: px, y: py, vx: nx * 60, vy: ny * 30 - 10, drag: 2.5, life: rr(0.6, 1.1), size: rr(8, 14), size1: 24, shape: S.SMOKE, ramp: ramp(dustC), layer: L.MAIN, alpha: 0.6 });
        if (rnd() < 0.35) v.p({ x: px, y: py, vx: nx * rr(30, 90), vy: ny * 40, g: 900, life: 1.2, size: rr(3, 6), rot: rnd() * TAU, vr: rr(-8, 8), shape: S.ROCK, ramp: ramp('#8a6a44'), layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: 2, vh: rr(150, 320) });
      });
    };
    o.fall = (v, x, y) => {
      v.sprite(v.main, S.ROCK, '#8a6a44', x, y, 10, y * 0.05);
    };
    o.land = (v, x, y, power) => {
      // earth power style eruption: a column of earth + light
      v.pillar(x, y, 22, 140, p.mid, 0.45);
      o.impact(v, x, y - 10, -Math.PI / 2, power + 0.3, y);
      v.debris(x, y, 14, '#8a6a44', 1.4);
    };
    o.aura = (v, x, y, _top, dt) => {
      if (rnd() < dt * 14) v.p({ x: x + rr(-24, 24), y: y + rr(-4, 4), vx: rr(-30, 30), vy: -10, drag: 2, life: 0.8, size: 6, size1: 14, shape: S.SMOKE, ramp: ramp(dustC), layer: L.GROUND, alpha: 0.5 });
      if (rnd() < dt * 10) v.p({ x: x + rr(-24, 24), y, vx: 0, vy: 0, g: 900, life: 0.7, size: rr(2, 4), shape: S.ROCK, ramp: ramp('#8a6a44'), layer: L.MAIN, flags: F.BOUNCE, h: 0, vh: rr(80, 180) });
    };
  }

  // FLYING — wind crescents, feathers, air swirls
  {
    const p = PAL.Flying;
    const featherR = ramp('#f4f4f8');
    const windR = ramp('#ffffff', '#cfe6ff');
    const o = L_.Flying;
    o.orb = (v, x, y, ang, t, _id, r) => {
      for (let i = 0; i < 3; i++) {
        const back = i * r * 0.9;
        const s = r * (1.9 - i * 0.35);
        const a = 1 - i * 0.28;
        v.g.globalAlpha = a;
        crescent(v.g, x - Math.cos(ang) * back, y - Math.sin(ang) * back, s, ang, p.edge, 0.42);
        v.main.globalAlpha = a * 0.9;
        crescent(v.main, x - Math.cos(ang) * back, y - Math.sin(ang) * back, s * 0.92, ang, '#ffffff', 0.25);
      }
      v.g.globalAlpha = 1;
      v.main.globalAlpha = 1;
      void t;
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-8, 8), y: y + rr(-8, 8), vx: -vx * 0.2, vy: -vy * 0.2, life: 0.25, size: rr(3, 5), shape: S.STREAK, ramp: windR, layer: L.GLOW, flags: F.STRETCH });
      if (rnd() < dt * 8) v.p({ x, y, vx: rr(-40, 40), vy: rr(-20, 20), g: 30, drag: 1.5, life: 1, size: rr(4, 6), rot: rnd() * TAU, vr: rr(-4, 4), shape: S.FEATHER, ramp: featherR, layer: L.MAIN, flags: F.WOBBLE });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 20 + power * 20, p.mid, 0.2);
      for (let i = 0; i < 3; i++) v.slash(x, y, ang + (i - 1) * 0.9 + Math.PI, 18 + i * 8, p.edge, 0.3, 6, i % 2 === 0, i * 0.04);
      v.emit({ x, y, n: 10 + power * 8, shape: S.FEATHER, ramp: featherR, speed: [80, 220], life: [0.8, 1.4], size: [4, 6], g: 40, drag: 2.5, spin: 6, layer: L.MAIN, flags: F.WOBBLE });
      v.sparks(x, y, 10, '#ffffff', 380, ang, 0.8, 0, 0.3);
      v.ring(x, feetY, 6, 60 + power * 30, 0.35, p.mid, 4, { layer: EL.GROUND });
      v.decals.add('feathers', x, feetY + 2, 0.7);
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 70, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: -ny * 300, vy: nx * 180, life: 0.25, size: 4, shape: S.STREAK, ramp: windR, layer: L.GLOW, flags: F.STRETCH }));
    };
    o.fall = (v, x, y, f, i, t) => {
      // tornado column swirling at the target
      tornado(v, x, y + 10 + (1 - f) * 0, 50 * Math.min(1, f + 0.4), t, i);
    };
    o.land = (v, x, y, power) => {
      o.impact(v, x, y - 20, -Math.PI / 2, power, y);
      v.fx(EL.TOP, 0.6, (k, t) => tornado(v, x, y, 60 * (1 - k * 0.5), t * 2, 0, 1 - k));
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 26) {
        const a = rnd() * TAU;
        v.p({ x: x + Math.cos(a) * 30, y: y - top * 0.4 + Math.sin(a) * 16, vx: -Math.sin(a) * 200, vy: Math.cos(a) * 100 - 30, life: 0.25, size: 3.5, shape: S.STREAK, ramp: windR, layer: L.GLOW, flags: F.STRETCH });
      }
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 32, p.edge, 0.24, 10);
      v.emit({ x: x + Math.cos(ang) * 20, y: y - top * 0.5, n: 6, shape: S.FEATHER, ramp: featherR, speed: [60, 160], dir: ang, spread: 1.2, life: [0.6, 1], size: [4, 6], drag: 2, spin: 6, layer: L.MAIN });
    };
  }

  // PSYCHIC — pink/violet ripple rings, distortion waves, floating glyph circles
  {
    const p = PAL.Psychic;
    const o = L_.Psychic;
    const moteR = ramp('#ffd0ea', p.mid);
    o.orb = (v, x, y, _ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.4, 0, 0.8);
      v.sprite(v.main, S.SOFT, '#ffffff', x, y, r * 0.85);
      const g = v.g;
      g.strokeStyle = p.mid;
      g.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        g.beginPath();
        g.ellipse(x, y, r * 1.8, r * 0.6, t * (i ? -4 : 5) + id, 0, TAU);
        g.stroke();
      }
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 14) v.p({ x, y, vx: -vx * 0.05, vy: -vy * 0.05, life: 0.4, size: 4, size1: 22, shape: S.RING, ramp: ramp(p.mid), layer: L.GLOW, alpha: 0.7 });
      if (rnd() < dt * 30) v.p({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: rr(-30, 30), vy: rr(-30, 30), life: 0.5, size: 2.5, shape: S.MOTE, ramp: moteR, layer: L.GLOW });
    };
    o.impact = (v, x, y, _ang, power, feetY) => {
      v.flashOrb(x, y, 26 + power * 24, p.mid, 0.3);
      for (let i = 0; i < 3; i++) v.ring(x, y, 4, 40 + power * 30 + i * 18, 0.45, i === 1 ? '#c070ff' : p.mid, 5, { squash: 0.85, delay: i * 0.07 });
      v.emit({ x, y, n: 18, shape: S.MOTE, ramp: moteR, speed: [60, 200], life: [0.4, 0.8], size: [2, 4], drag: 3, layer: L.GLOW });
      glyphFx(v, x, feetY, 40 + power * 16, p.mid, 0.9, EL.GROUND);
      v.decals.add('rune', x, feetY + 2, 0.9, p.mid, 6);
      // distortion: the target "wobbles" via a brief warped ring
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      // helix of two waves around a pink core
      beamCore(v, x0, y0, x1, y1, w * 0.7, p, k, t, 0.05);
      helix(v, x0, y0, x1, y1, w * 0.9, t, p.mid, '#c070ff', 1 - k * 0.5);
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 10, (x, y) => v.p({ x, y, life: 0.35, size: 4, size1: 26, shape: S.RING, ramp: ramp(p.mid), layer: L.GLOW, alpha: 0.6 }));
    };
    o.aoe = (v, x, y, R, k, t) => {
      for (let i = 0; i < 3; i++) {
        const rr2 = R * (1 - i * 0.18);
        aoeRing(v, x, y, rr2, Math.min(1, k + i * 0.15), t, p, 6);
      }
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (6 + 10 * k)) v.p({ x, y: y - top * 0.5, life: 0.5, size: 50, size1: 8, shape: S.RING, ramp: ramp(p.mid), layer: L.GLOW, alpha: 0.6 });
      if (rnd() < dt * 20) v.p({ x: x + rr(-24, 24), y: y - rr(0, top), vx: 0, vy: -30, life: 0.6, size: 2.5, shape: S.MOTE, ramp: moteR, layer: L.GLOW });
    };
    o.fall = (v, x, y, _f, _i, t) => {
      v.sprite(v.g, S.GLYPH, p.mid, x, y, 16, t * 4);
      v.sprite(v.g, S.SOFT, p.mid, x, y, 12);
    };
    o.land = (v, x, y, power) => {
      v.pillar(x, y, 26, 300, p.mid, 0.5);
      o.impact(v, x, y - 20, 0, power, y);
    };
  }

  // BUG — green slashes, buzzing swarm motes
  {
    const p = PAL.Bug;
    const o = L_.Bug;
    const moteR = ramp('#f4ffb0', p.mid);
    o.orb = (v, x, y, _ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2, 0, 0.6);
      for (let i = 0; i < 9; i++) {
        const nx = noise1(t * 3 + i * 7.3 + id) * r * 1.5;
        const ny = noise1(t * 3.4 + i * 3.1 + id) * r * 1.2;
        v.sprite(v.g, S.MOTE, p.mid, x + nx, y + ny, 3.5);
        v.sprite(v.main, S.DOT, '#2a3200', x + nx, y + ny, 1.6);
      }
    };
    o.trail = (v, x, y, _vx, _vy, dt) => {
      if (rnd() < dt * 40) v.p({ x, y, vx: rr(-60, 60), vy: rr(-60, 60), drag: 1, life: 0.5, size: 3, shape: S.MOTE, ramp: moteR, layer: L.GLOW, flags: F.FLICKER | F.WOBBLE });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 20 + power * 20, p.mid, 0.2);
      // X-scissor
      v.slash(x, y, ang + Math.PI / 4, 24, p.mid, 0.26, 8);
      v.slash(x, y, ang - Math.PI / 4, 24, p.mid, 0.26, 8, true, 0.05);
      v.emit({ x, y, n: 18 + power * 10, shape: S.MOTE, ramp: moteR, speed: [60, 220], life: [0.5, 1], size: [2.5, 4], drag: 2, layer: L.GLOW, flags: F.FLICKER | F.WOBBLE });
      v.ring(x, feetY, 6, 50 + power * 20, 0.3, p.mid, 4, { layer: EL.GROUND });
      v.decals.add('stain', x, feetY + 2, 0.6, '#6a7a10', 6);
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 30) {
        const a = rnd() * TAU;
        v.p({ x: x + Math.cos(a) * 26, y: y - top * 0.5 + Math.sin(a) * 20, vx: -Math.sin(a) * 120, vy: Math.cos(a) * 80, life: 0.5, size: 2.5, shape: S.MOTE, ramp: moteR, layer: L.GLOW, flags: F.FLICKER });
      }
    };
    o.swipe = (v, x, y, ang, top) => {
      const cx = x + Math.cos(ang) * 18;
      const cy = y - top * 0.5;
      v.slash(cx, cy, ang + 0.5, 26, p.mid, 0.22, 8);
      v.slash(cx, cy, ang - 0.5, 26, p.mid, 0.22, 8, true, 0.06);
    };
  }

  // ROCK — tumbling boulders with shadows & bounce, rubble
  {
    const p = PAL.Rock;
    const o = L_.Rock;
    const rockC = '#9a8a6a';
    o.orb = (v, x, y, _ang, t, _id, r) => {
      v.sprite(v.main, S.ROCK, rockC, x, y, r * 1.3, t * 9);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 24) v.p({ x, y, vx: -vx * 0.1, vy: -vy * 0.1, drag: 2, life: 0.5, size: 5, size1: 11, shape: S.SMOKE, ramp: ramp('#c8bca0'), layer: L.MAIN, alpha: 0.5 });
      if (rnd() < dt * 16) v.p({ x, y, vx: rr(-40, 40), vy: rr(-40, 0), g: 700, life: 0.5, size: rr(2, 3), rot: rnd() * 6, vr: 8, shape: S.ROCK, ramp: ramp(rockC), layer: L.MAIN });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 18 + power * 16, p.mid, 0.18);
      v.emit({ x, y, n: 10 + power * 8, shape: S.ROCK, ramp: ramp(rockC), speed: [80, 260], life: [0.9, 1.5], size: [3, 7], squash: 0.7, g: 1000, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: Math.max(0, feetY - y), vh: [60, 240], spin: 10, drag: 0.8 });
      v.emit({ x, y, n: 6, shape: S.STAR5, ramp: ramp('#c8b890'), speed: [100, 200], life: [0.3, 0.45], size: [6, 9], grow: 0.4, drag: 4, layer: L.MAIN, spin: 6 });
      v.dust(x, feetY, 6, '#cbbba0', 0.9);
      v.decals.add('rubble', x, feetY + 3, 0.7 + power * 0.3, '#8a7a66');
      v.requestShake(4 + power * 6);
      void ang;
    };
    o.fall = (v, x, y, _f, i, t) => {
      const s = 14 + (i % 3) * 3;
      v.sprite(v.main, S.ROCK, i % 2 ? '#8a7a5a' : rockC, x, y, s, t * (i % 2 ? 4 : -5) + i);
      v.sprite(v.g, S.STREAK, '#fff4d8', x, y - s * 1.4, s * 1.2, Math.PI / 2, 0.25);
    };
    o.land = (v, x, y, power) => {
      v.requestShake(7 + power * 6);
      v.debris(x, y, 12, rockC, 1.2);
      v.dust(x, y, 10, '#cbbba0', 1.2);
      v.ring(x, y, 10, 80, 0.35, '#e8dcc0', 6, { layer: EL.GROUND });
      v.decals.add('crater', x, y + 2, 0.9);
      v.decals.add('rubble', x, y + 3, 0.9, '#8a7a66');
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 12) {
        const a = rnd() * TAU;
        v.p({ x: x + Math.cos(a) * 32, y: y - top * 0.5 + Math.sin(a) * 18, vx: -Math.sin(a) * 60, vy: Math.cos(a) * 30 - 20, life: 0.6, size: rr(3, 5), rot: a, vr: 4, shape: S.ROCK, ramp: ramp(rockC), layer: L.MAIN });
      }
    };
  }

  // GHOST — shadow wisps, ghostly eyes, dark mist
  {
    const p = PAL.Ghost;
    const o = L_.Ghost;
    const wispR = ramp('#3a1a5a');
    const moteR = ramp('#d0a0ff', p.mid);
    o.orb = (v, x, y, ang, t, id, r) => {
      // shadow ball: dark core with a violet rim, licking wisps and a pair of eyes
      v.sprite(v.g, S.SOFT, p.mid, x, y, r * 2.6, 0, 0.85);
      for (let i = 0; i < 4; i++) {
        const a = ang + Math.PI + (i - 1.5) * 0.5 + Math.sin(t * 12 + i) * 0.2;
        v.sprite(v.main, S.WISP, '#2a0e40', x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, r * 1.1, a + Math.PI / 2, 0.9);
      }
      const m = v.main;
      m.fillStyle = '#1a0628';
      m.beginPath();
      m.arc(x, y, r * 1.05, 0, TAU);
      m.fill();
      m.strokeStyle = '#b080ff';
      m.lineWidth = 1.6;
      m.stroke();
      const blink = Math.sin(t * 3 + id) > -0.9 ? 1 : 0.15;
      m.fillStyle = '#ff5a8a';
      m.fillRect(x - r * 0.45, y - r * 0.2, r * 0.28, r * 0.32 * blink);
      m.fillRect(x + r * 0.17, y - r * 0.2, r * 0.28, r * 0.32 * blink);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-5, 5), y: y + rr(-5, 5), vx: -vx * 0.1 + rr(-20, 20), vy: -vy * 0.1 - 20, drag: 2, life: rr(0.4, 0.7), size: rr(6, 10), size1: 2, rot: rnd() * TAU, shape: S.WISP, ramp: wispR, layer: L.MAIN, alpha: 0.8 });
      if (rnd() < dt * 20) v.p({ x, y, vx: rr(-30, 30), vy: rr(-40, 0), life: 0.6, size: 2.5, shape: S.MOTE, ramp: moteR, layer: L.GLOW, flags: F.FLICKER });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 26 + power * 24, p.mid, 0.3);
      v.emit({ x, y, n: 18 + power * 12, shape: S.WISP, ramp: wispR, speed: [60, 220], life: [0.5, 0.9], size: [8, 14], grow: 0.3, drag: 3, up: -40, layer: L.MAIN, alpha: 0.85, flags: F.ORIENT });
      v.emit({ x, y, n: 12, shape: S.MOTE, ramp: moteR, speed: [40, 160], life: [0.5, 1], size: [2, 4], drag: 2, layer: L.GLOW, flags: F.FLICKER });
      // a ghostly grin flashes on the target
      v.fx(EL.TOP, 0.5, (k) => {
        const a = bell(k);
        const m = v.main;
        m.globalAlpha = a * 0.9;
        m.fillStyle = '#ffd0ff';
        m.fillRect(x - 12, y - 10, 6, 7);
        m.fillRect(x + 6, y - 10, 6, 7);
        m.beginPath();
        m.arc(x, y + 2, 10, 0.15 * Math.PI, 0.85 * Math.PI);
        m.lineWidth = 2;
        m.strokeStyle = '#ffd0ff';
        m.stroke();
        v.sprite(v.g, S.GLOW, p.mid, x, y, 30, 0, a);
      });
      v.decals.add('stain', x, feetY + 2, 0.7, '#2a1040', 7);
      void ang;
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      beamCore(v, x0, y0, x1, y1, w, p, k, t);
      const m = v.main;
      m.globalAlpha = 0.8 * (1 - k);
      m.strokeStyle = '#1a0628';
      m.lineWidth = w * 0.5;
      strokeLine(m, x0, y0, x1, y1);
      m.globalAlpha = 1;
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 26) v.p({ x: x + rr(-22, 22), y: y - rr(0, top * 0.8), vx: rr(-10, 10), vy: rr(-50, -20), life: 0.7, size: rr(6, 10), size1: 2, shape: S.WISP, ramp: wispR, layer: L.MAIN, alpha: 0.7 });
    };
    o.swipe = (v, x, y, ang, top) => {
      // shadow claw: three dark claw marks
      for (let i = -1; i <= 1; i++) v.slash(x + Math.cos(ang) * 16, y - top * 0.5 + i * 7, ang, 26, p.mid, 0.24, 5, false, Math.abs(i) * 0.03);
    };
  }

  // DRAGON — draconic energy streams, blue-violet flames, scale sparks
  {
    const p = PAL.Dragon;
    const o = L_.Dragon;
    const flameR = ramp('#f0e8ff', '#a0b0ff', '#7a5cf0', '#5a2ab0', '#2a0a60');
    const scaleR = ramp('#c8d4ff', '#8aa0ff');
    o.orb = (v, x, y, ang, t, id, r) => {
      for (let i = 0; i < 3; i++) {
        const f = Math.sin(t * 22 + i * 2 + id) * 0.2;
        const L = r * (2.6 - i * 0.6);
        v.spriteAdd(S.FLAME, i === 0 ? '#5a2ab0' : i === 1 ? '#7a8cff' : '#e0e8ff', x - Math.cos(ang) * L * 0.4, y - Math.sin(ang) * L * 0.4, L, ang - Math.PI / 2 + f, 0.95);
      }
      v.sprite(v.g, S.GLOW, '#7a5cf0', x, y, r * 2.4);
      v.sprite(v.main, S.SOFT, '#f0f4ff', x, y, r * 0.55);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      const n = dt * 70;
      for (let i = 0; i < n; i++) v.p({ x: x + rr(-5, 5), y: y + rr(-5, 5), vx: -vx * 0.15 + rr(-30, 30), vy: -vy * 0.15 + rr(-30, 10), g: -100, drag: 2, life: rr(0.25, 0.45), size: rr(6, 10), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 });
      if (rnd() < dt * 20) v.p({ x, y, vx: rr(-60, 60), vy: rr(-60, 20), g: 300, life: 0.6, size: rr(3, 4), rot: rnd() * 6, vr: 10, shape: S.SCALE, ramp: scaleR, layer: L.GLOW, flags: F.FLICKER });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 30 + power * 30, p.mid, 0.3);
      v.emit({ x, y, n: 22 + power * 16, shape: S.FLAME, ramp: flameR, speed: [80, 300], life: [0.3, 0.6], size: [8, 14], grow: 0.3, g: -200, drag: 2.5, layer: L.MAIN, flags: F.ORIENT });
      v.emit({ x, y, n: 12, shape: S.SCALE, ramp: scaleR, speed: [120, 300], life: [0.5, 0.9], size: [3, 5], g: 500, up: -120, spin: 12, layer: L.GLOW, flags: F.FLICKER });
      v.rays(x, y, 8, 60 + power * 50, p.edge, 0.25, 6, ang);
      v.ring(x, feetY, 10, 70 + power * 40, 0.4, p.edge, 7, { layer: EL.GROUND });
      v.decals.add('scorch', x, feetY + 2, 0.7 + power * 0.3);
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      beamCore(v, x0, y0, x1, y1, w * 0.8, p, k, t);
      helix(v, x0, y0, x1, y1, w * 1.1, t * 1.3, '#7a5cf0', '#ff6a8a', 1 - k * 0.5);
    };
    o.beamTick = (v, x0, y0, x1, y1, dt) => {
      alongBeam(v, x0, y0, x1, y1, dt * 70, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-60, 60), vy: ny * rr(-60, 60) - 30, g: -120, drag: 2, life: rr(0.25, 0.4), size: rr(6, 10), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 }));
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 120, (px, py, nx, ny) =>
        v.p({ x: px, y: py, vx: nx * 40, vy: ny * 20 - rr(60, 140), g: -80, life: rr(0.3, 0.5), size: rr(7, 12), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 }));
    };
    o.aura = (v, x, y, top, dt, k) => {
      if (rnd() < dt * (30 + 40 * k)) v.p({ x: x + rr(-18, 18), y: y - rr(0, top * 0.8), vx: rr(-15, 15), vy: rr(-120, -60), g: -60, life: rr(0.3, 0.55), size: rr(6, 10), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 });
    };
    o.fall = (v, x, y, _f, i, t) => meteor(v, x, y, i, t, flameR, '#7a5cf0', '#2a1460');
    o.land = (v, x, y, power) => {
      v.requestShake(9 + power * 6);
      v.flashOrb(x, y - 12, 60, p.mid, 0.35);
      v.emit({ x, y: y - 6, n: 30, shape: S.FLAME, ramp: flameR, speed: [100, 340], life: [0.35, 0.7], size: [10, 16], grow: 0.3, g: -220, drag: 2.5, squash: 0.6, layer: L.MAIN, flags: F.ORIENT });
      v.debris(x, y, 10, '#5a4a6a', 1.3);
      v.ring(x, y, 12, 110, 0.45, p.edge, 9, { layer: EL.GROUND });
      v.decals.add('crater', x, y + 2, 1.1);
      v.decals.add('scorch', x, y + 2, 1);
    };
    o.swipe = (v, x, y, ang, top) => {
      // dragon claw: three parallel violet claw marks
      for (let i = -1; i <= 1; i++) v.slash(x + Math.cos(ang) * 16, y - top * 0.5 + i * 8, ang, 28, p.edge, 0.26, 6, false, (i + 1) * 0.03);
    };
  }

  // DARK — black crescent slashes, shadow smoke
  {
    const p = PAL.Dark;
    const o = L_.Dark;
    const smokeR = ramp('#140c1c');
    o.orb = (v, x, y, ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, '#7a4ab0', x, y, r * 2.2, 0, 0.7);
      v.g.globalAlpha = 1;
      crescent(v.g, x, y, r * 1.9, ang, '#a070e0', 0.4);
      crescent(v.main, x, y, r * 1.7, ang, '#0e0812', 0.4);
      v.main.globalAlpha = 0.9;
      crescent(v.main, x + Math.cos(ang) * 1.5, y + Math.sin(ang) * 1.5, r * 1.7, ang, '#3a2650', 0.12);
      v.main.globalAlpha = 1;
      void t;
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-5, 5), y: y + rr(-5, 5), vx: -vx * 0.08, vy: -vy * 0.08 - 10, drag: 2, life: rr(0.4, 0.7), size: 6, size1: 14, shape: S.SMOKE, ramp: smokeR, layer: L.MAIN, alpha: 0.6 });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      // two black crescents forming an X with violet rim light
      darkSlash(v, x, y, ang + 0.7, 30 + power * 10);
      darkSlash(v, x, y, ang - 0.7, 30 + power * 10, 0.05);
      v.emit({ x, y, n: 10 + power * 8, shape: S.SMOKE, ramp: smokeR, speed: [30, 140], life: [0.6, 1.1], size: [8, 14], grow: 1.8, drag: 2.5, layer: L.MAIN, alpha: 0.65 });
      v.sparks(x, y, 10, '#b080ff', 380, ang, 0.8, 0, 0.3);
      v.decals.add('stain', x, feetY + 2, 0.7, '#140c1c', 7);
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      beamCore(v, x0, y0, x1, y1, w, { ...p, mid: '#8a5ac8', edge: '#4a2a80' }, k, t);
      const m = v.main;
      m.globalAlpha = 0.9 * (1 - k);
      m.strokeStyle = '#0e0812';
      m.lineWidth = w * 0.55;
      strokeLine(m, x0, y0, x1, y1);
      m.globalAlpha = 1;
    };
    o.aoeTick = (v, x, y, R, dt) => {
      aroundRing(v, x, y, R, dt * 60, (px, py, nx, ny) => v.p({ x: px, y: py, vx: nx * 40, vy: ny * 20 - 20, drag: 2, life: 0.7, size: 8, size1: 18, shape: S.SMOKE, ramp: smokeR, layer: L.MAIN, alpha: 0.55 }));
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 22) v.p({ x: x + rr(-22, 22), y: y - rr(0, top * 0.6), vx: rr(-10, 10), vy: rr(-40, -15), drag: 1, life: 0.9, size: 6, size1: 14, shape: S.SMOKE, ramp: smokeR, layer: L.MAIN, alpha: 0.5 });
    };
    o.swipe = (v, x, y, ang, top) => darkSlash(v, x + Math.cos(ang) * 18, y - top * 0.5, ang, 30);
  }

  // STEEL — metallic glints, spinning gears/spikes, grinding sparks
  {
    const p = PAL.Steel;
    const o = L_.Steel;
    const sparkR = ramp('#ffffff', '#ffd890', '#ff9a40');
    o.orb = (v, x, y, _ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2, 0, 0.6);
      v.sprite(v.main, S.GEAR, '#b8c8d8', x, y, r * 1.3, t * 14);
      const gl = Math.max(0, Math.sin(t * 9));
      if (gl > 0.7) v.sprite(v.g, S.STAR4, '#ffffff', x - r * 0.5, y - r * 0.5, r * 1.4 * gl);
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 30) v.p({ x, y, vx: -vx * 0.15 + rr(-60, 60), vy: -vy * 0.15 + rr(-60, 20), g: 700, life: rr(0.2, 0.4), size: 2.5, shape: S.STREAK, ramp: sparkR, layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      if (rnd() < dt * 10) v.p({ x: x + rr(-8, 8), y: y + rr(-8, 8), life: 0.3, size: 6, shape: S.STAR4, ramp: ramp('#ffffff'), layer: L.GLOW });
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 22 + power * 20, '#ffffff', 0.2);
      // grinding sparks (orange-white, gravity)
      v.emit({ x, y, n: 24 + power * 16, shape: S.STREAK, ramp: sparkR, speed: [200, 520], dir: ang, spread: 1.2, life: [0.3, 0.6], size: [2, 3.5], g: 1100, up: -120, drag: 0.6, layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      v.emit({ x, y, n: 4, shape: S.STAR4, ramp: ramp('#ffffff'), speed: [20, 80], life: [0.2, 0.35], size: [10, 16], layer: L.GLOW });
      v.ring(x, y, 6, 40 + power * 24, 0.2, '#ffffff', 5, { squash: 1 });
      v.emit({ x, y, n: 4, shape: S.SPIKE, ramp: ramp('#a8b8c8'), speed: [80, 200], life: [0.6, 0.9], size: [4, 6], g: 900, spin: 12, layer: L.MAIN, up: -100 });
      v.ring(x, feetY, 6, 50 + power * 20, 0.3, p.edge, 4, { layer: EL.GROUND });
    };
    o.beam = (v, x0, y0, x1, y1, k, t, w) => {
      beamCore(v, x0, y0, x1, y1, w, { core: '#ffffff', mid: '#e8f0ff', edge: '#8ab0d8', dark: p.dark }, k, t, 0.05);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const kk = ((t * 2 + i / n) % 1);
        v.sprite(v.g, S.STAR4, '#ffffff', x0 + (x1 - x0) * kk, y0 + (y1 - y0) * kk, w * 1.4);
      }
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 8) v.p({ x: x + rr(-18, 18), y: y - rr(top * 0.2, top), life: 0.3, size: rr(6, 10), shape: S.STAR4, ramp: ramp('#ffffff'), layer: L.GLOW });
    };
    o.fall = (v, x, y, _f, i, t) => {
      v.sprite(v.g, S.SOFT, '#ffffff', x, y, 14, 0, 0.6);
      v.sprite(v.main, S.GEAR, '#c8d4e0', x, y, 11, t * 10 + i);
    };
    o.swipe = (v, x, y, ang, top) => {
      v.slash(x + Math.cos(ang) * 14, y - top * 0.5, ang, 32, '#dfe8f4', 0.2, 10);
      v.sprite(v.g, S.STAR4, '#ffffff', x + Math.cos(ang) * 40, y - top * 0.5, 16);
    };
  }

  // FAIRY — pink sparkles, hearts, starbursts, moon glow
  {
    const p = PAL.Fairy;
    const o = L_.Fairy;
    const sparkR = ramp('#ffffff', '#ffd0f4', p.edge);
    o.orb = (v, x, y, _ang, t, id, r) => {
      v.sprite(v.g, S.SOFT, p.edge, x, y, r * 2.4, 0, 0.8);
      v.sprite(v.g, S.STAR4, '#ffffff', x, y, r * 1.8, t * 3);
      v.sprite(v.main, S.SOFT, '#ffffff', x, y, r * 0.7);
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + (i / 3) * TAU + id;
        v.sprite(v.main, S.HEART, '#ff8ad8', x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.2, r * 0.45);
      }
    };
    o.trail = (v, x, y, vx, vy, dt) => {
      if (rnd() < dt * 40) v.p({ x: x + rr(-6, 6), y: y + rr(-6, 6), vx: -vx * 0.05 + rr(-20, 20), vy: -vy * 0.05 + rr(-20, 20), drag: 2, life: rr(0.4, 0.7), size: rr(3, 6), shape: S.STAR4, ramp: sparkR, layer: L.GLOW, flags: F.FLICKER });
      if (rnd() < dt * 8) v.p({ x, y, vx: rr(-20, 20), vy: -30, life: 0.7, size: 4, shape: S.HEART, ramp: ramp('#ff9ee0'), layer: L.MAIN, flags: F.WOBBLE });
    };
    o.impact = (v, x, y, _ang, power, feetY) => {
      v.flashOrb(x, y, 30 + power * 26, p.mid, 0.3);
      v.rays(x, y, 8, 50 + power * 40, p.mid, 0.25, 5, Math.PI / 8);
      v.emit({ x, y, n: 20 + power * 12, shape: S.STAR4, ramp: sparkR, speed: [60, 260], life: [0.4, 0.9], size: [3, 7], drag: 3, layer: L.GLOW, flags: F.FLICKER });
      v.emit({ x, y, n: 6 + power * 4, shape: S.HEART, ramp: ramp('#ff8ad8'), speed: [60, 180], life: [0.6, 1], size: [4, 6], drag: 3, up: -50, layer: L.MAIN, flags: F.WOBBLE });
      v.ring(x, feetY, 6, 50 + power * 30, 0.4, p.mid, 5, { layer: EL.GROUND });
      v.decals.add('petals', x, feetY + 2, 0.7);
    };
    o.aoe = (v, x, y, R, k, t) => {
      aoeRing(v, x, y, R, k, t, p, 12);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + t;
        v.sprite(v.g, S.STAR4, '#ffffff', x + Math.cos(a) * R, y + Math.sin(a) * R * 0.6, 10 * (1 - k));
      }
    };
    o.aura = (v, x, y, top, dt) => {
      if (rnd() < dt * 26) v.p({ x: x + rr(-24, 24), y: y - rr(0, top), vx: 0, vy: -24, life: 0.7, size: rr(3, 6), shape: S.STAR4, ramp: sparkR, layer: L.GLOW, flags: F.FLICKER });
    };
    o.fall = (v, x, y, _f, _i, t) => {
      v.sprite(v.g, S.SOFT, p.mid, x, y, 20);
      v.sprite(v.g, S.STAR4, '#ffffff', x, y, 22, t * 5);
    };
    o.land = (v, x, y, power) => {
      v.pillar(x, y, 30, 320, '#ffd0f0', 0.6);
      o.impact(v, x, y - 20, 0, power, y);
    };
  }

  // NORMAL — white impact stars, dust
  {
    const p = PAL.Normal;
    const o = L_.Normal;
    o.orb = (v, x, y, _ang, t, _id, r) => {
      v.sprite(v.g, S.SOFT, '#fff6e0', x, y, r * 2.2, 0, 0.7);
      v.sprite(v.main, S.STAR5, '#c8c0b0', x, y, r * 1.2, t * 8);
    };
    o.impact = (v, x, y, ang, power, feetY) => {
      v.flashOrb(x, y, 24 + power * 24, '#ffffff', 0.2);
      v.emit({ x, y, n: 3 + Math.round(power * 3), shape: S.STAR5, ramp: ramp('#b8b0a0'), speed: [100, 240], life: [0.3, 0.5], size: [7, 11], grow: 0.4, drag: 4, spin: 8, layer: L.MAIN, flags: F.IMPORTANT });
      v.rays(x, y, 8, 40 + power * 40, '#ffffff', 0.18, 5, ang);
      v.ring(x, y, 6, 40 + power * 30, 0.2, '#ffffff', 5, { squash: 1 });
      v.dust(x, feetY, 5, '#d8d0c0', 0.8);
      void p;
    };
  }

  for (const k of ['Rock', 'Ground', 'Bug', 'Poison', 'Ghost', 'Dark']) L_[k].ribbon = false;
  return L_;
}

// ───────────────────────── extra helpers used by several types ─────────────────────────

export function helix(v: Vfx, x0: number, y0: number, x1: number, y1: number, amp: number, t: number, c1: string, c2: string, a = 1) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  const g = v.g;
  const steps = Math.max(12, Math.min(60, Math.floor(len / 14)));
  for (let s = 0; s < 2; s++) {
    g.strokeStyle = s ? c2 : c1;
    g.globalAlpha = a;
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const off = Math.sin(k * len * 0.05 - t * 30 + s * Math.PI) * amp * Math.min(1, k * 5);
      g.lineTo(x0 + (x1 - x0) * k + nx * off, y0 + (y1 - y0) * k + ny * off);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

export function glyphFx(v: Vfx, x: number, y: number, r: number, col: string, life: number, layer: number = EL.GROUND) {
  v.fx(layer, life, (k, t) => {
    const a = bell(Math.min(1, k * 1.4)) * (1 - k * 0.3);
    v.sprite(v.g, S.GLYPH, col, x, y, r * (0.7 + 0.3 * easeOut(k)), t * 2, a, 1, 0.55);
    v.sprite(v.main, S.GLYPH, '#ffffff', x, y, r * (0.7 + 0.3 * easeOut(k)), t * 2, a * 0.35, 1, 0.55);
  });
}

function darkSlash(v: Vfx, x: number, y: number, ang: number, r: number, delay = 0) {
  v.fx(EL.TOP, 0.32, (k) => {
    const sweep = easeOut(Math.min(1, k * 3));
    const a = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
    const len = r * 2 * sweep;
    const m = v.main;
    const g = v.g;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const x0 = x - c * r;
    const y0 = y - s * r;
    const draw = (ctx: CanvasRenderingContext2D, w: number, col: string, al: number) => {
      ctx.globalAlpha = al * a;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + c * len * 0.5 - s * w, y0 + s * len * 0.5 + c * w, x0 + c * len, y0 + s * len);
      ctx.quadraticCurveTo(x0 + c * len * 0.5 - s * w * 0.3, y0 + s * len * 0.5 + c * w * 0.3, x0, y0);
      ctx.fill();
    };
    draw(g, 18, '#9a60ff', 1);
    draw(m, 14, '#0a0610', 1);
    draw(m, 4, '#c8a8ff', 0.8);
  }, delay);
}

function tornado(v: Vfx, x: number, y: number, r: number, t: number, i: number, a = 1) {
  const g = v.g;
  const m = v.main;
  for (let j = 0; j < 7; j++) {
    const h = j * 22;
    const rr2 = r * (0.35 + j * 0.12);
    const ph = t * 12 + j * 0.8 + i;
    g.globalAlpha = 0.5 * a;
    g.strokeStyle = '#cfe6ff';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(x, y - h, rr2, rr2 * 0.3, 0, ph, ph + 4.2);
    g.stroke();
    m.globalAlpha = 0.6 * a;
    m.strokeStyle = '#ffffff';
    m.lineWidth = 1.5;
    m.beginPath();
    m.ellipse(x, y - h, rr2, rr2 * 0.3, 0, ph + 1, ph + 3);
    m.stroke();
  }
  g.globalAlpha = 1;
  m.globalAlpha = 1;
}

/** A meteor falling diagonally with a flame tail. */
export function meteor(v: Vfx, x: number, y: number, i: number, t: number, flameR: number, glowC: string, rockC: string) {
  const ang = Math.PI / 2 + 0.45;
  for (let j = 0; j < 4; j++) {
    const L = 14 + j * 9;
    v.sprite(v.g, S.FLAME, j < 2 ? glowC : '#ffd0a0', x - Math.cos(ang) * L * 0.9, y - Math.sin(ang) * L * 0.9, 22 - j * 3, ang + Math.PI / 2, 0.8 - j * 0.15);
  }
  v.sprite(v.g, S.SOFT, glowC, x, y, 22);
  v.sprite(v.main, S.ROCK, rockC, x, y, 10 + (i % 2) * 2, t * 6);
  if (rnd() < 0.5) v.p({ x, y, vx: rr(-30, 30), vy: -60, g: -60, drag: 2, life: 0.4, size: rr(6, 10), size1: 2, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.92 });
}

export const LOOKS: Record<string, Look> = make();
export function look(type: TypeName | string): Look {
  return LOOKS[type] ?? LOOKS.Normal;
}

void darken;

/**
 * Build the common (shape, colour) textures in small idle batches so the first big hit of a match
 * doesn't stall on texture generation.
 */
export function prewarmTextures(build: (shape: number, color: string) => void) {
  const jobs: [number, string][] = [];
  const shapes = [S.SOFT, S.GLOW, S.STREAK, S.MOTE, S.STAR4, S.RING];
  for (const p of Object.values(PAL)) for (const c of [p.core, p.mid, p.edge]) for (const sh of shapes) jobs.push([sh, c]);
  for (const c of ['#ffffff', '#fff2b0', '#ffc838', '#ff8a1a', '#f04a12', '#b0200a', '#3a1a14']) jobs.push([S.FLAME, c]);
  for (const c of ['#9fe0ff', '#bff4ff', '#6cc24a', '#3f9a2f', '#9a8a6a', '#8a6a44', '#a84ad8']) jobs.push([S.DROP, c], [S.SHARD, c], [S.LEAF, c], [S.ROCK, c], [S.SLIME, c]);
  let i = 0;
  const step = () => {
    const end = Math.min(jobs.length, i + 24);
    for (; i < end; i++) build(jobs[i][0], jobs[i][1]);
    if (i < jobs.length) setTimeout(step, 16);
  };
  setTimeout(step, 200);
}
