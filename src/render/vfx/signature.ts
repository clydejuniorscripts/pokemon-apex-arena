// Signature overrides for the iconic moves (keyed by move id). Anything not overridden here
// falls back to the per-type look in ./looks.

import type { MoveInfo } from '../../types';
import { EL, F, L, S, ramp } from './index';
import { FLOOR, WORLD } from '../../sim/arena';
import { PAL, alongBeam, beamCore, glyphFx, helix, look, meteor, strokeLine } from './looks';
import type { ActionLike, Actor, MoveFx, ProjLike, Signature } from './moves';
import { crackRing } from './moves';
import { registerExtras } from './extras';
import { registerBespoke } from './bespoke';
import { bolt } from './lightning';
import { TAU, bell, clamp, easeIn, easeOut, hexA, lighten, rnd, rr } from './util';

const SIG_: Record<string, Signature> = {};
const def = (ids: string[], s: Signature) => {
  for (const id of ids) SIG_[id] = s;
};

const beamGeom = (fx: MoveFx, p: ProjLike) => {
  const [x0, y0, dx, dy] = fx.beamOrigin(p);
  const k = clamp(p.t / p.life, 0, 1);
  const ext = easeOut(clamp(p.t / 0.08, 0, 1));
  return { x0, y0, x1: x0 + (p.x - x0) * ext, y1: y0 + (p.y - y0) * ext, dx, dy, k };
};

// ───────────────────────── HYPER BEAM / GIGA IMPACT ─────────────────────────
{
  const hyper: Signature = {
    telegraph(fx, f, a, top) {
      if (a.stage !== 'windup') return false;
      const v = fx.v;
      const k = clamp(a.t / a.windup, 0, 1);
      const mx = f.x + a.ax * 22;
      const my = f.y - 14 + a.ay * 22;
      const m = v.main;
      m.save();
      m.strokeStyle = hexA('#ffcc66', 0.3 + 0.5 * k);
      m.lineWidth = 3 + 12 * (1 - k);
      m.setLineDash([18, 10]);
      m.lineDashOffset = -v.time * 220;
      strokeLine(m, f.x, f.y, f.x + a.ax * 1400, f.y + a.ay * 1400);
      m.restore();
      // a swelling sun at the muzzle with rings collapsing into it
      v.sprite(v.g, S.SOFT, '#ffb030', mx, my, 14 + 40 * k * (1 + 0.12 * Math.sin(v.time * 50)));
      v.sprite(v.main, S.SOFT, '#ffffff', mx, my, 6 + 14 * k);
      for (let i = 0; i < 3; i++) {
        const rk = (v.time * 2.5 + i / 3) % 1;
        v.sprite(v.g, S.RING, '#ffd27a', mx, my, 60 * (1 - rk), 0, rk * k);
      }
      void top;
      return true;
    },
    acting(fx, f, a, dt) {
      if (a.stage !== 'windup') return false;
      fx.gather(f.x + a.ax * 22, f.y - 14 + a.ay * 22, '#ffb030', dt * 2.5, 90);
      return true;
    },
    spawn(fx, p) {
      const v = fx.v;
      const { x0, y0 } = beamGeom(fx, p);
      v.requestShake(16);
      v.screen.flash('#fff2c8', 0.35, 3);
      v.screen.pulse('#ffb030', 0.7);
      v.requestPunch((x0 + p.x) / 2, (y0 + p.y) / 2, 1.12, 0.5);
      v.flashOrb(x0, y0, 44, '#ffb030', 0.35);
      v.ring(x0, y0, 10, 90, 0.35, '#ffd27a', 8, { squash: 1 });
      // scorched furrow along the path
      const len = Math.hypot(p.x - x0, p.y - y0);
      const n = Math.min(14, Math.floor(len / 70));
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1);
        v.fx(EL.GROUND, 0.01, () => v.decals.add('scorch', x0 + (p.x - x0) * k, y0 + 14 + (p.y - y0) * k, 0.9, '#000000', 9), k * 0.1);
      }
      return true;
    },
    drawTop(fx, p) {
      const v = fx.v;
      const { x0, y0, x1, y1, dx, dy, k } = beamGeom(fx, p);
      const w = 24 * (k < 0.05 ? 0.5 + k * 10 : 1) * (1 - Math.pow(k, 3));
      const pal = { core: '#ffffff', mid: '#ffd060', edge: '#ff7a1a', dark: '#802000' };
      beamCore(v, x0, y0, x1, y1, w, pal, k, p.t, 0.08);
      // spiral energy rings travelling down the beam
      const len = Math.hypot(x1 - x0, y1 - y0);
      const g = v.g;
      const ang = Math.atan2(dy, dx);
      g.strokeStyle = '#ffe8a0';
      g.lineWidth = 3;
      for (let d = (p.t * 900) % 70; d < len; d += 70) {
        const px = x0 + dx * d;
        const py = y0 + dy * d;
        g.globalAlpha = (1 - k) * 0.9;
        g.beginPath();
        g.ellipse(px, py, w * 0.35, w * 1.25, ang, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 1;
      // end blast
      v.sprite(g, S.SOFT, '#ffb030', x1, y1, Math.min(60, w * 2) * (1 + 0.2 * Math.sin(p.t * 60)));
      return true;
    },
    tick(fx, p, dt) {
      const v = fx.v;
      const { x0, y0, x1, y1, k } = beamGeom(fx, p);
      if (k > 0.8) return true;
      alongBeam(v, x0, y0, x1, y1, dt * 90, (x, y, nx, ny) =>
        v.p({ x, y, vx: nx * rr(-220, 220), vy: ny * rr(-220, 220), drag: 3, life: rr(0.2, 0.4), size: rr(3, 5), shape: S.STREAK, ramp: ramp('#ffffff', '#ffd060', '#ff7a1a'), layer: L.GLOW, flags: F.STRETCH }));
      v.emit({ x: x1, y: y1, n: dt * 60, shape: S.ROCK, ramp: ramp('#8a7a66'), speed: [100, 300], life: [0.6, 1], size: [2, 4], g: 900, up: -200, layer: L.MAIN });
      return true;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const feetY = o.feetY ?? y + 22;
      v.flashOrb(x, y, 70, '#ffb030', 0.45);
      v.rays(x, y, 20, 170, '#ffd060', 0.4, 8);
      v.ring(x, feetY, 12, 180, 0.6, '#ffd27a', 10, { layer: EL.GROUND });
      v.emit({ x, y, n: 50, shape: S.STREAK, ramp: ramp('#ffffff', '#ffd060', '#ff7a1a'), speed: [200, 700], life: [0.3, 0.7], size: [3, 6], drag: 2, layer: L.GLOW, flags: F.STRETCH | F.IMPORTANT });
      v.dust(x, feetY, 14, '#d8c8a8', 1.5);
      v.screen.impactFrame(0.2, 1.1);
      v.decals.add('crater', x, feetY + 2, 1.3);
      return true;
    },
  };
  def(['hyperbeam', 'eternabeam', 'prismaticlaser', 'gigaimpact_beam'], hyper);

  def(['gigaimpact', 'headsmash', 'wildcharge', 'flareblitz', 'bravebird', 'volttackle', 'doubleedge', 'headlongrush', 'ragingbull'], {
    acting(fx, f, a, dt, top) {
      if (a.stage !== 'windup' && a.stage !== 'approach') return false;
      const v = fx.v;
      const pal = PAL[a.move.type] ?? PAL.Normal;
      const col = a.move.id === 'gigaimpact' ? '#c060ff' : pal.mid;
      // spiralling energy shell + streaks
      if (rnd() < dt * 60) {
        const an = rnd() * TAU;
        v.p({ x: f.x + Math.cos(an) * 28, y: f.y - top * 0.5 + Math.sin(an) * 22, vx: -a.ax * 260 - Math.sin(an) * 80, vy: -a.ay * 260 + Math.cos(an) * 60, life: 0.25, size: rr(3, 5), shape: S.STREAK, ramp: ramp('#ffffff', col), layer: L.GLOW, flags: F.STRETCH });
      }
      look(a.move.type).aura(v, f.x, f.y, top, dt, 1);
      return true;
    },
    telegraph(fx, f, a, top) {
      if (a.stage !== 'windup') return false;
      const v = fx.v;
      const col = a.move.id === 'gigaimpact' ? '#c060ff' : (PAL[a.move.type] ?? PAL.Normal).mid;
      const k = clamp(a.t / a.windup, 0, 1);
      v.sprite(v.g, S.SOFT, col, f.x, f.y - top * 0.5, 30 + 26 * k, 0, 0.6 + 0.4 * k);
      v.sprite(v.g, S.RING, '#ffffff', f.x, f.y - top * 0.5, 40 + 10 * Math.sin(v.time * 30), v.time * 6, 0.6);
      return false; // keep the default wedge too
    },
    impact(fx, x, y, m, o) {
      const v = fx.v;
      const feetY = o.feetY ?? y + 22;
      const pal = PAL[m.type] ?? PAL.Normal;
      const col = m.id === 'gigaimpact' ? '#c060ff' : pal.mid;
      look(m.type).impact(v, x, y, o.ang ?? 0, o.power * 1.2, feetY);
      v.flashOrb(x, y, 70, col, 0.4);
      v.ring(x, y, 10, 140, 0.4, col, 10, { squash: 1 });
      v.ring(x, feetY, 10, 170, 0.6, '#ffffff', 8, { layer: EL.GROUND });
      v.rays(x, y, 16, 170, col, 0.35, 8, o.ang ?? 0);
      v.debris(x, feetY, 12, '#8a7a66', 1.3);
      v.requestShake(16);
      v.screen.impactFrame(0.16, 1);
      return true;
    },
  });
}

