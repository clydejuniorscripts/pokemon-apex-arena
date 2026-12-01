// Johto Journey arenas (SoulGold-based story mode): eight gyms, towers, caves, forests, routes and the League.

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, fieldLines, floorCracks, floorLight, impact, shimmerOn, vignette } from '../common';
import { bricks, caveRock, dirt, flat, grass, ice, lava, marble, metal, planks, sand, slabs, snow, tallGrass, tiles, water } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise } from '../px';
import {
  HL, P, R, VL, banner, bell, bench, blob, brazier, cloud, crate, crystalCluster, ell, fenceH, fenceV, flowerBed, fountain, gatePosts, gear, generator, grave, hedge,
  iceBlock, lampPost, ledge, log, machine, mushroom, palm, paperLantern, pillar, pine, pipeH, pipeV, poly, ring, rock, shadow, sign, stalagmite, statue, trainingPost, tree, tuft,
} from '../kit';

const flame = (m: MapCtx, x: number, y: number, s = 4, hue: 'fire' | 'blue' | 'purple' = 'fire') => {
  m.anim.flames.push({ x, y, s, ph: x * 0.29 + y * 0.13, hue });
  m.anim.glows.push({ x, y: y - s, r: s * 6, c: hue === 'fire' ? '#ff9a3a' : hue === 'blue' ? '#4aa8ff' : '#b04aff', ph: x + y, spd: 6, lo: 0.25, hi: 0.42 });
};
const glow = (m: MapCtx, x: number, y: number, r: number, c: string, lo = 0.2, hi = 0.4, spd = 1.5) => m.anim.glows.push({ x, y, r, c, ph: x * 0.1 + y, spd, lo, hi });
/** Generic back wall from y=0..h with skirting. */
function wallTop(m: MapCtx, h: number, sh: (x: number, y: number) => number, skirt: number, lip: number) {
  m.buf.shade(0, 0, W, h, (x, y) => (y >= h - 3 ? (y === h - 3 ? lip : skirt) : sh(x, y)));
}

// ───────────────────────── Violet Gym (wooden tower, open sky) ─────────────────────────
const violetGym: Design = {
  ground(m) {
    const floor = planks(['#4a2e18', '#a8784a', '#b88a58', '#ca9e6a'], m.seed, 7, F.x0, F.y0);
    const walk = planks(['#3a2414', '#8a5e36', '#9a6c40', '#ac7e4e'], m.seed + 1, 6, 0, 0, true);
    const sky = (x: number, y: number) => pick([0x7ac0f0, 0x8ad0f8, 0xa8e0ff], 0.4 + y / 600 + (vnoise(x, y, 40, m.seed) - 0.5) * 0.3, x, y, 0.8);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 3) return d < 1 ? 0x2a1a0a : 0xd8ac78;
      // raised walkways around the floor + two bridges out to the corners
      const rimW = y < F.y0 ? 28 : y > F.y1 ? 32 : 14;
      if (d < rimW) return d > rimW - 2 ? 0x3a2414 : walk(x, y);
      const bridge = (Math.abs(y - 40) < 9 && (x < 70 || x > W - 70)) || (Math.abs(x - F.cx) < 10 && y < 70);
      if (bridge) return walk(x, y);
      // support beams seen below through the gaps
      if ((x + 6) % 64 < 4 && y > 20) return mix(sky(x, y), 0x5a3a20, 0.6);
      return sky(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // railings along the walkway outer edges
    const railH = (x0: number, x1: number, y: number) => { HL(g, x0, x1, y, '#3a2414'); HL(g, x0, x1, y - 1, '#c89a62'); for (let x = x0; x <= x1; x += 10) R(g, x, y - 5, 2, 6, '#5a3a20'); };
    railH(F.x0 - 14, F.cx - 12, F.y0 - 28);
    railH(F.cx + 12, F.x1 + 14, F.y0 - 28);
    railH(F.x0 - 14, F.x1 + 14, F.y1 + 32);
    for (const x of [F.x0 - 14, F.x1 + 14]) for (let y = F.y0 - 28; y < F.y1 + 32; y += 10) { R(g, x - 1, y, 2, 6, '#5a3a20'); P(g, x - 1, y, '#c89a62'); }
    // clouds drifting below
    for (const [x, y, s] of [[24, 120, 8], [618, 200, 9], [30, 300, 7], [610, 90, 6], [120, 16, 7], [520, 14, 8], [250, 370, 9], [470, 372, 8]] as const) cloud(g, x, y, s);
    // wind chimes hanging from the walkway posts
    for (const x of [100, 220, 420, 540]) {
      HL(g, x - 4, x + 4, 46, '#5a3a20');
      for (let k = -3; k <= 3; k += 2) VL(g, x + k, 47, 50 + Math.abs(k), '#c8d0dc');
      m.anim.glints.push({ x, y: 50, c: '#ffffff', ph: x });
    }
    // feathers on the deck
    for (let i = 0; i < 10; i++) {
      const x = m.r.range(F.x0 + 20, F.x1 - 20), y = m.r.range(F.y0 + 10, F.y1 - 10);
      if (Math.abs(y - F.cy) < 24 && (x < F.x0 + 40 || x > F.x1 - 40)) continue;
      HL(g, x, x + 3, y, '#f4f0e8');
      P(g, x + 1, y - 1, '#d8d0c4');
    }
    m.anim.fog.push({ y: 20, h: 20, c: '#ffffff', a: 0.2, spd: 10, n: 5 }, { y: 370, h: 20, c: '#ffffff', a: 0.22, spd: -8, n: 5 });
    floorLight(g, 0.12, '255,245,220');
    vignette(g, 0.25);
  },
};

// ───────────────────────── Azalea Gym (bug greenhouse) ─────────────────────────
const azaleaGym: Design = {
  ground(m) {
    const floor = tiles(['#4a7a3a', '#5a8a44', '#6a9a50'], m.seed, 26, { B: ['#44723a', '#548240', '#64924c'], grout: '#2e5228', ox: F.x0, oy: F.y0, noise: 0.15 });
    const soil = dirt(['#3a2a1a', '#4a3622', '#5a442c', '#7a6040'], m.seed + 1, 0.02);
    const moss = grass(['#2a5a2a', '#346834', '#3e783e', '#62a050'], m.seed + 2, { tufts: 0.3 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) {
        // faint web lines radiating from the corners
        for (const [cx, cy] of [[F.x0, F.y0], [F.x1, F.y0], [F.x0, F.y1], [F.x1, F.y1]]) {
          const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy);
          if (r < 70) {
            const a = Math.atan2(dy, dx);
            if (Math.abs(Math.sin(a * 6)) < 0.04 || Math.abs((r % 14) - 7) < 0.5) return mix(floor(x, y), 0xd8ecc8, 0.35);
          }
        }
        return floor(x, y);
      }
      if (d < 4) return d < 1 ? 0x1e3a1a : 0x8ab868;
      return fbm(x, y, 30, m.seed) > 0.5 ? moss(x, y) : soil(x, y);
    });
    wallTop(m, 40, (x, y) => ((x % 32 < 2 || y % 20 < 2) ? 0xc8dcc0 : mix(0x9ad0a8, 0x5a9a6a, y / 40)), 0x2e4a2a, 0x8ab868);
  },
  props(m) {
    const g = m.g;
    for (let x = 4; x < W; x += 21) for (let y = 2; y < 38; y += 2) if (hash(x, y, 9) < 0.5) P(g, x + Math.round(Math.sin(y * 0.5 + x) * 2), y, hash(x, y, 3) < 0.5 ? '#2e6a2a' : '#5aa04a');
    for (const [i, [x, y]] of ([[24, 70], [616, 70], [20, 360], [620, 360], [24, 210], [616, 220]] as const).entries()) tree(g, x, y, 10, { leaf: '#3a8a3a', trunk: '#6a4a2a' }, 900 + i);
    for (const [x, y] of [[110, 66], [530, 66], [110, 356], [530, 356], [320 - 70, 60], [320 + 70, 60]]) {
      shadow(g, x + 3, y + 1, 7, 2);
      R(g, x - 5, y - 7, 10, 8, '#8a4a2a'); R(g, x - 5, y - 7, 10, 2, '#c8784a');
      blob(g, x, y - 11, 7, 5, x, '#2e6a2a', 0.3); blob(g, x - 1, y - 12, 5, 3, x, '#4a9a3e', 0.3);
    }
    // spider webs in the corners
    for (const [cx, cy, sx, sy] of [[0, 40, 1, 1], [W, 40, -1, 1], [0, H, 1, -1], [W, H, -1, -1]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 4) * Math.PI / 2;
        for (let s = 0; s < 40; s += 1) P(g, cx + sx * Math.cos(a) * s, cy + sy * Math.sin(a) * s, 'rgba(240,250,240,0.55)');
      }
      for (const r of [12, 22, 32]) for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI / 2; P(g, cx + sx * Math.cos(a) * r, cy + sy * Math.sin(a) * r, 'rgba(240,250,240,0.45)'); }
    }
    // leaf-shaped lanterns
    for (const [x, y] of [[60, 52], [180, 52], [460, 52], [580, 52], [60, 340], [580, 340]]) {
      poly(g, [x, y - 6, x + 4, y, x, y + 5, x - 4, y], '#3a7a2a');
      poly(g, [x, y - 4, x + 2, y, x, y + 3, x - 2, y], '#c8ff8a');
      glow(m, x, y, 14, '#b8ff7a', 0.2, 0.4);
    }
    for (let i = 0; i < 14; i++) m.anim.glints.push({ x: Math.round(m.r.range(10, W - 10)), y: Math.round(m.r.range(44, H - 10)), c: '#d8ff9a', ph: i * 4 });
    floorLight(g, 0.1, '230,255,210');
    vignette(g, 0.4, 0.42, '0,20,0');
  },
};

