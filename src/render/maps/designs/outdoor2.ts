// Famous outdoor areas (original designs): meadow route, timber bridge, harbour, seaside highway, volcanic
// beach, rainforest, crater city, volcano summit, misty lake, snowy temple, suspension bridge, flower route,
// tropical beach and a night-time city plaza.

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, floorCracks, floorLight, shimmerOn, vignette } from '../common';
import { bricks, dirt, grass, metal, planks, sand, slabs, snow, tallGrass, tiles, water } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise } from '../px';
import {
  HL, P, R, VL, blob, crate, ell, fenceH, flowerBed, gatePosts, ledge, lampPost, log, palm, paperLantern, pine, poly, rock, shadow, sign, tree, tuft,
} from '../kit';

const glow = (m: MapCtx, x: number, y: number, r: number, c: string, lo = 0.2, hi = 0.4, spd = 1.5) => m.anim.glows.push({ x, y, r, c, ph: x * 0.1 + y, spd, lo, hi });
const flame = (m: MapCtx, x: number, y: number, s = 3) => {
  m.anim.flames.push({ x, y, s, ph: x * 0.29 + y * 0.13 });
  glow(m, x, y - s, s * 6, '#ffb060', 0.25, 0.42, 6);
};
/** wave crests drifting along a strip of water */
const waves = (m: MapCtx, x0: number, y0: number, x1: number, y1: number, n = 30, vx = 8) => m.anim.streaks.push({ x0, y0, x1, y1, n, vx, vy: 0, len: 5, c: '#ffffff', a: 0.55 });
const stoneLantern = (g: CanvasRenderingContext2D, m: MapCtx, x: number, y: number, snowCap = false) => {
  shadow(g, x + 3, y + 1, 7, 2);
  R(g, x - 5, y - 4, 10, 4, '#6e6a62'); R(g, x - 5, y - 4, 10, 1, '#9a958a');
  R(g, x - 2, y - 10, 4, 6, '#7e7a70');
  R(g, x - 5, y - 16, 10, 6, '#5a564e'); R(g, x - 3, y - 15, 6, 4, '#ffd27a');
  poly(g, [x - 8, y - 16, x, y - 22, x + 8, y - 16], snowCap ? '#f4f8ff' : '#6e6a62');
  if (snowCap) { HL(g, x - 6, x + 6, y - 16, '#dce8f8'); P(g, x - 3, y - 20, '#ffffff'); }
  glow(m, x, y - 13, 12, '#ffb347', 0.25, 0.42, 3);
};
const birch = (g: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) => {
  tree(g, x, y, s, { leaf: '#7aa848', trunk: '#e8e4dc' }, seed);
  for (let k = 3; k < s * 0.5; k += 3) P(g, x - 1 + (k % 2), y - k, '#2a2a2a');
};
const poplar = (g: CanvasRenderingContext2D, x: number, y: number, h: number, seed: number) => {
  const L = ramp('#3a7a3a', 1.2);
  shadow(g, x + 4, y, 6, 2);
  R(g, x - 1, y - 6, 3, 6, '#5a3a1e');
  blob(g, x, y - 6 - h / 2, 6, h / 2, seed, L.o, 0.15);
  blob(g, x, y - 6 - h / 2, 5, h / 2 - 1, seed, L.d, 0.15);
  blob(g, x - 1, y - 8 - h / 2, 3, h / 2 - 4, seed, L.m, 0.2);
  blob(g, x - 2, y - 10 - h / 2, 1.5, h / 3, seed, L.l, 0.2);
};
const tiki = (g: CanvasRenderingContext2D, m: MapCtx, x: number, y: number) => {
  shadow(g, x + 2, y + 1, 4, 2);
  R(g, x - 1, y - 18, 3, 18, '#7a5232');
  for (let k = 0; k < 16; k += 4) HL(g, x - 1, x + 1, y - 16 + k, '#c8945a');
  R(g, x - 3, y - 22, 7, 4, '#5a3a1e');
  flame(m, x, y - 22, 3);
};

