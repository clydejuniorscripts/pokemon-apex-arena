// Indoor arenas (old generation): Pokémon Tower, Power Plant, Burned Tower.

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, fieldLines, floorCracks, floorLight, impact, vignette } from '../common';
import { bricks, flat, hazard, marble, metal, planks, tiles } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise } from '../px';
import { HL, P, R, VL, banner, brazier, ell, generator, grave, machine, pillar, pipeH, pipeV, poly, ring, rock, shadow, softGlow, statue } from '../kit';

function flameOn(m: MapCtx, x: number, y: number, s = 4, hue: 'fire' | 'blue' | 'purple' = 'fire') {
  m.anim.flames.push({ x, y, s, ph: x * 0.31 + y * 0.17, hue });
  m.anim.glows.push({ x, y: y - s, r: s * 6, c: hue === 'fire' ? '#ff9a3a' : hue === 'blue' ? '#4aa8ff' : '#b04aff', ph: x + y, spd: 6, lo: 0.25, hi: 0.42 });
}

// ───────────────────────── Pokémon Tower ─────────────────────────
const pokemonTower: Design = {
  ground(m) {
    const floor = tiles(['#5a5470', '#686280', '#787292'], m.seed, 22, { B: ['#544e6a', '#625c7a', '#726c8c'], grout: '#3a3450', ox: F.x0, oy: F.y0, noise: 0.12 });
    const outer = tiles(['#2c2640', '#36304c', '#403a58'], m.seed + 1, 16, { grout: '#1e1a2c', noise: 0.15 });
    const wall = bricks(['#14101e', '#2a2438', '#342c44', '#3e3650', '#544a6a'], m.seed + 2, 16, 8);
    m.buf.all((x, y) => {
      if (y < 40) return wall(x, y);
      const d = dFloor(x, y, 2);
      if (d < 0) return floor(x, y);
      if (d < 5) return d < 1 ? 0x8a84a2 : d < 4 ? 0x4a4460 : 0x14101e;
      return outer(x, y);
    });
    // arched windows with moonlight
    for (const wx of [70, 190, 450, 570]) m.buf.shade(wx - 12, 4, wx + 12, 36, (x, y) => {
      const top = sdEllipse(x, y, wx, 14, 11, 10);
      if (y < 14 ? top > 0 : Math.abs(x + 0.5 - wx) > 11) return -1;
      if (Math.abs(x + 0.5 - wx) < 1 || y === 22) return 0x1e1a2c;
      return y < 10 ? 0xd8d0ff : pick([0x3a3070, 0x4a40a0, 0x6a60c0], 1 - (y - 4) / 32, x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 10, '#3a3450', '#8a84a2', [4, 9]);
    // rows of gravestones
    const rows: [number, number][] = [];
    for (let x = 22; x < W; x += 34) {
      if (Math.abs(x - F.cx) < 30) continue;
      rows.push([x, 62]);
      rows.push([x + 12, 368]);
    }
    for (let y = 110; y < 330; y += 36) {
      rows.push([14, y]);
      rows.push([W - 14, y + 16]);
    }
    for (const [i, [x, y]] of rows.entries()) grave(g, x, y, i % 3, '#8d8aa0');
    // candles on some graves
    for (const [i, [x, y]] of rows.entries()) if (i % 4 === 1) {
      R(g, x + 6, y - 6, 2, 5, '#e8e0d0');
      flameOn(m, x + 7, y - 6, 2, 'purple');
    }
    // stairs up (top-right corner)
    for (let i = 0; i < 6; i++) R(g, W - 70 + i * 2, 42 + i * 4, 40 - i * 4, 4, i % 2 ? '#3e3650' : '#544a6a');
    // ghostly eyes blinking in the dark
    for (const [x, y] of [[96, 352], [520, 54], [40, 90], [600, 340], [300, 360]]) {
      m.anim.pulses.push({ x, y, w: 1, h: 1, c: '#ffffff', ph: x, spd: 0.7, a: 0.9 }, { x: x + 3, y, w: 1, h: 1, c: '#ffffff', ph: x, spd: 0.7, a: 0.9 });
    }
    for (const wx of [70, 190, 450, 570]) m.anim.beams.push({ x: wx, y: 36, tx: wx + 20, ty: 140, w: 18, c: '#c8c0ff', ph: wx });
    m.anim.fog.push({ y: 80, h: 30, c: '#9a7aff', a: 0.14, spd: 6, n: 6 }, { y: 220, h: 50, c: '#8a6aff', a: 0.07, spd: -4, n: 5 }, { y: 350, h: 36, c: '#9a7aff', a: 0.15, spd: 5, n: 6 });
    vignette(g, 0.6, 0.38, '20,0,40');
  },
};

// ───────────────────────── Power Plant ─────────────────────────
const powerPlant: Design = {
  ground(m) {
    const floor = metal(['#3c434e', '#5c6470', '#6a7380', '#7c8592', '#b4bcc8'], m.seed, 26, F.x0, F.y0);
    const outer = tiles(['#2a2e36', '#323842', '#3a404c'], m.seed + 1, 16, { grout: '#1a1e24', noise: 0.15 });
    const stripe = hazard('#f2c230', '#26221c', 5);
    const wall = metal(['#141820', '#262c36', '#2e3540', '#3a4250', '#6a7280'], m.seed + 2, 32);
    m.buf.all((x, y) => {
      if (y < 40) return wall(x, y);
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 7) return d < 1 || d > 6 ? 0x14161a : stripe(x, y);
      // oil stains
      if (fbm(x, y, 20, m.seed + 4) > 0.7) return 0x22262e;
      return outer(x, y);
    });
    fieldLines(m, '#f2c230', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.7 });
  },
  props(m) {
    const g = m.g;
    // pipes along the back wall
    pipeH(g, 0, W, 12, '#8a96a6', 4);
    pipeH(g, 0, W, 28, '#b0784a', 3);
    for (const x of [90, 300, 520]) pipeV(g, x, 0, 46, '#8a96a6', 3);
    // big generators in the corners + transformers along the sides
    generator(g, 6, 50, 44, 32);
    generator(g, W - 50, 50, 44, 32);
    generator(g, 6, 334, 44, 32);
    generator(g, W - 50, 334, 44, 32);
    for (const y of [130, 220]) {
      generator(g, 8, y, 30, 24, '#5a6a8a');
      generator(g, W - 38, y + 20, 30, 24, '#5a6a8a');
    }
    // control panels at the top
    for (const x of [140, 190, 420, 470]) {
      machine(g, x, 50, 30, 22, '#9aa2b0', '#3aff8a');
      m.anim.pulses.push({ x: x + 3, y: 54, w: 24, h: 7, c: '#ffffff', ph: x, spd: 4, a: 0.2 });
    }
    // cables snaking across the outer floor
    const cable = (pts: number[]) => {
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const [x0, y0, x1, y1] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let k = 0; k <= n; k++) {
          const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n + Math.sin(k * 0.2) * 1.5);
          R(g, x, y, 2, 2, '#101014');
          P(g, x, y, '#3a3a44');
        }
      }
    };
    cable([50, 70, 120, 84, 250, 80, 290, 70]);
    cable([590, 350, 520, 340, 380, 352, 340, 370]);
    cable([30, 154, 40, 200, 26, 260, 40, 330]);
    // sparks + warning beacons
    for (const [x, y] of [[28, 56], [W - 28, 56], [28, 340], [W - 28, 340], [22, 136], [W - 22, 156]]) {
      m.anim.sparks.push({ x, y: y - 8, r: 9, ph: x + y, c: '#fff6a0' });
      m.anim.glows.push({ x, y, r: 18, c: '#ffe14a', ph: y, spd: 3, lo: 0.08, hi: 0.25 });
    }
    for (const x of [60, W - 60]) {
      ell(g, x, 40, 3, 3, '#5a1010');
      m.anim.glows.push({ x, y: 40, r: 14, c: '#ff3a3a', ph: x, spd: 5, lo: 0, hi: 0.7 });
    }
    // Zapdos feathers? a yellow electric glow at the top centre
    m.anim.glows.push({ x: F.cx, y: 60, r: 40, c: '#ffe14a', ph: 0, spd: 2.2, lo: 0.05, hi: 0.2 });
    floorLight(g, 0.08, '220,240,255');
    vignette(g, 0.5);
  },
};