// ───────────────────────── Goldenrod Gym (pink normal-type gym) ─────────────────────────
const goldenrodGym: Design = {
  ground(m) {
    const floor = tiles(['#f0b8c8', '#f8c8d6', '#ffd8e4'], m.seed, 26, { B: ['#ecdcc8', '#f6e8d6', '#fff4e8'], grout: '#d898a8', ox: F.x0, oy: F.y0, noise: 0.05 });
    const outer = tiles(['#e8a0b8', '#f0b0c4', '#f8c0d0'], m.seed + 1, 16, { grout: '#c87890', noise: 0.05 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) return floor(x, y);
      if (d < 5) return d < 1 ? 0xb85a78 : d < 3 ? 0xffffff : 0xe888a8;
      // flower-shaped tiles in the maze floor
      const cx = Math.floor(x / 32) * 32 + 16, cy = Math.floor(y / 32) * 32 + 16;
      const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
      if (hash(cx, cy, 4) < 0.35 && r < 6 + Math.cos(a * 5) * 3) return r < 3 ? 0xffe86a : 0xffffff;
      return outer(x, y);
    });
    wallTop(m, 40, (x, y) => ((x >> 3) & 1 ? 0xffd8e4 : 0xfff0f4), 0xb85a78, 0xffffff);
  },
  props(m) {
    const g = m.g;
    // the maze: pink hedges in the surroundings
    for (const [x, y, w, h] of [[8, 54, 60, 9], [W - 68, 54, 60, 9], [8, 120, 9, 80], [W - 17, 120, 9, 80], [8, 240, 9, 80], [W - 17, 240, 9, 80], [8, 356, 70, 9], [W - 78, 356, 70, 9], [150, 360, 40, 8], [450, 360, 40, 8]] as const)
      hedge(g, x, y, w, h, '#e86a9a', x + y, Math.min(4, h - 4));
    // hearts + bulbs along the wall
    const heart = (x: number, y: number, c: string) => { P(g, x - 1, y, c); P(g, x + 1, y, c); R(g, x - 2, y + 1, 5, 1, c); R(g, x - 1, y + 2, 3, 1, c); P(g, x, y + 3, c); };
    for (let x = 20; x < W; x += 40) heart(x, 14, '#e83a6a');
    for (let x = 10; x < W; x += 20) {
      R(g, x, 32, 3, 3, '#fff6c0');
      m.anim.pulses.push({ x, y: 32, w: 3, h: 3, c: '#ffffff', ph: x * 0.1, spd: 3, a: 0.8 });
    }
    banner(g, F.cx - 9, 4, 18, 26, '#e86a9a', 'orb', '#ffffff');
    statue(g, F.cx - 34, 376, '#d8c8d0');
    statue(g, F.cx + 34, 376, '#d8c8d0');
    for (const [x, y] of [[40, 40], [600, 40], [40, 380], [600, 380]]) glow(m, x, y - 10, 30, '#ffd0e0', 0.15, 0.3, 1);
    floorLight(g, 0.12, '255,240,245');
    vignette(g, 0.2, 0.45, '80,0,40');
  },
};

// ───────────────────────── Ecruteak Gym (ghost void) ─────────────────────────
const ecruteakGym: Design = {
  ground(m) {
    const floor = slabs(['#1e1430', '#3a2a50', '#44325e', '#4e3a6a', '#6a5488'], m.seed, 34, { gaps: 0.4 });
    const path = slabs(['#100a1a', '#241a34', '#2c2040', '#34264c', '#463a60'], m.seed + 1, 12, { gaps: 0.4 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) return floor(x, y);
      if (d < 2) return 0x8a74b0;
      // narrow stone walkways in the pitch-black void
      const rimW = y < F.y0 ? 26 : y > F.y1 ? 30 : 8;
      if (d < rimW + (vnoise(x, y, 6, m.seed) - 0.5) * 4) return path(x, y);
      return hash(x, y, m.seed) < 0.002 ? 0x3a2a50 : 0x05030a;
    });
  },
  props(m) {
    const g = m.g;
    // shrine posts flanking the walkway
    for (const x of [40, 600]) gatePosts(g, x - 14, 72, 28, 22, '#4a2a2a');
    for (const x of [120, 200, 440, 520]) {
      R(g, x - 2, 48, 4, 22, '#2a1a14');
      R(g, x - 1, 48, 1, 22, '#5a3a2a');
      paperLantern(g, x, 46, '#7a4ac8');
      glow(m, x, 46, 12, '#b07aff', 0.2, 0.4);
    }
    // floating candles + wisps in the void
    const pts = [[20, 140], [40, 200], [22, 270], [620, 150], [600, 230], [618, 300], [100, 20], [300, 16], [540, 24], [140, 372], [480, 374]];
    for (const [i, [x, y]] of pts.entries()) {
      R(g, x - 1, y - 4, 3, 5, '#e8e0d0');
      flame(m, x, y - 4, 2, i % 3 ? 'purple' : 'blue');
    }
    for (let i = 0; i < 10; i++) {
      const x = Math.round(m.r.range(4, W - 4)), y = Math.round(m.r.range(4, H - 4));
      if (dFloor(x, y) > 12) glow(m, x, y, 10, '#8a6aff', 0, 0.35, 0.7);
    }
    m.anim.fog.push({ y: 60, h: 40, c: '#8a6aff', a: 0.16, spd: 5, n: 6 }, { y: 200, h: 80, c: '#7a5aff', a: 0.06, spd: -3, n: 5 }, { y: 350, h: 40, c: '#8a6aff', a: 0.16, spd: 4, n: 6 });
    floorLight(g, 0.08, '200,170,255');
    vignette(g, 0.65, 0.36, '10,0,20');
  },
};