// ───────────────────────── Route 1 (meadow) ─────────────────────────
const route1: Design = {
  ground(m) {
    const field = grass(['#5aa848', '#68b654', '#78c462', '#9edc84'], m.seed, { tufts: 0.18 });
    const lawn = grass(['#4c9a3e', '#5aac48', '#6abc56', '#94d878'], m.seed + 1, { tufts: 0.35 });
    const tall = tallGrass(['#1e5a1a', '#3a8a2a', '#4ea838', '#7ad058'], m.seed + 2);
    const road = dirt(['#a88452', '#b89462', '#c8a472', '#e0c08e'], m.seed + 3, 0.012);
    m.buf.all((x, y) => {
      // a worn dirt road crossing the whole map left to right (gentle S-curve), worn thin over the floor
      const ry = F.cy + 40 + Math.sin(x * 0.012) * 26;
      const rw = 12 + Math.sin(x * 0.05) * 2;
      const onRoad = Math.abs(y - ry) < rw + (vnoise(x, y, 6, m.seed) - 0.5) * 5;
      const d = dFloor(x, y, 8);
      if (d < 0) return onRoad ? mix(road(x, y), field(x, y), 0.35) : field(x, y);
      if (d < 3) return 0x4c8a3a;
      if (onRoad) return road(x, y);
      if (fbm(x, y, 26, m.seed + 5) > 0.55 && d > 12) return tall(x, y);
      return lawn(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (const [i, [x, y, s]] of ([[24, 50, 13], [100, 34, 11], [540, 34, 11], [616, 48, 13], [20, 190, 12], [620, 300, 12], [30, 360, 12], [610, 368, 11]] as const).entries())
      tree(g, x, y, s, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, 4000 + i);
    ledge(g, 150, 270, 88, '#5aac48');
    ledge(g, 370, 490, 88, '#5aac48');
    ledge(g, 140, 250, 334, '#5aac48');
    sign(g, 52, 230);
    for (const [i, [x, y, w, h]] of ([[160, 40, 90, 20], [390, 40, 90, 20], [80, 344, 80, 20], [480, 346, 80, 20]] as const).entries())
      flowerBed(g, x, y, w, h, ['#ffffff', '#ffd23a', '#ff8ac8', '#8ac8ff'], 4100 + i, 0.35);
    for (let i = 0; i < 24; i++) { const x = m.r.range(10, W - 10), y = m.r.range(30, H - 6); if (dFloor(x, y) > 10) tuft(g, x, y, '#4c9a3e'); }
    floorLight(g, 0.12, '255,250,210');
    vignette(g, 0.2);
  },
};

// ───────────────────────── Nugget Bridge (timber bridge over a river) ─────────────────────────
const nuggetBridge: Design = {
  ground(m) {
    const deck = planks(['#3a2414', '#9a6c42', '#a87a4e', '#b88a5a'], m.seed, 8, 0, 0, true);
    const river = water(['#1a5a7a', '#2a7a9a', '#7ac8e0', '#ffffff'], m.seed + 1, { foam: 2, waves: 3 });
    m.buf.all((x, y) => {
      const top = 62, bot = 354; // deck spans these rows across the whole width
      if (y >= top && y < bot) {
        const lx = x % 8;
        if ((lx === 3 || lx === 4) && (y % 34 === 6 || y % 34 === 7)) return 0x4a4a52; // iron bolts
        return deck(x, y);
      }
      if (y >= top - 3 && y < top || y >= bot && y < bot + 4) return 0x2a1a0c; // deck edge beam
      // white-water river below
      const dist = y < top ? top - 3 - y : y - bot - 4;
      const rapid = Math.sin(x * 0.12 + y * 0.6 + vnoise(x, y, 12, m.seed) * 6) > 0.7;
      return rapid ? 0xe8f8ff : river(x, y, dist + 3);
    });
  },
  props(m) {
    const g = m.g;
    // rope railings with posts along the top and bottom of the deck
    for (const y of [64, 352]) {
      for (let x = 4; x < W; x += 28) { R(g, x - 2, y - 8, 4, 10, '#3a2414'); R(g, x - 1, y - 8, 2, 9, '#7a5232'); }
      for (let x = 0; x < W; x++) { const sag = Math.sin(((x % 28) / 28) * Math.PI) * 2; P(g, x, y - 6 + sag, '#c8a46a'); P(g, x, y - 5 + sag, '#8a6a3a'); }
    }
    // mossy rocks + reeds in the river
    for (const [i, [x, y, s]] of ([[40, 26, 8], [180, 40, 6], [420, 20, 9], [600, 36, 7], [80, 372, 7], [300, 368, 6], [520, 374, 8]] as const).entries()) {
      rock(g, x, y, s, s * 0.7, '#5a6a5a', 4200 + i);
      blob(g, x - 1, y - s * 0.5, s * 0.6, s * 0.25, i, '#4a7a3a', 0.3);
    }
    for (let i = 0; i < 30; i++) { const x = m.r.range(4, W - 4), y = i % 2 ? m.r.range(48, 58) : m.r.range(360, 366); VL(g, x, y - 6, y, '#4a6a2a'); P(g, x, y - 7, '#8a6a3a'); }
    m.anim.streaks.push({ x0: 0, y0: 0, x1: W, y1: 58, n: 60, vx: 60, vy: 0, len: 6, c: '#ffffff', a: 0.6 }, { x0: 0, y0: 360, x1: W, y1: H, n: 30, vx: 60, vy: 0, len: 6, c: '#ffffff', a: 0.6 });
    floorLight(g, 0.1, '255,245,220');
    vignette(g, 0.25);
  },
};

// ───────────────────────── Vermilion Harbor ─────────────────────────
const harbor: Design = {
  ground(m) {
    const quay = bricks(['#5a5650', '#8a847a', '#968f84', '#a29a8e', '#bab2a4'], m.seed, 20, 10);
    const sea = water(['#1a4a7a', '#2a6a9a', '#7ab0d8', '#ffffff'], m.seed + 1, { foam: 1.5, waves: 2 });
    m.buf.all((x, y) => {
      const edge = 58;
      if (y < edge) return sea(x, y, edge - y);
      if (y < edge + 3) return y === edge ? 0x3a3630 : 0x6a6458;
      const d = dFloor(x, y);
      if (d < 0) return quay(x, y);
      if (d < 3) return 0x5a5650;
      return quay(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // the big white ocean liner moored along the top edge
    R(g, 40, 8, 560, 4, 'rgba(0,0,0,0.25)');
    poly(g, [30, 6, 590, 6, 616, 26, 590, 46, 30, 46], '#1a1a22');
    poly(g, [32, 8, 588, 8, 612, 26, 588, 44, 32, 44], '#f4f4f0');
    R(g, 32, 36, 570, 8, '#c83a3a');
    R(g, 32, 34, 570, 2, '#1a1a22');
    for (let x = 50; x < 580; x += 12) R(g, x, 26, 4, 4, '#3a5a8a');
    R(g, 120, 0, 380, 14, '#e8e8e4');
    R(g, 120, 12, 380, 2, '#c8c8c4');
    for (let x = 130; x < 490; x += 10) R(g, x, 4, 6, 4, '#5a7aaa');
    for (const x of [220, 300, 380]) { R(g, x - 8, 0, 16, 10, '#d84a2a'); R(g, x - 8, 0, 16, 3, '#1a1a1a'); }
    // bollards, crates, ropes, lamp posts on the quay
    for (const x of [30, 110, 190, 450, 530, 610]) {
      shadow(g, x + 2, 66, 4, 2);
      ell(g, x, 62, 4, 3, '#1a1a1a'); ell(g, x, 61, 3, 2, '#3a3a40'); P(g, x - 1, 60, '#6a6a70');
      for (let k = 0; k < 6; k++) P(g, x + 3 + k, 63 - k * 0.6, '#c8a46a');
    }
    for (const [x, y, s] of [[10, 100, 14], [26, 100, 12], [12, 116, 14], [W - 26, 110, 14], [W - 40, 110, 12], [10, 330, 14], [W - 24, 336, 14], [W - 40, 340, 12]] as const) crate(g, x, y, s, '#8a6a42');
    for (const [x, y] of [[40, 360], [600, 360], [24, 220], [616, 220]]) {
      ell(g, x, y, 6, 3, '#6a4a2a'); ell(g, x, y, 4, 2, '#a8784a'); ell(g, x, y, 2, 1, '#6a4a2a');
    }
    for (const [x, y] of [[150, 360], [490, 360]]) { const l = lampPost(g, x, y); glow(m, l.x, l.y, 12, '#fff2b0', 0.12, 0.25, 1); }
    waves(m, 0, 48, 30 + 0, 56, 6, 6); waves(m, W - 40, 48, W, 56, 6, 6);
    m.anim.pulses.push({ x: 0, y: 55, w: W, h: 1, c: '#ffffff', ph: 0, spd: 1.3, a: 0.5 });
    for (let i = 0; i < 6; i++) m.anim.glints.push({ x: Math.round(m.r.range(20, W - 20)), y: Math.round(m.r.range(48, 56)), c: '#ffffff', ph: i * 3 });
    floorLight(g, 0.1, '255,250,230');
    vignette(g, 0.25);
  },
};

// ───────────────────────── Cycling Road (seaside highway at sunset) ─────────────────────────
const cyclingRoad: Design = {
  ground(m) {
    const sea = (x: number, y: number) => pick([0x3a3a7a, 0x5a4a8a, 0xc87a7a, 0xf0a878], 0.2 + (Math.sin(x * 0.2 + y * 1.3) > 0.85 ? 0.6 : 0) + (vnoise(x, y, 30, m.seed) - 0.5) * 0.3, x, y, 0.8);
    m.buf.all((x, y) => {
      const top = 64, bot = 352;
      if (y >= top && y < bot) {
        // asphalt with faded lane paint
        const lane = (Math.abs(y - (F.y0 + 24)) < 1 || Math.abs(y - (F.y1 - 24)) < 1) && (x % 40) < 22;
        if (lane && hash(x, y, 5) > 0.3) return 0xd8d0b8;
        return pick([0x2e2c34, 0x34323a, 0x3c3a42], 0.5 + (vnoise(x, y, 5, m.seed) - 0.5) * 0.6 + (hash(x, y, 2) < 0.04 ? 0.3 : 0), x, y, 0.6);
      }
      if (y >= top - 4 && y < top || y >= bot && y < bot + 5) return 0x8a8a94;
      // ocean and cliffs far below under a sunset sky
      if (y < top) return y < 20 ? mix(0xf0a060, 0xd86a8a, y / 20) : sea(x, y);
      const cliff = Math.sin(x * 0.03) * 8 + vnoise(x, 0, 20, m.seed) * 10;
      if (y > H - 14 - cliff) return pick([0x4a2a3a, 0x5a3a44, 0x6a4a4e], (y - (H - 14 - cliff)) / 20, x, y);
      return sea(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (const y of [60, 356]) {
      R(g, 0, y - 1, W, 4, '#3a3a44');
      R(g, 0, y - 1, W, 1, '#c8c8d0');
      for (let x = 6; x < W; x += 20) R(g, x, y - 4, 2, 6, '#5a5a64');
    }
    for (const x of [60, 220, 420, 580]) {
      for (const y of [60, 356]) {
        R(g, x - 1, y - 18, 2, 18, '#4a4a54');
        R(g, x - 4, y - 20, 8, 3, '#2a2a34');
        R(g, x - 3, y - 18, 6, 1, '#fff2b0');
        glow(m, x, y - 16, 14, '#ffe2a0', 0.2, 0.35, 1.2);
      }
    }
    // sun low on the horizon
    ell(g, 500, 14, 12, 12, '#ffe0a0');
    glow(m, 500, 14, 40, '#ffb070', 0.3, 0.5, 0.5);
    waves(m, 0, 24, W, 56, 30, 5);
    const sg = g.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, 'rgba(255,150,90,0.16)');
    sg.addColorStop(1, 'rgba(160,60,120,0.12)');
    g.fillStyle = sg;
    g.fillRect(0, 0, W, H);
    vignette(g, 0.3, 0.45, '60,10,30');
  },
};

// ───────────────────────── Cinnabar Beach (black sand) ─────────────────────────
const cinnabarBeach: Design = {
  ground(m) {
    const black = sand(['#2a2628', '#36322f', '#443e3a'], m.seed);
    const sea = water(['#1a4a6a', '#2a6a8a', '#7ab8d0', '#ffffff'], m.seed + 1, { foam: 2, waves: 2 });
    const pool = water(['#1a5a6a', '#2a7a8a', '#8ad0d8', '#e8f8ff'], 9);
    m.buf.all((x, y) => {
      // sky + smoking cone on the horizon, then sea, then the black beach
      if (y < 18) {
        const cone = 18 - Math.max(0, 16 - Math.abs(x - 470) * 0.22);
        if (y > cone) return y > 16 ? 0x3a2a2a : 0x4a3434;
        return mix(0x8ab8e0, 0xd8e8f0, y / 18);
      }
      const shore = 44 + Math.sin(x * 0.05) * 3 + vnoise(x, 0, 20, m.seed) * 6;
      if (y < shore) return sea(x, y, shore - y);
      const d = dFloor(x, y, 6);
      const c = black(x, y);
      if (d < 0) return hash(x >> 1, y >> 1, 3) < 0.02 ? 0x6a6460 : c;
      if (d < 2) return 0x1a1618;
      for (const [cx, cy] of [[30, 200], [612, 250]]) {
        const e = sdEllipse(x, y, cx, cy, 20, 12);
        if (e < 0) return pool(x, y, -e);
        if (e < 2) return 0x1a1618;
      }
      return c;
    });
  },
  props(m) {
    const g = m.g;
    m.anim.fog.push({ y: 4, h: 14, c: '#7a6a6a', a: 0.4, spd: 3, n: 4 });
    glow(m, 470, 4, 12, '#ff6a2a', 0.2, 0.4, 0.8);
    for (const [i, [x, y, s]] of ([[60, 70, 9], [150, 60, 7], [500, 64, 8], [590, 74, 10], [20, 300, 9], [620, 330, 10], [200, 372, 7], [440, 370, 8]] as const).entries())
      rock(g, x, y, s, s * 0.75, '#2a2224', 4300 + i, { crack: true });
    for (const [i, [x, y, h]] of ([[24, 120, 30], [616, 140, 32], [30, 370, 26], [612, 372, 28], [330, 376, 24]] as const).entries()) palm(g, x, y, h, 4400 + i);
    waves(m, 0, 20, W, 46, 34, 7);
    m.anim.pulses.push({ x: 0, y: 46, w: W, h: 1, c: '#ffffff', ph: 0, spd: 1.2, a: 0.5 });
    for (const [x, y] of [[30, 200], [612, 250]]) m.anim.ripples.push({ x, y, r: 10, ph: x * 0.01, c: '#e8f8ff' });
    floorLight(g, 0.08, '255,240,220');
    vignette(g, 0.3);
  },
};

// ───────────────────────── Route 119 (rainforest) ─────────────────────────
const PUD119: [number, number, number, number][] = [[150, 140, 14, 5], [470, 150, 18, 6], [240, 290, 12, 4], [520, 280, 16, 5], [360, 230, 9, 3]];
const route119: Design = {
  ground(m) {
    const mud = dirt(['#3a3020', '#4a3e28', '#5a4c32', '#7a6a48'], m.seed, 0.01);
    const moss = grass(['#1e4a1e', '#285a26', '#326a30', '#4a8a40'], m.seed + 1, { tufts: 0.35 });
    const river = water(['#2a5a4a', '#3a7a62', '#8ac8b0', '#e8fff4'], m.seed + 2, { foam: 2, waves: 3 });
    m.buf.all((x, y) => {
      // fast river down the left edge, waterfall at the top-left
      const rx = 18 + Math.sin(y * 0.03) * 6;
      if (Math.abs(x - rx) < 14) return river(x, y, 14 - Math.abs(x - rx));
      const d = dFloor(x, y, 8);
      if (d < 0) {
        for (const [cx, cy, rx2, ry] of PUD119) {
          if (Math.abs(x - cx) > rx2 + 1 || Math.abs(y - cy) > ry + 1) continue;
          const e = sdEllipse(x, y, cx, cy, rx2, ry);
          if (e < 0) return e > -1 ? 0x6a7a6a : 0x3a4a48;
        }
        return fbm(x, y, 20, m.seed + 3) > 0.55 ? moss(x, y) : mud(x, y);
      }
      if (d < 2) return 0x2a2216;
      return moss(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // waterfall at the top-left feeding the river
    for (let y = 0; y < 50; y++) R(g, 6, y, 26, 1, y % 3 ? '#a8e0d0' : '#ffffff');
    m.anim.streaks.push({ x0: 6, y0: 0, x1: 32, y1: 50, n: 20, vx: 0, vy: 90, len: 4, c: '#ffffff', a: 0.7 });
    m.anim.streaks.push({ x0: 4, y0: 50, x1: 34, y1: H, n: 30, vx: 0, vy: 50, len: 4, c: '#e8fff4', a: 0.5 });
    // giant leaves + hanging vines
    const leaf = (x: number, y: number, s: number, a: number) => {
      const c = Math.cos(a), sn = Math.sin(a);
      const pts = [0, 0, s * 0.5, -s * 0.35, s, 0, s * 0.5, s * 0.35].map((v, i, arr) => (i % 2 ? y + (arr[i - 1] * sn + v * c) : x + (v * c - arr[i + 1] * sn)));
      poly(g, pts, '#1e5a22');
      poly(g, pts.map((v, i) => (i % 2 ? v - 1 : v)), '#3a8a34');
      for (let k = 0; k < s; k++) P(g, x + c * k, y + sn * k, '#6ab858');
    };
    for (const [x, y, s, a] of [[60, 40, 30, 0.4], [600, 50, 34, 2.6], [70, 380, 30, -0.5], [590, 380, 30, -2.4], [620, 200, 26, 3.0], [40, 300, 24, 0.2]] as const) leaf(x, y, s, a);
    for (let x = 50; x < W; x += 13) {
      const len = 10 + Math.floor(hash(x, 0, 7) * 26);
      for (let y = 0; y < len; y++) P(g, x + Math.round(Math.sin(y * 0.25 + x) * 1.5), y, y % 3 ? '#2e6a2a' : '#4a8a3a');
    }
    for (const [i, [x, y]] of ([[600, 120], [604, 300], [120, 360], [500, 370]] as const).entries()) tree(g, x, y, 13, { leaf: '#1e5a22', trunk: '#3a2414' }, 4500 + i);
    // rain + ripples in the puddles
    m.anim.streaks.push({ x0: 0, y0: 0, x1: W, y1: H, n: 140, vx: -40, vy: 260, len: 5, c: '#c8e0f0', a: 0.35 });
    for (const [x, y] of PUD119) m.anim.ripples.push({ x, y, r: 7, ph: x * 0.013, c: '#c8e0f0' }, { x: x + 4, y: y + 1, r: 5, ph: x * 0.021 + 0.5, c: '#c8e0f0' });
    m.anim.fog.push({ y: 60, h: 40, c: '#c8e0d8', a: 0.14, spd: 4, n: 6 }, { y: 350, h: 40, c: '#c8e0d8', a: 0.14, spd: -3, n: 6 });
    vignette(g, 0.5, 0.4, '0,20,10');
  },
};

// ───────────────────────── Sootopolis Crater (white plaza in a sea crater) ─────────────────────────
const sootopolis: Design = {
  ground(m) {
    const plaza = tiles(['#dcdcd8', '#ececea', '#fafaf8'], m.seed, 20, { grout: '#b8b8b4', ox: F.x0, oy: F.y0, noise: 0.05 });
    const sea = water(['#0a2a6a', '#1a4a9a', '#6a9ae0', '#ffffff'], m.seed + 1, { foam: 1.5 });
    const wall = (x: number, y: number) => pick([0x6a5a50, 0x7a6a5e, 0x8a7a6c], 0.5 + Math.sin(y * 0.4 + vnoise(x, y, 20, m.seed) * 5) * 0.3, x, y);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      const plazaD = sdRect(x, y, { x0: F.x0 - 14, y0: F.y0 - 28, x1: F.x1 + 14, y1: F.y1 + 32 }, 10);
      if (d < 0) return plaza(x, y);
      if (plazaD < 0) return d < 2 ? 0xb8b8b4 : plaza(x, y);
      // crater walls rising at the very edges, deep water between
      const wd = Math.min(x - 14 - vnoise(0, y, 20, m.seed) * 10, W - 14 - vnoise(9, y, 20, m.seed) * 10 - x, y - 22 - vnoise(x, 0, 20, m.seed) * 10);
      if (wd < 0) return y < 8 ? mix(0x8ac8f0, 0xc8e8ff, y / 8) : wall(x, y);
      return sea(x, y, Math.min(plazaD, wd));
    });
  },
  props(m) {
    const g = m.g;
    // white houses and stairs carved into the crater walls
    const house = (x: number, y: number, w: number, h: number) => {
      R(g, x + 2, y + h, w, 2, 'rgba(0,0,0,0.3)');
      R(g, x - 1, y - 1, w + 2, h + 2, '#8a8a90');
      R(g, x, y, w, h, '#f8f8f4');
      R(g, x, y, w, 2, '#ffffff');
      R(g, x + Math.floor(w / 2) - 2, y + h - 6, 4, 6, '#3a4a6a');
      if (w > 12) R(g, x + 2, y + 3, 3, 3, '#6a8ac8');
    };
    for (let x = 40; x < W - 40; x += 34) house(x, 4 + (x % 3) * 3, 18 + (x % 2) * 6, 12);
    for (let y = 40; y < H - 20; y += 40) { house(0, y, 12, 14); house(W - 12, y + 18, 12, 14); }
    for (const [x0, y0] of [[120, 22], [500, 22]]) for (let k = 0; k < 6; k++) R(g, x0 + k * 3, y0 - k * 3, 6, 3, k % 2 ? '#e8e8e4' : '#c8c8c4');
    shimmerOn(m, 60, (x, y) => { const pd = sdRect(x, y, { x0: F.x0 - 14, y0: F.y0 - 28, x1: F.x1 + 14, y1: F.y1 + 32 }, 10); return pd > 3 && x > 24 && x < W - 24 && y > 30; }, '#ffffff');
    floorLight(g, 0.08);
    vignette(g, 0.3, 0.45, '0,10,40');
  },
};

// ───────────────────────── Mt. Chimney summit ─────────────────────────
const mtChimney: Design = {
  ground(m) {
    const ash = (x: number, y: number) => pick([0x6a6662, 0x7a7672, 0x8a8682, 0xa8a4a0], 0.5 + (fbm(x, y, 16, m.seed) - 0.5) * 0.9, x, y, 0.6);
    const rockS = slabs(['#1a1414', '#3a3230', '#463c38', '#524640', '#6a5a52'], m.seed + 1, 18, { gaps: 0.3 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) return ash(x, y);
      if (d < 2) return 0x3a3430;
      // glowing crater rim beyond the side/bottom edges
      const rimD = Math.min(x - 30 - vnoise(0, y, 16, m.seed) * 10, W - 30 - vnoise(5, y, 16, m.seed) * 10 - x, H - 22 - vnoise(x, 9, 16, m.seed) * 8 - y);
      if (rimD < 0 && y > 60) {
        if (rimD > -3) return 0xff7a2a;
        const glowK = Math.max(0, 1 + rimD / 12);
        return mix(0x1a0a08, 0xc83a1a, glowK * (vnoise(x, y, 6, m.seed + 4) > 0.4 ? 1 : 0.4));
      }
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 12, '#4a4440', '#b8b4b0', [4, 9]);
    // cable-car station + railings at the top edge
    R(g, F.cx - 70, 4, 140, 40, '#2a2a30');
    R(g, F.cx - 68, 6, 136, 36, '#c8c4bc');
    R(g, F.cx - 68, 6, 136, 6, '#d84a2a');
    for (let x = F.cx - 60; x < F.cx + 60; x += 14) R(g, x, 18, 8, 10, '#5a7aaa');
    R(g, F.cx - 10, 30, 20, 12, '#3a3a40');
    for (const dx of [-30, 30]) { for (let x = 0; x < W; x++) P(g, x, 2 + Math.abs(x - F.cx - dx) * 0.01, '#2a2a2a'); }
    R(g, F.cx + 120, 0, 24, 14, '#d84a2a'); R(g, F.cx + 122, 2, 20, 6, '#8ab8e0'); VL(g, F.cx + 132, 0, 2, '#2a2a2a');
    for (let x = 10; x < W - 10; x += 12) { R(g, x, 62, 2, 8, '#5a5a62'); }
    R(g, 10, 62, W - 20, 2, '#8a8a94');
    // steam vents
    for (const [x, y] of [[16, 150], [624, 200], [40, 372], [600, 370], [320, 376]]) {
      ell(g, x, y, 5, 3, '#2a2220');
      glow(m, x, y, 10, '#ff8a3a', 0.1, 0.25, 1);
    }
    for (const [x, y] of [[16, 200], [624, 160], [16, 300], [624, 300], [200, 372], [460, 374]]) glow(m, x, y, 30, '#ff5a1a', 0.15, 0.4, 0.9);
    m.anim.fog.push({ y: 150, h: 60, c: '#d8d4d0', a: 0.1, spd: 6, n: 5 }, { y: 360, h: 30, c: '#d8d4d0', a: 0.16, spd: -5, n: 5 });
    vignette(g, 0.4, 0.42, '40,10,0');
  },
};

// ───────────────────────── Lake Verity (misty lakeshore at dawn) ─────────────────────────
const lakeVerity: Design = {
  ground(m) {
    const meadow = grass(['#5a8a4a', '#6a9a54', '#7aaa60', '#a0c884'], m.seed, { tufts: 0.3 });
    const pebble = (x: number, y: number) => (hash(x >> 1, y >> 1, 9) < 0.18 ? pick([0x9a948a, 0xb8b2a6, 0xccc6ba], hash(x, y, 3), x, y) : meadow(x, y));
    const lake = water(['#3a5a7a', '#4a7a9a', '#a8c8e0', '#ffffff'], m.seed + 1, { foam: 1.2, waves: 0.5 });
    m.buf.all((x, y) => {
      const shore = 58 + Math.sin(x * 0.03) * 6 + vnoise(x, 0, 24, m.seed) * 8;
      const isl = sdEllipse(x, y, F.cx + 120, 28, 36, 16);
      if (isl < 0) return isl > -2 ? 0x5a5650 : pick([0x6a665e, 0x7a766c, 0x8a8478], 0.5 - (y - 28) / 30, x, y);
      if (y < shore) return lake(x, y, Math.min(shore - y, isl));
      if (y < shore + 4) return 0xb8b2a6;
      const d = dFloor(x, y, 8);
      if (d < 0) return fbm(x, y, 22, m.seed + 4) > 0.6 ? pebble(x, y) : meadow(x, y);
      return meadow(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // cave mouth on the little island
    ell(g, F.cx + 120, 30, 8, 6, '#1a1612');
    ell(g, F.cx + 120, 31, 6, 4, '#000000');
    for (const [i, [x, y]] of ([[F.cx + 100, 22], [F.cx + 140, 24]] as const).entries()) rock(g, x, y, 6, 4, '#7a766c', 4600 + i);
    for (const [i, [x, y, s]] of ([[20, 80, 11], [70, 70, 9], [600, 84, 11], [24, 220, 10], [618, 240, 10], [30, 360, 11], [610, 362, 11]] as const).entries()) birch(g, x, y, s, 4700 + i);
    for (let i = 0; i < 40; i++) { const x = m.r.range(4, W - 4), y = m.r.range(52, 66); VL(g, x, y - 7, y, '#4a6a2a'); P(g, x, y - 8, '#7a5a2a'); }
    shimmerOn(m, 40, (x, y) => y < 50, '#ffffff', { x0: 0, y0: 0, x1: W, y1: 50 });
    m.anim.fog.push({ y: 30, h: 40, c: '#f0e8f0', a: 0.3, spd: 5, n: 7 }, { y: 70, h: 20, c: '#f0e8f0', a: 0.12, spd: -4, n: 5 });
    const sg = g.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, 'rgba(255,190,200,0.16)');
    sg.addColorStop(1, 'rgba(255,230,190,0.04)');
    g.fillStyle = sg;
    g.fillRect(0, 0, W, H);
    vignette(g, 0.25, 0.45, '40,20,40');
  },
};

// ───────────────────────── Snowpoint Temple grounds ─────────────────────────
const snowpoint: Design = {
  ground(m) {
    const yard = tiles(['#b8c4d0', '#c8d4e0', '#d8e2ec'], m.seed, 24, { grout: '#9aa8b8', ox: F.x0, oy: F.y0, noise: 0.08 });
    const drift = snow(['#a8c4dc', '#c4dae8', '#dae8f4', '#f2f8fc'], m.seed + 1);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) {
        const c = yard(x, y);
        return fbm(x, y, 20, m.seed + 3) > 0.55 ? mix(c, 0xf4f8ff, 0.6) : c;
      }
      if (d < 3) return d < 1 ? 0x7a8898 : 0xe8f0f8;
      return drift(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // the grand temple gate at the top edge
    const gx = F.cx;
    shadow(g, gx + 6, 86, 70, 5);
    R(g, gx - 60, 34, 120, 52, '#3a3a44');
    R(g, gx - 58, 36, 116, 50, '#6a6a76');
    R(g, gx - 20, 50, 40, 36, '#1a1a22');
    poly(g, [gx - 76, 36, gx - 60, 10, gx + 60, 10, gx + 76, 36], '#2a2a34');
    poly(g, [gx - 72, 34, gx - 58, 12, gx + 58, 12, gx + 72, 34], '#4a4a58');
    poly(g, [gx - 66, 22, gx - 56, 10, gx + 56, 10, gx + 66, 22], '#f4f8ff');
    for (let x = gx - 70; x < gx + 70; x += 6) VL(g, x, 34, 37, '#e8f0ff');
    for (const x of [gx - 50, gx + 46]) { R(g, x, 36, 4, 50, '#4a4a58'); R(g, x, 36, 1, 50, '#8a8a98'); }
    // ice-capped lanterns + frozen pines
    for (const x of [60, 160, 480, 580]) stoneLantern(g, m, x, 88, true);
    for (const x of [60, 200, 440, 580]) stoneLantern(g, m, x, 374, true);
    for (const [i, [x, y, s]] of ([[16, 140, 10], [624, 150, 10], [18, 260, 9], [622, 270, 9], [16, 40, 9], [624, 40, 9]] as const).entries()) pine(g, x, y, s, '#2c5a4a', 4800 + i, true);
    m.anim.streaks.push({ x0: 0, y0: 0, x1: W, y1: H, n: 70, vx: -10, vy: 30, len: 1, c: '#ffffff', a: 0.8 });
    floorLight(g, 0.08);
    vignette(g, 0.35, 0.42, '10,20,50');
  },
};

// ───────────────────────── Skyarrow Bridge (suspension walkway) ─────────────────────────
const skyarrow: Design = {
  ground(m) {
    const plate = metal(['#4a525e', '#7a8494', '#86909e', '#929caa', '#c8d0dc'], m.seed, 32, 0, F.y0);
    const sea = water(['#0a3a7a', '#1a5a9a', '#6aa0d8', '#ffffff'], m.seed + 1, { foam: 1, waves: 2 });
    m.buf.all((x, y) => {
      const top = 66, bot = 350;
      if (y >= top && y < bot) {
        // glass panels down the middle of each deck lane show the sea far below
        const lx = ((x % 64) + 64) % 64;
        const glass = lx > 20 && lx < 44 && (y > F.y0 + 6 && y < F.y1 - 6) && ((y - F.y0) % 40 > 4);
        if (glass) return mix(sea(x, y, 20), 0xc8e0ff, 0.35);
        return plate(x, y);
      }
      if (y >= top - 4 && y < top || y >= bot && y < bot + 4) return 0xc83a2a;
      // open ocean far below, distant skyline across the very top
      if (y < 14) {
        const bh = 4 + Math.floor(hash(x >> 3, 0, 6) * 10);
        return y > 14 - bh ? ((x % 3 === 1 && y % 3 === 1 && hash(x, y, 2) < 0.5) ? 0xffe8a0 : 0x4a5a7a) : mix(0x8ac0f0, 0xc8e4ff, y / 14);
      }
      return sea(x, y, 30);
    });
  },
  props(m) {
    const g = m.g;
    // towers at the four corners and huge sweeping cables
    for (const [x, y] of [[50, 66], [W - 50, 66], [50, 350], [W - 50, 350]]) {
      R(g, x - 6, y - 14, 12, 18, '#2a2a34');
      R(g, x - 5, y - 13, 10, 16, '#c83a2a');
      R(g, x - 5, y - 13, 3, 16, '#e85a3a');
    }
    for (const y of [60, 356]) {
      for (let x = 50; x <= W - 50; x++) {
        const t = (x - 50) / (W - 100);
        const sag = Math.sin(t * Math.PI) * 10;
        R(g, x, y - 12 + sag, 1, 2, '#c8c8d0');
        if ((x - 50) % 20 === 0) VL(g, x, y - 10 + sag, y, '#9a9aa4');
      }
    }
    for (const y of [66, 349]) R(g, 0, y, W, 1, '#e8e8f0');
    waves(m, 0, 16, W, 60, 30, 6);
    waves(m, 0, 356, W, H, 18, 6);
    for (let i = 0; i < 10; i++) m.anim.glints.push({ x: Math.round(m.r.range(0, W)), y: Math.round(m.r.range(2, 12)), c: '#fff2b0', ph: i * 3.1 });
    floorLight(g, 0.1);
    vignette(g, 0.25, 0.45, '0,10,40');
  },
};

// ───────────────────────── Kalos flower route ─────────────────────────
const flowerRoute: Design = {
  ground(m) {
    const cobble = slabs(['#7a7266', '#aca494', '#b6ae9e', '#c0b8a8', '#d8d0c0'], m.seed, 11, { speckle: 0, varAmt: 0.3 });
    const FL = [0xf0d040, 0xf08ac0, 0xa070e0];
    m.buf.all((x, y) => {
      // château hill + sky at the top
      if (y < 30) {
        const hill = 30 - (16 - Math.pow((x - F.cx) / 90, 2) * 6);
        if (y > hill) return pick([0x5a8a3a, 0x6a9a44], (y - hill) / 10, x, y);
        return mix(0x9ad0f8, 0xd8eeff, y / 30);
      }
      const d = dFloor(x, y, 6);
      if (d < 0) return cobble(x, y);
      if (d < 3) return d < 1 ? 0x5a5248 : 0x8a826e;
      // rolling flower field rows (yellow / pink / violet bands following the hills)
      const band = Math.floor((y + Math.sin(x * 0.02) * 14) / 16);
      const col = FL[((band % 3) + 3) % 3];
      const lx = (x + band * 3) % 4, ly = y % 3;
      if (ly < 2 && lx < 2) return lx === 0 && ly === 0 ? mix(col, 0xffffff, 0.35) : col;
      return pick([0x3a6a2a, 0x4a7a32, 0x5a8a3a], vnoise(x, y, 8, m.seed), x, y);
    });
  },
  props(m) {
    const g = m.g;
    // château on the hill
    const cx = F.cx;
    R(g, cx - 40, 6, 80, 22, '#3a3640');
    R(g, cx - 38, 8, 76, 20, '#e8e0d0');
    for (let x = cx - 32; x < cx + 32; x += 10) R(g, x, 14, 4, 6, '#3a5a8a');
    for (const tx of [cx - 44, cx + 40]) {
      R(g, tx, 2, 8, 26, '#e8e0d0');
      poly(g, [tx - 2, 4, tx + 4, -6, tx + 10, 4], '#3a4a7a');
    }
    poly(g, [cx - 40, 8, cx, 0, cx + 40, 8], '#3a4a7a');
    // poplar rows
    for (const x of [20, 46, 594, 620]) poplar(g, x, 92, 30, x);
    for (const x of [24, 616]) poplar(g, x, 376, 30, x + 1);
    // flower sway glints
    for (let i = 0; i < 24; i++) m.anim.glints.push({ x: Math.round(m.r.range(4, W - 4)), y: Math.round(i % 2 ? m.r.range(34, 86) : m.r.range(330, 376)), c: '#ffffff', ph: i * 2.3 });
    for (let i = 0; i < 6; i++) m.anim.pulses.push({ x: i * 110, y: 36, w: 60, h: 50, c: '#fff6c0', ph: i, spd: 0.7, a: 0.06 });
    floorLight(g, 0.12, '255,250,220');
    vignette(g, 0.2);
  },
};

// ───────────────────────── Alola beach ─────────────────────────
const alolaBeach: Design = {
  ground(m) {
    const white = sand(['#e4dcc4', '#f0e8d4', '#faf4e4'], m.seed);
    const surf = water(['#1aa0b8', '#2ac0d0', '#8aeef0', '#ffffff'], m.seed + 1, { foam: 3, waves: 2 });
    m.buf.all((x, y) => {
      const shore = 46 + Math.sin(x * 0.05) * 4 + vnoise(x, 0, 18, m.seed) * 6;
      if (y < shore) return surf(x, y, shore - y);
      if (y < shore + 6) return mix(white(x, y), 0xc8b894, 0.4);
      const d = dFloor(x, y, 6);
      if (d < 0) return white(x, y);
      if (d < 2) return 0xd8ccac;
      return white(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (const [i, [x, y, h]] of ([[26, 110, 32], [612, 120, 34], [30, 300, 30], [616, 320, 30], [120, 376, 26], [520, 376, 28]] as const).entries()) palm(g, x, y, h, 4900 + i);
    for (const [x, y] of [[90, 80], [550, 82], [80, 354], [560, 352]]) {
      blob(g, x, y - 4, 12, 7, x, '#1e5a22', 0.3);
      blob(g, x - 1, y - 6, 10, 5, x, '#3a8a34', 0.3);
      for (let k = 0; k < 6; k++) { const fx = x - 8 + hash(x, k, 2) * 16, fy = y - 9 + hash(x, k, 3) * 8; P(g, fx, fy, '#e83a5a'); P(g, fx + 1, fy, '#ff7a8a'); P(g, fx, fy + 1, '#ffd23a'); }
    }
    for (const [x, y] of [[180, 86], [460, 86], [180, 344], [460, 344]]) tiki(g, m, x, y);
    log(g, 280, 360, 36);
    log(g, 30, 200, 24);
    for (let i = 0; i < 12; i++) { const x = Math.round(m.r.range(20, W - 20)), y = Math.round(m.r.range(56, H - 6)); if (dFloor(x, y) > 8) { P(g, x, y, '#ffe8f0'); P(g, x + 1, y, '#f0b8c8'); } }
    waves(m, 0, 10, W, 48, 40, 6);
    m.anim.pulses.push({ x: 0, y: 48, w: W, h: 2, c: '#ffffff', ph: 0, spd: 1.1, a: 0.6 });
    floorLight(g, 0.14, '255,250,220');
    vignette(g, 0.18);
  },
};

// ───────────────────────── Lumiose-style plaza at night ─────────────────────────
const plaza: Design = {
  ground(m) {
    const pave = tiles(['#3a3a48', '#44445a', '#4e4e66'], m.seed, 16, { B: ['#363644', '#40404e', '#4a4a5c'], grout: '#24242e', ox: F.x0, oy: F.y0, noise: 0.05 });
    const walk = bricks(['#20202a', '#34343e', '#3a3a46', '#42424e', '#5a5a68'], m.seed + 1, 12, 6);
    m.buf.all((x, y) => {
      if (y < 30) {
        // night sky with the tall lit tower rising beyond the top edge
        const tw = Math.max(1, 3 + y * 0.7);
        if (Math.abs(x - F.cx) < tw / 2 + 2) return Math.abs(x - F.cx) < tw / 2 ? ((x + y) % 4 === 0 ? 0xffe8a0 : 0x8a6a3a) : 0x2a2030;
        return hash(x, y, 3) < 0.006 ? 0xffffff : mix(0x0a0a24, 0x2a1a3a, y / 30);
      }
      const d = dFloor(x, y);
      if (d < 0) {
        // polished paving with soft lamp reflections
        const c = pave(x, y);
        return (x + y * 2) % 53 < 2 ? mix(c, 0xffe8a0, 0.15) : c;
      }
      if (d < 3) return d < 1 ? 0x14141c : 0x8a8aa0;
      return walk(x, y);
    });
  },
  props(m) {
    const g = m.g;
    glow(m, F.cx, 10, 40, '#ffd27a', 0.3, 0.55, 0.8);
    for (let i = 0; i < 14; i++) m.anim.pulses.push({ x: F.cx - 2 + (i % 2) * 2, y: 2 + i * 2, w: 2, h: 1, c: '#ffffff', ph: i * 0.4, spd: 2, a: 0.7 });
    // café terraces with string lights
    const cafe = (x: number, y: number) => {
      for (const [ox, c] of [[0, '#c83a3a'], [26, '#3a7ac8']] as const) {
        ell(g, x + ox + 2, y + 2, 10, 4, 'rgba(0,0,0,0.3)');
        ell(g, x + ox, y - 6, 10, 5, c);
        for (let k = -8; k <= 8; k += 4) VL(g, x + ox + k, y - 10, y - 2, '#ffffff');
        R(g, x + ox - 1, y - 2, 2, 4, '#2a2a30');
        R(g, x + ox - 8, y + 2, 4, 3, '#5a3a20');
        R(g, x + ox + 4, y + 2, 4, 3, '#5a3a20');
      }
    };
    cafe(70, 76); cafe(510, 76); cafe(70, 360); cafe(510, 360);
    for (const [y0, y1] of [[36, 46], [370, 378]]) for (let x = 0; x < W; x++) {
      const y = y0 + Math.sin((x / W) * Math.PI * 6) * 3 + (y1 - y0) / 2;
      P(g, x, y, '#2a2a30');
      if (x % 12 === 0) { R(g, x - 1, y, 2, 2, '#fff2b0'); m.anim.glints.push({ x, y: Math.round(y) + 1, c: '#fff2b0', ph: x * 0.2 }); }
    }
    for (const [x, y] of [[30, 120], [610, 120], [30, 300], [610, 300], [200, 360], [440, 360]]) {
      const l = lampPost(g, x, y, 30);
      glow(m, l.x, l.y, 22, '#ffd88a', 0.3, 0.5, 1.4);
    }
    for (const [x, y] of [[140, 84], [450, 84], [140, 352], [450, 352]]) {
      R(g, x, y - 6, 40, 8, '#5a3a20');
      flowerBed(g, x, y - 12, 40, 8, ['#ff4a6a', '#ffd23a', '#ffffff'], x + y, 0.9);
    }
    floorLight(g, 0.12, '255,220,160');
    vignette(g, 0.5, 0.4, '0,0,20');
  },
};

export const OUTDOOR2: Record<string, Design> = {
  'route-1': route1,
  'nugget-bridge': nuggetBridge,
  'vermilion-harbor': harbor,
  'cycling-road': cyclingRoad,
  'cinnabar-beach': cinnabarBeach,
  'route-119': route119,
  'sootopolis-crater': sootopolis,
  'mt-chimney': mtChimney,
  'lake-verity': lakeVerity,
  'snowpoint-temple': snowpoint,
  'skyarrow-bridge': skyarrow,
  'kalos-flower-route': flowerRoute,
  'alola-beach': alolaBeach,
  'lumiose-plaza': plaza,
};
