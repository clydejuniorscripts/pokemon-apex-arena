// Effects from the second reference clip (docs/reference/moves-clip): dash trails, heavy slams,
// trapping vortexes, wind storms, ice paths, afterimages, beam clashes, gravity rings,
// telekinesis rocks and psychic tethers. Registered onto the signature table by signature.ts.

import { FLOOR, WORLD } from '../../sim/arena';
import { EL, F, L, S, type Vfx, ramp } from './index';
import { bolt } from './lightning';
import { PAL, glyphFx, look } from './looks';
import type { ActionLike, Actor, ImpactOpts, MoveFx, ProjLike, Signature } from './moves';
import { TAU, bell, clamp, easeIn, easeInOut, easeOut, hexA, lighten, rnd, rr } from './util';

type Def = (ids: string[], s: Signature) => void;

// ───────────────────────── 1. dash trail ─────────────────────────

const lastPos = new WeakMap<object, { x: number; y: number }>();

/** Long dust stream + speed lines behind a dashing actor; type-tinted for elemental rushes. */
export function dashTrail(v: Vfx, f: Actor, type: string, dt: number, strength = 1) {
  const lp = lastPos.get(f);
  lastPos.set(f, { x: f.x, y: f.y });
  if (!lp || dt <= 0) return;
  const vx = (f.x - lp.x) / dt;
  const vy = (f.y - lp.y) / dt;
  const sp = Math.hypot(vx, vy);
  if (sp < 140) return;
  const dx = vx / sp;
  const dy = vy / sp;
  const nx = -dy;
  const ny = dx;
  const n = dt * 70 * strength * v.quality;
  for (let i = 0; i < n; i++) {
    // dust kicked up at the feet, stretched behind
    const back = rr(4, 26);
    v.p({ x: f.x - dx * back + nx * rr(-8, 8), y: f.y + 2 - dy * back + ny * rr(-4, 4), vx: -dx * rr(30, 90), vy: -dy * rr(30, 90) - rr(4, 14), drag: 2.5, life: rr(0.5, 0.9), size: rr(5, 8), size1: rr(14, 22), shape: S.SMOKE, ramp: ramp('#cbb89a'), layer: L.GROUND, alpha: 0.6 });
  }
  // speed lines along the motion at body height
  if (rnd() < dt * 40 * strength) {
    const off = rr(-26, 6);
    v.p({ x: f.x - dx * rr(20, 50) + nx * rr(-16, 16), y: f.y + off - dy * rr(20, 50), vx: -dx * 380, vy: -dy * 380, life: 0.16, size: 3, shape: S.STREAK, ramp: ramp('#ffffff'), layer: L.ADD, alpha: 0.8, flags: F.STRETCH });
  }
  // elemental tint
  if (rnd() > dt * 50 * strength) return;
  const bx = f.x - dx * rr(6, 24);
  const by = f.y - rr(6, 30);
  switch (type) {
    case 'Electric':
      v.p({ x: bx, y: by, vx: rr(-160, 160), vy: rr(-200, 40), g: 700, life: 0.3, size: 3, shape: S.STREAK, ramp: ramp('#ffffff', '#fff15a'), layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      if (rnd() < 0.3) {
        const seed = (rnd() * 1e6) | 0;
        v.fx(EL.TOP, 0.07, (k) => bolt(v.main, v.g, bx, by, bx - dx * 30 + rr(-10, 10), by - dy * 30 + rr(-10, 10), { seed, color: '#fff15a', width: 1.6, depth: 3, branches: 0, alpha: 1 - k }));
      }
      break;
    case 'Fire':
      v.p({ x: bx, y: by, vx: -dx * 60, vy: -dy * 60 - 60, g: -120, drag: 2, life: rr(0.25, 0.45), size: rr(7, 11), size1: 2, shape: S.FLAME, ramp: ramp('#fff2b0', '#ffc838', '#ff8a1a', '#f04a12', '#b0200a'), layer: L.MAIN, flags: F.ORIENT });
      break;
    case 'Water':
      v.p({ x: bx, y: by, vx: -dx * 120 + rr(-60, 60), vy: -dy * 120 - rr(60, 160), g: 800, life: 0.5, size: rr(2.5, 4), shape: S.DROP, ramp: ramp('#9fe0ff'), layer: L.MAIN, flags: F.ORIENT });
      break;
    case 'Ice':
      v.p({ x: bx, y: by, vx: -dx * 80, vy: -dy * 80, drag: 2, life: 0.5, size: rr(3, 5), shape: S.STAR4, ramp: ramp('#ffffff', '#bff4ff'), layer: L.GLOW, flags: F.FLICKER });
      break;
    case 'Rock':
    case 'Ground':
      v.p({ x: bx, y: f.y, vx: -dx * 100 + rr(-40, 40), vy: -dy * 60, g: 900, life: 0.8, size: rr(2, 4), rot: rnd() * 6, vr: 8, shape: S.ROCK, ramp: ramp('#8a7a66'), layer: L.MAIN, flags: F.BOUNCE, h: 2, vh: rr(80, 180) });
      break;
    case 'Flying':
      v.p({ x: bx, y: by, vx: -dx * 60, vy: -dy * 60, g: 30, drag: 1.5, life: 0.9, size: rr(4, 6), rot: rnd() * 6, vr: 4, shape: S.FEATHER, ramp: ramp('#f4f4f8'), layer: L.MAIN, flags: F.WOBBLE });
      break;
    case 'Dark':
    case 'Ghost':
      v.p({ x: bx, y: by, vx: -dx * 50, vy: -dy * 50 - 10, drag: 2, life: 0.7, size: 7, size1: 16, shape: S.SMOKE, ramp: ramp('#140c1c'), layer: L.MAIN, alpha: 0.6 });
      break;
    case 'Steel':
    case 'Fighting':
      v.p({ x: bx, y: by, life: 0.2, size: rr(6, 10), shape: S.STAR4, ramp: ramp('#ffffff'), layer: L.GLOW });
      break;
  }
}

// ───────────────────────── 2. heavy slam ─────────────────────────

function heavySlam(fx: MoveFx, x: number, y: number, type: string, o: ImpactOpts) {
  const v = fx.v;
  const feetY = o.feetY ?? y + 22;
  // impact star at the contact point
  v.emit({ x, y, n: 1, shape: S.STAR5, ramp: ramp('#ffd860'), speed: [0, 0], life: [0.28, 0.28], size: [22, 22], grow: 0.4, layer: L.MAIN, flags: F.IMPORTANT });
  v.rays(x, y, 12, 90, '#ffe8a0', 0.22, 7);
  v.flashOrb(x, y, 46, '#ffe8a0', 0.2);
  // billowing dust-cloud ring at the target's feet
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    v.p({ x: x + Math.cos(a) * 18, y: feetY + Math.sin(a) * 8, vx: Math.cos(a) * rr(70, 130), vy: Math.sin(a) * rr(30, 60) - 6, drag: 2.6, life: rr(0.8, 1.2), size: rr(9, 13), size1: rr(22, 30), rot: rnd() * 6, vr: rr(-1, 1), shape: S.SMOKE, ramp: ramp('#d6c4a4'), layer: L.MAIN, alpha: 0.85, flags: F.IMPORTANT });
  }
  v.ring(x, feetY, 12, 90, 0.45, '#e8dcc0', 7, { layer: EL.GROUND });
  // rock chunks thrown out
  v.debris(x, feetY, 12, '#8a7a66', 1.3);
  v.decals.add('crater', x, feetY + 3, 0.75);
  v.requestShake(12);
  if (type === 'Fire') look('Fire').impact(v, x, y, o.ang ?? 0, 0.7, feetY);
}

// ───────────────────────── 3. trapping vortex ─────────────────────────

interface VortexStyle {
  c1: string;
  c2: string;
  core: string;
  kind: 'flame' | 'water' | 'sand' | 'swarm' | 'cage' | 'band';
}
const VORTEX: Record<string, VortexStyle> = {
  firespin: { c1: '#ff4a12', c2: '#ffae2a', core: '#fff2b0', kind: 'flame' },
  magmastorm: { c1: '#c0200a', c2: '#ff7a1a', core: '#ffe08a', kind: 'flame' },
  whirlpool: { c1: '#1f6fe0', c2: '#5ac8ff', core: '#eafcff', kind: 'water' },
  sandtomb: { c1: '#a8742e', c2: '#e0c080', core: '#fff0c8', kind: 'sand' },
  infestation: { c1: '#6a7a10', c2: '#cde84a', core: '#f4ffb0', kind: 'swarm' },
  thundercage: { c1: '#ffc400', c2: '#fff15a', core: '#ffffff', kind: 'cage' },
  wrap: { c1: '#a89870', c2: '#efe9dc', core: '#ffffff', kind: 'band' },
  bind: { c1: '#a89870', c2: '#efe9dc', core: '#ffffff', kind: 'band' },
  snaptrap: { c1: '#8a6a44', c2: '#c8a878', core: '#ffffff', kind: 'band' },
};

/** Ribbons spiralling around a (live) target for ~1.5 s; back halves behind the sprite, front halves over it. */
export function vortex(v: Vfx, target: Actor, st: VortexStyle, dur = 1.5) {
  const seed = rnd() * 10;
  const ringsN = 6;
  const drawHalf = (front: boolean) => (k: number, t: number) => {
    const fade = Math.min(1, k * 6) * (k > 0.8 ? (1 - k) / 0.2 : 1);
    const tighten = 1 - 0.25 * easeIn(k);
    const x = target.x;
    const y = target.y;
    const g = v.g;
    const m = v.main;
    for (let i = 0; i < ringsN; i++) {
      const h = (i / (ringsN - 1)) * 64;
      const R = (36 - h * 0.12) * tighten * (st.kind === 'cage' ? 1 : 1 + 0.08 * Math.sin(t * 9 + i));
      const rot = t * (st.kind === 'water' ? 7 : 9) * (i % 2 ? -1 : 1) + i * 1.3 + seed;
      const a0 = front ? 0 : Math.PI;
      // each ring is a partial arc that slides around
      const span = st.kind === 'cage' ? Math.PI : Math.PI * 0.75;
      const s0 = a0 + (((rot % TAU) + TAU) % Math.PI);
      const cy = y - h;
      g.globalAlpha = fade * (front ? 0.9 : 0.5);
      g.strokeStyle = i % 2 ? st.c1 : st.c2;
      g.lineWidth = st.kind === 'band' ? 9 : 7;
      g.beginPath();
      g.ellipse(x, cy, R, R * 0.32, 0, s0, s0 + span);
      g.stroke();
      m.globalAlpha = fade * (front ? 0.95 : 0.4);
      m.strokeStyle = st.kind === 'water' ? '#ffffff' : st.core;
      m.lineWidth = st.kind === 'band' ? 3 : 2;
      if (st.kind === 'water') m.setLineDash([5, 6]);
      m.beginPath();
      m.ellipse(x, cy, R, R * 0.32, 0, s0, s0 + span);
      m.stroke();
      if (st.kind === 'water') m.setLineDash([]);
    }
    m.globalAlpha = 1;
    g.globalAlpha = 1;
    if (!front) return;
    if (st.kind === 'cage') {
      // electric bars of the cage
      const s = Math.floor(t * 24);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + t * 2;
        const bx = x + Math.cos(a) * 34;
        const byy = y + Math.sin(a) * 11;
        if (Math.sin(a) < -0.2) continue;
        bolt(v.main, v.g, bx, byy, bx, byy - 70, { seed: s * 7 + i, color: st.c2, width: 2, depth: 4, branches: 0, alpha: fade });
      }
    }
  };
  v.fx(EL.GROUND, dur, drawHalf(false));
  v.fx(EL.TOP, dur, (k, t) => {
    drawHalf(true)(k, t);
    // particles riding the vortex
    if (rnd() < 0.6) {
      const a = rnd() * TAU;
      const h = rr(0, 60);
      const px = target.x + Math.cos(a) * 34;
      const py = target.y - h + Math.sin(a) * 10;
      switch (st.kind) {
        case 'flame':
          v.p({ x: px, y: py, vx: -Math.sin(a) * 120, vy: -rr(40, 100), g: -60, life: 0.35, size: rr(7, 11), size1: 2, shape: S.FLAME, ramp: ramp('#fff2b0', '#ffc838', '#ff8a1a', '#f04a12'), layer: L.MAIN, flags: F.ORIENT });
          break;
        case 'water':
          v.p({ x: px, y: py, vx: -Math.sin(a) * 160, vy: -rr(40, 120), g: 600, life: 0.4, size: rr(2, 4), shape: S.DROP, ramp: ramp('#bfeaff'), layer: L.MAIN, flags: F.ORIENT });
          break;
        case 'sand':
          v.p({ x: px, y: py, vx: -Math.sin(a) * 200, vy: Math.cos(a) * 40, life: 0.4, size: rr(1.5, 2.5), shape: S.DOT, ramp: ramp('#d9b77a'), layer: L.MAIN });
          if (rnd() < 0.3) v.p({ x: px, y: target.y, vx: rr(-30, 30), vy: -20, drag: 2, life: 0.8, size: 8, size1: 18, shape: S.SMOKE, ramp: ramp('#d9b77a'), layer: L.MAIN, alpha: 0.45 });
          break;
        case 'swarm':
          v.p({ x: px, y: py, vx: -Math.sin(a) * 150, vy: Math.cos(a) * 50, life: 0.4, size: 3, shape: S.MOTE, ramp: ramp('#f4ffb0', '#cde84a'), layer: L.GLOW, flags: F.FLICKER });
          break;
        case 'cage':
          v.p({ x: px, y: py, vx: rr(-120, 120), vy: rr(-120, 40), g: 600, life: 0.3, size: 2.5, shape: S.STREAK, ramp: ramp('#ffffff', '#fff15a'), layer: L.ADD, flags: F.STRETCH | F.BLOOM });
          break;
        case 'band':
          break;
      }
    }
  });
  if (st.kind === 'sand') v.decals.add('sand', target.x, target.y + 2, 1.1);
  if (st.kind === 'flame') v.decals.add('scorch', target.x, target.y + 2, 0.9);
}