// ───────────────────────── Burned Tower ─────────────────────────
const burnedTower: Design = {
  ground(m) {
    const floor = planks(['#1a100a', '#5a4232', '#6a4e3c', '#7c5e48'], m.seed, 8, F.x0, F.y0);
    const outer = planks(['#0e0806', '#2e201a', '#3a2a20', '#4a3428'], m.seed + 1, 8);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      // holes in the outer floor down to the basement
      for (const [cx, cy, rx, ry] of HOLES) {
        if (Math.abs(x - cx) > rx + 6 || Math.abs(y - cy) > ry + 6) continue;
        const e = sdEllipse(x, y, cx, cy, rx, ry) + (vnoise(x, y, 4, m.seed) - 0.5) * 5;
        if (e < 0) return y < cy - ry * 0.4 && e > -4 ? 0x2a1a12 : pick([0x050302, 0x0e0806, 0x1a0e08], 0.3 + (y - cy) / (ry * 3), x, y);
        if (e < 2) return 0x0a0604;
      }
      if (d < 0) {
        const sc = fbm(x, y, 24, m.seed + 3);
        const c = floor(x, y);
        return sc > 0.68 ? mix(c, 0x1a0e08, Math.min(0.6, (sc - 0.68) * 4)) : c;
      }
      if (d < 6) return d < 1 ? 0x0a0604 : d < 2 ? 0x8a6a4a : 0x3a2418;
      const sc = fbm(x, y, 18, m.seed + 4);
      const c = outer(x, y);
      return sc > 0.55 ? mix(c, 0x050302, Math.min(0.9, (sc - 0.55) * 3)) : c;
    });
  },
  props(m) {
    const g = m.g;
    impact(g, F.x0 + 120, F.y0 + 60, 9, 3, '#1a0e08', '#8a6a4a');
    impact(g, F.x1 - 140, F.y1 - 60, 10, 7, '#1a0e08', '#8a6a4a');
    // fallen charred beams
    const beam = (x0: number, y0: number, x1: number, y1: number) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k <= n; k++) {
        const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n);
        R(g, x + 2, y + 3, 5, 2, 'rgba(0,0,0,0.35)');
        R(g, x, y, 5, 5, '#120a06');
        R(g, x, y, 5, 2, k % 7 < 2 ? '#ff6a2a' : '#3a2418');
      }
    };
    beam(20, 60, 130, 90);
    beam(520, 360, 630, 330);
    beam(560, 50, 620, 110);
    beam(30, 300, 70, 370);
    // charred pillars
    for (const x of [40, 600]) pillar(g, x, 90, 14, 50, '#2a1c14', { broken: 12, seed: x });
    for (const x of [200, 440]) pillar(g, x, 82, 12, 40, '#2a1c14', { broken: 20, seed: x + 1 });
    // ash piles
    for (const [x, y] of [[120, 340], [480, 60], [330, 370], [600, 250]]) {
      ell(g, x, y, 10, 4, '#3a3634');
      ell(g, x - 2, y - 1, 6, 2, '#6a6460');
    }
    for (const [cx, cy, rx] of HOLES) {
      m.anim.glows.push({ x: cx, y: cy + 4, r: rx * 1.4, c: '#ff6a2a', ph: cx, spd: 0.7, lo: 0.05, hi: 0.16 });
    }
    // embers smouldering in the boards
    for (let i = 0; i < 26; i++) {
      const x = Math.round(m.r.range(4, W - 4)), y = Math.round(m.r.range(4, H - 4));
      if (dFloor(x, y) < 4) continue;
      m.anim.pulses.push({ x, y, w: 2, h: 1, c: '#ff7a2f', ph: i, spd: 1.5 + (i % 3) * 0.5, a: 0.9 });
    }
    m.anim.beams.push({ x: 330, y: 0, tx: 360, ty: 200, w: 40, c: '#ffd8a0', ph: 1 }, { x: 140, y: 0, tx: 170, ty: 140, w: 26, c: '#ffd8a0', ph: 2 });
    m.anim.fog.push({ y: 30, h: 40, c: '#5a4a44', a: 0.3, spd: 7, n: 6 }, { y: 360, h: 30, c: '#4a3a34', a: 0.25, spd: -5, n: 5 });
    vignette(g, 0.6, 0.38, '20,8,0');
  },
};
const HOLES: [number, number, number, number][] = [[F.cx, 40, 50, 22], [26, 200, 18, 34], [614, 190, 18, 30], [470, 362, 30, 12]];

export const INTERIORS: Record<string, Design> = {
  'pokemon-tower': pokemonTower,
  'power-plant': powerPlant,
  'ecruteak-tower': burnedTower,
};