// ───────────────────────── SOLAR BEAM / SOLAR BLADE ─────────────────────────
{
  const SUN = '#fff6b0';
  const sunGather = (fx: MoveFx, f: Actor, a: ActionLike, dt: number, top: number) => {
    const v = fx.v;
    const k = a.stage === 'charge' ? clamp(a.t / 1.3, 0, 1) : 1;
    // light motes stream in from everywhere
    for (let i = 0; i < 2; i++) {
      if (rnd() > dt * (40 + 60 * k)) continue;
      const an = rnd() * TAU;
      const d = rr(90, 200);
      v.p({ x: f.x + Math.cos(an) * d, y: f.y - top * 0.5 + Math.sin(an) * d * 0.7, vx: -Math.cos(an) * d * 1.8, vy: -Math.sin(an) * d * 1.3, life: 0.55, size: rr(2.5, 4.5), size1: 1, shape: S.MOTE, ramp: ramp('#ffffff', SUN), layer: L.GLOW, flags: F.FADEIN });
    }
    if (rnd() < dt * 10) v.p({ x: f.x + rr(-30, 30), y: f.y, vx: 0, vy: -rr(60, 120), life: 0.8, size: rr(3, 5), rot: rnd() * 6, vr: 6, shape: S.LEAF, ramp: ramp('#8fe04a'), layer: L.MAIN, flags: F.WOBBLE });
  };
  const sunTelegraph = (fx: MoveFx, f: Actor, a: ActionLike, top: number) => {
    const v = fx.v;
    const k = a.stage === 'charge' ? clamp(a.t / 1.3, 0, 1) : 1;
    const t = v.time;
    // rising column of light on the user + a sun above its head
    const g = v.g;
    const ww = 16 + 14 * k;
    const gr = g.createLinearGradient(f.x - ww, 0, f.x + ww, 0);
    gr.addColorStop(0, hexA(SUN, 0));
    gr.addColorStop(0.5, hexA(SUN, 0.35 + 0.4 * k));
    gr.addColorStop(1, hexA(SUN, 0));
    g.fillStyle = gr;
    g.fillRect(f.x - ww, f.y - 260 * k, ww * 2, 260 * k);
    v.sprite(g, S.SOFT, '#ffe060', f.x, f.y - top - 16, 18 + 26 * k * (1 + 0.1 * Math.sin(t * 30)));
    v.sprite(g, S.GLYPH, '#d8ff8a', f.x, f.y, 50 + 10 * k, t * 1.5, 0.5 + 0.4 * k, 1, 0.5);
    if (a.stage === 'windup' && a.move.fx === 'beam') {
      const m = v.main;
      m.save();
      m.strokeStyle = hexA('#fff6b0', 0.5);
      m.lineWidth = 3;
      m.setLineDash([16, 10]);
      m.lineDashOffset = -t * 160;
      strokeLine(m, f.x, f.y, f.x + a.ax * 1400, f.y + a.ay * 1400);
      m.restore();
    }
    return true;
  };
  def(['solarbeam', 'solarblade'], {
    acting(fx, f, a, dt, top) {
      if (a.stage !== 'charge' && a.stage !== 'windup') return false;
      sunGather(fx, f, a, dt, top);
      return true;
    },
    telegraph: sunTelegraph,
    spawn(fx, p) {
      // Solar Beam: a march of tall light pillars erupting along the path
      const v = fx.v;
      const { x0, y0 } = beamGeom(fx, p);
      const len = Math.hypot(p.x - x0, p.y - y0);
      const n = Math.max(3, Math.min(12, Math.floor(len / 70)));
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        const px = x0 + (p.x - x0) * k;
        const py = y0 + 14 + (p.y - y0) * k;
        v.pillar(px, py, 18 + k * 10, 260 + k * 160, SUN, 0.55, k * 0.16, 0.08);
        v.fx(EL.TOP, 0.01, () => {
          v.emit({ x: px, y: py, n: 10, shape: S.STAR4, ramp: ramp('#ffffff', SUN), speed: [30, 120], life: [0.4, 0.8], size: [3, 6], up: -160, drag: 2, layer: L.GLOW, flags: F.FLICKER });
          v.decals.add('leaves', px, py, 0.6);
        }, k * 0.16);
      }
      v.pillar(p.x, p.y + 14, 46, 520, '#ffffff', 0.7, 0.18, 0.1);
      v.screen.flash('#fffbe0', 0.4, 2.5);
      v.screen.pulse('#fff6b0', 0.8);
      v.requestShake(12);
      v.requestPunch((x0 + p.x) / 2, (y0 + p.y) / 2, 1.1, 0.6);
      return true;
    },
    drawTop(fx, p) {
      const v = fx.v;
      const { x0, y0, x1, y1, k } = beamGeom(fx, p);
      const w = 20 * (1 - Math.pow(k, 2));
      beamCore(v, x0, y0, x1, y1, w, { core: '#ffffff', mid: '#f8ffc0', edge: '#a8e050', dark: '#305a10' }, k, p.t, 0.05);
      return true;
    },
    release(fx, f, a, top) {
      if (a.move.fx !== 'melee') return false;
      const v = fx.v;
      const ang = Math.atan2(a.ay, a.ax);
      const px = f.x + a.ax * 46;
      const py = f.y + a.ay * 20;
      v.slash(f.x + a.ax * 16, f.y - top * 0.5, ang, 40, '#fff6b0', 0.3, 14);
      v.pillar(px, py, 30, 420, SUN, 0.6, 0.04, 0.06);
      v.screen.flash('#fffbe0', 0.3, 3);
      return true;
    },
    impact(fx, x, y, m, o) {
      const v = fx.v;
      look('Grass').impact(v, x, y, o.ang ?? 0, o.power, o.feetY ?? y + 22);
      v.flashOrb(x, y, 90, SUN, 0.4);
      v.rays(x, y, 14, 150, SUN, 0.35, 7);
      void m;
      return true;
    },
  });
}