// ───────────────────────── 4. wind storm ─────────────────────────

/** Diagonal wind streaks sweeping across the whole arena with leaves and pebbles tumbling through. */
export function windStorm(v: Vfx, dir: number, dur = 1.4, strength = 1) {
  const N = 46;
  const ys = new Float32Array(N);
  const ph = new Float32Array(N);
  const ln = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    ys[i] = rr(FLOOR.y0 - 80, FLOOR.y1 + 60);
    ph[i] = rnd();
    ln[i] = rr(60, 160);
  }
  const W = WORLD.w + 300;
  v.fx(EL.TOP, dur, (k, t) => {
    const a = bell(Math.min(1, k * 1.2)) * strength;
    const g = v.g;
    const m = v.main;
    g.lineCap = m.lineCap = 'round';
    for (let i = 0; i < N; i++) {
      const p = (ph[i] + t * (1.1 + ph[i] * 0.6)) % 1;
      const x = dir > 0 ? -150 + p * W : WORLD.w + 150 - p * W;
      const y = ys[i] + p * 140;
      const L = ln[i];
      const x2 = x - dir * L;
      const y2 = y - L * 0.22;
      g.globalAlpha = a * 0.5;
      g.strokeStyle = '#9cc8f5';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + x2) / 2, (y + y2) / 2 - 8, x2, y2);
      g.stroke();
      m.globalAlpha = a * 0.75;
      m.strokeStyle = '#f0f8ff';
      m.lineWidth = 1.5;
      m.beginPath();
      m.moveTo(x, y);
      m.quadraticCurveTo((x + x2) / 2, (y + y2) / 2 - 8, x2, y2);
      m.stroke();
    }
    g.globalAlpha = m.globalAlpha = 1;
    // debris tumbling through
    if (k < 0.85 && rnd() < 0.9 * strength) {
      const x = dir > 0 ? rr(-60, 100) : WORLD.w - rr(-60, 100);
      const y = rr(FLOOR.y0 - 40, FLOOR.y1);
      const leaf = rnd() < 0.6;
      v.p({ x, y, vx: dir * rr(500, 800), vy: rr(60, 180), life: 2, size: leaf ? rr(3, 5) : rr(2, 4), rot: rnd() * 6, vr: rr(-14, 14), shape: leaf ? S.LEAF : S.ROCK, ramp: ramp(leaf ? (rnd() < 0.5 ? '#6cc24a' : '#c8a040') : '#8a7a66'), layer: L.MAIN, flags: F.WOBBLE });
    }
  });
}

