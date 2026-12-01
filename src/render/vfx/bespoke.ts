// Bespoke multi-stage effects (charge → release → travel → payoff) for the moves the rosters use
// most and the named legendary / starter finishers that had no signature yet. Registered into the
// signature table from ./signature via registerBespoke(). Each one stays in its type palette but has
// its own geometry, so they read as "that move" rather than "a Fire move".

import { EL, F, L, S, type Vfx, ramp } from './index';
import { PAL, beamCore, alongBeam, helix, look, strokeLine } from './looks';
import type { ActionLike, Actor, ImpactOpts, MoveFx, ProjLike, Signature } from './moves';
import { drainMotes } from './moves';
import { arcs, bigBeat, boom, claws, jaws, pal, pow, soundRings, swirl, typeBits } from './motifs';
import { windStorm } from './extras';
import { bolt } from './lightning';
import { TAU, bell, clamp, easeIn, easeOut, hexA, rnd, rr } from './util';

type Def = (ids: string[], s: Signature) => void;

const MUZZLE = 22;
const muzzle = (f: Actor, a: ActionLike): [number, number] => [f.x + a.ax * MUZZLE, f.y - 14 + a.ay * MUZZLE];
const wk = (a: ActionLike) => clamp(a.t / Math.max(0.01, a.windup), 0, 1);
const feet = (o: ImpactOpts, y: number) => o.feetY ?? y + 22;

function beamGeom(fx: MoveFx, p: ProjLike) {
  const [x0, y0, dx, dy] = fx.beamOrigin(p);
  const k = clamp(p.t / p.life, 0, 1);
  const ext = easeOut(clamp(p.t / 0.08, 0, 1));
  return { x0, y0, x1: x0 + (p.x - x0) * ext, y1: y0 + (p.y - y0) * ext, dx, dy, k };
}

/** Swelling charge orb with rings collapsing into it. */
function chargeOrb(v: Vfx, x: number, y: number, k: number, col: string, r = 40) {
  v.sprite(v.g, S.SOFT, col, x, y, 10 + r * k * (1 + 0.12 * Math.sin(v.time * 50)));
  v.sprite(v.main, S.SOFT, '#ffffff', x, y, 4 + r * 0.3 * k);
  for (let i = 0; i < 3; i++) {
    const rk = (v.time * 2.4 + i / 3) % 1;
    v.sprite(v.g, S.RING, col, x, y, r * 1.5 * (1 - rk), 0, rk * k);
  }
}

/** Dashed aim line that tightens as the charge completes. */
function aimLine(v: Vfx, f: Actor, a: ActionLike, col: string) {
  const k = wk(a);
  const m = v.main;
  m.save();
  m.strokeStyle = hexA(col, 0.3 + 0.5 * k);
  m.lineWidth = 3 + 14 * (1 - k);
  m.setLineDash([16, 10]);
  m.lineDashOffset = -v.time * 200;
  strokeLine(m, f.x, f.y, f.x + a.ax * 1400, f.y + a.ay * 1400);
  m.restore();
}

/** Charge telegraph used by the big beams / blasts: aim line + charge orb. */
function chargeTele(col: string, r = 40, line = true): Signature['telegraph'] {
  return (fx, f, a) => {
    if (a.stage !== 'windup') return false;
    const v = fx.v;
    if (line) aimLine(v, f, a, col);
    const [mx, my] = muzzle(f, a);
    chargeOrb(v, mx, my, wk(a), col, r);
    return true;
  };
}

function gatherAct(col: string, rate = 2, r = 80): Signature['acting'] {
  return (fx, f, a, dt) => {
    if (a.stage !== 'windup') return false;
    const [mx, my] = muzzle(f, a);
    fx.gather(mx, my, col, dt * rate, r);
    return false;
  };
}

/** Shards / sparks along the travel line. */
function streakOut(v: Vfx, x: number, y: number, n: number, cols: string[], speed = 500, flags = F.IMPORTANT) {
  v.emit({ x, y, n, shape: S.STREAK, ramp: ramp('#ffffff', ...cols), speed: [speed * 0.4, speed], life: [0.3, 0.6], size: [3, 5], drag: 2, layer: L.GLOW, flags: F.STRETCH | flags });
}