// ───────────────────────── EARTHQUAKE / BULLDOZE ─────────────────────────
{
  const quake = (big: boolean): Signature => ({
    spawn(fx, p) {
      const v = fx.v;
      v.requestShake(big ? 22 : 12);
      v.screen.pulse('#5a3a14', big ? 0.9 : 0.5);
      v.flashOrb(p.x, p.y - 10, 60, '#e0b070', 0.3);
      // the floor shatters: one big fissure slab at the epicentre + craters where the wave lands,
      // with rock chunks heaved up (chunky decals + debris, no thin crack lines)
      crackRing(v, p.x, p.y, big ? 1 : 0.75);
      v.debris(p.x, p.y, big ? 18 : 10, '#8a6a44', big ? 1.6 : 1.1);
      v.dust(p.x, p.y, big ? 14 : 8, '#c8a878', 1.4);
      return true;
    },
    tick(fx, p, dt) {
      const v = fx.v;
      if (p.radius < 258) {
        look('Ground').aoeTick(v, p.x, p.y, p.radius, dt * (big ? 1.6 : 1));
        v.requestShake(big ? 9 : 5);
      }
      // rocks heaving up across the whole floor during a big quake
      if (big && p.t < 0.6 && rnd() < dt * 30) {
        const x = rr(FLOOR.x0 + 20, FLOOR.x1 - 20);
        const y = rr(FLOOR.y0 + 20, FLOOR.y1 - 20);
        v.p({ x, y, vx: rr(-30, 30), vy: rr(-20, 20), g: 900, life: 1, size: rr(3, 6), rot: rnd() * 6, vr: 8, shape: S.ROCK, ramp: ramp('#8a6a44'), layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: 0, vh: rr(120, 260) });
        v.p({ x, y, vx: 0, vy: -10, drag: 2, life: 0.8, size: 6, size1: 16, shape: S.SMOKE, ramp: ramp('#c8a878'), layer: L.GROUND, alpha: 0.5 });
      }
      return true;
    },
    drawGround(fx, p) {
      const v = fx.v;
      const k = clamp(p.t / p.life, 0, 1);
      look('Ground').aoe(v, p.x, p.y, p.radius, k, p.t);
      // second, lagging shock ring
      look('Ground').aoe(v, p.x, p.y, Math.max(1, p.radius * 0.7), Math.min(1, k + 0.2), p.t);
      return true;
    },
  });
  def(['earthquake', 'magnitude', 'fissure', 'precipiceblades', 'thousandwaves'], quake(true));
  def(['bulldoze', 'stompingtantrum'], quake(false));
}

// ───────────────────────── THUNDER / THUNDERBOLT ─────────────────────────
def(['thunder', 'wildboltstorm', 'boltbeak_rain'], {
  telegraph(fx, f, a, top) {
    if (a.stage !== 'windup') return false;
    const v = fx.v;
    const k = clamp(a.t / a.windup, 0, 1);
    // storm cloud gathers over the target + crackle
    for (let i = 0; i < 5; i++) {
      const ox = Math.sin(i * 2.3 + v.time) * 40;
      v.sprite(v.main, S.SMOKE, '#3a3a48', a.tx + ox, a.ty - 300 + Math.cos(i * 1.7) * 14, 30 + i * 4, 0, 0.5 * k);
    }
    if (rnd() < 0.3) bolt(v.main, v.g, a.tx + rr(-40, 40), a.ty - 300, a.tx + rr(-40, 40), a.ty - 260, { seed: (rnd() * 1e6) | 0, color: '#fff15a', width: 1.5, depth: 3, branches: 0 });
    v.sprite(v.g, S.GLOW, '#fff15a', a.tx, a.ty, 70, 0, 0.3 + 0.4 * k, 1, 0.4);
    void f;
    void top;
    return false;
  },
  drawTop(fx, p) {
    const v = fx.v;
    if (p.t >= p.delay) return true;
    const k = p.t / p.delay;
    for (let i = 0; i < 6; i++) v.sprite(v.main, S.SMOKE, '#30303c', p.x + Math.sin(i * 2.3) * 50, p.y - 320 + Math.cos(i * 1.7) * 16, 34 + i * 3, 0, 0.6);
    if (k > 0.5 && rnd() < 0.5) bolt(v.main, v.g, p.x + rr(-50, 50), p.y - 320, p.x + rr(-60, 60), p.y - 250, { seed: (rnd() * 1e6) | 0, color: '#fff15a', width: 2, depth: 3, branches: 1 });
    return true;
  },
  landed(fx, p) {
    const v = fx.v;
    const x = p.x;
    const y = p.y;
    const seed = (rnd() * 1e6) | 0;
    v.screen.flash('#ffffff', 0.7, 3.5);
    v.screen.impactFrame(0.12, 0.8);
    v.requestShake(16);
    v.fx(EL.TOP, 0.45, (k, t) => {
      const s = seed + Math.floor(t * 26);
      const w = 10 * (1 - k * 0.7);
      bolt(v.main, v.g, x + 40, y - 640, x, y - 4, { seed: s, color: '#fff15a', width: w, depth: 7, branches: 6, jag: 0.09 });
      bolt(v.main, v.g, x - 60, y - 640, x, y - 4, { seed: s + 3, color: '#ffe060', width: w * 0.5, depth: 6, branches: 2, jag: 0.12, alpha: 1 - k });
    });
    v.pillar(x, y, 40, 600, '#fff6a0', 0.35, 0, 0.03);
    look('Electric').impact(v, x, y - 24, -Math.PI / 2, 1.4, y);
    v.decals.add('scorch', x, y + 2, 1.4);
    v.decals.add('zap', x, y + 2, 1.6);
    return true;
  },
});
def(['thunderbolt', 'discharge_bolt'], {
  spawn(fx, p) {
    const v = fx.v;
    v.screen.flash('#fffbe0', 0.25, 6);
    // the bolt also forks down from the sky onto the target
    const seed = (rnd() * 1e6) | 0;
    v.fx(EL.TOP, 0.4, (k, t) => bolt(v.main, v.g, p.x + 30, p.y - 500, p.x, p.y, { seed: seed + Math.floor(t * 28), color: '#fff15a', width: 5 * (1 - k * 0.6), depth: 6, branches: 4 }), 0.05);
    v.requestShake(6);
    return false;
  },
});

// ───────────────────────── BLIZZARD / ICE BEAM ─────────────────────────
def(['blizzard', 'sheercold_rain'], {
  tick(fx, p, dt) {
    const v = fx.v;
    // a gale of snow and shards sweeping across toward the target
    if (p.t < p.delay + 0.3) {
      for (let i = 0; i < 3; i++) {
        if (rnd() > dt * 60) continue;
        const y = p.y + rr(-120, 80);
        const x = p.x - 420 + rr(-60, 60);
        v.p({ x, y, vx: rr(620, 900), vy: rr(-40, 60), life: 0.7, size: rr(2, 4), rot: rnd() * 6, vr: 6, shape: S.FLAKE, ramp: ramp('#ffffff'), layer: L.MAIN });
        if (rnd() < 0.4) v.p({ x, y, vx: rr(700, 1000), vy: rr(-20, 40), life: 0.5, size: rr(3, 5), shape: S.SHARD, ramp: ramp('#bff4ff'), layer: L.MAIN, flags: F.ORIENT });
        if (rnd() < 0.3) v.p({ x, y, vx: rr(500, 700), vy: 0, life: 0.6, size: 14, size1: 30, shape: S.SMOKE, ramp: ramp('#e8f8ff'), layer: L.MAIN, alpha: 0.3 });
      }
    }
    return true;
  },
  drawTop(fx, p) {
    const v = fx.v;
    if (p.t >= p.delay) return true;
    const k = p.t / p.delay;
    v.sprite(v.g, S.GLOW, '#bff4ff', p.x, p.y - 20, 60 + 40 * k, 0, 0.4 * k);
    return true;
  },
  landed(fx, p) {
    const v = fx.v;
    look('Ice').impact(v, p.x, p.y - 20, 0, 1.4, p.y);
    v.emit({ x: p.x, y: p.y - 10, n: 30, shape: S.SMOKE, ramp: ramp('#e8f8ff'), speed: [40, 200], life: [0.8, 1.4], size: [12, 20], grow: 2, squash: 0.5, drag: 2, layer: L.MAIN, alpha: 0.45 });
    v.decals.add('frost', p.x, p.y + 2, 2);
    v.screen.flash('#e8faff', 0.3, 2.5);
    return true;
  },
});
def(['icebeam', 'freezingglare', 'glaciate'], {
  spawn(fx, p) {
    const v = fx.v;
    const { x0, y0 } = beamGeom(fx, p);
    const len = Math.hypot(p.x - x0, p.y - y0);
    const n = Math.min(10, Math.floor(len / 90));
    for (let i = 1; i <= n; i++) {
      const k = i / (n + 1);
      v.fx(EL.GROUND, 0.01, () => v.decals.add('frost', x0 + (p.x - x0) * k, y0 + 16 + (p.y - y0) * k, 0.8), k * 0.12);
    }
    v.screen.flash('#e8faff', 0.2, 4);
    return false;
  },
  drawTop(fx, p) {
    const v = fx.v;
    const { x0, y0, x1, y1, k } = beamGeom(fx, p);
    look('Ice').beam(v, x0, y0, x1, y1, k, p.t, 17 * (1 - Math.pow(k, 2.5)), p.id);
    return true;
  },
});