/** Buffeting gusts around a target. */
function buffet(v: Vfx, x: number, feetY: number, dir: number) {
  for (let i = 0; i < 4; i++) v.slash(x - dir * 10, feetY - 30 + (i - 1.5) * 12, dir > 0 ? 0 : Math.PI, 26 + i * 4, '#cfe6ff', 0.3, 5, i % 2 === 0, i * 0.05);
  v.dust(x, feetY, 6, '#d8d0c0', 0.9);
}

// ───────────────────────── 5. ice path ─────────────────────────

/** Persistent sheet of cracked ice from (x0,y0) to (x1,y1) on the floor, plus cold mist. */
export function icePath(v: Vfx, x0: number, y0: number, x1: number, y1: number, width = 1) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 8) return;
  const rot = Math.atan2(y1 - y0, x1 - x0);
  v.decals.add('icepath', x0, y0, width, '#000000', 10, rot, len / 256);
  for (let i = 0; i < Math.min(14, len / 30); i++) {
    const k = rnd();
    v.p({ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, vx: rr(-20, 20), vy: -rr(4, 14), drag: 1, life: rr(0.9, 1.6), size: rr(8, 12), size1: 24, shape: S.SMOKE, ramp: ramp('#e8f8ff'), layer: L.MAIN, alpha: 0.35, delay: k * 0.15 });
  }
}
const iceLaid = new Map<number, { x: number; y: number }>();