// ───────────────────────── Cianwood Gym (seaside dojo) ─────────────────────────
const cianwoodGym: Design = {
  ground(m) {
    const wood = planks(['#4a2e18', '#a8784a', '#b88a58', '#ca9e6a'], m.seed, 7);
    const wat = water(['#1a6aa8', '#2a88c8', '#8ad0f8', '#ffffff'], m.seed + 1, { foam: 1.5 });
    m.buf.all((x, y) => {
      // waterfall wall at the top
      if (y < 30) {
        const streak = (x * 5 + Math.floor(y * 0.4 + hash(x, 0, 2) * 12)) % 11;
        return streak < 2 ? 0xe8f6ff : streak < 5 ? 0x8ad0f8 : 0x3a98d8;
      }
      if (y < 42) return wat(x, y, y < 33 ? 0.5 : y - 30);
      if (y < 45) return 0x6a6a72;
      const d = dFloor(x, y);
      if (d < 0) {
        // tatami mats inside the floor
        const lx = (x - F.x0) % 52, ly = (y - F.y0) % 26;
        if (lx < 2 || ly < 2) return 0x3a2a1a;
        return pick([0x9a9a5a, 0xaaa866, 0xb8b674], 0.5 + (vnoise(x * 0.3, y * 3, 2, m.seed) - 0.5) * 0.8, x, y, 0.5);
      }
      if (d < 5) return d < 1 ? 0x1a100a : d < 2 ? 0xd8ac78 : 0x5a3a1e;
      return wood(x, y);
    });
  },
  props(m) {
    const g = m.g;
    shimmerOn(m, 40, (x, y) => y < 30, '#ffffff', { x0: 0, y0: 0, x1: W, y1: 30 });
    for (let x = 10; x < W; x += 40) m.anim.ripples.push({ x, y: 36, r: 10, ph: x * 0.01, c: '#ffffff' });
    m.anim.fog.push({ y: 36, h: 16, c: '#ffffff', a: 0.25, spd: 6, n: 6 });
    // training boulders + punching posts + racks
    for (const [i, [x, y, s]] of ([[28, 80, 12], [612, 84, 13], [30, 352, 11], [608, 350, 12]] as const).entries()) rock(g, x, y, s, s * 0.85, '#8a8a92', 1000 + i, { crack: true });
    for (const [x, y] of [[100, 76], [150, 76], [490, 76], [540, 76], [24, 170], [24, 260], [616, 170], [616, 260]]) trainingPost(g, x, y);
    for (const x of [200, 400]) {
      R(g, x, 346, 40, 3, '#5a3a1e');
      R(g, x, 356, 40, 3, '#5a3a1e');
      for (let k = 2; k < 40; k += 8) { R(g, x + k, 340, 2, 20, '#7a5232'); }
    }
    floorLight(g, 0.1, '255,245,220');
    vignette(g, 0.35);
  },
};

// ───────────────────────── Olivine Gym (steel) ─────────────────────────
const olivineGym: Design = {
  ground(m) {
    const floor = metal(['#5a6270', '#8a94a4', '#98a2b2', '#a8b2c0', '#e0e8f0'], m.seed, 26, F.x0, F.y0);
    const outer = metal(['#2a303a', '#4a525e', '#545c6a', '#606876', '#9aa4b4'], m.seed + 1, 18);
    m.buf.all((x, y) => {
      if (y < 40) {
        // polished chrome wall with vertical highlights
        const k = (x % 40);
        return k < 2 ? 0x3a424e : k < 5 ? 0xe8f0f8 : pick([0x8a94a4, 0xa8b2c0, 0xc8d0dc], (k / 40) * 0.6 + (y / 40) * 0.4, x, y);
      }
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 4) return d < 1 ? 0x1a1e24 : d < 2 ? 0x5ab0ff : 0x2a3a5a;
      return outer(x, y);
    });
    fieldLines(m, '#5ab0ff', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.5 });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 38, W, 3, '#1a1e24');
    for (const x of [24, 110, 530, 616]) pillar(g, x, 90, 16, 50, '#8a94a4', { cap: '#c8d0dc', band: '#5ab0ff' });
    for (const x of [24, 616]) pillar(g, x, 376, 16, 40, '#8a94a4', { cap: '#c8d0dc', band: '#5ab0ff' });
    for (const [x, y, r] of [[180, 62, 10], [200, 72, 6], [440, 64, 11], [462, 74, 6], [140, 360, 9], [500, 362, 9], [24, 220, 9]] as const) gear(g, x, y, r);
    for (let x = 30; x < W; x += 60) { R(g, x, 4, 20, 2, '#5ab0ff'); glow(m, x + 10, 6, 14, '#5ab0ff', 0.2, 0.4, 2); }
    for (const [x, y] of [[60, 200], [580, 200]]) glow(m, x, y, 30, '#5ab0ff', 0.08, 0.2, 1);
    for (let i = 0; i < 12; i++) m.anim.glints.push({ x: Math.round(m.r.range(10, W - 10)), y: Math.round(m.r.range(4, 36)), c: '#ffffff', ph: i * 5 });
    floorLight(g, 0.1, '220,235,255');
    vignette(g, 0.4, 0.42, '0,10,30');
  },
};