// ───────────────────────── FLAMETHROWER / FIRE BLAST ─────────────────────────
{
  const flameR = ramp('#fff2b0', '#ffc838', '#ff8a1a', '#f04a12', '#b0200a', '#3a1a14');
  def(['flamethrower', 'heatwave_jet', 'fierydance', 'mysticalfire', 'pyroball'], {
    tick(fx, p, dt) {
      if (p.kind !== 'projectile' || p.hit) return false;
      const v = fx.v;
      // a continuous jet: flames spray from the mouth all along the path to the head
      const ox = p.owner.x;
      const oy = p.owner.y - 14;
      const n = dt * 110 * v.quality;
      for (let i = 0; i < n; i++) {
        const k = rnd();
        const x = ox + (p.x - ox) * k;
        const y = oy + (p.y - oy) * k;
        v.p({ x: x + rr(-9, 9) * (0.5 + k), y: y + rr(-9, 9) * (0.5 + k), vx: p.vx * 0.3 + rr(-40, 40), vy: p.vy * 0.3 + rr(-50, 10), g: -160, drag: 2, life: rr(0.25, 0.48), size: (9 + k * 14) * rr(0.8, 1.2), size1: 4, shape: S.FLAME, ramp: flameR, layer: L.MAIN, flags: F.ORIENT, alpha: 0.9 });
        if (rnd() < 0.25) v.p({ x, y, vx: p.vx * 0.25, vy: p.vy * 0.25, life: 0.2, size: 10 + k * 10, size1: 4, shape: S.GLOW, ramp: ramp('#ff8a1a'), layer: L.GLOW, alpha: 0.6 });
      }
      look('Fire').trail(v, p.x, p.y, p.vx, p.vy, dt);
      return true;
    },
    drawTop(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      look('Fire').orb(fx.v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 14);
      return true;
    },
  });
  // Fire Blast: the iconic 大 star of flame
  const daiArms = [-Math.PI / 2, Math.PI, 0, Math.PI * 0.72, Math.PI * 0.28];
  const drawDai = (fx: MoveFx, x: number, y: number, s: number, rot: number, a: number) => {
    const v = fx.v;
    for (const arm of daiArms) {
      const an = arm + rot;
      for (let j = 1; j <= 4; j++) {
        const d = j * s * 0.26;
        v.sprite(v.g, S.FLAME, j < 3 ? '#ffae2a' : '#ff4a12', x + Math.cos(an) * d, y + Math.sin(an) * d, s * (0.32 - j * 0.04), an + Math.PI / 2, a);
      }
    }
    v.sprite(v.g, S.SOFT, '#ffd040', x, y, s * 0.5, 0, a);
    v.sprite(v.main, S.SOFT, '#ffffff', x, y, s * 0.18, 0, a);
  };
  def(['fireblast', 'inferno', 'blastburn'], {
    drawTop(fx, p) {
      if (p.kind !== 'projectile' || p.hit) return false;
      drawDai(fx, p.x, p.y, 44, Math.sin(p.t * 6) * 0.1, 1);
      return true;
    },
    impact(fx, x, y, _m, o) {
      const v = fx.v;
      const feetY = o.feetY ?? y + 22;
      look('Fire').impact(v, x, y, o.ang ?? 0, o.power * 1.3, feetY);
      v.fx(EL.TOP, 0.7, (k) => drawDai(fx, x, y, 60 + easeOut(k) * 70, 0, 1 - easeIn(k)));
      v.screen.pulse('#ff6a1a', 0.6);
      v.requestShake(10);
      v.decals.add('scorch', x, feetY + 2, 1.6);
      return true;
    },
  });
}

// ───────────────────────── SURF / HYDRO PUMP ─────────────────────────
{
  const surfDir = (p: ProjLike) => (p.target.x >= p.x ? 1 : -1);
  def(['surf', 'muddywater', 'originpulse', 'waterspout'], {
    spawn(fx, p) {
      fx.v.requestShake(6);
      return true;
    },
    tick(fx, p, dt) {
      const v = fx.v;
      const dir = surfDir(p);
      const wx = p.x + dir * (p.radius * 2.2 - 60);
      if (p.t > p.life * 0.95) return true;
      for (let i = 0; i < dt * 140 * v.quality; i++) {
        const y = rr(FLOOR.y0, FLOOR.y1 + 20);
        v.p({ x: wx + rr(-10, 10), y: y - rr(40, 80), vx: dir * rr(200, 400), vy: rr(-200, -60), g: 800, life: rr(0.4, 0.7), size: rr(2.5, 5), shape: S.DROP, ramp: ramp(p.move.id === 'muddywater' ? '#b08a50' : '#bfeaff'), layer: L.MAIN, flags: F.ORIENT });
      }
      return true;
    },
    drawGround() {
      return true;
    },
    drawTop(fx, p) {
      // a wall of water rolling across the arena
      const v = fx.v;
      const dir = surfDir(p);
      const k = clamp(p.t / p.life, 0, 1);
      const wx = p.x + dir * (p.radius * 2.2 - 60);
      const muddy = p.move.id === 'muddywater';
      const body = muddy ? '#8a6a3a' : '#2f8ae8';
      const crestC = muddy ? '#e0c890' : '#eafcff';
      const a = k < 0.85 ? 1 : 1 - (k - 0.85) / 0.15;
      // over a flooded arena Surf becomes a huge rolling wave
      const big = 1 + v.env.flood * 1.2;
      const y0 = FLOOR.y0 - 30 * big;
      const y1 = FLOOR.y1 + 30;
      const m = v.main;
      const t = p.t;
      m.save();
      m.globalAlpha = 0.55 * a;
      const gr = m.createLinearGradient(wx - dir * 160 * big, 0, wx, 0);
      gr.addColorStop(0, hexA(body, 0));
      gr.addColorStop(0.7, hexA(body, 0.7));
      gr.addColorStop(1, hexA(lighten(body, 0.3), 0.95));
      m.fillStyle = gr;
      m.beginPath();
      m.moveTo(wx - dir * 160 * big, y0);
      for (let y = y0; y <= y1; y += 12) m.lineTo(wx + Math.sin(y * 0.05 + t * 12) * 10 * big, y);
      m.lineTo(wx - dir * 160 * big, y1);
      m.closePath();
      m.fill();
      // curling crest with foam
      m.globalAlpha = a;
      m.strokeStyle = crestC;
      m.lineWidth = 6;
      m.beginPath();
      for (let y = y0; y <= y1; y += 8) m.lineTo(wx + Math.sin(y * 0.05 + t * 12) * 10 + dir * 4, y);
      m.stroke();
      m.restore();
      const g = v.g;
      g.globalAlpha = 0.6 * a;
      g.strokeStyle = muddy ? '#c8a060' : '#5ac8ff';
      g.lineWidth = 22 * big;
      g.beginPath();
      for (let y = y0; y <= y1; y += 16) g.lineTo(wx + Math.sin(y * 0.05 + t * 12) * 10 * big, y);
      g.stroke();
      g.globalAlpha = 1;
      return true;
    },
  });
  def(['hydropump', 'hydrosteam', 'watershuriken_beam'], {
    spawn(fx, p) {
      const v = fx.v;
      v.requestShake(8);
      v.pillar(p.x, p.y + 14, 30, 220, '#9fe0ff', 0.5, 0.06);
      v.emit({ x: p.x, y: p.y, n: 40, shape: S.DROP, ramp: ramp('#9fe0ff'), speed: [100, 380], life: [0.5, 0.9], size: [3, 5], g: 900, up: -220, layer: L.MAIN, flags: F.ORIENT });
      v.decals.add('puddle', p.x, p.y + 16, 1.4, '#3f8ae0');
      return false;
    },
    drawTop(fx, p) {
      const v = fx.v;
      const { x0, y0, x1, y1, k } = beamGeom(fx, p);
      look('Water').beam(v, x0, y0, x1, y1, k, p.t, 20 * (1 - Math.pow(k, 2.5)), p.id);
      return true;
    },
  });
}