// ───────────────────────── 6. afterimages (state lives on MoveFx) ─────────────────────────

const AFTER_COL: Record<string, string> = { doubleteam: '#9ab0ff', minimize: '#ff9ad8', agility: '#ffd27a', shadowsneak: '#6a3aa8', quickguard: '#ffb050' };

// ───────────────────────── 7. beam clash ─────────────────────────

/** Two beams meeting: an unstable orb mixing both colours, crackle, then a shockwave on resolve. */
export function clash(v: Vfx, x: number, y: number, typeA: string, typeB: string, winner: number | null) {
  const pa = PAL[typeA] ?? PAL.Normal;
  const pb = PAL[typeB] ?? PAL.Normal;
  const has = (t: string) => typeA === t || typeB === t;
  const steam = has('Fire') && (has('Water') || has('Ice'));
  const discharge = has('Electric') && has('Water');
  const T = 0.55;
  v.requestShake(8);
  v.fx(EL.TOP, T, (k, t) => {
    const r = 10 + 30 * easeOut(k);
    const j = 3 + k * 4;
    const ox = Math.sin(t * 47) * j;
    const oy = Math.cos(t * 39) * j;
    v.sprite(v.g, S.GLOW, pa.mid, x - 6 + ox, y + oy, r * 2.2, 0, 0.9);
    v.sprite(v.g, S.GLOW, pb.mid, x + 6 - ox, y - oy, r * 2.2, 0, 0.9);
    v.spriteAdd(S.SOFT, pa.edge, x - r * 0.25 + ox, y, r, 0, 0.8);
    v.spriteAdd(S.SOFT, pb.edge, x + r * 0.25 - ox, y, r, 0, 0.8);
    v.sprite(v.main, S.SOFT, '#ffffff', x, y, r * 0.45 * (1 + 0.2 * Math.sin(t * 60)));
    const s = Math.floor(t * 30);
    for (let i = 0; i < 3; i++) {
      const a = s * 1.7 + i * 2.1;
      bolt(v.main, v.g, x, y, x + Math.cos(a) * r * 2, y + Math.sin(a) * r * 1.6, { seed: s * 13 + i, color: i % 2 ? pa.mid : pb.mid, width: 1.8, depth: 3, branches: 1 });
    }
    if (rnd() < 0.8) {
      const a = rnd() * TAU;
      v.p({ x, y, vx: Math.cos(a) * rr(150, 400), vy: Math.sin(a) * rr(150, 400), drag: 2, life: 0.35, size: 3, shape: S.STREAK, ramp: ramp('#ffffff', rnd() < 0.5 ? pa.mid : pb.mid), layer: L.ADD, flags: F.STRETCH | F.BLOOM });
    }
  });
  // resolve: shockwave + flash
  v.fx(EL.TOP, 0.01, () => {
    v.screen.impactFrame(0.14, 0.9);
    v.screen.flash('#ffffff', 0.35, 4);
    v.flashOrb(x, y, 80, lighten(winner === 1 ? pb.mid : pa.mid, 0.3), 0.4);
    v.ring(x, y, 10, 150, 0.5, '#ffffff', 9, { squash: 1 });
    v.ring(x, y + 30, 10, 200, 0.6, winner === 1 ? pb.edge : pa.edge, 8, { layer: EL.GROUND });
    v.rays(x, y, 16, 160, '#ffffff', 0.3, 6);
    v.sparks(x, y, 30, winner === 1 ? pb.mid : pa.mid, 600);
    v.requestShake(14);
    if (steam) {
      v.emit({ x, y, n: 34, shape: S.SMOKE, ramp: ramp('#f4f8fc'), speed: [40, 220], life: [1.4, 2.4], size: [14, 22], grow: 2.4, drag: 1.8, up: -70, layer: L.MAIN, alpha: 0.75, flags: F.IMPORTANT });
      v.emit({ x, y, n: 12, shape: S.SMOKE, ramp: ramp('#ffffff'), speed: [10, 60], life: [1.8, 2.6], size: [20, 30], grow: 2, up: -110, layer: L.MAIN, alpha: 0.6, delay: [0.1, 0.4] });
    }
    if (discharge) {
      const seed = (rnd() * 1e6) | 0;
      v.fx(EL.TOP, 0.45, (k, t) => {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + seed;
          bolt(v.main, v.g, x, y, x + Math.cos(a) * 130, y + Math.sin(a) * 90, { seed: seed + Math.floor(t * 30) * 9 + i, color: '#fff15a', width: 2.4, depth: 5, branches: 2, alpha: 1 - k });
        }
      });
    }
  }, T);
}