// ───────────────────────── Mahogany Gym (ice) ─────────────────────────
const mahoganyGym: Design = {
  ground(m) {
    const floor = ice(['#9cc8e4', '#b4dcf2', '#d0ecfa', '#ffffff'], m.seed);
    const drift = snow(['#a8c4dc', '#c4dae8', '#dae8f4', '#f2f8fc'], m.seed + 1);
    m.buf.all((x, y) => {
      if (y < 38) return pick([0x6aa0c8, 0x8abcdc, 0xb4dcf0], 0.3 + (x % 24) / 40 + (y / 38) * 0.3, x, y);
      const d = dFloor(x, y, 4);
      if (d < 0) return floor(x, y);
      if (d < 4) return d < 1 ? 0x5a8ab0 : 0xffffff;
      return drift(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 18, '#ffffff', undefined, [5, 12]);
    // icicles along the wall
    for (let x = 4; x < W; x += 9) {
      const h = 4 + Math.floor(hash(x, 0, 5) * 9);
      poly(g, [x - 2, 38, x + 2, 38, x, 38 + h], '#e8f6ff');
      VL(g, x - 1, 38, 38 + h - 2, '#ffffff');
    }
    // ice block walls in the surroundings
    for (const [x, y] of [[6, 60], [22, 60], [6, 76], [W - 22, 60], [W - 38, 60], [W - 22, 76], [6, 330], [6, 346], [22, 346], [W - 22, 330], [W - 22, 346], [W - 38, 346], [120, 344], [500, 344]]) iceBlock(g, x, y, 14);
    // frozen statues
    for (const x of [200, 440]) {
      statue(g, x, 80, '#a8d8f0', '#e8f6ff');
      m.anim.glints.push({ x: x - 3, y: 58, c: '#ffffff', ph: x });
    }
    for (const [i, [x, y]] of ([[30, 200], [610, 210], [40, 280], [600, 120]] as const).entries()) {
      crystalCluster(g, x, y, 6, '#9fe8ff', 1100 + i);
      m.anim.glints.push({ x, y: y - 9, c: '#ffffff', ph: i * 2 });
    }
    for (let i = 0; i < 14; i++) m.anim.glints.push({ x: Math.round(m.r.range(F.x0 + 10, F.x1 - 10)), y: Math.round(m.r.range(F.y0 + 10, F.y1 - 10)), c: '#ffffff', ph: i * 3.3 });
    floorLight(g, 0.1);
    vignette(g, 0.35, 0.42, '0,20,50');
  },
};

// ───────────────────────── Blackthorn Gym (dragon) ─────────────────────────
const blackthornGym: Design = {
  ground(m) {
    const outer = slabs(['#140c0c', '#2a1e1e', '#342424', '#3e2c2c', '#5a4040'], m.seed, 16, { gaps: 0.4 });
    const lv = lava(['#2a1210', '#4a201a', '#d8301a', '#ff7a2f', '#ffd27a'], m.seed + 1, 0.3);
    const wall = bricks(['#100808', '#2a1a1a', '#342020', '#3e2828', '#5a3a3a'], m.seed + 2, 20, 10);
    m.buf.all((x, y) => {
      if (y < 40) return wall(x, y);
      const d = dFloor(x, y);
      if (d < 0) {
        // carved scale pattern
        const sx = (x - F.x0) / 16, sy = (y - F.y0) / 10;
        const row = Math.floor(sy);
        const fx = sx + (row & 1) * 0.5 - Math.floor(sx + (row & 1) * 0.5) - 0.5;
        const fy = sy - row;
        const arc = fy - (1 - 4 * fx * fx) * 0.6;
        const base = pick([0x3a3436, 0x464042, 0x524c4e], 0.5 + (vnoise(x, y, 10, m.seed) - 0.5) * 0.5 - fy * 0.3, x, y, 0.5);
        if (Math.abs(arc) < 0.08) return 0x221c1e;
        if (arc > 0.08 && arc < 0.2) return mix(base, 0xffffff, 0.12);
        return base;
      }
      if (d < 3) return d < 1 ? 0x1a1010 : 0x8a7a72;
      if (d < 11) return d > 10 ? 0x1a0c08 : lv(x, y);
      return outer(x, y);
    });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 38, W, 3, '#1a0c0c');
    for (const x of [24, 616]) for (const y of [84, 376]) statue(g, x, y, '#5a5050', '#d8a83a', 'head');
    for (const x of [F.cx - 60, F.cx + 60]) statue(g, x, 80, '#5a5050', '#d8a83a', 'head');
    for (const x of [90, 200, 440, 550]) banner(g, x - 8, 4, 16, 30, '#b02020', 'crest', '#d8a83a');
    for (const [x, y] of [[24, 160], [616, 160], [24, 280], [616, 280], [140, 360], [500, 360]]) {
      brazier(g, x, y);
      flame(m, x, y - 13);
    }
    for (let i = 0; i < 16; i++) m.anim.pulses.push({ x: F.x0 + i * 33, y: F.y0 - 8, w: 16, h: 2, c: '#ffd27a', ph: i, spd: 1.4, a: 0.5 });
    for (let i = 0; i < 16; i++) m.anim.pulses.push({ x: F.x0 + 8 + i * 33, y: F.y1 + 6, w: 16, h: 2, c: '#ffd27a', ph: i + 1, spd: 1.4, a: 0.5 });
    glow(m, F.x0 - 6, F.cy, 40, '#ff5a1f', 0.15, 0.3, 1.1);
    glow(m, F.x1 + 6, F.cy, 40, '#ff5a1f', 0.15, 0.3, 1.1);
    vignette(g, 0.55, 0.4, '30,0,0');
  },
};

// ───────────────────────── Sprout Tower ─────────────────────────
const sproutTower: Design = {
  ground(m) {
    const floor = planks(['#3a2414', '#8a6038', '#9a6c42', '#aa7c50'], m.seed, 8, F.x0, F.y0);
    const outer = planks(['#2a1a0c', '#6a4a2a', '#765432', '#82603a'], m.seed + 1, 8);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) {
        const wear = fbm(x, y, 40, m.seed + 3);
        const c = floor(x, y);
        return wear > 0.6 ? mix(c, 0xc8a070, 0.2) : c;
      }
      if (d < 5) return d < 1 ? 0x1a0e06 : d < 2 ? 0xc8945a : 0x4a2e18;
      return outer(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // the great swaying pillar at the top centre
    const cx = F.cx;
    shadow(g, cx + 10, 92, 30, 6);
    R(g, cx - 22, 0, 44, 90, '#2a180c');
    R(g, cx - 20, 0, 40, 88, '#7a5232');
    R(g, cx - 20, 0, 10, 88, '#9a6c42');
    R(g, cx + 12, 0, 8, 88, '#5a3a20');
    for (let y = 6; y < 88; y += 14) HL(g, cx - 20, cx + 19, y, '#4a2e18');
    ell(g, cx, 88, 22, 5, '#2a180c');
    // beams + prayer mats + incense
    for (const y of [20, 360]) { R(g, 0, y, W, 6, '#3a2414'); HL(g, 0, W, y, '#8a6038'); }
    for (const [x, y] of [[100, 74], [170, 74], [470, 74], [540, 74], [100, 350], [540, 350]]) {
      R(g, x - 8, y - 5, 16, 10, '#4a3a6a');
      R(g, x - 7, y - 4, 14, 8, '#6a5a9a');
      R(g, x - 7, y - 4, 14, 1, '#9a8ac8');
    }
    for (const [x, y] of [[30, 120], [610, 120], [30, 300], [610, 300]]) {
      ell(g, x, y, 6, 3, '#3a3030');
      R(g, x - 4, y - 6, 9, 6, '#6a5a4a');
      R(g, x - 4, y - 6, 9, 1, '#9a8a7a');
      P(g, x, y - 8, '#ff8a3a');
      glow(m, x, y - 8, 8, '#ff8a3a', 0.2, 0.4, 3);
    }
    for (const [x, y] of [[60, 30], [200, 30], [440, 30], [580, 30], [60, 368], [580, 368]]) {
      paperLantern(g, x, y + 8, '#f05a3a');
      glow(m, x, y + 8, 14, '#ffb060', 0.25, 0.45, 2.5);
    }
    m.anim.fog.push({ y: 110, h: 30, c: '#d8d0c0', a: 0.08, spd: 3, n: 5 });
    vignette(g, 0.55, 0.4, '20,10,0');
  },
};

// ───────────────────────── Union Cave ─────────────────────────
const unionCave: Design = {
  ground(m) {
    const rockS = caveRock(['#14100c', '#2e2822', '#3c342c', '#4c4238', '#625646'], m.seed, 13);
    const floor = slabs(['#4a4038', '#6e6458', '#7a7064', '#887e70', '#a09684'], m.seed + 1, 36, { gaps: 0.5, speckle: 0.06 });
    const ground = dirt(['#4c443a', '#5a5046', '#685e52', '#8a8070'], m.seed + 2, 0.02);
    const pool = water(['#14304a', '#1e4a6a', '#5a8ab0', '#c8e0f0'], m.seed + 3, { foam: 1.2 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) return floor(x, y);
      if (d < 2) return 0x2a241e;
      const e = Math.abs(x - 590) < 50 && Math.abs(y - 50) < 30 ? sdEllipse(x, y, 590, 50, 44, 22) : 99;
      if (e < 0) return pool(x, y, -e);
      if (e < 2) return 0x2a241e;
      const rim = (y < F.y0 ? 24 : y > F.y1 ? 32 : 16) + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (d < rim) return ground(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 12, '#4a4038', '#a09684');
    for (const [i, [x, y, s]] of ([[30, 50, 11], [140, 40, 8], [420, 30, 9], [20, 200, 9], [620, 220, 10], [40, 350, 11], [600, 360, 10], [220, 370, 7]] as const).entries()) rock(g, x, y, s, s * 0.78, '#6a5e50', 1200 + i);
    for (const [x, y, w, h] of [[80, 70, 4, 13], [500, 68, 5, 14], [12, 120, 4, 11], [630, 300, 5, 12], [330, 376, 4, 10]]) stalagmite(g, x, y, w, h, '#4c4238');
    for (const x of [200, 360]) for (let y = 20; y < 66; y += 3) { R(g, x - 4, y, 2, 3, '#7a5432'); R(g, x + 3, y, 2, 3, '#7a5432'); HL(g, x - 3, x + 3, y, '#c89a62'); }
    shimmerOn(m, 16, (x, y) => sdEllipse(x, y, 590, 50, 40, 18) < -2, '#c8e0f0');
    m.anim.ripples.push({ x: 590, y: 50, r: 14, ph: 0.3, c: '#c8e0f0' });
    vignette(g, 0.6);
  },
};

// ───────────────────────── Slowpoke Well ─────────────────────────
const PUD: [number, number, number, number][] = [[140, 150, 18, 6], [440, 140, 22, 7], [260, 280, 16, 5], [500, 270, 14, 5], [330, 200, 10, 4]];
const slowpokeWell: Design = {
  ground(m) {
    const floor = slabs(['#1a1e1e', '#3a4240', '#424a48', '#4c5452', '#64706c'], m.seed, 22, { gaps: 0.3 });
    const wall = bricks(['#101414', '#2a3430', '#323e38', '#3c4a42', '#4e5e52'], m.seed + 1, 16, 8);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) {
        for (const [cx, cy, rx, ry] of PUD) {
          if (Math.abs(x - cx) > rx + 1 || Math.abs(y - cy) > ry + 1) continue;
          const e = sdEllipse(x, y, cx, cy, rx, ry);
          if (e < 0) return e > -1 ? 0x5a7a7a : pick([0x24343a, 0x2e4048], 0.5 + (y - cy) / (ry * 3), x, y);
        }
        return floor(x, y);
      }
      if (d < 3) return 0x14181a;
      // brick walls with moss, the ring of the well
      const c = wall(x, y);
      const moss = fbm(x, y, 16, m.seed + 3);
      return moss > 0.56 ? mix(c, 0x3a7a3a, Math.min(0.7, (moss - 0.56) * 4)) : c;
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 10, '#1a1e1e', '#64706c');
    // ladder down at the top
    for (let y = 0; y < 86; y += 3) { R(g, F.cx - 6, y, 2, 3, '#6a4a2a'); R(g, F.cx + 5, y, 2, 3, '#6a4a2a'); HL(g, F.cx - 5, F.cx + 4, y, '#a87a4a'); }
    // walkable ledges for spectators
    for (const y of [66, 334]) { R(g, 0, y, W, 18, 'rgba(70,84,80,0.55)'); HL(g, 0, W, y, '#7a8a84'); }
    for (const [x, y] of [[30, 64], [610, 64], [40, 360], [600, 360], [140, 362], [480, 366], [26, 200], [614, 230]]) mushroom(g, x, y, (x + y) % 2 ? '#e0a04a' : '#c84a4a');
    for (const [x, y] of PUD) m.anim.ripples.push({ x, y, r: 8, ph: x * 0.011, c: '#9ac8c8' });
    // dripping water
    for (const [x, y] of [[100, 90], [540, 90], [240, 90], [400, 90]]) m.anim.pulses.push({ x, y, w: 1, h: 2, c: '#bfe8f0', ph: x, spd: 2, a: 0.8 });
    m.anim.fog.push({ y: 200, h: 80, c: '#8ab0a8', a: 0.06, spd: 3, n: 5 });
    vignette(g, 0.6, 0.4, '0,10,10');
  },
};