// ───────────────────────── PSYCHIC / PSYSTRIKE ─────────────────────────
def(['psychic', 'psyshock', 'psystrike', 'expandingforce_beam', 'photongeyser', 'lusterpurge'], {
  spawn(fx, p) {
    const v = fx.v;
    const strike = p.move.id === 'psystrike';
    const col = strike ? '#8ab0ff' : '#ff8ac8';
    // the target is wrapped in converging distortion rings + a glyph
    for (let i = 0; i < 4; i++) v.ring(p.x, p.y, 90 - i * 10, 8, 0.35, col, 5, { squash: 0.8, delay: i * 0.06, ease: easeIn });
    glyphFx(v, p.x, p.y + 20, 60, col, 0.9, EL.GROUND);
    if (strike) {
      // shards of mind-force converge from all around
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * TAU;
        const d = rr(120, 180);
        v.fx(EL.TOP, 0.32, (k) => {
          const e = easeIn(k);
          const x = p.x + Math.cos(an) * d * (1 - e);
          const y = p.y + Math.sin(an) * d * 0.7 * (1 - e);
          v.sprite(v.main, S.SHARD, '#c8d8ff', x, y, 9, an + Math.PI / 2, 1);
          v.sprite(v.g, S.SOFT, '#8ab0ff', x, y, 10);
        }, i * 0.012);
      }
      v.screen.pulse('#6a7aff', 0.6);
    }
    return true;
  },
  drawTop(fx, p) {
    const v = fx.v;
    const { x0, y0, x1, y1, k } = beamGeom(fx, p);
    const strike = p.move.id === 'psystrike';
    const pal = strike ? { core: '#ffffff', mid: '#a8c0ff', edge: '#5a6af0', dark: '#1a1a60' } : PAL.Psychic;
    beamCore(v, x0, y0, x1, y1, 8 * (1 - k), pal, k, p.t, 0.05);
    helix(v, x0, y0, x1, y1, 14 * (1 - k * 0.5), p.t, pal.mid, strike ? '#ffffff' : '#c070ff', 1 - k * 0.5);
    // the target warps: wobbling ellipses
    const g = v.g;
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = (1 - k) * 0.7;
      g.strokeStyle = pal.mid;
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(p.x, p.y, 30 + i * 12 + Math.sin(p.t * 30 + i) * 5, 18 + i * 8, p.t * (i + 1), 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;
    return true;
  },
});

// ───────────────────────── OUTRAGE / DRACO METEOR ─────────────────────────
{
  const rageR = ramp('#ffffff', '#ff8a8a', '#ff3a3a', '#7a5cf0', '#2a0a60');
  def(['outrage', 'dragonrush', 'dragonclaw_rage'], {
    acting(fx, f, a, dt, top) {
      const v = fx.v;
      // berserk red/violet flames engulf the user
      for (let i = 0; i < 2; i++) {
        if (rnd() > dt * 60) continue;
        v.p({ x: f.x + rr(-22, 22), y: f.y - rr(0, top), vx: rr(-20, 20), vy: -rr(80, 160), g: -80, life: rr(0.3, 0.5), size: rr(8, 13), size1: 2, shape: S.FLAME, ramp: rageR, layer: L.GLOW, flags: F.ORIENT });
      }
      void a;
      return true;
    },
    impact(fx, x, y, m, o) {
      const v = fx.v;
      look('Dragon').impact(v, x, y, o.ang ?? 0, o.power * 1.2, o.feetY ?? y + 22);
      v.emit({ x, y, n: 20, shape: S.FLAME, ramp: rageR, speed: [80, 260], life: [0.3, 0.6], size: [8, 14], grow: 0.3, g: -200, drag: 2, layer: L.GLOW, flags: F.ORIENT });
      v.requestShake(10);
      void m;
      return true;
    },
  });
  const flameR = ramp('#fff0e0', '#ffb070', '#ff6a3a', '#7a2a8a', '#2a0a40');
  def(['dracometeor', 'meteormash_rain', 'meteorbeam_rain'], {
    drawTop(fx, p) {
      if (p.t >= p.delay) return true;
      const v = fx.v;
      for (let i = 0; i < 3; i++) {
        const st = i * 0.07;
        const f = clamp((p.t - st) / (p.delay - st), 0, 1);
        if (f <= 0) continue;
        const ox = (i - 1) * 40;
        const oy = ((i * 37) % 13) - 6;
        meteor(v, p.x + ox + (1 - f) * 300, p.y + oy - 520 * (1 - f * f) - 10, i, p.t, flameR, '#ff7a3a', '#3a1a40');
      }
      return true;
    },
    landed(fx, p) {
      const v = fx.v;
      v.screen.flash('#ffe0c0', 0.4, 3);
      v.screen.impactFrame(0.12, 0.8);
      for (let i = 0; i < 3; i++) {
        const x = p.x + (i - 1) * 40;
        v.fx(EL.TOP, 0.01, () => {
          look('Dragon').land(v, x, p.y, 1.2);
          v.emit({ x, y: p.y - 10, n: 18, shape: S.FLAME, ramp: flameR, speed: [100, 300], life: [0.4, 0.7], size: [10, 16], grow: 0.3, g: -200, squash: 0.6, drag: 2, layer: L.GLOW, flags: F.ORIENT });
        }, i * 0.07);
      }
      v.requestShake(20);
      return true;
    },
  });
}

// ───────────────────────── ROCK SLIDE / STONE EDGE ─────────────────────────
def(['rockslide', 'rockwrecker', 'diamondstorm'], {
  drawGround(fx, p) {
    if (p.t >= p.delay) return true;
    const v = fx.v;
    const k = p.t / p.delay;
    // a growing shadow under each boulder
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * 34 + ((i * 37) % 11) - 5;
      const oy = ((i * 53) % 17) - 8;
      v.main.fillStyle = `rgba(0,0,0,${0.2 + 0.35 * k})`;
      v.main.beginPath();
      v.main.ellipse(p.x + ox, p.y + oy, 6 + 16 * k, 3 + 6 * k, 0, 0, TAU);
      v.main.fill();
    }
    return true;
  },
  landed(fx, p) {
    const v = fx.v;
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * 34 + ((i * 37) % 11) - 5;
      const oy = ((i * 53) % 17) - 8;
      const x = p.x + ox;
      const y = p.y + oy;
      v.fx(EL.TOP, 0.01, () => {
        look('Rock').land(v, x, y, 1);
        // the boulder itself bounces off and tumbles
        v.p({ x, y, vx: rr(-80, 80), vy: rr(-20, 20), g: 1000, life: 1.4, size: 12 + (i % 2) * 3, rot: rnd() * 6, vr: rr(-6, 6), shape: S.ROCK, ramp: ramp(p.move.id === 'diamondstorm' ? '#d8f0ff' : '#9a8a6a'), layer: L.MAIN, flags: F.BOUNCE | F.SHADOW | F.IMPORTANT, h: 4, vh: rr(160, 260) });
      }, i * 0.05);
    }
    return true;
  },
});
def(['stoneedge', 'stoneaxe', 'headlongrush_rain', 'saltcure_rain'], {
  drawTop(fx, p) {
    // stone pillars erupt from the ground under the target instead of falling
    const v = fx.v;
    if (p.t < p.delay) {
      const k = p.t / p.delay;
      if (rnd() < 0.4) v.p({ x: p.x + rr(-50, 50), y: p.y + rr(-16, 16), vx: rr(-20, 20), vy: -rr(20, 80), g: 400, life: 0.4, size: rr(1.5, 3), shape: S.DOT, ramp: ramp('#8a7a66'), layer: L.MAIN });
      v.sprite(v.g, S.GLOW, '#d8cca0', p.x, p.y, 50, 0, 0.4 * k, 1, 0.4);
      return true;
    }
    const k = clamp((p.t - p.delay) / (p.life - p.delay), 0, 1);
    const up = easeOut(clamp(k * 5, 0, 1));
    const down = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    const m = v.main;
    for (let i = 0; i < 7; i++) {
      const an = (i / 7) * TAU + 0.4;
      const d = i === 0 ? 0 : 26 + (i % 3) * 8;
      const x = p.x + Math.cos(an) * d;
      const y = p.y + Math.sin(an) * d * 0.5;
      const h = (i === 0 ? 90 : 46 + (i % 3) * 14) * up * down;
      const w = i === 0 ? 16 : 10;
      const lean = Math.cos(an) * (i === 0 ? 0 : 0.35);
      m.fillStyle = '#7a6a50';
      m.beginPath();
      m.moveTo(x - w, y);
      m.lineTo(x + lean * h, y - h);
      m.lineTo(x + w, y);
      m.closePath();
      m.fill();
      m.fillStyle = '#b8a880';
      m.beginPath();
      m.moveTo(x - w * 0.2, y);
      m.lineTo(x + lean * h, y - h);
      m.lineTo(x + w, y);
      m.closePath();
      m.fill();
      m.strokeStyle = '#3a3020';
      m.lineWidth = 1.5;
      m.beginPath();
      m.moveTo(x - w, y);
      m.lineTo(x + lean * h, y - h);
      m.lineTo(x + w, y);
      m.stroke();
    }
    v.sprite(v.g, S.STAR4, '#ffffff', p.x + 4, p.y - 90 * up * down, 14 * down, 0, up);
    return true;
  },
  landed(fx, p) {
    const v = fx.v;
    v.requestShake(12);
    v.debris(p.x, p.y, 16, '#8a7a66', 1.5);
    v.dust(p.x, p.y, 12, '#cbbba0', 1.2);
    v.decals.add('crater', p.x, p.y + 2, 1.1);
    v.decals.add('rubble', p.x, p.y + 3, 1.1, '#8a7a66');
    return true;
  },
});