// ───────────────────────── 8. gravity ─────────────────────────

function gravityField(fx: MoveFx, f: Actor, a: ActionLike, col: string) {
  const v = fx.v;
  v.ring(f.x, f.y, 20, 760, 1.3, col, 12, { layer: EL.GROUND });
  v.ring(f.x, f.y, 10, 520, 1.1, lighten(col, 0.4), 6, { layer: EL.GROUND, delay: 0.12 });
  glyphFx(v, f.x, f.y, 60, col, 1.2);
  for (const [x, y] of [[f.x, f.y], [a.tx, a.ty]] as const) {
    v.fx(EL.GROUND, 0.01, () => {
      v.decals.add('crater', x, y + 3, 0.9, '#000000', 9);
      v.decals.add('stain', x, y + 3, 1.1, '#3a1a5a', 9);
      // the air presses down
      v.emit({ x, y: y - 90, n: 14, shape: S.STREAK, ramp: ramp('#ffffff', col), speed: [380, 520], dir: Math.PI / 2, spread: 0.05, r: 40, life: [0.2, 0.3], size: [3, 4], layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      v.dust(x, y, 8, '#9a8aa8', 1);
      v.requestShake(8);
    }, 0.25);
  }
  v.screen.pulse(col, 0.6);
}

// ───────────────────────── 9. telekinesis rocks ─────────────────────────

interface Rock {
  bx: number;
  by: number;
  h: number;
  size: number;
  spin: number;
  crystal: boolean;
  hitDone: boolean;
}
interface RockState {
  rocks: Rock[];
  born: number;
  mode: 'hover' | 'throw' | 'crush';
  rel: number;
  tx: number;
  ty: number;
  done: boolean;
}
const rockStates = new WeakMap<ActionLike, RockState>();

function raiseRocks(fx: MoveFx, f: Actor, a: ActionLike) {
  if (rockStates.has(a)) return;
  const v = fx.v;
  const id = a.move.id;
  const crystals = id === 'powergem' ? 1 : id === 'ancientpower' ? 0.3 : 0;
  const n = id === 'psychic' || id === 'psystrike' ? 6 : 7;
  const st: RockState = { rocks: [], born: v.time, mode: 'hover', rel: 0, tx: a.tx, ty: a.ty, done: false };
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + rr(-0.3, 0.3);
    const d = rr(46, 86);
    st.rocks.push({ bx: f.x + Math.cos(ang) * d, by: f.y + Math.sin(ang) * d * 0.5, h: rr(34, 70), size: rr(8, 14), spin: rr(-3, 3), crystal: rnd() < crystals, hitDone: false });
    v.dust(f.x + Math.cos(ang) * d, f.y + Math.sin(ang) * d * 0.5, 2, '#b8a890', 0.5);
  }
  rockStates.set(a, st);
  const pos = (r: Rock, i: number, now: number): [number, number, number, number] => {
    // returns [x, groundY, height, alpha]
    const age = now - st.born;
    const rise = easeOut(clamp(age / 0.35, 0, 1));
    let x = r.bx + Math.sin(now * 2 + i) * 3;
    let gy = r.by;
    let h = r.h * rise + Math.sin(now * 3 + i * 1.7) * 4;
    if (st.mode !== 'hover') {
      const k = clamp((now - st.rel - i * 0.05) / 0.32, 0, 1);
      if (st.mode === 'throw') {
        const e = easeIn(k);
        x = x + (st.tx - x) * e;
        gy = gy + (st.ty - gy) * e;
        h = h * (1 - e) + 22 * e + Math.sin(k * Math.PI) * 30;
      } else {
        // crush: swing into an orbit around the target, then slam inward
        const ang = (i / st.rocks.length) * TAU + now * 3;
        const rr2 = 60 * (1 - easeIn(clamp((now - st.rel - 0.3) / 0.18, 0, 1)) * 0.7);
        const ox = st.tx + Math.cos(ang) * rr2;
        const oy = st.ty + Math.sin(ang) * rr2 * 0.5;
        const e = easeInOut(k);
        x = x + (ox - x) * e;
        gy = gy + (oy - gy) * e;
        h = h * (1 - e) + 30 * e;
      }
      if (k >= 1 && !r.hitDone && (st.mode === 'throw' || now - st.rel > 0.5)) {
        r.hitDone = true;
        v.debris(x, gy, 4, r.crystal ? '#c8f0ff' : '#8a7a66', 0.8, r.crystal ? S.SHARD : S.ROCK);
        v.flashOrb(x, gy - h, 14, r.crystal ? '#ff9ad8' : '#d8cca0', 0.15);
        v.requestShake(3);
      }
    }
    return [x, gy, h, r.hitDone ? 0 : 1];
  };
  // shadows on the ground pass
  v.fx(EL.GROUND, 4, () => {
    if (st.done) return;
    const m = v.main;
    st.rocks.forEach((r, i) => {
      const [x, gy, h, al] = pos(r, i, v.time);
      if (al <= 0) return;
      m.fillStyle = `rgba(0,0,0,${0.35 * (1 - Math.min(0.6, h / 160))})`;
      m.beginPath();
      m.ellipse(x, gy + 2, r.size * 1.1, r.size * 0.4, 0, 0, TAU);
      m.fill();
    });
  });
  v.fx(EL.TOP, 4, () => {
    if (st.done) return;
    let alive = 0;
    st.rocks.forEach((r, i) => {
      const [x, gy, h, al] = pos(r, i, v.time);
      if (al <= 0) return;
      alive++;
      const y = gy - h;
      const glowC = r.crystal ? '#ff9ad8' : '#c070ff';
      v.sprite(v.g, S.GLOW, glowC, x, y, r.size * 1.8, 0, 0.35);
      if (r.crystal) v.sprite(v.main, S.SHARD, '#c8f0ff', x, y, r.size * 1.2, v.time * r.spin * 0.5);
      else v.sprite(v.main, S.ROCK, '#9a8a6a', x, y, r.size, v.time * r.spin);
    });
    if (st.mode !== 'hover' && alive === 0) st.done = true;
    if (st.mode === 'hover' && v.time - st.born > 3.5) st.done = true;
  });
}

function releaseRocks(a: ActionLike, now: number) {
  const st = rockStates.get(a);
  if (!st) return;
  st.mode = a.move.id === 'ancientpower' || a.move.id === 'powergem' || a.move.id === 'meteorbeam' ? 'throw' : 'crush';
  st.rel = now;
  st.tx = a.tx;
  st.ty = a.ty;
}

// ───────────────────────── 10. psychic tethers ─────────────────────────

/** Dotted, pulsing purple line with glints travelling from the user to the target. */
export function tether(v: Vfx, x0: number, y0: number, x1: number, y1: number, t: number, alpha: number, col = '#c070ff') {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 4) return;
  const dx = (x1 - x0) / len;
  const dy = (y1 - y0) / len;
  const m = v.main;
  const g = v.g;
  for (let d = 0; d < len; d += 8) {
    const pulse = 0.5 + 0.5 * Math.sin(d * 0.08 - t * 12);
    const px = x0 + dx * d;
    const py = y0 + dy * d;
    m.globalAlpha = alpha * (0.45 + 0.55 * pulse);
    m.fillStyle = pulse > 0.7 ? '#ffffff' : lighten(col, 0.4);
    const s = 1.5 + pulse;
    m.fillRect(px - s / 2, py - s / 2, s, s);
  }
  g.globalAlpha = alpha * 0.4;
  g.strokeStyle = col;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.globalAlpha = 1;
  m.globalAlpha = 1;
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.9 + i / 3) % 1;
    v.sprite(g, S.STAR4, '#ffffff', x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 7, t * 4, alpha);
  }
  v.sprite(g, S.GLOW, col, x1, y1, 16, 0, alpha * 0.7);
}