// ───────────────────────── Ilex Forest ─────────────────────────
const ilexForest: Design = {
  ground(m) {
    const floor = grass(['#2e5a2a', '#386634', '#42723c', '#5a8a4e'], m.seed, { tufts: 0.3 });
    const under = grass(['#0e2a12', '#163418', '#1e3e1e', '#2e5a2a'], m.seed + 1, { tufts: 0.25 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 10);
      if (d < 0) {
        const c = floor(x, y);
        return fbm(x, y, 30, m.seed + 4) > 0.58 ? mix(c, 0x0a1a0a, 0.25) : c;
      }
      if (d < 3) return 0x1e3e1e;
      return under(x, y);
    });
  },
  props(m) {
    const g = m.g;
    const leaf = ['#1e4a22', '#24562a', '#1a4020'];
    const trees: [number, number, number][] = [];
    for (let x = -10; x < W + 20; x += 24) { trees.push([x, 24, 16]); if (Math.abs(x + 12 - F.cx) > 40) trees.push([x + 12, 58, 13]); }
    for (let y = 100; y < 340; y += 28) { trees.push([8, y, 13]); trees.push([W - 8, y + 12, 13]); }
    trees.sort((a, b) => a[1] - b[1]);
    for (const [i, [x, y, s]] of trees.entries()) tree(g, x, y, s, { leaf: leaf[i % 3], trunk: '#3a2414' }, 1300 + i);
    // the little forest shrine at the top
    gatePosts(g, F.cx - 14, 78, 28, 18, '#8a3a2a');
    R(g, F.cx - 8, 62, 16, 12, '#5a3a20');
    poly(g, [F.cx - 11, 63, F.cx, 56, F.cx + 11, 63], '#3a4a5a');
    R(g, F.cx - 3, 66, 6, 6, '#1a0e06');
    glow(m, F.cx, 66, 16, '#ffd88a', 0.2, 0.4, 1);
    log(g, 90, 352, 40);
    log(g, 500, 82, 34);
    for (const [x, y] of [[40, 370], [130, 82], [600, 360], [560, 76], [24, 210]]) {
      mushroom(g, x, y, '#4ad8c8');
      glow(m, x, y - 3, 10, '#6affe0', 0.15, 0.4, 1.3);
    }
    for (const [i, x] of [-2, 40, 600, 642].entries()) {
      tree(g, x, 396, 15, { leaf: leaf[i % 3], trunk: '#3a2414' }, 1400 + i, 'trunk');
      tree(m.fg, x, 396, 15, { leaf: leaf[i % 3], trunk: '#3a2414' }, 1400 + i, 'canopy');
    }
    m.useFg();
    for (let i = 0; i < 18; i++) m.anim.glints.push({ x: Math.round(m.r.range(20, W - 20)), y: Math.round(m.r.range(80, 360)), c: '#e8ff9a', ph: i * 3.7 });
    m.anim.fog.push({ y: 110, h: 40, c: '#c8e0c8', a: 0.1, spd: 4, n: 6 }, { y: 330, h: 40, c: '#c8e0c8', a: 0.12, spd: -3, n: 6 });
    vignette(g, 0.65, 0.36, '0,15,0');
  },
};

// ───────────────────────── National Park ─────────────────────────
const nationalPark: Design = {
  ground(m) {
    const field = grass(['#4c9a3e', '#5aac48', '#6abc56', '#94d878'], m.seed, { stripes: 26, tufts: 0.1 });
    const lawn = grass(['#3e8a34', '#4a9a3e', '#58a84a', '#86c86a'], m.seed + 1, { tufts: 0.3 });
    const path = tiles(['#c8c0b0', '#d8d0c0', '#e6e0d2'], m.seed + 2, 10, { grout: '#a8a090', noise: 0.08 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) return field(x, y);
      if (d < 10) return d < 1 ? 0xa8a090 : path(x, y);
      if (Math.abs(x - F.cx) < 10 && (y < F.y0 || y > F.y1)) return path(x, y);
      return lawn(x, y);
    });
    fieldLines(m, '#ffffff', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.85 });
  },
  props(m) {
    const g = m.g;
    fountain(g, F.cx, 40, 22);
    shimmerOn(m, 12, (x, y) => sdEllipse(x, y, F.cx, 40, 18, 9) < -1, '#ffffff');
    m.anim.ripples.push({ x: F.cx, y: 40, r: 14, ph: 0, c: '#ffffff' });
    for (const [i, [x, y, s]] of ([[24, 60, 13], [100, 40, 11], [540, 40, 11], [616, 60, 13], [20, 220, 11], [620, 220, 11], [30, 360, 12], [610, 360, 12]] as const).entries()) tree(g, x, y, s, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, 1500 + i);
    const cols = ['#ff4a4a', '#ffd23a', '#ffffff', '#ff8ac8', '#c88aff'];
    flowerBed(g, 160, 30, 90, 24, cols, 1, 0.75);
    flowerBed(g, 390, 30, 90, 24, cols, 2, 0.75);
    flowerBed(g, 110, 352, 160, 20, cols, 3, 0.6);
    flowerBed(g, 370, 352, 160, 20, cols, 4, 0.6);
    for (const x of [200, 410]) bench(g, x, 84);
    for (const [x, y] of [[50, 120], [590, 120], [50, 300], [590, 300]]) {
      const l = lampPost(g, x, y);
      glow(m, l.x, l.y, 14, '#fff2b0', 0.15, 0.3, 1);
    }
    floorLight(g, 0.12, '255,250,220');
    vignette(g, 0.22);
  },
};