// ───────────────────────── SHADOW BALL / SLUDGE BOMB ─────────────────────────
def(['shadowball', 'shadowballx'], {
  drawTop(fx, p) {
    if (p.kind !== 'projectile' || p.hit) return false;
    const v = fx.v;
    look('Ghost').orb(v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 15);
    const seed = p.id * 7 + Math.floor(p.t * 20);
    for (let i = 0; i < 2; i++) {
      const an = seed * 0.9 + i * 3;
      bolt(v.main, v.g, p.x, p.y, p.x + Math.cos(an) * 30, p.y + Math.sin(an) * 30, { seed: seed + i, color: '#b080ff', width: 1.6, depth: 3, branches: 0, jag: 0.3 });
    }
    return true;
  },
  impact(fx, x, y, m, o) {
    const v = fx.v;
    look('Ghost').impact(v, x, y, o.ang ?? 0, o.power * 1.3, o.feetY ?? y + 22);
    v.ring(x, y, 10, 90, 0.4, '#a070e0', 8, { squash: 1 });
    v.screen.pulse('#4a1a7a', 0.5);
    void m;
    return true;
  },
});
def(['sludgebomb', 'gunkshot', 'sludgewave_bomb'], {
  drawTop(fx, p) {
    if (p.kind !== 'projectile' || p.hit) return false;
    look('Poison').orb(fx.v, p.x, p.y, Math.atan2(p.vy, p.vx), p.t, p.id, 15);
    return true;
  },
  impact(fx, x, y, m, o) {
    const v = fx.v;
    const feetY = o.feetY ?? y + 22;
    look('Poison').impact(v, x, y, o.ang ?? 0, o.power * 1.4, feetY);
    v.decals.add('slime', x, feetY + 3, 1.6, '#8a3fc4', 10);
    void m;
    return true;
  },
});

// ───────────────────────── CLOSE COMBAT / DRAIN PUNCH ─────────────────────────
def(['closecombat', 'machpunch', 'drainpunch', 'bodypress', 'superpower', 'dynamicpunch', 'focuspunch', 'hammerarm', 'brickbreak'], {
  impact(fx, x, y, m, o) {
    const v = fx.v;
    const feetY = o.feetY ?? y + 22;
    const lk = look('Fighting');
    lk.impact(v, x, y, o.ang ?? 0, o.power, feetY);
    if (m.id === 'closecombat') {
      // a flurry of blows all over the target
      for (let i = 1; i < 7; i++) {
        const ox = rr(-22, 22);
        const oy = rr(-22, 18);
        v.fx(EL.TOP, 0.01, () => {
          v.flashOrb(x + ox, y + oy, 22, '#ffb050', 0.14);
          v.emit({ x: x + ox, y: y + oy, n: 2, shape: S.STAR5, ramp: ramp('#ff7000'), speed: [80, 180], life: [0.25, 0.4], size: [6, 9], grow: 0.4, drag: 4, layer: L.MAIN, flags: F.IMPORTANT });
          v.rays(x + ox, y + oy, 6, 30, '#ffb050', 0.12, 3);
          v.requestShake(4);
        }, i * 0.045);
      }
    }
    if (m.id === 'drainpunch' && o.from) {
      for (let i = 0; i < 12; i++) {
        const ox = rr(-16, 16);
        const oy = rr(-16, 16);
        const fx0 = o.from;
        v.fx(EL.TOP, 0.55, (k) => {
          const e = easeOut(k);
          const px = x + ox + (fx0.x - x - ox) * e;
          const py = y + oy + (fx0.y - 24 - y - oy) * e - Math.sin(k * Math.PI) * 30;
          v.sprite(v.g, S.SOFT, '#7dffb0', px, py, 7, 0, 1 - k * 0.4);
        }, 0.1 + i * 0.035);
      }
    }
    return true;
  },
});