export function registerBespoke(def: Def, extend: Def) {
  // ───────────── HYDRO CANNON ─────────────
  {
    const W = { core: '#ffffff', mid: '#6ad4ff', edge: '#1f6fe0', dark: '#0b2d7a' };
    def(['hydrocannon'], {
      telegraph(fx, f, a) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        aimLine(v, f, a, W.mid);
        const [mx, my] = muzzle(f, a);
        const k = wk(a);
        // twin water spheres orbiting, merging into the cannon mouth
        for (let i = 0; i < 2; i++) {
          const an = v.time * 12 + i * Math.PI;
          const r = 26 * (1 - k);
          v.sprite(v.g, S.SOFT, W.mid, mx + Math.cos(an) * r, my + Math.sin(an) * r * 0.6, 10 + 12 * k);
          v.sprite(v.main, S.BUBBLE, '#ffffff', mx + Math.cos(an) * r, my + Math.sin(an) * r * 0.6, 5 + 4 * k);
        }
        chargeOrb(v, mx, my, k, W.mid, 46);
        return true;
      },
      acting: gatherAct(W.mid, 3, 90),
      spawn(fx, p) {
        const v = fx.v;
        const { x0, y0, dx, dy } = beamGeom(fx, p);
        v.requestShake(16);
        v.screen.flash('#d8f4ff', 0.32, 3);
        v.screen.pulse('#1f6fe0', 0.6);
        v.flashOrb(x0, y0, 50, W.mid, 0.35);
        v.ring(x0, y0, 10, 90, 0.35, '#ffffff', 8, { squash: 1 });
        // recoil spray behind the user
        v.emit({ x: x0, y: y0, n: 30, shape: S.DROP, ramp: ramp('#ffffff', W.mid), speed: [120, 320], dir: Math.atan2(-dy, -dx), spread: 0.8, life: [0.4, 0.8], size: [3, 5], g: 700, layer: L.MAIN, flags: F.ORIENT | F.IMPORTANT });
        v.emit({ x: x0, y: y0, n: 8, shape: S.SMOKE, ramp: ramp('#f0faff'), speed: [40, 120], life: [0.6, 1], size: [10, 14], grow: 2, drag: 3, layer: L.MAIN, alpha: 0.6 });
        return true;
      },
      drawTop(fx, p) {
        const v = fx.v;
        const { x0, y0, x1, y1, k } = beamGeom(fx, p);
        const w = 26 * (k < 0.05 ? 0.5 + k * 10 : 1) * (1 - Math.pow(k, 3));
        beamCore(v, x0, y0, x1, y1, w, W, k, p.t, 0.1);
        helix(v, x0, y0, x1, y1, w * 0.9, p.t, '#ffffff', '#9ee8ff', 1 - k);
        v.sprite(v.g, S.SOFT, W.mid, x1, y1, Math.min(70, w * 2.6) * (1 + 0.2 * Math.sin(p.t * 60)));
        return true;
      },
      tick(fx, p, dt) {
        const v = fx.v;
        const { x0, y0, x1, y1, k } = beamGeom(fx, p);
        if (k > 0.8) return true;
        alongBeam(v, x0, y0, x1, y1, dt * 70, (x, y, nx, ny) =>
          v.p({ x, y, vx: nx * rr(-200, 200), vy: ny * rr(-200, 200), g: 500, drag: 1, life: rr(0.3, 0.5), size: rr(3, 5), shape: S.DROP, ramp: ramp('#ffffff', W.mid), layer: L.MAIN, flags: F.ORIENT }));
        v.emit({ x: x1, y: y1, n: dt * 80, shape: S.DROP, ramp: ramp('#ffffff', W.mid), speed: [100, 300], life: [0.4, 0.7], size: [3, 5], g: 800, up: -220, layer: L.MAIN, flags: F.ORIENT });
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        fx.splash(x, fy, 1.4);
        v.pillar(x, fy, 34, 320, '#bfeaff', 0.6, 0.05, 0.1);
        v.flashOrb(x, y, 70, W.mid, 0.4);
        v.decals.add('puddle', x, fy + 2, 1.3, '#3a8ad8', 10);
        bigBeat(v, x, y, W, o.power);
        return true;
      },
    });
  }

  // ───────────── FRENZY PLANT ─────────────
  {
    const G = PAL.Grass;
    const vines = (v: Vfx, x: number, y: number, n: number, scale: number, delay = 0) => {
      const seeds: number[] = [];
      for (let i = 0; i < n; i++) seeds.push(rnd());
      v.fx(EL.TOP, 1.0, (k) => {
        const grow = easeOut(clamp(k / 0.35, 0, 1));
        const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        for (let i = 0; i < n; i++) {
          const an = (i / n) * TAU + seeds[i];
          const bx = x + Math.cos(an) * 46 * scale;
          const by = y + Math.sin(an) * 20 * scale;
          const h = (90 + seeds[i] * 60) * scale * grow;
          const curl = (Math.cos(an) > 0 ? -1 : 1) * 40 * scale;
          const tx = bx + curl * grow;
          const ty = by - h;
          for (const [ctx, w, col] of [[v.main, 9 * scale, G.dark], [v.main, 5 * scale, G.edge], [v.g, 3 * scale, G.mid]] as const) {
            ctx.globalAlpha = fade;
            ctx.strokeStyle = col;
            ctx.lineCap = 'round';
            ctx.lineWidth = w * (1 - k * 0.3);
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.quadraticCurveTo(bx - curl * 0.6, by - h * 0.6, tx, ty);
            ctx.stroke();
          }
          // thorns
          v.main.fillStyle = G.dark;
          for (let j = 1; j < 4; j++) {
            const q = j / 4;
            const px = bx + (tx - bx) * q - curl * 0.3 * Math.sin(q * Math.PI);
            const py = by + (ty - by) * q;
            v.main.beginPath();
            v.main.moveTo(px - 3, py);
            v.main.lineTo(px + (j % 2 ? 9 : -9) * scale, py - 4);
            v.main.lineTo(px + 3, py - 2);
            v.main.fill();
          }
          v.sprite(v.main, S.LEAF, G.mid, tx, ty, 7 * scale, an, fade);
        }
        v.main.globalAlpha = v.g.globalAlpha = 1;
      }, delay);
    };
    def(['frenzyplant'], {
      telegraph(fx, f, a) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        const k = wk(a);
        v.sprite(v.g, S.GLYPH, G.mid, f.x, f.y, 50 + 20 * k, v.time * 2, 0.4 + 0.5 * k, 1, 0.5);
        if (rnd() < 0.3) v.p({ x: f.x + rr(-40, 40), y: f.y + rr(-10, 10), vy: -rr(40, 90), life: 0.6, size: 5, shape: S.LEAF, ramp: ramp(G.mid), layer: L.MAIN, flags: F.WOBBLE });
        return true;
      },
      release(fx, f) {
        const v = fx.v;
        v.requestShake(10);
        v.ring(f.x, f.y, 10, 120, 0.5, G.mid, 8, { layer: EL.GROUND });
        v.dust(f.x, f.y, 8, '#b89a70', 1);
        vines(v, f.x, f.y, 3, 0.6);
        return true;
      },
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        // burrowing mound: no orb, the earth heaves along the path
        const v = fx.v;
        const gx = p.x;
        const gy = p.y + 20;
        v.sprite(v.main, S.SMOKE, '#7a5a30', gx, gy, 16 + 3 * Math.sin(p.t * 30), 0, 0.85, 1.4, 0.6);
        for (let i = 0; i < 3; i++) v.sprite(v.main, S.SPIKE, G.edge, gx + (i - 1) * 9, gy - 8 - 4 * Math.sin(p.t * 40 + i), 6, 0, 1);
        return true;
      },
      tick(fx, p, dt) {
        if (p.kind !== 'projectile' || p.hit) return true;
        const v = fx.v;
        v.emit({ x: p.x, y: p.y + 20, n: dt * 50, shape: S.ROCK, ramp: ramp('#8a6a40'), speed: [30, 90], life: [0.4, 0.7], size: [2, 4], g: 900, up: -160, layer: L.MAIN });
        if (rnd() < dt * 25) v.p({ x: p.x, y: p.y + 14, vx: rr(-40, 40), vy: -rr(40, 90), g: 60, life: 0.8, size: 5, shape: S.LEAF, ramp: ramp(G.mid, G.edge), layer: L.MAIN, flags: F.WOBBLE });
        if (rnd() < dt * 4) v.decals.add('stain', p.x, p.y + 22, 0.5, '#5a4020', 5);
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        vines(v, x, fy, 6, 1);
        v.debris(x, fy, 14, '#8a6a40', 1.2);
        typeBits(v, x, y, 'Grass', 24, 260);
        v.decals.add('leaves', x, fy + 4, 1.4);
        v.decals.add('crater', x, fy + 2, 1.0);
        bigBeat(v, x, y, G, o.power);
        return true;
      },
    });
  }

  // ───────────── V-CREATE ─────────────
  {
    const P = { core: '#fff6c0', mid: '#ff9a2a', edge: '#ff2a10', dark: '#7a0a00' };
    const vWings = (v: Vfx, x: number, y: number, size: number, a: number, t: number) => {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const q = i / 4;
          const px = x + s * (10 + q * size * 0.55);
          const py = y - q * size;
          v.sprite(v.g, S.FLAME, i % 2 ? P.mid : P.edge, px, py, 14 + 6 * Math.sin(t * 30 + i), 0, a);
        }
      }
    };
    def(['vcreate'], {
      telegraph(fx, f, a, top) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        vWings(v, f.x, f.y - top * 0.3, 70 * (0.4 + 0.6 * wk(a)), 0.9, v.time);
        return true;
      },
      acting(fx, f, a, dt, top) {
        if (a.stage === 'approach' || a.stage === 'windup')
          fx.v.emit({ x: f.x, y: f.y - top * 0.4, n: dt * 60, shape: S.FLAME, ramp: ramp(P.core, P.mid, P.edge), speed: [20, 80], r: 16, life: [0.3, 0.5], size: [8, 12], grow: 0.3, g: -260, layer: L.GLOW, flags: F.ORIENT });
        return false;
      },
      release(fx, f, a, top) {
        const v = fx.v;
        const ang = Math.atan2(a.ay, a.ax);
        v.slash(f.x + a.ax * 20, f.y - top * 0.5, ang - 0.5, 46, P.mid, 0.3, 12, false, 0, 2.4);
        v.slash(f.x + a.ax * 20, f.y - top * 0.5, ang + 0.5, 46, P.edge, 0.3, 12, true, 0.05, 2.4);
        v.speedLinesAt(f.x, f.y - top * 0.5, 0.3, '#ffcf8a');
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        // the V: two flame jets diverging up and out of the target
        for (const s of [-1, 1]) {
          v.fx(EL.TOP, 0.6, (k) => {
            const e = easeOut(Math.min(1, k * 3));
            const a = 1 - easeIn(k);
            for (let i = 0; i < 8; i++) {
              const q = (i / 7) * e;
              v.sprite(v.g, S.FLAME, i % 2 ? P.mid : P.edge, x + s * q * 90, y - q * 140, 22 - i * 1.5, s * 0.5, a);
            }
            v.sprite(v.main, S.SOFT, '#ffffff', x + s * e * 90, y - e * 140, 10, 0, a);
          });
        }
        v.pillar(x, fy, 40, 260, P.mid, 0.55);
        v.flashOrb(x, y, 90, P.mid, 0.45);
        v.rays(x, y, 18, 200, P.edge, 0.4, 9);
        v.emit({ x, y, n: 40, shape: S.FLAME, ramp: ramp(P.core, P.mid, P.edge), speed: [120, 420], life: [0.4, 0.8], size: [10, 16], grow: 0.3, g: -200, layer: L.GLOW, flags: F.ORIENT | F.IMPORTANT });
        v.decals.add('scorch', x, fy + 2, 1.5, '#000000', 10);
        bigBeat(v, x, y, P, o.power);
        v.screen.pulse('#ff3a10', 0.7);
        return true;
      },
    });
  }

  // ───────────── SPACIAL REND ─────────────
  {
    const P = { core: '#ffffff', mid: '#ff9ad8', edge: '#c050a0', dark: '#2a0a3a' };
    const tear = (v: Vfx, x: number, y: number, ang: number, len: number, delay: number) => {
      v.fx(EL.TOP, 0.7, (k) => {
        const open = k < 0.25 ? easeOut(k / 0.25) : k < 0.6 ? 1 : 1 - easeIn((k - 0.6) / 0.4);
        const draw = easeOut(Math.min(1, k * 6));
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const hl = (len / 2) * draw;
        const w = 12 * open;
        const m = v.main;
        // the void
        m.globalAlpha = 0.95;
        m.fillStyle = P.dark;
        m.beginPath();
        m.moveTo(x - c * hl, y - s * hl);
        m.quadraticCurveTo(x - s * w, y + c * w, x + c * hl, y + s * hl);
        m.quadraticCurveTo(x + s * w, y - c * w, x - c * hl, y - s * hl);
        m.fill();
        // stars inside the rift
        for (let i = 0; i < 4; i++) v.sprite(m, S.STAR4, '#ffffff', x + c * (i - 1.5) * hl * 0.4, y + s * (i - 1.5) * hl * 0.4, 3 * open, 0, open);
        // glowing rim
        const g = v.g;
        g.globalAlpha = 1;
        g.strokeStyle = P.mid;
        g.lineWidth = 5;
        g.stroke();
        m.strokeStyle = '#ffffff';
        m.lineWidth = 1.5;
        m.stroke();
        m.globalAlpha = 1;
      }, delay);
    };
    def(['spacialrend'], {
      telegraph(fx, f, a, top) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        const k = wk(a);
        const cy = f.y - top * 0.5;
        for (let i = 0; i < 3; i++) {
          const rk = (v.time * 1.6 + i / 3) % 1;
          v.sprite(v.g, S.RING, P.mid, f.x, cy, 20 + 80 * rk, 0, (1 - rk) * k, 1, 0.8);
        }
        v.sprite(v.g, S.SOFT, P.mid, f.x, cy, 20 + 30 * k);
        return true;
      },
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        const ang = Math.atan2(p.vy, p.vx);
        for (let i = 2; i >= 0; i--) {
          const bx = p.x - Math.cos(ang) * i * 14;
          const by = p.y - Math.sin(ang) * i * 14;
          v.sprite(v.g, S.CRESCENT, i ? P.edge : P.mid, bx, by, 22 - i * 3, p.t * 20 + i, 1 - i * 0.3);
        }
        v.sprite(v.main, S.CRESCENT, '#ffffff', p.x, p.y, 14, p.t * 20, 0.9);
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const base = rr(-0.4, 0.4);
        for (let i = 0; i < 3; i++) tear(v, x + rr(-16, 16), y + rr(-14, 10), base + (i - 1) * 0.9, 150 + i * 20, i * 0.08);
        v.screen.pulse('#c050a0', 0.7);
        v.screen.impactFrame(0.14, 1);
        v.flashOrb(x, y, 60, P.mid, 0.35, 0.2);
        v.emit({ x, y, n: 30, shape: S.SHARD, ramp: ramp('#ffffff', P.mid), speed: [120, 380], life: [0.4, 0.8], size: [3, 6], drag: 2, layer: L.MAIN, flags: F.ORIENT | F.IMPORTANT, delay: [0.15, 0.3] });
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── ROAR OF TIME ─────────────
  {
    const P = { core: '#ffffff', mid: '#7ab0ff', edge: '#3a5ad8', dark: '#0a1a5a' };
    extend(['roaroftime'], {
      telegraph(fx, f, a, top) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        const k = wk(a);
        const cy = f.y - top * 0.5;
        // clock face: ring of 12 ticks with two sweeping hands
        const R = 50 + 10 * k;
        const g = v.g;
        g.globalAlpha = 0.4 + 0.5 * k;
        g.strokeStyle = P.mid;
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(f.x, cy, R, R * 0.8, 0, 0, TAU);
        g.stroke();
        for (let i = 0; i < 12; i++) {
          const an = (i / 12) * TAU;
          g.beginPath();
          g.moveTo(f.x + Math.cos(an) * R * 0.85, cy + Math.sin(an) * R * 0.68);
          g.lineTo(f.x + Math.cos(an) * R, cy + Math.sin(an) * R * 0.8);
          g.stroke();
        }
        for (const [sp, len] of [[6, 0.8], [0.6, 0.55]] as const) {
          const an = v.time * sp;
          g.beginPath();
          g.moveTo(f.x, cy);
          g.lineTo(f.x + Math.cos(an) * R * len, cy + Math.sin(an) * R * len * 0.8);
          g.stroke();
        }
        g.globalAlpha = 1;
        const [mx, my] = muzzle(f, a);
        chargeOrb(v, mx, my, k, P.mid, 40);
        return true;
      },
      spawn(fx, p) {
        const v = fx.v;
        const { x0, y0 } = beamGeom(fx, p);
        v.screen.pulse('#3a5ad8', 1);
        v.screen.flash('#d8e8ff', 0.4, 2.5);
        v.requestShake(16);
        // time ripples that roll across the whole arena
        for (let i = 0; i < 3; i++) v.ring(x0, y0 + 14, 20, 700, 1.1, P.mid, 6, { layer: EL.GROUND, delay: i * 0.18, ease: (k) => k });
        return false;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        v.flashOrb(x, y, 80, P.mid, 0.45);
        v.rays(x, y, 12, 180, P.mid, 0.4, 8);
        v.emit({ x, y, n: 30, shape: S.SCALE, ramp: ramp('#ffffff', P.mid, P.edge), speed: [150, 420], life: [0.4, 0.8], size: [4, 7], spin: 12, drag: 2, layer: L.GLOW, flags: F.IMPORTANT });
        v.decals.add('crater', x, feet(o, y) + 2, 1.2);
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── AEROBLAST ─────────────
  {
    const P = { core: '#ffffff', mid: '#cfe6ff', edge: '#7aa8f0', dark: '#2a4a8a' };
    def(['aeroblast'], {
      telegraph: chargeTele(P.edge, 40),
      acting: gatherAct(P.edge, 2.5, 90),
      spawn(fx, p) {
        const v = fx.v;
        windStorm(v, p.target.x >= p.owner.x ? 1 : -1, 1.0, 1);
        v.requestShake(10);
        v.screen.flash('#ffffff', 0.25, 4);
        return true;
      },
      drawTop(fx, p) {
        const v = fx.v;
        const { x0, y0, x1, y1, dx, dy, k } = beamGeom(fx, p);
        const w = 18 * (1 - Math.pow(k, 2.5));
        beamCore(v, x0, y0, x1, y1, w, P, k, p.t, 0.1);
        helix(v, x0, y0, x1, y1, w * 1.4, p.t * 1.5, '#ffffff', P.edge, 1 - k);
        const len = Math.hypot(x1 - x0, y1 - y0);
        const ang = Math.atan2(dy, dx);
        for (let d = (p.t * 1200) % 60; d < len; d += 60) v.sprite(v.g, S.RING, '#ffffff', x0 + dx * d, y0 + dy * d, w * 1.2, ang, (1 - k) * 0.8, 0.35, 1);
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        look('Flying').impact(v, x, y, o.ang ?? 0, o.power * 1.3, feet(o, y));
        swirl(v, x, y, 50, P, 0.5, 3);
        v.emit({ x, y, n: 16, shape: S.FEATHER, ramp: ramp('#ffffff', P.mid), speed: [80, 260], life: [0.8, 1.3], size: [4, 6], g: 60, drag: 2.5, spin: 4, layer: L.MAIN, flags: F.WOBBLE });
        return true;
      },
    });
  }

  // ───────────── PSYCHO BOOST ─────────────
  {
    const P = PAL.Psychic;
    def(['psychoboost'], {
      telegraph: chargeTele(P.mid, 44, false),
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.g, S.SOFT, P.edge, p.x, p.y, 36, 0, 0.9);
        v.sprite(v.main, S.SOFT, '#ffffff', p.x, p.y, 12);
        // orbiting triangles (DNA-ish crystalline shards)
        for (let i = 0; i < 4; i++) {
          const an = p.t * 9 + (i / 4) * TAU;
          v.sprite(v.g, S.SHARD, P.mid, p.x + Math.cos(an) * 22, p.y + Math.sin(an) * 12, 7, an, 1);
        }
        v.sprite(v.g, S.RING, P.mid, p.x, p.y, 20 + 4 * Math.sin(p.t * 25), 0, 0.8);
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        for (let i = 0; i < 4; i++) v.ring(x, y, 10, 60 + i * 30, 0.4 + i * 0.05, i % 2 ? P.edge : P.mid, 7, { squash: 1, delay: i * 0.05 });
        v.flashOrb(x, y, 70, P.mid, 0.4);
        v.sprite(v.g, S.GLYPH, P.mid, x, feet(o, y), 60, 0, 0.8, 1, 0.5);
        v.emit({ x, y, n: 24, shape: S.STAR4, ramp: ramp('#ffffff', P.mid), speed: [100, 340], life: [0.4, 0.8], size: [4, 8], drag: 2, layer: L.GLOW, flags: F.FLICKER | F.IMPORTANT });
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── KNOCK OFF ─────────────
  {
    const P = PAL.Dark;
    def(['knockoff'], {
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const ang = o.ang ?? 0;
        const dir = Math.cos(ang) >= 0 ? 1 : -1;
        // a back-hand swat
        v.slash(x - dir * 16, y, ang, 40, P.mid, 0.28, 12, dir < 0, 0, 2.6);
        pow(v, x, y, 24 + o.power * 10, '#d8c8ff', 0.24);
        // the held item goes flying
        const vx = dir * rr(160, 220);
        const sy = y - 10;
        v.fx(EL.TOP, 0.85, (k, t) => {
          const px = x + vx * t;
          const py = sy - 260 * t + 520 * t * t;
          const a = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
          const m = v.main;
          m.save();
          m.globalAlpha = a;
          m.translate(px, py);
          m.rotate(t * 18 * dir);
          m.fillStyle = '#f2f2f2';
          m.strokeStyle = '#1a1420';
          m.lineWidth = 2;
          m.beginPath();
          m.arc(0, 0, 6, 0, TAU);
          m.fill();
          m.stroke();
          m.fillStyle = '#e24a4a';
          m.beginPath();
          m.arc(0, 0, 6, Math.PI, TAU);
          m.fill();
          m.restore();
          v.sprite(v.g, S.STAR4, '#ffffff', px, py, 8, t * 10, a * 0.7);
        });
        v.emit({ x, y, n: 10, shape: S.CRESCENT, ramp: ramp('#ffffff', P.mid, P.edge), speed: [120, 300], dir: ang, spread: 0.9, life: [0.25, 0.4], size: [6, 10], spin: 14, drag: 3, layer: L.ADD, flags: F.BLOOM });
        v.requestShake(6);
        return true;
      },
    });
  }

  // ───────────── GIGA DRAIN ─────────────
  {
    const P = PAL.Grass;
    def(['gigadrain'], {
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.g, S.SOFT, P.mid, p.x, p.y, 22, 0, 0.9);
        v.sprite(v.main, S.SOFT, '#eaffc8', p.x, p.y, 7);
        for (let i = 0; i < 3; i++) {
          const an = p.t * 12 + (i / 3) * TAU;
          v.sprite(v.main, S.LEAF, P.edge, p.x + Math.cos(an) * 14, p.y + Math.sin(an) * 9, 5, an, 1);
        }
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        look('Grass').impact(v, x, y, o.ang ?? 0, o.power, feet(o, y));
        if (o.from) {
          const ux = o.from.x;
          const uy = o.from.y - 24;
          v.fx(EL.TOP, 0.75, (k, t) => {
            const a = bell(k);
            const e = easeOut(k);
            helix(v, x, y, x + (ux - x) * e, y + (uy - y) * e, 10, t, '#b8ff7a', '#7dffb0', a);
          }, 0.05);
          drainMotes(v, x, y, ux, uy, '#9aff6a');
          drainMotes(v, x, y, ux, uy, '#7dffb0');
        }
        swirl(v, x, y, 34, P, 0.5, 2);
        return true;
      },
    });
  }

  // ───────────── FOCUS BLAST ─────────────
  {
    const P = { core: '#ffffff', mid: '#ffb050', edge: '#ff6a00', dark: '#7a2a00' };
    def(['focusblast'], {
      telegraph: chargeTele(P.mid, 46, false),
      acting: gatherAct(P.mid, 3, 90),
      release(fx, f, a) {
        const v = fx.v;
        const [mx, my] = muzzle(f, a);
        v.flashOrb(mx, my, 40, P.mid, 0.25);
        v.ring(mx, my, 6, 60, 0.3, '#ffffff', 6, { squash: 1 });
        v.requestShake(6);
        return true;
      },
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.g, S.SOFT, P.edge, p.x, p.y, 40, 0, 0.9);
        v.sprite(v.main, S.SOFT, '#fff2c8', p.x, p.y, 15);
        const g = v.g;
        g.strokeStyle = '#ffe0a0';
        g.lineWidth = 3;
        for (let i = 0; i < 2; i++) {
          g.beginPath();
          g.ellipse(p.x, p.y, 24, 9, p.t * 8 + i * Math.PI / 2, 0, TAU);
          g.stroke();
        }
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        for (let i = 0; i < 3; i++) v.ring(x, y, 10, 70 + i * 40, 0.4, i ? P.mid : '#ffffff', 9 - i * 2, { squash: 1, delay: i * 0.05 });
        v.flashOrb(x, y, 80, P.mid, 0.4);
        v.rays(x, y, 16, 180, P.mid, 0.35, 8);
        streakOut(v, x, y, 40, [P.mid, P.edge]);
        v.decals.add('crater', x, feet(o, y) + 2, 1.1);
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── CRUNCH ─────────────
  def(['crunch'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Dark;
      jaws(v, x, y, P, 1.4, 0.42);
      v.fx(EL.TOP, 0.01, () => {
        v.rays(x, y, 10, 90, P.mid, 0.25, 7);
        v.emit({ x, y, n: 14, shape: S.SHARD, ramp: ramp('#ffffff', P.mid), speed: [120, 300], life: [0.3, 0.6], size: [3, 5], drag: 2, g: 400, layer: L.MAIN, flags: F.ORIENT });
        v.requestShake(7);
      }, 0.16);
      void o;
      return true;
    },
  });

  // ───────────── IRON HEAD ─────────────
  def(['ironhead'], {
    release(fx, f, _a, top) {
      const v = fx.v;
      // metallic glint across the head
      v.fx(EL.TOP, 0.25, (k) => v.sprite(v.g, S.STAR4, '#ffffff', f.x - 14 + 28 * k, f.y - top * 0.85, 16, k * 3, bell(k)));
      return false;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Steel;
      v.screen.flash('#ffffff', 0.15, 6);
      pow(v, x, y, 26 + o.power * 12, '#ffffff', 0.24);
      v.ring(x, y, 10, 70, 0.3, P.edge, 7, { squash: 1 });
      v.ring(x, y, 10, 110, 0.4, P.mid, 4, { squash: 1, delay: 0.05 });
      v.sparks(x, y, 20, '#fff6c0', 460, o.ang ?? 0, 1.4, 600, 0.45);
      typeBits(v, x, y, 'Steel', 8, 200);
      v.requestShake(8);
      return true;
    },
  });

  // ───────────── VOLT SWITCH ─────────────
  def(['voltswitch'], {
    drawTop(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      const v = fx.v;
      look('Electric').orb(v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 12);
      const seed = p.id * 13 + Math.floor(p.t * 24);
      for (let i = 0; i < 2; i++) {
        const an = seed + i * 2.3;
        bolt(v.main, v.g, p.x, p.y, p.x + Math.cos(an) * 24, p.y + Math.sin(an) * 24, { seed: seed + i, color: '#fff15a', width: 1.5, depth: 3, branches: 0 });
      }
      return true;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      look('Electric').impact(v, x, y, o.ang ?? 0, o.power, feet(o, y));
      // the charge snaps back to the user (it switches out)
      if (o.from) {
        const ux = o.from.x;
        const uy = o.from.y - 24;
        const seed = (rnd() * 1e6) | 0;
        v.fx(EL.TOP, 0.3, (k, t) => bolt(v.main, v.g, x, y, ux, uy, { seed: seed + Math.floor(t * 30), color: '#fff15a', width: 2.5, depth: 5, branches: 1, alpha: 1 - k }), 0.06);
        v.fx(EL.TOP, 0.01, () => v.flashOrb(ux, uy, 30, '#fff15a', 0.2), 0.12);
      }
      return true;
    },
  });

  // ───────────── DARK PULSE ─────────────
  {
    const P = PAL.Dark;
    def(['darkpulse'], {
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.main, S.SOFT, '#1a0a24', p.x, p.y, 20, 0, 0.9);
        v.sprite(v.g, S.GLOW, P.mid, p.x, p.y, 30, 0, 0.8);
        for (let i = 0; i < 3; i++) {
          const rk = (p.t * 3 + i / 3) % 1;
          v.sprite(v.g, S.RING, i % 2 ? '#c070ff' : P.mid, p.x, p.y, 10 + 30 * rk, 0, 1 - rk);
        }
        return true;
      },
      tick(fx, p, dt) {
        if (p.kind !== 'projectile' || p.hit) return true;
        if (rnd() < dt * 18) fx.v.p({ x: p.x, y: p.y, life: 0.5, size: 10, size1: 34, shape: S.RING, ramp: ramp('#c070ff', P.edge), layer: L.GLOW });
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        for (let i = 0; i < 4; i++) v.ring(x, y, 10, 70 + i * 26, 0.45, i % 2 ? '#c070ff' : P.mid, 7, { squash: 1, delay: i * 0.06 });
        v.emit({ x, y, n: 14, shape: S.CRESCENT, ramp: ramp('#ffffff', P.mid, P.edge), speed: [120, 320], life: [0.3, 0.5], size: [6, 10], spin: 14, drag: 3, layer: L.ADD, flags: F.BLOOM });
        v.flashOrb(x, y, 50, '#7a4ab0', 0.3);
        v.screen.pulse('#1a0a2a', 0.5);
        void o;
        return true;
      },
    });
  }

  // ───────────── SCALD ─────────────
  def(['scald'], {
    drawTop(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      const v = fx.v;
      look('Water').orb(v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 13);
      v.sprite(v.g, S.GLOW, '#ff9a4a', p.x, p.y, 20, 0, 0.35);
      return true;
    },
    tick(fx, p, dt) {
      if (p.kind !== 'projectile' || p.hit) return false;
      if (rnd() < dt * 30) fx.v.p({ x: p.x + rr(-6, 6), y: p.y + rr(-6, 6), vx: -p.vx * 0.05, vy: -rr(20, 50), drag: 2, life: 0.6, size: 6, size1: 14, shape: S.SMOKE, ramp: ramp('#ffffff'), layer: L.MAIN, alpha: 0.5 });
      return false;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const fy = feet(o, y);
      look('Water').impact(v, x, y, o.ang ?? 0, o.power, fy);
      v.emit({ x, y, n: 12, shape: S.SMOKE, ramp: ramp('#ffffff', '#e8eef4'), speed: [30, 110], life: [0.8, 1.3], size: [10, 16], grow: 2, up: -60, drag: 2, layer: L.MAIN, alpha: 0.6 });
      v.emit({ x, y, n: 10, shape: S.MOTE, ramp: ramp('#ffd0a0', '#ff8a3a'), speed: [60, 160], life: [0.4, 0.7], size: [2, 3], up: -40, layer: L.GLOW, flags: F.FLICKER });
      v.decals.add('puddle', x, fy + 2, 0.8, '#3a8ad8', 6);
      return true;
    },
  });

  // ───────────── PLAY ROUGH ─────────────
  def(['playrough'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Fairy;
      // cartoon scuffle cloud with pops
      v.emit({ x, y, n: 14, shape: S.SMOKE, ramp: ramp('#fff4fb', '#ffd0ee'), speed: [20, 80], r: 22, life: [0.6, 0.9], size: [12, 18], grow: 1.4, drag: 3, layer: L.MAIN, alpha: 0.85, flags: F.IMPORTANT });
      for (let i = 0; i < 6; i++) {
        const ox = rr(-30, 30);
        const oy = rr(-26, 16);
        if (i % 2) pow(v, x + ox, y + oy, 14, i % 4 === 1 ? P.mid : '#ffffff', 0.18, i * 0.07);
        else v.fx(EL.TOP, 0.01, () => v.emit({ x: x + ox, y: y + oy, n: 3, shape: S.HEART, ramp: ramp('#ffffff', P.mid), speed: [60, 140], life: [0.4, 0.7], size: [4, 6], up: -40, drag: 2, layer: L.GLOW }), i * 0.07);
      }
      v.requestShake(4 + o.power * 3);
      return true;
    },
  });

  // ───────────── DAZZLING GLEAM ─────────────
  {
    const P = PAL.Fairy;
    def(['dazzlinggleam'], {
      spawn(fx, p) {
        const v = fx.v;
        v.screen.flash('#fff0fa', 0.3, 4);
        v.flashOrb(p.x, p.y - 30, 70, P.mid, 0.35);
        v.rays(p.x, p.y - 30, 16, 150, P.mid, 0.35, 6);
        for (let i = 0; i < 12; i++) {
          const an = (i / 12) * TAU;
          v.p({ x: p.x, y: p.y - 30, vx: Math.cos(an) * 260, vy: Math.sin(an) * 160, drag: 2, life: 0.6, size: 7, shape: S.STAR4, ramp: ramp('#ffffff', i % 2 ? P.mid : '#bfe8ff'), layer: L.GLOW, flags: F.FLICKER });
        }
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        v.emit({ x, y, n: 18, shape: S.STAR4, ramp: ramp('#ffffff', P.mid), speed: [60, 220], life: [0.4, 0.8], size: [4, 8], drag: 2, layer: L.GLOW, flags: F.FLICKER });
        v.flashOrb(x, y, 40 + o.power * 20, P.mid, 0.3);
        v.rays(x, y, 8, 80, '#ffffff', 0.25, 5);
        return true;
      },
    });
  }

  // ───────────── HYPER VOICE / BOOMBURST ─────────────
  for (const [id, big] of [['hypervoice', false], ['boomburst', true]] as const) {
    def([id], {
      spawn(fx, p) {
        const v = fx.v;
        const ox = p.owner.x;
        const oy = p.owner.y - 30;
        for (let i = 0; i < (big ? 6 : 4); i++) v.ring(ox, oy, 10, big ? 320 : 220, 0.7, i % 2 ? '#ffffff' : '#efe9dc', big ? 9 : 6, { squash: 0.75, delay: i * 0.08, ease: (k) => k });
        v.emit({ x: ox, y: oy, n: big ? 16 : 10, shape: S.NOTE, ramp: ramp('#ffffff', '#ffe08a'), speed: [100, 260], life: [0.7, 1.1], size: [5, 8], drag: 1.5, layer: L.MAIN, flags: F.WOBBLE });
        if (big) {
          v.requestShake(14);
          v.screen.impactFrame(0.1, 0.8);
        }
        return true;
      },
      impact(fx, x, y, m, o) {
        const v = fx.v;
        soundRings(v, x, y, '#ffffff', 3, 70, 0.4);
        v.emit({ x, y, n: 6, shape: S.NOTE, ramp: ramp('#ffffff', '#ffe08a'), speed: [60, 140], life: [0.6, 0.9], size: [5, 7], up: -40, drag: 1.5, layer: L.MAIN, flags: F.WOBBLE });
        if (big) bigBeat(v, x, y, PAL.Normal, o.power);
        void m;
        return true;
      },
    });
  }

  // ───────────── HEAT WAVE ─────────────
  def(['heatwave'], {
    spawn(fx, p) {
      const v = fx.v;
      const dir = p.target.x >= p.owner.x ? 1 : -1;
      const ox = p.owner.x;
      const oy = p.owner.y - 20;
      // three shimmering heat crescents sweep across
      for (let i = 0; i < 3; i++) {
        v.fx(EL.TOP, 0.9, (k) => {
          const x = ox + dir * easeOut(k) * 700;
          const a = bell(k) * 0.8;
          const g = v.g;
          g.globalAlpha = a;
          g.strokeStyle = i % 2 ? '#ffb040' : '#ff6a1a';
          g.lineWidth = 10;
          g.beginPath();
          g.ellipse(x, oy, 40, 120, 0, dir > 0 ? -1.2 : Math.PI - 1.2, dir > 0 ? 1.2 : Math.PI + 1.2);
          g.stroke();
          g.globalAlpha = 1;
        }, i * 0.12);
      }
      v.screen.pulse('#ff6a1a', 0.5);
      return true;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      look('Fire').impact(v, x, y, o.ang ?? 0, o.power, feet(o, y));
      v.emit({ x, y, n: 16, shape: S.MOTE, ramp: ramp('#fff0a0', '#ff8a1a'), speed: [40, 180], life: [0.6, 1], size: [2, 3], up: -60, layer: L.GLOW, flags: F.FLICKER });
      return true;
    },
  });

  // ───────────── BUG BUZZ ─────────────
  {
    const P = PAL.Bug;
    def(['bugbuzz'], {
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        const ang = Math.atan2(p.vy, p.vx);
        const g = v.g;
        g.strokeStyle = P.mid;
        g.lineWidth = 4;
        for (let i = 0; i < 4; i++) {
          const d = i * 10;
          const w = 0.35 * Math.sin(p.t * 60 + i);
          g.globalAlpha = 1 - i * 0.22;
          g.beginPath();
          g.arc(p.x - Math.cos(ang) * d, p.y - Math.sin(ang) * d, 14 + i * 4, ang - 0.9 + w, ang + 0.9 + w);
          g.stroke();
        }
        g.globalAlpha = 1;
        v.sprite(v.main, S.SOFT, P.core, p.x, p.y, 5);
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        soundRings(v, x, y, P.mid, 4, 70, 0.45);
        v.emit({ x, y, n: 20, shape: S.DOT, ramp: ramp(P.core, P.mid), speed: [80, 240], life: [0.4, 0.8], size: [1.5, 2.5], drag: 2, layer: L.MAIN, flags: F.FLICKER });
        v.emit({ x, y, n: 4, shape: S.NOTE, ramp: ramp('#ffffff', P.mid), speed: [60, 140], life: [0.6, 0.9], size: [5, 7], up: -40, layer: L.MAIN, flags: F.WOBBLE });
        void o;
        return true;
      },
    });
  }

  // ───────────── ENERGY BALL ─────────────
  {
    const P = PAL.Grass;
    def(['energyball'], {
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.g, S.SOFT, P.mid, p.x, p.y, 30, 0, 0.9);
        v.sprite(v.main, S.SOFT, '#f4ffd8', p.x, p.y, 11);
        for (let i = 0; i < 5; i++) {
          const an = p.t * 7 + (i / 5) * TAU;
          v.sprite(v.main, S.LEAF, i % 2 ? P.mid : P.edge, p.x + Math.cos(an) * 18, p.y + Math.sin(an) * 11, 5, an + Math.PI / 2, 1);
        }
        return true;
      },
      tick(fx, p, dt) {
        if (p.kind !== 'projectile' || p.hit) return false;
        if (rnd() < dt * 30) fx.v.p({ x: p.x, y: p.y, vx: rr(-40, 40), vy: rr(-40, 40), life: 0.6, size: 2, shape: S.MOTE, ramp: ramp('#f4ffa0'), layer: L.GLOW, flags: F.FLICKER });
        return false;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        look('Grass').impact(v, x, y, o.ang ?? 0, o.power, feet(o, y));
        // a flower blooms open on the target
        v.fx(EL.TOP, 0.5, (k) => {
          const e = easeOut(Math.min(1, k * 2));
          const a = 1 - easeIn(k);
          for (let i = 0; i < 6; i++) {
            const an = (i / 6) * TAU;
            v.sprite(v.main, S.PETAL, '#ffe0f0', x + Math.cos(an) * 20 * e, y + Math.sin(an) * 20 * e, 8, an + Math.PI / 2, a);
          }
          v.sprite(v.g, S.SOFT, '#ffe86a', x, y, 10, 0, a);
        });
        return true;
      },
    });
  }

  // ───────────── LEAF STORM ─────────────
  {
    const P = PAL.Grass;
    const leafTornado = (v: Vfx, x: number, y: number, dur: number, scale: number) =>
      v.fx(EL.TOP, dur, (k, t) => {
        const a = bell(k);
        for (let i = 0; i < 18; i++) {
          const h = (i / 18 + t * 0.8) % 1;
          const an = t * 10 + i * 1.7;
          const r = (14 + h * 50) * scale;
          v.sprite(v.main, S.LEAF, i % 3 ? P.mid : P.edge, x + Math.cos(an) * r, y + 20 - h * 130 * scale + Math.sin(an) * r * 0.3, 6, an, a * (Math.sin(an) > 0 ? 1 : 0.6));
        }
      });
    def(['leafstorm'], {
      telegraph(fx, f, a, top) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        const k = wk(a);
        for (let i = 0; i < 10; i++) {
          const an = v.time * 8 + (i / 10) * TAU;
          const r = 50 - 20 * k;
          v.sprite(v.main, S.LEAF, P.mid, f.x + Math.cos(an) * r, f.y - top * 0.5 + Math.sin(an) * r * 0.5, 6, an, 0.5 + 0.5 * k);
        }
        return true;
      },
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        v.sprite(v.g, S.SOFT, P.mid, p.x, p.y, 26, 0, 0.7);
        for (let i = 0; i < 12; i++) {
          const an = p.t * 14 + (i / 12) * TAU;
          const r = 12 + (i % 3) * 9;
          v.sprite(v.main, S.LEAF, i % 2 ? P.mid : P.edge, p.x + Math.cos(an) * r, p.y + Math.sin(an) * r * 0.7, 6, an, 1);
        }
        return true;
      },
      tick(fx, p, dt) {
        if (p.kind !== 'projectile' || p.hit) return false;
        fx.v.emit({ x: p.x, y: p.y, n: dt * 40, shape: S.LEAF, ramp: ramp(P.mid, P.edge), speed: [40, 120], life: [0.6, 1], size: [4, 6], g: 40, drag: 2, spin: 8, layer: L.MAIN, flags: F.WOBBLE });
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        leafTornado(v, x, fy, 0.9, 1);
        look('Grass').impact(v, x, y, o.ang ?? 0, o.power * 1.2, fy);
        v.decals.add('leaves', x, fy + 4, 1.3);
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── MEGAHORN ─────────────
  {
    const P = PAL.Bug;
    def(['megahorn'], {
      telegraph(fx, f, a, top) {
        if (a.stage !== 'windup') return false;
        const v = fx.v;
        const k = wk(a);
        v.sprite(v.g, S.STAR4, '#ffffff', f.x + a.ax * 18, f.y - top * 0.7, 10 + 14 * k, v.time * 4, 0.5 + 0.5 * k);
        return false;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const ang = o.ang ?? 0;
        // drill spiral boring through
        v.fx(EL.TOP, 0.4, (k, t) => {
          const a = 1 - k;
          for (let i = 0; i < 5; i++) {
            const d = i * 16 + easeOut(k) * 40;
            v.sprite(v.g, S.RING, i % 2 ? P.mid : P.edge, x + Math.cos(ang) * d, y + Math.sin(ang) * d, 22 - i * 3, ang + t * 20, a, 0.4, 1);
          }
        });
        arcs(v, x, y, ang, P.mid, 3, 14, 18, 0.35, 0.9);
        v.rays(x, y, 10, 120, P.mid, 0.3, 7, ang);
        streakOut(v, x, y, 24, [P.mid, P.edge], 520);
        v.decals.add('crack', x, feet(o, y) + 2, 0.8);
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── LIQUIDATION / WAVE CRASH ─────────────
  for (const [id, big] of [['liquidation', false], ['wavecrash', true]] as const) {
    const P = PAL.Water;
    def([id], {
      acting(fx, f, a, dt, top) {
        if (a.stage === 'approach' || a.stage === 'windup')
          fx.v.emit({ x: f.x, y: f.y - top * 0.3, n: dt * (big ? 50 : 25), shape: S.DROP, ramp: ramp('#ffffff', P.mid), speed: [40, 120], r: 16, life: [0.3, 0.5], size: [3, 5], g: 600, up: -80, layer: L.MAIN, flags: F.ORIENT });
        return false;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        const dir = Math.cos(o.ang ?? 0) >= 0 ? 1 : -1;
        const S0 = big ? 1.4 : 1;
        // a curling wave crest crashes over the target
        v.fx(EL.TOP, 0.5, (k) => {
          const e = easeOut(Math.min(1, k * 2.2));
          const a = 1 - easeIn(k);
          const cx = x - dir * 40 * S0 * (1 - e);
          const g = v.g;
          const m = v.main;
          for (const [ctx, w, col, al] of [[g, 16 * S0, P.mid, 0.9], [m, 4 * S0, '#ffffff', 1]] as const) {
            ctx.globalAlpha = a * al;
            ctx.strokeStyle = col;
            ctx.lineWidth = w;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(cx - dir * 50 * S0, fy);
            ctx.quadraticCurveTo(cx - dir * 30 * S0, fy - 90 * S0 * e, cx + dir * 20 * S0, fy - 60 * S0 * e);
            ctx.stroke();
          }
          g.globalAlpha = m.globalAlpha = 1;
        });
        v.fx(EL.TOP, 0.01, () => fx.splash(x, fy, big ? 1.3 : 0.8), 0.18);
        look('Water').impact(v, x, y, o.ang ?? 0, o.power, fy);
        if (big) bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── ELEMENTAL PUNCHES ─────────────
  const punchCore = (v: Vfx, x: number, y: number, ang: number, col: string, power: number) => {
    pow(v, x, y, 20 + power * 12, col);
    arcs(v, x, y, ang, col, 3, 14, 14, 0.3);
  };
  def(['icepunch'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Ice;
      punchCore(v, x, y, o.ang ?? 0, P.mid, o.power);
      // a crystal shell forms and shatters
      v.fx(EL.TOP, 0.35, (k) => {
        const a = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        for (let i = 0; i < 7; i++) {
          const an = (i / 7) * TAU;
          v.sprite(v.main, S.SHARD, '#e8fbff', x + Math.cos(an) * 22, y + Math.sin(an) * 18, 9, an + Math.PI / 2, a);
        }
      });
      v.fx(EL.TOP, 0.01, () => typeBits(v, x, y, 'Ice', 16, 280), 0.3);
      v.decals.add('frost', x, feet(o, y) + 2, 0.8);
      return true;
    },
  });
  def(['firepunch'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Fire;
      punchCore(v, x, y, o.ang ?? 0, P.mid, o.power);
      v.flashOrb(x, y, 40, P.edge, 0.3);
      typeBits(v, x, y, 'Fire', 20, 260);
      v.emit({ x, y, n: 6, shape: S.SMOKE, ramp: ramp('#5a4a40'), speed: [20, 60], life: [0.6, 1], size: [8, 12], grow: 2, up: -50, layer: L.MAIN, alpha: 0.5 });
      v.decals.add('scorch', x, feet(o, y) + 2, 0.6);
      return true;
    },
  });
  def(['thunderpunch'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Electric;
      punchCore(v, x, y, o.ang ?? 0, P.mid, o.power);
      for (let i = 0; i < 5; i++) {
        const seed = (rnd() * 1e6) | 0;
        const an = (i / 5) * TAU + rr(-0.3, 0.3);
        v.fx(EL.TOP, 0.22, (k, t) => bolt(v.main, v.g, x, y, x + Math.cos(an) * 60, y + Math.sin(an) * 46, { seed: seed + Math.floor(t * 30), color: P.mid, width: 2, depth: 4, branches: 1, alpha: 1 - k }), i * 0.02);
      }
      v.decals.add('zap', x, feet(o, y) + 2, 0.7);
      return true;
    },
  });

  // ───────────── POLTERGEIST ─────────────
  def(['poltergeist'], {
    drawTop(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      // nothing flies: the curse travels unseen, a faint wisp only
      const v = fx.v;
      v.sprite(v.main, S.WISP, '#6a3aa8', p.x, p.y, 10, p.t * 4, 0.6);
      return true;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Ghost;
      const objs = [S.ROCK, S.GEAR, S.SPIKE, S.SEED, S.ROCK];
      for (let i = 0; i < objs.length; i++) {
        const ph = (i / objs.length) * TAU;
        v.fx(EL.TOP, 0.55, (k, t) => {
          const orbit = k < 0.6;
          const r = orbit ? 50 : 50 * (1 - easeIn((k - 0.6) / 0.4));
          const an = ph + t * 8;
          const px = x + Math.cos(an) * r;
          const py = y - 10 + Math.sin(an) * r * 0.5 - (orbit ? 10 * Math.sin(t * 10 + i) : 0);
          v.sprite(v.g, S.GLOW, P.mid, px, py, 12, 0, 0.6);
          v.sprite(v.main, objs[i], i % 2 ? '#a89870' : '#9ab0c4', px, py, 7, t * 9, 1);
        });
      }
      v.fx(EL.TOP, 0.01, () => {
        pow(v, x, y, 30, P.mid, 0.25);
        look('Ghost').impact(v, x, y, o.ang ?? 0, o.power * 1.2, feet(o, y));
        v.requestShake(8);
      }, 0.55);
      return true;
    },
  });

  // ───────────── HIGH JUMP KICK ─────────────
  def(['highjumpkick', 'jumpkick', 'axekick'], {
    release(fx, f, a, top) {
      const v = fx.v;
      // leaping arc: rising streaks then a downward slash
      v.emit({ x: f.x, y: f.y, n: 12, shape: S.STREAK, ramp: ramp('#ffffff', '#ffb050'), speed: [200, 380], dir: -Math.PI / 2, spread: 0.3, life: [0.2, 0.3], size: [3, 4], layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      v.slash(f.x + a.ax * 16, f.y - top * 0.6, Math.PI / 2, 36, '#ffb050', 0.28, 10, false, 0.05, 2.6);
      v.dust(f.x, f.y, 6, '#d8c8a8', 0.8);
      return true;
    },
    impact(fx, x, y, m, o) {
      const v = fx.v;
      const P = PAL.Fighting;
      const fy = feet(o, y);
      pow(v, x, y, 30 + o.power * 12, '#ffffff', 0.28);
      v.slash(x, y - 10, Math.PI / 2, 40, P.mid, 0.3, 11, false, 0, 2.4);
      v.ring(x, fy, 10, 140, 0.5, P.mid, 8, { layer: EL.GROUND });
      v.dust(x, fy, 10, '#d8c8a8', 1.2);
      v.decals.add('crater', x, fy + 2, 0.9);
      if (m.basePower >= 100) bigBeat(v, x, y, P, o.power);
      return true;
    },
  });

  // ───────────── OVERHEAT / SACRED FIRE ─────────────
  for (const [id, hue] of [['overheat', ['#ffffff', '#fff0a0', '#ff8a1a']], ['sacredfire', ['#ffffff', '#ffe08a', '#ff5a3a']]] as const) {
    const P = { core: hue[0], mid: hue[1], edge: hue[2], dark: '#7a1a00' };
    def([id], {
      telegraph: chargeTele(P.edge, 42, false),
      acting: gatherAct(P.edge, 2.5, 80),
      drawTop(fx, p) {
        if (p.kind !== 'projectile' || p.hit) return false;
        const v = fx.v;
        const ang = Math.atan2(p.vy, p.vx);
        v.sprite(v.g, S.SOFT, P.edge, p.x, p.y, 40, 0, 0.9);
        v.sprite(v.main, S.SOFT, '#ffffff', p.x, p.y, 16);
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * TAU + p.t * 6;
          v.sprite(v.g, S.FLAME, i % 2 ? P.mid : P.edge, p.x + Math.cos(an) * 18, p.y + Math.sin(an) * 18, 14, ang + Math.PI / 2, 0.9);
        }
        if (id === 'sacredfire') {
          const cols = ['#ff5a5a', '#ffb03a', '#fff05a', '#6aff7a', '#5ad8ff', '#c070ff'];
          for (let i = 0; i < 6; i++) {
            const an = p.t * 10 + (i / 6) * TAU;
            v.sprite(v.g, S.MOTE, cols[i], p.x + Math.cos(an) * 26, p.y + Math.sin(an) * 26, 4, 0, 1);
          }
        }
        return true;
      },
      tick(fx, p, dt) {
        if (p.kind !== 'projectile' || p.hit) return false;
        fx.v.emit({ x: p.x, y: p.y, n: dt * 60, shape: S.FLAME, ramp: ramp(P.core, P.mid, P.edge), speed: [20, 80], life: [0.3, 0.5], size: [8, 13], grow: 0.3, g: -200, layer: L.GLOW, flags: F.ORIENT, ivx: -p.vx * 0.2, ivy: -p.vy * 0.2 });
        return true;
      },
      impact(fx, x, y, _m, o) {
        const v = fx.v;
        const fy = feet(o, y);
        v.pillar(x, fy, 36, 280, P.mid, 0.55);
        boom(v, x, y, fy, P, o.power * 1.3);
        v.emit({ x, y, n: 36, shape: S.FLAME, ramp: ramp(P.core, P.mid, P.edge), speed: [100, 360], life: [0.4, 0.8], size: [10, 15], grow: 0.3, g: -200, layer: L.GLOW, flags: F.ORIENT | F.IMPORTANT });
        v.decals.add('scorch', x, fy + 2, 1.3);
        bigBeat(v, x, y, P, o.power);
        return true;
      },
    });
  }

  // ───────────── X-SCISSOR / NIGHT SLASH / LEAF BLADE (claw/blade upgrades) ─────────────
  def(['xscissor'], {
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const P = PAL.Bug;
      v.slash(x, y, Math.PI / 4, 34, P.mid, 0.3, 10, false, 0, 2.6);
      v.slash(x, y, -Math.PI / 4, 34, P.edge, 0.3, 10, true, 0.06, 2.6);
      v.flashOrb(x, y, 30, P.mid, 0.2, 0.08);
      typeBits(v, x, y, 'Bug', 12, 220);
      void o;
      return true;
    },
  });
  def(['nightslash', 'shadowclaw', 'dragonclaw'], {
    impact(fx, x, y, m, o) {
      const v = fx.v;
      const P = pal(m.type);
      claws(v, x, y, o.ang ?? 0, P, 3, 70 + o.power * 16, 0.45, 1.2);
      v.fx(EL.TOP, 0.4, (k) => v.sprite(v.g, S.GLOW, P.edge, x, y, 40, 0, bell(k) * 0.6));
      typeBits(v, x, y, m.type, 10, 220, o.ang ?? 0, 1);
      return true;
    },
  });
}