// ───────────────────────── registration ─────────────────────────

const DASH = ['quickattack', 'extremespeed', 'aquajet', 'machpunch', 'bulletpunch', 'accelerock', 'iceshard', 'suckerpunch', 'takedown', 'doubleedge', 'headsmash', 'wildcharge', 'flareblitz', 'bravebird', 'volttackle', 'jetpunch', 'shadowsneak', 'uturn', 'flipturn'];
const SLAM = ['bodyslam', 'heavyslam', 'heatcrash', 'gigaimpact', 'rockclimb', 'highhorsepower', 'stomp', 'drumbeating', 'bodypress', 'stompingtantrum'];
const ICE = ['icebeam', 'freezedry', 'glaciate', 'frostbreath', 'icywind', 'freezingglare'];
const AFTER = ['doubleteam', 'minimize', 'agility', 'shadowsneak', 'quickguard'];
const GRAV: Record<string, string> = { gravity: '#a050e0', trickroom: '#ff6ad8', magicroom: '#ffb050', wonderroom: '#6ad8ff' };
const ROCKS = ['ancientpower', 'powergem', 'psychic', 'psystrike', 'meteorbeam', 'telekinesis'];
const TETHER = ['meanlook', 'block', 'imprison', 'spiderweb', 'taunt'];