// ───────────────────────── SETUP MOVES: aura + rotating sigils ─────────────────────────
{
  const swordShape = (ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, s: number, a: number) => {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#e8f0ff';
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.13, -s * 0.2);
    ctx.lineTo(0, s * 0.05);
    ctx.lineTo(-s * 0.13, -s * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6a7a9a';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#c0a040';
    ctx.fillRect(-s * 0.22, s * 0.02, s * 0.44, s * 0.08);
    ctx.fillStyle = '#5a3a20';
    ctx.fillRect(-s * 0.05, s * 0.1, s * 0.1, s * 0.25);
    ctx.restore();
  };
  def(['swordsdance', 'kingsshield_sd', 'victorydance'], {
    release(fx, f, _a, top) {
      const v = fx.v;
      const cy = f.y - top * 0.5;
      v.pillar(f.x, f.y, 26, top + 60, '#ff6a4a', 0.9, 0, 0.2);
      glyphFx(v, f.x, f.y, 50, '#ff6a4a', 1.1);
      v.fx(EL.TOP, 1.1, (k, t) => {
        const conv = k > 0.7 ? easeIn((k - 0.7) / 0.3) : 0;
        const R = 52 * (1 - conv);
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * TAU + t * 5;
          const x = f.x + Math.cos(an) * R;
          const y = cy + Math.sin(an) * R * 0.45 - k * 10;
          const behind = Math.sin(an) < 0;
          swordShape(behind ? v.main : v.main, x, y, Math.cos(an) * 0.4, 16, bell(Math.min(1, k * 1.3)));
          v.sprite(v.g, S.STREAK, '#ffffff', x, y, 8, an + Math.PI / 2, 0.5);
        }
        if (k > 0.95) v.flashOrb(f.x, cy, 50, '#ffffff', 0.2);
      });
      v.fx(EL.TOP, 0.01, () => {
        v.flashOrb(f.x, cy, 60, '#ffffff', 0.3);
        v.emit({ x: f.x, y: cy, n: 12, shape: S.STAR4, ramp: ramp('#ffffff'), speed: [40, 160], life: [0.3, 0.5], size: [5, 9], drag: 3, layer: L.GLOW });
      }, 1.0);
      return true;
    },
  });
  def(['dragondance', 'quiverdance', 'shiftgear', 'shellsmash', 'tidyup'], {
    release(fx, f, a, top) {
      const v = fx.v;
      const isDD = a.move.id === 'dragondance';
      const c1 = isDD ? '#ff4a3a' : a.move.id === 'quiverdance' ? '#d8ff6a' : a.move.id === 'shiftgear' ? '#e2ecf4' : '#ffd27a';
      const c2 = isDD ? '#4a6aff' : a.move.id === 'quiverdance' ? '#ff8ad8' : '#9ab0c4';
      const fr1 = ramp('#ffffff', c1, darkenTo(c1));
      const fr2 = ramp('#ffffff', c2, darkenTo(c2));
      v.pillar(f.x, f.y, 24, top + 60, c1, 0.9, 0, 0.2);
      // two flame spirals climbing around the user
      v.fx(EL.TOP, 1.0, (k, t) => {
        for (let s = 0; s < 2; s++) {
          for (let j = 0; j < 6; j++) {
            const h = ((t * 140 + j * 22) % 130);
            const an = t * 9 + s * Math.PI + h * 0.08;
            const x = f.x + Math.cos(an) * (30 - h * 0.08);
            const y = f.y - h + Math.sin(an) * 9;
            v.sprite(v.g, isDD ? S.FLAME : S.SOFT, s ? c2 : c1, x, y, 10 - h * 0.04, 0, bell(k) * (1 - h / 140));
          }
        }
      });
      for (let i = 0; i < 2; i++) v.emit({ x: f.x, y: f.y - top * 0.3, n: 14, shape: isDD ? S.FLAME : S.MOTE, ramp: i ? fr2 : fr1, speed: [10, 40], life: [0.5, 0.8], size: [6, 10], r: 26, up: -120, layer: L.GLOW, flags: F.ORIENT });
      glyphFx(v, f.x, f.y, 50, c1, 1);
      return true;
    },
  });
  const sigil = (col: string, col2: string, dark: boolean): Signature => ({
    release(fx, f, _a, top) {
      const v = fx.v;
      const cy = f.y - top - 18;
      v.pillar(f.x, f.y, 22, top + 50, col, 0.9, 0, 0.25);
      glyphFx(v, f.x, f.y, 56, col, 1.2, EL.GROUND);
      // a second glyph halo spins above the head
      v.fx(EL.TOP, 1.2, (k, t) => {
        const a = bell(Math.min(1, k * 1.2));
        v.sprite(v.g, S.GLYPH, col2, f.x, cy, 26, -t * 3, a, 1, 0.45);
        v.sprite(v.main, S.GLYPH, '#ffffff', f.x, cy, 26, -t * 3, a * 0.3, 1, 0.45);
      });
      for (let i = 0; i < 3; i++) v.ring(f.x, f.y - top * 0.5, 70, 10, 0.5, col, 4, { squash: 0.8, delay: i * 0.15, ease: easeIn });
      if (dark) {
        v.emit({ x: f.x, y: f.y - top * 0.4, n: 14, shape: S.SMOKE, ramp: ramp('#1a0e24'), speed: [10, 50], life: [0.8, 1.3], size: [10, 16], grow: 1.8, up: -30, layer: L.MAIN, alpha: 0.55 });
        // a wicked glint
        v.fx(EL.TOP, 0.5, (k) => {
          const a = bell(k);
          v.sprite(v.g, S.STAR4, '#ff5a8a', f.x - 6, f.y - top * 0.7, 10 * a);
          v.sprite(v.g, S.STAR4, '#ff5a8a', f.x + 6, f.y - top * 0.7, 10 * a);
        }, 0.4);
      } else {
        v.emit({ x: f.x, y: f.y - top * 0.4, n: 16, shape: S.MOTE, ramp: ramp('#ffffff', col), speed: [5, 30], life: [0.7, 1.1], size: [2.5, 4], r: 28, up: -70, layer: L.GLOW, flags: F.FADEIN });
      }
      return true;
    },
  });
  def(['calmmind', 'amnesia', 'cosmicpower', 'takeheart', 'meditate'], sigil('#6aa8ff', '#ff8ac8', false));
  def(['nastyplot', 'torment_np', 'darkvoid_np'], sigil('#a050e0', '#ff4a8a', true));
  def(['bulkup', 'coil', 'workup', 'growth', 'irondefense', 'agility', 'rockpolish', 'autotomize', 'honeclaws', 'curse', 'acidarmor', 'cottonguard', 'barrier'], {
    release(fx, f, a, top) {
      const v = fx.v;
      const pal = PAL[a.move.type] ?? PAL.Normal;
      v.pillar(f.x, f.y, 26, top + 50, pal.mid, 0.7, 0, 0.2);
      glyphFx(v, f.x, f.y, 46, pal.mid, 0.9);
      look(a.move.type).aura(v, f.x, f.y, top, 0.5, 1);
      v.emit({ x: f.x, y: f.y - top * 0.4, n: 18, shape: S.STREAK, ramp: ramp('#ffffff', pal.mid), speed: [5, 30], life: [0.4, 0.6], size: [3, 5], r: 26, up: -220, layer: L.GLOW, flags: F.STRETCH });
      return true;
    },
  });
}

// ───────────────────────── RECOVER / ROOST ─────────────────────────
def(['recover', 'roost', 'synthesis', 'moonlight', 'morningsun', 'softboiled', 'slackoff', 'shoreup', 'milkdrink', 'healorder'], {
  release(fx, f, a, top) {
    const v = fx.v;
    const id = a.move.id;
    const col = id === 'moonlight' ? '#c8d8ff' : id === 'morningsun' || id === 'synthesis' ? '#fff0a0' : '#7dffb0';
    v.pillar(f.x, f.y, 28, top + 80, col, 0.9, 0, 0.25);
    glyphFx(v, f.x, f.y, 44, col, 1);
    // motes spiral inward and up
    for (let i = 0; i < 14; i++) {
      const an = (i / 14) * TAU;
      v.fx(EL.TOP, 0.7, (k) => {
        const R = 60 * (1 - easeOut(k));
        const x = f.x + Math.cos(an + k * 6) * R;
        const y = f.y - top * 0.5 + Math.sin(an + k * 6) * R * 0.5 - k * 20;
        v.sprite(v.g, S.SOFT, col, x, y, 5, 0, bell(k));
      }, i * 0.02);
    }
    if (id === 'roost') v.emit({ x: f.x, y: f.y - top - 30, n: 14, shape: S.FEATHER, ramp: ramp('#f4f4f8'), speed: [20, 60], life: [1, 1.6], size: [4, 6], g: 40, drag: 2, spin: 4, r: 30, layer: L.MAIN, flags: F.WOBBLE });
    if (id === 'moonlight') v.sprite(v.g, S.SOFT, '#c8d8ff', f.x, f.y - top - 40, 30);
    return true;
  },
});

// ───────────────────────── PROTECT ─────────────────────────
def(['protect', 'detect', 'kingsshield', 'spikyshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'obstruct'], {
  release(fx, f, _a, top) {
    const v = fx.v;
    const cy = f.y - top * 0.5;
    v.ring(f.x, cy, 70, 30, 0.25, '#5fe8ff', 6, { squash: 1, ease: easeIn });
    v.flashOrb(f.x, cy, 50, '#9ff0ff', 0.25);
    v.emit({ x: f.x, y: cy, n: 16, shape: S.HEX, ramp: ramp('#9ff0ff'), speed: [60, 140], life: [0.3, 0.5], size: [4, 7], drag: 4, layer: L.GLOW });
    return true;
  },
});

// ───────────────────────── WEATHER SUMMONS ─────────────────────────
def(['sandstorm', 'sunnyday', 'raindance', 'snowscape', 'hail', 'chillyreception'], {
  release(fx, f, a, top) {
    const v = fx.v;
    const col = a.move.id === 'sandstorm' ? '#e0c080' : a.move.id === 'sunnyday' ? '#ffd860' : a.move.id === 'raindance' ? '#6aa8ff' : '#e8f8ff';
    v.pillar(f.x, f.y, 26, 480, col, 0.7, 0, 0.15);
    v.flashOrb(f.x, f.y - top * 0.5, 60, col, 0.35);
    v.fx(EL.TOP, 0.5, (k) => {
      const y = f.y - top - easeOut(k) * 500;
      v.sprite(v.g, S.SOFT, col, f.x, y, 18, 0, 1 - k);
    });
    return true;
  },
});