// ───────────────────────── Lake of Rage ─────────────────────────
const lakeOfRage: Design = {
  ground(m) {
    const lake = water(['#1a4a7a', '#2a6a9a', '#7ab0d8', '#e8f4ff'], m.seed, { foam: 1.6, waves: 2 });
    const shore = sand(['#a8a07a', '#b8b08a', '#c8c09a'], m.seed + 1);
    const ground = grass(['#5a7a4a', '#6a8a54', '#7a9a60', '#a0b884'], m.seed + 2, { tufts: 0.3 });
    m.buf.all((x, y) => {
      // the lake wraps the top and both sides
      const edge = Math.min(y - (52 + (vnoise(x, 0, 30, m.seed) - 0.5) * 12), x - (34 + (vnoise(0, y, 30, m.seed) - 0.5) * 10), (W - 34 + (vnoise(9, y, 30, m.seed) - 0.5) * 10) - x);
      if (edge < 0) return lake(x, y, -edge);
      if (edge < 6) return shore(x, y);
      const d = dFloor(x, y, 8);
      if (d < 0) {
        const c = fbm(x, y, 24, m.seed + 3) > 0.5 ? ground(x, y) : shore(x, y);
        return c;
      }
      if (d < 2) return 0x6a6a4a;
      return ground(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (let i = 0; i < 40; i++) {
      const x = m.r.range(30, W - 30), y = m.r.range(48, 64);
      VL(g, x, y - 6, y, '#4a6a2a');
      P(g, x, y - 7, '#7a5a2a');
    }
    for (const [i, [x, y, s]] of ([[60, 74, 8], [580, 70, 9], [44, 300, 7], [600, 310, 8], [200, 362, 7], [440, 366, 6]] as const).entries()) rock(g, x, y, s, s * 0.75, '#7a7a80', 1600 + i);
    for (const [i, [x, y]] of ([[30, 362], [612, 360], [120, 368], [520, 368]] as const).entries()) tree(g, x, y, 11, { leaf: '#3a6a3a', trunk: '#5a3a1e' }, 1650 + i);
    sign(g, 140, 80);
    shimmerOn(m, 90, (x, y) => y < 48 || x < 28 || x > W - 28, '#e8f4ff', { x0: 0, y0: 0, x1: W, y1: H });
    for (const [x, y] of [[200, 20], [420, 30], [12, 200], [628, 160]]) m.anim.ripples.push({ x, y, r: 14, ph: x * 0.01, c: '#e8f4ff' });
    m.anim.fog.push({ y: 20, h: 40, c: '#c8d0dc', a: 0.18, spd: 8, n: 6 });
    vignette(g, 0.35, 0.42, '20,30,50');
  },
};

// ───────────────────────── Rocket Hideout ─────────────────────────
const rocketHideout: Design = {
  ground(m) {
    const floor = metal(['#1e2228', '#3a3e46', '#42464e', '#4c5058', '#7a7e88'], m.seed, 26, F.x0, F.y0);
    const outer = tiles(['#22252c', '#2a2d34', '#32353c'], m.seed + 1, 16, { grout: '#141619', noise: 0.08 });
    const wall = metal(['#0e1014', '#1e2228', '#262a32', '#30343c', '#5a5e68'], m.seed + 2, 24);
    m.buf.all((x, y) => {
      if (y < 40) return wall(x, y);
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 4) return d < 1 ? 0x0e1014 : d < 3 ? 0xc02a2a : 0x3a0e0e;
      return outer(x, y);
    });
    fieldLines(m, '#c02a2a', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.6 });
  },
  props(m) {
    const g = m.g;
    pipeH(g, 0, W, 10, '#5a6070', 3);
    pipeH(g, 0, W, 26, '#6a5a50', 2);
    for (const x of [140, 190, 450, 500]) {
      machine(g, x, 46, 30, 24, '#5a6070', '#3aff8a');
      m.anim.pulses.push({ x: x + 3, y: 50, w: 24, h: 8, c: '#ffffff', ph: x, spd: 4, a: 0.2 });
    }
    for (const [x, y, s] of [[10, 60, 14], [26, 66, 12], [W - 26, 60, 14], [W - 40, 70, 12], [10, 340, 14], [W - 26, 344, 14], [120, 352, 12], [500, 354, 12]] as const) crate(g, x, y, s, '#6a5a44');
    // arrow floor tiles
    for (let i = 0; i < 8; i++) {
      const x = i < 4 ? 8 : W - 28, y = 140 + (i % 4) * 34;
      R(g, x, y, 20, 20, '#14161a');
      R(g, x + 1, y + 1, 18, 18, '#3a2a2a');
      poly(g, i < 4 ? [x + 4, y + 10, x + 12, y + 3, x + 12, y + 7, x + 16, y + 7, x + 16, y + 13, x + 12, y + 13, x + 12, y + 17] : [x + 16, y + 10, x + 8, y + 3, x + 8, y + 7, x + 4, y + 7, x + 4, y + 13, x + 8, y + 13, x + 8, y + 17], '#e8d8d8');
      m.anim.pulses.push({ x: x + 2, y: y + 2, w: 16, h: 16, c: '#ff3a3a', ph: i * 0.6, spd: 1.8, a: 0.2 });
    }
    // red warning lights / alarms
    for (const [x, y] of [[60, 36], [W - 60, 36], [F.cx, 36], [60, 376], [W - 60, 376]]) {
      ell(g, x, y, 3, 2, '#5a1010');
      m.anim.glows.push({ x, y, r: 26, c: '#ff2a2a', ph: x * 0.01, spd: 4, lo: 0, hi: 0.6 });
    }
    m.anim.pulses.push({ x: F.x0, y: F.y0, w: F.x1 - F.x0, h: F.y1 - F.y0, c: '#ff0000', ph: 0, spd: 4, a: 0.04 });
    vignette(g, 0.6, 0.4, '30,0,0');
  },
};

// ───────────────────────── Ice Path ─────────────────────────
const icePath: Design = {
  ground(m) {
    const rockS = caveRock(['#0e1a2e', '#2a4062', '#344e74', '#46628a', '#6a88b0'], m.seed, 13);
    const floor = ice(['#a8d4ee', '#c0e2f6', '#d8f0fc', '#ffffff'], m.seed + 1);
    const drift = snow(['#a8c4dc', '#c4dae8', '#dae8f4', '#f2f8fc'], m.seed + 2);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) return floor(x, y);
      if (d < 3) return d < 1 ? 0xffffff : 0x6a88b0;
      // frozen waterfall on the right wall
      if (x > W - 40 && x < W - 8 && y < 300) {
        const k = (x * 3 + (y >> 2)) % 7;
        return k < 2 ? 0xffffff : k < 4 ? 0xc8ecff : 0x9ad0f0;
      }
      const rim = (y < F.y0 ? 24 : y > F.y1 ? 32 : 16) + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (d < rim) return drift(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 14, '#ffffff', undefined, [5, 12]);
    for (let x = 4; x < W; x += 11) {
      if (dFloor(x, 0) < 0) continue;
      const h = 4 + Math.floor(hash(x, 1, 5) * 10);
      poly(g, [x - 2, 0, x + 2, 0, x, h], '#e8f6ff');
    }
    for (const [i, [x, y, s]] of ([[30, 60, 11], [140, 46, 9], [480, 44, 10], [20, 220, 9], [30, 350, 11], [560, 360, 10], [240, 372, 7]] as const).entries()) rock(g, x, y, s, s * 0.8, '#7a9ac0', 1700 + i, { snow: true });
    for (const [i, [x, y]] of ([[90, 74], [550, 74], [80, 358], [600, 330]] as const).entries()) {
      crystalCluster(g, x, y, 5, '#9fe8ff', 1750 + i);
      m.anim.glints.push({ x, y: y - 8, c: '#ffffff', ph: i * 2 });
    }
    shimmerOn(m, 20, (x, y) => x > W - 40 && x < W - 8 && y < 300, '#ffffff');
    for (let i = 0; i < 12; i++) m.anim.glints.push({ x: Math.round(m.r.range(F.x0 + 10, F.x1 - 10)), y: Math.round(m.r.range(F.y0 + 10, F.y1 - 10)), c: '#ffffff', ph: i * 4 });
    vignette(g, 0.5, 0.42, '0,10,40');
  },
};