export function registerExtras(extend: Def) {
  extend(DASH, {
    acting(fx, f, a, dt) {
      if (a.stage === 'approach' || a.stage === 'windup') dashTrail(fx.v, f, a.move.type, dt, 1.4);
      return false;
    },
  });
  extend(SLAM, {
    impact(fx, x, y, m, o) {
      heavySlam(fx, x, y, m.type, o);
      return false; // keep the type look on top
    },
  });
  for (const [id, st] of Object.entries(VORTEX)) {
    extend([id], {
      impact(fx, x, y, _m, o) {
        vortex(fx.v, o.target ?? { x, y: o.feetY ?? y + 22 }, st);
        return false;
      },
    });
  }
  // wind storm
  const windDir = (p: { owner: Actor; target: Actor }) => (p.target.x >= p.owner.x ? 1 : -1);
  extend(['hurricane', 'bleakwindstorm', 'aircutter', 'gust', 'twister'], {
    spawn(fx, p) {
      windStorm(fx.v, windDir(p), p.kind === 'projectile' ? 0.9 : 1.5, p.kind === 'projectile' ? 0.6 : 1);
      return false;
    },
    impact(fx, x, _y, _m, o) {
      buffet(fx.v, x, o.feetY ?? _y + 22, o.from && o.from.x > x ? -1 : 1);
      return false;
    },
  });
  extend(['whirlwind', 'tailwind', 'defog'], {
    release(fx, f, a) {
      windStorm(fx.v, a.tx >= f.x ? 1 : -1, 1.6, 1);
      return false;
    },
  });
  // ice path
  extend(ICE, {
    spawn(fx, p) {
      if (p.kind === 'beam') {
        const [x0, y0] = fx.beamOrigin(p);
        icePath(fx.v, x0, y0 + 16, p.x, p.y + 16, 1.1);
      } else if (p.kind === 'aoe') {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          fx.v.fx(EL.GROUND, 0.01, () => icePath(fx.v, p.x, p.y, p.x + Math.cos(a) * 240, p.y + Math.sin(a) * 140, 0.7), 0.05 + i * 0.02);
        }
      }
      return false;
    },
    tick(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      const last = iceLaid.get(p.id);
      if (!last) {
        if (iceLaid.size > 32) iceLaid.clear();
        iceLaid.set(p.id, { x: p.x, y: p.y + 30 });
      } else if (Math.hypot(p.x - last.x, p.y + 30 - last.y) > 48) {
        icePath(fx.v, last.x, last.y, p.x, p.y + 30, 0.8);
        last.x = p.x;
        last.y = p.y + 30;
      }
      return false;
    },
  });
  extend(['blizzard'], {
    landed(fx, p) {
      for (let i = 0; i < 3; i++) icePath(fx.v, p.x - 150, p.y - 30 + i * 30, p.x + 40, p.y - 10 + i * 20, 0.9);
      return false;
    },
  });
  // afterimages
  extend(AFTER, {
    release(fx, f, a, top) {
      const col = AFTER_COL[a.move.id] ?? '#9ab0ff';
      fx.startAfterimages(f, col, a.move.id === 'shadowsneak' ? 0.7 : 1.2);
      if (a.move.fx === 'melee') return false;
      // self moves: keep it light so the copies read (no big aura pillar)
      const v = fx.v;
      v.ring(f.x, f.y, 8, 70, 0.5, col, 4, { layer: EL.GROUND });
      v.emit({ x: f.x, y: f.y - top * 0.5, n: 14, shape: S.STREAK, ramp: ramp('#ffffff', col), speed: [200, 420], life: [0.15, 0.3], size: [2.5, 4], layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      return true;
    },
  });
  // gravity rooms
  for (const [id, col] of Object.entries(GRAV)) {
    extend([id], {
      release(fx, f, a) {
        gravityField(fx, f, a, col);
        return true;
      },
    });
  }
  // telekinesis rocks
  extend(ROCKS, {
    acting(fx, f, a) {
      if (a.stage === 'windup' || a.stage === 'charge') raiseRocks(fx, f, a);
      return false;
    },
    release(fx, _f, a) {
      releaseRocks(a, fx.v.time);
      return false;
    },
  });
  // psychic tethers (status moves + the windup of Psychic / Psystrike)
  extend(TETHER, {
    release(fx, f, a, top) {
      const v = fx.v;
      const col = a.move.id === 'spiderweb' ? '#e8e8f0' : a.move.id === 'taunt' ? '#ff6a6a' : '#c070ff';
      v.fx(EL.TOP, 1.3, (k, t) => tether(v, f.x, f.y - top * 0.6, a.tx, a.ty - 24, t, bell(Math.min(1, k * 1.3)), col));
      return true;
    },
  });
  extend(['psychic', 'psystrike', 'psyshock'], {
    telegraph(fx, f, a, top) {
      if (a.stage !== 'windup') return false;
      const k = clamp(a.t / Math.max(0.01, a.windup), 0, 1);
      tether(fx.v, f.x, f.y - top * 0.6, a.tx, a.ty - 24, fx.v.time, 0.3 + 0.7 * k, a.move.id === 'psystrike' ? '#8ab0ff' : '#c070ff');
      return false;
    },
  });
}

export const ICE_IDS = ICE;
void hexA;
void PAL;
export type { ProjLike };