// ───────────────────────── EXPLOSION / SELF-DESTRUCT ─────────────────────────
{
  const blastR = ramp('#ffffff', '#fff2b0', '#ffb030', '#ff5a1a', '#5a2a1a');
  def(['explosion', 'selfdestruct', 'mistyexplosion', 'mindblown_x'], {
    telegraph(fx, f, a, top) {
      if (a.stage !== 'windup') return false;
      const v = fx.v;
      const k = clamp(a.t / a.windup, 0, 1);
      // the user swells with light, flickering white
      v.sprite(v.g, S.SOFT, '#ffffff', f.x, f.y - top * 0.5, 30 + 60 * k * (1 + 0.2 * Math.sin(v.time * 60)), 0, 0.5 + 0.5 * k);
      v.sprite(v.g, S.GLOW, '#ffb030', f.x, f.y, 90 * k, 0, 0.6 * k, 1, 0.45);
      return true;
    },
    spawn(fx, p) {
      const v = fx.v;
      const misty = p.move.id === 'mistyexplosion';
      const c1 = misty ? '#ffc4ee' : '#ffb030';
      // white-out: the screen goes white, then a huge fireball rolls out
      v.screen.flash('#ffffff', 1.4, 1.6);
      v.screen.impactFrame(0.3, 1.4);
      v.screen.pulse(c1, 1);
      v.requestShake(24);
      v.requestPunch(p.x, p.y - 30, 1.2, 0.8);
      v.fx(EL.TOP, 0.9, (k) => {
        const R = 40 + easeOut(k) * 300;
        const a = 1 - easeIn(k);
        v.sprite(v.g, S.SOFT, c1, p.x, p.y - 30, R, 0, a);
        v.sprite(v.g, S.GLOW, '#ffffff', p.x, p.y - 30, R * 0.6, 0, a);
        v.sprite(v.main, S.SOFT, '#ffffff', p.x, p.y - 30, R * 0.35, 0, a * 0.8);
      });
      v.emit({ x: p.x, y: p.y - 30, n: 80, shape: S.FLAME, ramp: misty ? ramp('#ffffff', '#ffc4ee', '#ff7ad8', '#a0307a') : blastR, speed: [120, 520], life: [0.5, 1], size: [12, 22], grow: 0.4, drag: 2.2, g: -120, layer: L.GLOW, flags: F.ORIENT | F.IMPORTANT });
      v.emit({ x: p.x, y: p.y - 20, n: 24, shape: S.SMOKE, ramp: ramp('#3a302c'), speed: [60, 260], life: [1.2, 2], size: [16, 26], grow: 2, drag: 2, up: -40, layer: L.MAIN, alpha: 0.6, delay: [0.15, 0.3] });
      v.debris(p.x, p.y, 24, '#6a5a4a', 2);
      v.ring(p.x, p.y, 20, 320, 0.7, '#ffffff', 14, { layer: EL.GROUND });
      v.rays(p.x, p.y - 30, 24, 380, c1, 0.5, 12);
      v.decals.add('crater', p.x, p.y + 2, 2.2, '#000000', 10);
      v.decals.add('scorch', p.x, p.y + 2, 2.6, '#000000', 10);
      return true;
    },
    drawGround() {
      return true;
    },
    tick() {
      return true;
    },
  });
}

// ───────────────────────── a few more crowd-pleasers ─────────────────────────
def(['aurasphere'], {
  drawTop(fx, p) {
    if (p.kind !== 'projectile' || p.hit) return false;
    const v = fx.v;
    v.sprite(v.g, S.SOFT, '#3a8aff', p.x, p.y, 34, 0, 0.9);
    v.sprite(v.g, S.RING, '#9ad0ff', p.x, p.y, 18 + 3 * Math.sin(p.t * 30), 0, 0.9);
    v.sprite(v.main, S.SOFT, '#ffffff', p.x, p.y, 10);
    for (let i = 0; i < 3; i++) {
      const an = p.t * 10 + (i / 3) * TAU;
      v.sprite(v.g, S.STREAK, '#9ad0ff', p.x + Math.cos(an) * 16, p.y + Math.sin(an) * 16, 8, an + Math.PI / 2, 0.8);
    }
    return true;
  },
});
def(['dragonpulse', 'dragonenergy', 'roaroftime', 'spacialrend_beam'], {
  drawTop(fx, p) {
    const v = fx.v;
    const { x0, y0, x1, y1, k } = beamGeom(fx, p);
    look('Dragon').beam(v, x0, y0, x1, y1, k, p.t, 16 * (1 - Math.pow(k, 2.5)), p.id);
    // a draconic head of flame at the tip
    v.sprite(v.g, S.FLAME, '#7a5cf0', x1, y1, 30 * (1 - k), Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, 1);
    return true;
  },
});
def(['flashcannon', 'steelbeam', 'doomdesire_beam'], {
  spawn(fx, p) {
    fx.v.screen.flash('#ffffff', 0.25, 5);
    fx.v.emit({ x: p.x, y: p.y, n: 6, shape: S.STAR4, ramp: ramp('#ffffff'), speed: [10, 60], life: [0.3, 0.5], size: [10, 18], layer: L.GLOW });
    return false;
  },
});
def(['moonblast', 'dazzlinggleam_proj'], {
  drawTop(fx, p) {
    if (p.kind !== 'projectile' || p.hit) return false;
    const v = fx.v;
    v.sprite(v.g, S.SOFT, '#ffd0f4', p.x, p.y, 34, 0, 0.8);
    v.sprite(v.main, S.SOFT, '#ffffff', p.x, p.y, 13);
    // crescent shadow to read as a moon
    v.main.fillStyle = 'rgba(255,170,230,0.55)';
    v.main.beginPath();
    v.main.arc(p.x + 4, p.y - 2, 10, 0, TAU);
    v.main.fill();
    look('Fairy').orb(v, p.x, p.y, 0, p.t, p.id, 8);
    return true;
  },
  impact(fx, x, y, m, o) {
    const v = fx.v;
    look('Fairy').impact(v, x, y, o.ang ?? 0, o.power * 1.2, o.feetY ?? y + 22);
    v.pillar(x, o.feetY ?? y + 22, 30, 300, '#ffd0f4', 0.5);
    void m;
    return true;
  },
});
def(['earthpower'], {
  landed(fx, p) {
    const v = fx.v;
    look('Ground').land(v, p.x, p.y, 1.2);
    v.pillar(p.x, p.y, 34, 260, '#ffb060', 0.5);
    v.emit({ x: p.x, y: p.y, n: 20, shape: S.FLAME, ramp: ramp('#fff0b0', '#ffb060', '#c05a1a'), speed: [40, 160], life: [0.4, 0.7], size: [8, 14], grow: 0.3, g: -300, squash: 0.5, layer: L.GLOW, flags: F.ORIENT });
    return true;
  },
});
def(['hurricane', 'bleakwindstorm', 'aeroblast_rain'], {
  landed(fx, p) {
    const v = fx.v;
    look('Flying').land(v, p.x, p.y, 1.3);
    v.emit({ x: p.x, y: p.y - 40, n: 40, shape: S.STREAK, ramp: ramp('#ffffff', '#cfe6ff'), speed: [200, 500], life: [0.3, 0.6], size: [3, 5], drag: 2, layer: L.GLOW, flags: F.STRETCH });
    return true;
  },
});

// arena centre (some sweeping effects use it)
export const ARENA_MID = { x: WORLD.w / 2, y: (FLOOR.y0 + FLOOR.y1) / 2 };

function darkenTo(c: string) {
  return lighten(c, -0.0) === c ? c : c;
}

/** Layer extra behaviour onto existing entries: both hooks run; either returning true skips the default. */
function extend(ids: string[], add: Signature) {
  type AnyHook = (...args: unknown[]) => boolean | void;
  for (const id of ids) {
    const prev = SIG_[id];
    if (!prev) {
      SIG_[id] = { ...add };
      continue;
    }
    const merged: Record<string, unknown> = { ...prev };
    for (const k of Object.keys(add) as (keyof Signature)[]) {
      const a = add[k] as unknown as AnyHook;
      const p = prev[k] as unknown as AnyHook | undefined;
      merged[k] = p ? (...args: unknown[]) => { const r1 = a(...args); const r2 = p(...args); return !!(r1 || r2); } : a;
    }
    SIG_[id] = merged as Signature;
  }
}
registerExtras(extend);
registerBespoke(def, extend);

export const SIG: Record<string, Signature> = SIG_;
export type { MoveInfo };