// ───────────────────────── Whirl Islands ─────────────────────────
const WHIRLS: [number, number][] = [[30, 140], [612, 120], [40, 290], [600, 290], [140, 30], [500, 34]];
const whirlIslands: Design = {
  ground(m) {
    const rockS = caveRock(['#06101e', '#142640', '#1a3050', '#243e62', '#36547e'], m.seed, 14);
    const floor = slabs(['#1e2a30', '#46565e', '#4e5e66', '#58686e', '#728288'], m.seed + 1, 30, { gaps: 0.35 });
    const sea = water(['#061a3a', '#0e2e5a', '#4a7ab0', '#d8ecff'], m.seed + 2, { foam: 1.5, waves: 2 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 8);
      if (d < 0) return floor(x, y);
      if (d < 3) return d < 1 ? 0x8aa0aa : 0x1e2a30;
      // stone ledges for spectators, then the sea, then cave rock
      const rimTop = y < F.y0 && y > 64, rimBot = y > F.y1 && y < 352;
      if ((rimTop || rimBot) && x > 50 && x < W - 50) return floor(x, y);
      const outer = -sdRect(x, y, { x0: 8, y0: 6, x1: W - 8, y1: H - 6 }, 30) - (vnoise(x, y, 14, m.seed) - 0.5) * 10;
      if (outer > 0) {
        let wd = Math.min(d, outer);
        if (rimTop || rimBot) wd = Math.min(wd, Math.abs(x - 50), Math.abs(W - 50 - x));
        for (const [cx, cy] of WHIRLS) {
          const r = Math.hypot(x - cx, (y - cy) * 2);
          if (r < 14) {
            const a = Math.atan2((y - cy) * 2, x - cx);
            if (Math.sin(a * 2 + r * 0.6) > 0.6) return r < 4 ? 0x061a3a : 0xbfdcff;
          }
        }
        return sea(x, y, wd);
      }
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 14, '#1e2a30', '#8aa0aa');
    for (const [cx, cy] of WHIRLS) m.anim.rings.push({ x: cx, y: cy, rx: 14, ry: 7, c: '#d8ecff', ph: cx * 0.01 });
    shimmerOn(m, 70, (x, y) => { const d = dFloor(x, y, 8); return d > 6 && !(((y < F.y0 && y > 64) || (y > F.y1 && y < 352)) && x > 50 && x < W - 50); }, '#d8ecff');
    // a small waterfall on the left wall
    for (let y = 0; y < 26; y += 2) { R(g, 60, y, 10, 2, y % 4 ? '#8ab8f0' : '#ffffff'); }
    m.anim.ripples.push({ x: 65, y: 30, r: 12, ph: 0, c: '#ffffff' });
    for (const [i, [x, y]] of ([[20, 30], [620, 40], [16, 360], [624, 360]] as const).entries()) rock(g, x, y, 9, 7, '#36547e', 1800 + i);
    m.anim.fog.push({ y: 30, h: 30, c: '#d8ecff', a: 0.1, spd: 7, n: 5 }, { y: 360, h: 30, c: '#d8ecff', a: 0.1, spd: -6, n: 5 });
    vignette(g, 0.6, 0.4, '0,8,30');
  },
};

// ───────────────────────── Tin Tower ─────────────────────────
const tinTower: Design = {
  ground(m) {
    const floor = planks(['#5a1a10', '#b8402a', '#c84e34', '#d8603e'], m.seed, 8, F.x0, F.y0);
    const deck = planks(['#6a4a10', '#c8962a', '#d8a83a', '#e8bc50'], m.seed + 1, 6);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 5) return d < 1 ? 0x3a0e08 : d < 3 ? 0xffd86a : 0x8a5a10;
      const rimW = y < F.y0 ? 30 : y > F.y1 ? 32 : 18;
      if (d < rimW) return d > rimW - 2 ? 0x5a3a08 : deck(x, y);
      // rainbow-tinted sky with clouds beyond the tower
      const hue = ((x + y * 0.5) / 160) % 1;
      const bands = [0xffc8c8, 0xffe0b0, 0xfff4b8, 0xd0f4c8, 0xc0e0ff, 0xe0c8ff];
      const c = bands[Math.floor(hue * 6) % 6];
      return mix(c, 0xffffff, 0.35 + (vnoise(x, y, 30, m.seed) - 0.5) * 0.3);
    });
  },
  props(m) {
    const g = m.g;
    // ornate railing on the deck's outer edge
    const rail = (x0: number, x1: number, y: number) => { R(g, x0, y - 4, x1 - x0, 2, '#8a5a10'); HL(g, x0, x1 - 1, y - 4, '#ffd86a'); for (let x = x0; x < x1; x += 8) { R(g, x, y - 6, 2, 7, '#d8a83a'); P(g, x, y - 7, '#fff0a0'); } };
    rail(F.x0 - 18, F.x1 + 18, F.y0 - 30);
    rail(F.x0 - 18, F.x1 + 18, F.y1 + 34);
    for (const x of [F.x0 - 18, F.x1 + 16]) for (let y = F.y0 - 30; y < F.y1 + 34; y += 8) { R(g, x, y, 2, 6, '#d8a83a'); }
    for (const x of [F.x0 - 10, F.x1 + 10]) for (const y of [F.y0 - 24, F.y1 + 30]) pillar(g, x, y, 12, 40, '#d8a83a', { cap: '#ffe88a', band: '#b8402a' });
    for (const x of [140, 230, 410, 500]) { bell(g, x, 58, 6); m.anim.glints.push({ x: x - 2, y: 54, c: '#ffffff', ph: x }); }
    for (const [x, y, s] of [[24, 30, 9], [610, 24, 10], [20, 200, 8], [620, 220, 9], [30, 370, 9], [600, 372, 8], [300, 14, 7]] as const) cloud(g, x, y, s, '#ffffff', '#f0e0f0');
    glow(m, F.cx, F.cy, 120, '#ffe8a0', 0.06, 0.16, 0.6);
    m.anim.fog.push({ y: 20, h: 30, c: '#fff0f8', a: 0.2, spd: 9, n: 5 });
    floorLight(g, 0.12, '255,240,200');
    vignette(g, 0.2, 0.45, '60,30,0');
  },
};

// ───────────────────────── Johto Route ─────────────────────────
const routeGrass: Design = {
  ground(m) {
    const field = grass(['#5aa848', '#68b654', '#78c462', '#9edc84'], m.seed, { tufts: 0.15 });
    const lawn = grass(['#4c9a3e', '#5aac48', '#6abc56', '#94d878'], m.seed + 1, { tufts: 0.35 });
    const tall = tallGrass(['#1e5a1a', '#3a8a2a', '#4ea838', '#7ad058'], m.seed + 2);
    const path = dirt(['#b8925a', '#c8a26a', '#d4b07a', '#e8cc9a'], m.seed + 3, 0.01);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 8);
      if (d < 0) return field(x, y);
      if (d < 3) return 0x4c8a3a;
      if (Math.abs(x - F.cx + Math.sin(y * 0.05) * 6) < 12 && (y < F.y0 || y > F.y1)) return path(x, y);
      if (fbm(x, y, 26, m.seed + 5) > 0.55 && d > 14) return tall(x, y);
      return lawn(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (const [i, [x, y, s]] of ([[20, 40, 13], [80, 30, 12], [560, 30, 12], [620, 44, 13], [16, 190, 12], [624, 210, 12], [24, 350, 13], [616, 352, 13], [130, 372, 10], [510, 372, 10]] as const).entries()) tree(g, x, y, s, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, 1900 + i);
    fenceH(g, 120, F.cx - 20, 64);
    fenceH(g, F.cx + 20, 520, 64);
    sign(g, F.cx + 26, 80);
    flowerBed(g, 180, 344, 80, 20, ['#ff4a4a', '#ffd23a', '#ffffff'], 1, 0.6);
    flowerBed(g, 380, 344, 80, 20, ['#ff8ac8', '#ffd23a', '#ffffff'], 2, 0.6);
    for (let i = 0; i < 20; i++) {
      const x = m.r.range(10, W - 10), y = m.r.range(40, H - 6);
      if (dFloor(x, y) > 10) tuft(g, x, y, '#4c9a3e');
    }
    ledge(g, 140, 260, 86, '#5aac48');
    ledge(g, 380, 500, 86, '#5aac48');
    floorLight(g, 0.12, '255,250,210');
    vignette(g, 0.22);
  },
};

// ───────────────────────── Coastal Route ─────────────────────────
const routeCoast: Design = {
  ground(m) {
    const beach = sand(['#d8c08a', '#e4cc96', '#f0dcae'], m.seed);
    const ground = sand(['#ccb27a', '#d8be88', '#e4cc98'], m.seed + 1);
    const sea = water(['#1a6ad0', '#2a8ae8', '#8ad0ff', '#ffffff'], m.seed + 2, { foam: 2, waves: 2 });
    m.buf.all((x, y) => {
      const shore = 44 + Math.sin(x * 0.04) * 4 + (vnoise(x, 0, 20, m.seed) - 0.5) * 8;
      if (y < shore) return sea(x, y, shore - y);
      if (y < shore + 3) return 0xc8b07a;
      const d = dFloor(x, y, 8);
      if (d < 0) return beach(x, y);
      if (d < 3) return d < 1 ? 0xb8a06a : 0xf8e8c0;
      return ground(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // wooden pier into the sea
    R(g, 470, 0, 30, 60, '#5a3a1e');
    for (let y = 0; y < 60; y += 5) { R(g, 471, y, 28, 4, '#a87a4a'); HL(g, 471, 498, y, '#c8945a'); }
    for (const y of [10, 30, 50]) { R(g, 468, y, 3, 6, '#3a2414'); R(g, 499, y, 3, 6, '#3a2414'); }
    for (const [i, [x, y, h]] of ([[24, 90, 30], [614, 96, 32], [30, 300, 28], [610, 310, 30], [120, 372, 24], [520, 374, 26]] as const).entries()) palm(g, x, y, h, 2000 + i);
    for (const [i, [x, y, s]] of ([[80, 64, 7], [200, 60, 6], [590, 62, 8], [20, 200, 7], [620, 220, 6]] as const).entries()) rock(g, x, y, s, s * 0.75, '#8a8a92', 2050 + i);
    for (let i = 0; i < 14; i++) {
      const x = Math.round(m.r.range(10, W - 10)), y = Math.round(m.r.range(56, H - 6));
      if (dFloor(x, y) < 8) continue;
      P(g, x, y, '#ffe8f0'); P(g, x + 1, y, '#f0b8c8'); P(g, x, y - 1, '#ffffff');
    }
    shimmerOn(m, 60, (x, y) => y < 40, '#ffffff', { x0: 0, y0: 0, x1: W, y1: 44 });
    for (let i = 0; i < 8; i++) m.anim.pulses.push({ x: i * 82 + 6, y: 44, w: 36, h: 1, c: '#ffffff', ph: i * 0.8, spd: 1.2, a: 0.8 });
    floorLight(g, 0.14, '255,250,220');
    vignette(g, 0.2);
  },
};

// ───────────────────────── Johto League chamber ─────────────────────────
const johtoLeague: Design = {
  ground(m) {
    const floor = marble(['#1a1620', '#5a5468', '#2e2a36', '#3a3644', '#6a6478'], m.seed, 36, F.x0, F.y0);
    const outer = tiles(['#16141c', '#1e1c26', '#26242e'], m.seed + 1, 20, { grout: '#0c0a10', noise: 0.06 });
    const wall = bricks(['#0c0a10', '#24202c', '#2c2834', '#36323e', '#4c4856'], m.seed + 2, 24, 12);
    m.buf.all((x, y) => {
      if (y < 40) return wall(x, y);
      const d = dFloor(x, y);
      if (d < 0) return d > -3 ? (d > -1.5 ? 0xe8c050 : 0x6a4a10) : floor(x, y);
      if (d < 4) return d < 1 ? 0x0c0a10 : 0xb08a2a;
      return outer(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // raised dais with steps at the top
    R(g, F.cx - 60, 40, 120, 46, '#0c0a10');
    for (let i = 0; i < 4; i++) {
      R(g, F.cx - 58 + i * 5, 78 - i * 9, 116 - i * 10, 9, i % 2 ? '#36323e' : '#4c4856');
      HL(g, F.cx - 58 + i * 5, F.cx + 57 - i * 5, 78 - i * 9, '#e8c050');
    }
    for (const x of [24, 110, 530, 616]) pillar(g, x, 50, 14, 46, '#4c4856', { cap: '#e8c050', band: '#e8c050' });
    for (const x of [24, 616]) pillar(g, x, 378, 14, 40, '#4c4856', { cap: '#e8c050', band: '#e8c050' });
    for (const x of [170, 452]) banner(g, x, 4, 18, 32, '#5a1a8a', 'crest', '#e8c050');
    for (const [x, y] of [[F.cx - 50, 50], [F.cx + 50, 50], [24, 160], [616, 160], [24, 280], [616, 280]]) {
      brazier(g, x, y, '#b08a2a');
      flame(m, x, y - 13);
    }
    floorLight(g, 0.12, '255,230,200');
    vignette(g, 0.55, 0.4, '10,0,20');
  },
};

export const JOHTO: Record<string, Design> = {
  'violet-gym': violetGym,
  'azalea-gym': azaleaGym,
  'goldenrod-gym': goldenrodGym,
  'ecruteak-gym': ecruteakGym,
  'cianwood-gym': cianwoodGym,
  'olivine-gym': olivineGym,
  'mahogany-gym': mahoganyGym,
  'blackthorn-gym': blackthornGym,
  'sprout-tower': sproutTower,
  'union-cave': unionCave,
  'slowpoke-well': slowpokeWell,
  'ilex-forest': ilexForest,
  'national-park': nationalPark,
  'lake-of-rage': lakeOfRage,
  'rocket-hideout': rocketHideout,
  'ice-path': icePath,
  'whirl-islands': whirlIslands,
  'tin-tower': tinTower,
  'route-grass': routeGrass,
  'route-coast': routeCoast,
  'johto-league': johtoLeague,
};
