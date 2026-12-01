// New-generation arenas (Gen 5–9): Unova League, Nimbasa Gym, Prism Tower, Mount Lanakila, Battle Tree,
// Galar Wild Area, Naranja Academy (N's Castle, Wyndon Stadium: originals.ts; Area Zero: caves.ts).

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, fieldLines, floorCracks, floorLight, impact, shimmerOn, vignette } from '../common';
import { bricks, dirt, grass, ice, marble, metal, planks, slabs, snow, tallGrass, tiles, water } from '../ground';
import { fbm, hash, hex, mix, pick, sdEllipse, sdRect, vnoise } from '../px';
import { HL, P, R, VL, banner, blob, bleachers, brazier, crystalCluster, ell, fenceH, floodlight, hedge, house, pillar, pine, poly, ring, rock, shadow, softGlow, throne, tree, tuft } from '../kit';

const SHIRTS = ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#ecf0f1', '#e67e22', '#ff6fa8'];

// ───────────────────────── Unova League (Champion's chamber) ─────────────────────────
const unovaLeague: Design = {
  ground(m) {
    const floor = marble(['#a89cc0', '#b8acd0', '#e6e0f2', '#f4f0fa', '#ffffff'], m.seed, 32, F.x0, F.y0);
    const outer = tiles(['#2c2244', '#34284e', '#3e3058'], m.seed + 1, 16, { grout: '#1a1428', noise: 0.08 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 10);
      // round chamber: the outer floor is a big ellipse of purple carpet
      const ch = sdEllipse(x, y, W / 2, H / 2 + 10, 360, 230);
      if (d < 0) {
        const r = Math.sqrt((x + 0.5 - F.cx) ** 2 + ((y + 0.5 - F.cy) * 1.5) ** 2);
        if (Math.abs(r - 150) < 1.2) return 0xd8b23a;
        return floor(x, y);
      }
      if (d < 6) return d < 1 ? 0x2a1c3a : d < 3 ? 0xf2d36a : 0x8a6a24;
      if (ch < 0) return pick([0x4a2a7a, 0x56328a, 0x623a98], 0.5 + (vnoise(x, y, 10, m.seed) - 0.5) * 0.4, x, y);
      if (ch < 4) return 0xd8b23a;
      return outer(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // ring of pillars around the chamber
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.22;
      const x = Math.round(W / 2 + Math.cos(a) * 340), y = Math.round(H / 2 + 10 + Math.sin(a) * 215);
      if (y > H - 4 || x < 10 || x > W - 10) continue;
      pillar(g, x, y, 14, 46, '#e6e0f2', { cap: '#f2d36a' });
    }
    // the Champion's seat at the top
    R(g, F.cx - 30, 54, 60, 30, '#1a1428');
    for (let i = 0; i < 3; i++) R(g, F.cx - 28 + i * 4, 76 - i * 8, 56 - i * 8, 8, i % 2 ? '#e6e0f2' : '#c8c0dc');
    throne(g, F.cx, 66, '#d8b23a', '#3a2a8a');
    for (const x of [F.cx - 56, F.cx + 56]) {
      brazier(g, x, 84, '#b08a2a');
      m.anim.flames.push({ x, y: 71, s: 4, ph: x });
      m.anim.glows.push({ x, y: 68, r: 22, c: '#ff9a3a', ph: x, spd: 6, lo: 0.25, hi: 0.4 });
    }
    m.anim.rings.push({ x: F.cx, y: F.cy, rx: 150, ry: 100, c: '#f2d36a', ph: 0 });
    m.anim.glows.push({ x: F.cx, y: F.cy, r: 60, c: '#f2e0a0', ph: 0, spd: 0.8, lo: 0.06, hi: 0.18 });
    floorLight(g, 0.12, '255,245,230');
    vignette(g, 0.6, 0.38, '10,0,30');
  },
};

// ───────────────────────── Nimbasa Gym ─────────────────────────
const nimbasaGym: Design = {
  ground(m) {
    const floor = tiles(['#22203a', '#2c2848', '#38345a'], m.seed, 26, { B: ['#1e1c34', '#282442', '#322e52'], grout: '#14122a', ox: F.x0, oy: F.y0, noise: 0.04 });
    const outer = tiles(['#0c0a18', '#121024', '#18162e'], m.seed + 1, 12, { grout: '#06050c', noise: 0.05 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) {
        // glossy reflection streaks
        if ((x - y * 0.6 + 600) % 90 < 3) return 0x46426c;
        return floor(x, y);
      }
      if (d < 4) return d < 1 ? 0x06050c : d < 3 ? 0xffe24a : 0x8a7a1a;
      // the runway catwalk from the top
      if (y < F.y0 && Math.abs(x + 0.5 - F.cx) < 22) return Math.abs(x + 0.5 - F.cx) > 19 ? 0xff4aa8 : (y % 12 < 1 ? 0x14122a : 0x2c2848);
      return outer(x, y);
    });
    fieldLines(m, '#ffe24a', { inset: 10, circle: 0, centre: false, boxes: true, alpha: 0.5, w: 1 });
  },
  props(m) {
    const g = m.g;
    // audience stands
    bleachers(g, 0, 0, F.cx - 30, 58, ['#2a2a3a', '#34344a'], 'up', m.seed, '#1a1a28', 0.75, SHIRTS);
    bleachers(g, F.cx + 30, 0, W - F.cx - 30, 58, ['#2a2a3a', '#34344a'], 'up', m.seed + 1, '#1a1a28', 0.75, SHIRTS);
    bleachers(g, 0, 352, W, 28, ['#2a2a3a', '#34344a'], 'down', m.seed + 2, '#1a1a28', 0.75, SHIRTS);
    R(g, 0, 58, W, 2, '#ffe24a');
    R(g, 0, 350, W, 2, '#ffe24a');
    // runway stage at the top + neon lamps along the catwalk
    R(g, F.cx - 36, 0, 72, 20, '#14122a');
    R(g, F.cx - 34, 2, 68, 16, '#ff4aa8');
    R(g, F.cx - 32, 4, 64, 12, '#2c2848');
    for (let y = 24; y < F.y0 - 2; y += 8) for (const x of [F.cx - 21, F.cx + 20]) m.anim.pulses.push({ x, y, w: 2, h: 3, c: '#fff6a0', ph: -y * 0.15, spd: 4, a: 0.9 });
    // chasing lights around the floor edge
    for (let i = 0; i < 26; i++) {
      m.anim.pulses.push({ x: F.x0 + i * 20, y: F.y0 - 3, w: 6, h: 2, c: '#ffffff', ph: -i * 0.5, spd: 5, a: 0.9 });
      m.anim.pulses.push({ x: F.x1 - i * 20 - 6, y: F.y1 + 1, w: 6, h: 2, c: '#ffffff', ph: -i * 0.5, spd: 5, a: 0.9 });
    }
    // spotlights
    for (const [x, y, tx, ty, c] of [[40, 70, 200, 260, '#fff6c8'], [W - 40, 70, W - 200, 260, '#fff6c8'], [F.cx, 10, F.cx, 200, '#ffb0e0'], [120, 360, 260, 200, '#b0e0ff'], [W - 120, 360, W - 260, 200, '#b0e0ff']] as const) {
      m.anim.beams.push({ x, y, tx, ty, w: 50, c, ph: x * 0.07 + y });
      m.anim.glows.push({ x, y, r: 14, c, ph: x, spd: 3, lo: 0.4, hi: 0.6 });
    }
    for (const x of [40, W - 40]) floodlight(g, x, 90, 64);
    for (let i = 0; i < 30; i++) m.anim.glints.push({ x: Math.round(m.r.range(0, W)), y: Math.round(i % 2 ? m.r.range(0, 56) : m.r.range(354, 380)), c: '#ffffff', ph: m.r.range(0, 60) });
    vignette(g, 0.55);
  },
};

// ───────────────────────── Prism Tower (Lumiose Gym) ─────────────────────────
const prismTower: Design = {
  ground(m) {
    const outer = metal(['#08101e', '#141e38', '#1a2644', '#223258', '#5a7ab0'], m.seed, 24);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) {
        // circuit board traces on a 10px lattice
        const lx = x - F.x0, ly = y - F.y0;
        const cx = Math.floor(lx / 10), cy = Math.floor(ly / 10);
        const hx = hash(cx, cy, m.seed), hy = hash(cx, cy, m.seed + 1);
        const inX = lx % 10 === 5 && hy < 0.22, inY = ly % 10 === 5 && hx < 0.22;
        if ((lx % 10 === 5 && ly % 10 === 5) && hx * hy > 0.55) return 0x8af0ff;
        if (inX || inY) return 0x3a8ab8;
        return pick([0x1e3050, 0x22365a, 0x263a60], 0.5 + (vnoise(x, y, 14, m.seed) - 0.5) * 0.5, x, y);
      }
      if (d < 5) return d < 1 ? 0x5ae0ff : d < 2 ? 0x2a6a9a : 0x0a1020;
      return outer(x, y);
    });
    // Lumiose skyline through the windows at the top
    m.buf.shade(0, 0, W, 40, (x, y) => {
      const bh = 8 + Math.floor(hash(x >> 4, 0, 9) * 26);
      if (y > 40 - bh) {
        const win = (x % 4 === 1) && (y % 4 === 1) && hash(x >> 2, y >> 2, 3) < 0.5;
        return win ? 0xffe8a0 : 0x0e1428;
      }
      return mix(0x1a1a4a, 0x3a2a6a, y / 40);
    });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 38, W, 4, '#5a7ab0');
    HL(g, 0, W, 38, '#9ac0ff');
    for (let x = 0; x < W; x += 80) VL(g, x, 0, 38, '#5a7ab0');
    // the tower's spire in the window, glowing
    poly(g, [F.cx - 10, 40, F.cx, 2, F.cx + 10, 40], '#c8d8f0');
    poly(g, [F.cx - 6, 40, F.cx, 8, F.cx + 2, 40], '#ffffff');
    m.anim.glows.push({ x: F.cx, y: 14, r: 30, c: '#ffe14a', ph: 0, spd: 1.4, lo: 0.2, hi: 0.5 });
    // generators / Tesla coils on the sides
    for (const [x, y] of [[24, 120], [24, 300], [W - 24, 120], [W - 24, 300], [24, 64], [W - 24, 64]]) {
      shadow(g, x + 4, y + 1, 10, 3);
      ell(g, x, y - 2, 10, 5, '#2a3a5a');
      R(g, x - 4, y - 24, 8, 22, '#3a4a6a');
      for (let k = 0; k < 5; k++) R(g, x - 5, y - 22 + k * 4, 10, 2, '#e3a050');
      ell(g, x, y - 26, 6, 3, '#c8d8f0');
      m.anim.sparks.push({ x, y: y - 28, r: 10, ph: x + y, c: '#bff4ff' });
      m.anim.glows.push({ x, y: y - 26, r: 18, c: '#5ae0ff', ph: y, spd: 4, lo: 0.15, hi: 0.4 });
    }
    // circuit nodes pulse
    for (let i = 0; i < 40; i++) {
      const x = Math.round(F.x0 + 5 + Math.floor(m.r.range(0, 52)) * 10), y = Math.round(F.y0 + 5 + Math.floor(m.r.range(0, 22)) * 10);
      m.anim.pulses.push({ x: x - 1, y: y - 1, w: 3, h: 3, c: '#bff4ff', ph: i * 0.7, spd: 2, a: 0.8 });
    }
    for (let i = 0; i < 20; i++) m.anim.pulses.push({ x: F.x0 + i * 26, y: F.y0 - 4, w: 10, h: 1, c: '#bff4ff', ph: -i * 0.4, spd: 3, a: 0.8 });
    vignette(g, 0.55, 0.4, '0,10,40');
  },
};

// ───────────────────────── Mount Lanakila ─────────────────────────
const lanakila: Design = {
  ground(m) {
    const field = snow(['#a8c4dc', '#c4dae8', '#dae8f4', '#f2f8fc'], m.seed);
    const stone = tiles(['#b8c4d0', '#c8d4e0', '#d8e2ec'], m.seed + 1, 26, { grout: '#8a98a8', ox: F.x0, oy: F.y0, noise: 0.05 });
    m.buf.all((x, y) => {
      // tropical sky + sea beyond the summit edge
      const edge = 26 + Math.sin(x * 0.04) * 4 + (vnoise(x, 0, 30, m.seed) - 0.5) * 10;
      if (y < edge - 6) {
        if (y < 14) return pick([0x5ac8f0, 0x7ad8f8, 0x9ae4ff], y / 14 + (vnoise(x, y, 20, m.seed + 3) > 0.62 ? 0.8 : 0), x, y);
        return pick([0x1a9ab0, 0x2ab0c0, 0x5ad0d8], 0.5 + Math.sin(x * 0.3 + y) * 0.3, x, y);
      }
      if (y < edge) return pick([0x6a7a90, 0x8a9aae], (edge - y) / 6, x, y);
      const d = dFloor(x, y, 6);
      if (d < 0) {
        return stone(x, y);
      }
      if (d < 6) return d < 2 ? 0xffffff : d < 4 ? 0xe2ecf6 : 0x9aaecc;
      return field(x, y);
    });
  },
  props(m) {
    const g = m.g;
    for (const [i, [x, y, s]] of ([[30, 80, 8], [600, 76, 9], [20, 180, 7], [620, 200, 8], [40, 300, 8], [610, 330, 9], [140, 366, 7], [480, 370, 7], [300, 374, 5]] as const).entries()) {
      crystalCluster(g, x, y, s, '#9fe8ff', 60 + i);
      m.anim.glints.push({ x, y: y - s * 1.6, c: '#ffffff', ph: i * 1.7 });
    }
    for (const [i, [x, y, s]] of ([[90, 60, 9], [540, 62, 10], [70, 350, 9], [570, 352, 8]] as const).entries()) rock(g, x, y, s, s * 0.75, '#6a7a90', i, { snow: true });
    // clouds over the sea
    for (const [x, y] of [[80, 8], [260, 4], [470, 10]]) {
      ell(g, x, y, 16, 4, '#ffffff');
      ell(g, x + 10, y - 2, 10, 3, '#ffffff');
    }
    shimmerOn(m, 30, (x, y) => y > 14 && y < 20, '#ffffff', { x0: 0, y0: 12, x1: W, y1: 22 });
    m.anim.fog.push({ y: 40, h: 30, c: '#ffffff', a: 0.14, spd: 12, n: 6 });
    floorLight(g, 0.1, '255,250,230');
    vignette(g, 0.3, 0.45, '20,40,70');
  },
};

// ───────────────────────── Battle Tree ─────────────────────────
const battleTree: Design = {
  ground(m) {
    const deck = planks(['#5a3e22', '#b8a07a', '#c8b08a', '#d8c29c'], m.seed, 8, F.x0, F.y0, true);
    const lawn = grass(['#2c5a2e', '#36683a', '#427844', '#6a9a5a'], m.seed + 1, { tufts: 0.3 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) return deck(x, y);
      if (d < 6) return d < 1 ? 0x3a2410 : d < 3 ? 0x8a6a42 : 0x5a3e22;
      // dappled canopy shade
      const sh = fbm(x, y, 26, m.seed + 4);
      const c = lawn(x, y);
      return sh > 0.55 ? mix(c, 0x0a1a0a, 0.35) : c;
    });
  },
  props(m) {
    const g = m.g;
    // the giant trunk at the top centre with roots spreading out
    const cx = F.cx;
    const root = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const x = x0 + (x1 - x0) * t + Math.sin(t * 6) * 3, y = y0 + (y1 - y0) * t;
        const ww = Math.max(2, w * (1 - t * 0.8));
        R(g, x - ww / 2 + 2, y + 2, ww, 2, 'rgba(0,0,0,0.3)');
        R(g, x - ww / 2, y, ww, 2, '#4a2e1a');
        R(g, x - ww / 2, y, ww * 0.4, 1, '#7a5432');
      }
    };
    for (const [x1, y1, w] of [[60, 90, 12], [170, 92, 10], [470, 92, 10], [590, 86, 12], [16, 40, 10], [624, 44, 10]] as const) root(cx + (x1 < cx ? -50 : 50), 44, x1, y1, w);
    // giant trunk: bark-textured mass with a lit left side and a hollow doorway
    blob(g, cx, 18, 70, 42, 9, '#1e1008', 0.12);
    blob(g, cx, 16, 68, 40, 9, '#4a2e18', 0.12);
    blob(g, cx - 14, 12, 46, 34, 9, '#6a4426', 0.15);
    blob(g, cx - 34, 8, 18, 26, 10, '#8a5c34', 0.2);
    for (let x = cx - 64; x < cx + 64; x += 5) {
      const top = 18 - Math.sqrt(Math.max(0, 1 - ((x - cx) / 68) ** 2)) * 40;
      for (let y = Math.max(0, Math.round(top) + 3); y < 54 - Math.abs(x - cx) * 0.2; y += 2) if (hash(x, y, 4) < 0.55) P(g, x + ((y >> 2) & 1), y, '#2a180c');
    }
    blob(g, cx, 44, 16, 14, 12, '#140a04', 0.1);
    blob(g, cx, 46, 13, 11, 12, '#2a1a0a', 0.1);
    m.anim.glows.push({ x: cx, y: 34, r: 24, c: '#ffd27a', ph: 0, spd: 0.8, lo: 0.2, hi: 0.4 });
    // railing around the deck
    fenceH(g, F.x0 - 4, F.cx - 30, F.y0 - 6, '#8a6a42', 12);
    fenceH(g, F.cx + 30, F.x1 + 4, F.y0 - 6, '#8a6a42', 12);
    // lanterns on posts
    for (const [x, y] of [[40, 110], [600, 110], [40, 300], [600, 300], [180, 360], [460, 360], [200, 72], [440, 72]]) {
      shadow(g, x + 3, y + 1, 5, 2);
      R(g, x - 1, y - 18, 2, 18, '#3a2414');
      R(g, x - 4, y - 24, 8, 7, '#2a1a0a');
      R(g, x - 3, y - 23, 6, 5, '#ffd27a');
      m.anim.glows.push({ x, y: y - 20, r: 16, c: '#ffc860', ph: x + y, spd: 2.5, lo: 0.3, hi: 0.5 });
    }
    // canopy in the foreground at the top corners
    for (const [i, [x, y, s]] of ([[-6, 30, 26], [646, 30, 26], [30, 0, 22], [610, 0, 22]] as const).entries())
      tree(m.fg, x, y, s, { leaf: ['#2a6a32', '#327a3a'][i % 2], trunk: '#4a2e1a' }, 500 + i, 'canopy');
    m.useFg();
    for (const [i, [x, y]] of ([[80, 200], [560, 210], [260, 70], [380, 74]] as const).entries()) tuft(g, x, y, '#427844');
    for (let i = 0; i < 12; i++) m.anim.pulses.push({ x: Math.round(m.r.range(F.x0, F.x1 - 20)), y: Math.round(m.r.range(F.y0, F.y1 - 10)), w: 16, h: 8, c: '#fff6c0', ph: i, spd: 0.6, a: 0.06 });
    vignette(g, 0.45, 0.4, '0,20,0');
  },
};

// ───────────────────────── Galar Wild Area ─────────────────────────
const wildArea: Design = {
  ground(m) {
    const plains = grass(['#467c38', '#528c40', '#5e9a4a', '#8ac470'], m.seed, { tufts: 0.3 });
    const field = grass(['#7aa850', '#8ab85a', '#9ac86a', '#c0e090'], m.seed + 1, { tufts: 0.1 });
    const tall = tallGrass(['#1e4a1a', '#3a7a2a', '#4e9638', '#7ac458'], m.seed + 2);
    const path = dirt(['#9a7a4a', '#aa8a58', '#ba9a68', '#d8bc8c'], m.seed + 3, 0.01);
    m.buf.all((x, y) => {
      // distant sky + Hammerlocke on the horizon
      if (y < 22) {
        const castle = 22 - (Math.abs(x - 470) < 60 ? 14 + (Math.abs(x - 470) < 10 ? 6 : 0) + ((x >> 3) & 1) * 2 : 4 + Math.sin(x * 0.05) * 2);
        if (y > castle) return Math.abs(x - 470) < 60 ? 0x7a7a8a : 0x6a8a6a;
        return mix(0x8ac8f0, 0xd8eef8, y / 22);
      }
      const d = dFloor(x, y, 8);
      if (d < 0) return field(x, y);
      if (d < 8) return d < 1 ? 0x6a5a30 : path(x, y);
      if (fbm(x, y, 30, m.seed + 5) > 0.57 && d > 20) return tall(x, y);
      return plains(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // the Max Raid den: stone ring with a red-pink beam of light
    const rx = 560, ry = 52;
    ell(g, rx + 3, ry + 3, 22, 9, 'rgba(0,0,0,0.3)');
    ell(g, rx, ry, 22, 9, '#5a5a62');
    ell(g, rx, ry - 1, 20, 7, '#8a8a92');
    ell(g, rx, ry, 14, 5, '#2a0a1a');
    ell(g, rx, ry, 10, 3, '#ff3a7a');
    for (let k = 0; k < 6; k++) rock(g, rx + Math.cos(k) * 20, ry + Math.sin(k) * 8, 4, 3, '#8a8a92', 700 + k, { shadow: false });
    m.anim.glows.push({ x: rx, y: ry - 10, r: 40, c: '#ff3a7a', ph: 0, spd: 1.6, lo: 0.3, hi: 0.6 });
    m.anim.beams.push({ x: rx, y: ry, tx: rx, ty: 0, w: 10, c: '#ff5aa0', ph: 0 });
    m.anim.pulses.push({ x: rx - 4, y: 0, w: 8, h: ry, c: '#ff8ac0', ph: 0, spd: 2, a: 0.3 });
    // trees, berry tree, rocks, a tent camp
    for (const [i, [x, y, s]] of ([[30, 70, 13], [130, 54, 11], [610, 110, 12], [24, 200, 11], [620, 260, 12], [40, 350, 13], [600, 356, 12], [330, 370, 9]] as const).entries()) tree(g, x, y, s, { leaf: '#3a7a32', trunk: '#5a3a1e' }, 800 + i);
    for (const [x, y] of [[124, 52], [136, 46], [128, 40]]) { P(g, x, y, '#e83838'); P(g, x + 1, y, '#ff8a8a'); }
    for (const [i, [x, y, s]] of ([[220, 60, 8], [400, 58, 7], [34, 250, 7], [608, 300, 6], [200, 368, 7]] as const).entries()) rock(g, x, y, s, s * 0.75, '#8a8a7a', 820 + i);
    // camp tent
    poly(g, [420, 362, 436, 340, 452, 362], '#1a1a2a');
    poly(g, [421, 361, 436, 342, 451, 361], '#e8682a');
    poly(g, [432, 361, 436, 350, 440, 361], '#3a1a0a');
    R(g, 456, 358, 4, 4, '#5a3a1e');
    m.anim.flames.push({ x: 458, y: 358, s: 2, ph: 0 });
    for (let i = 0; i < 20; i++) {
      const x = m.r.range(10, W - 10), y = m.r.range(30, H - 6);
      if (dFloor(x, y) > 12) tuft(g, x, y, '#467c38');
    }
    m.anim.fog.push({ y: 22, h: 14, c: '#d8eef8', a: 0.25, spd: 6, n: 5 });
    floorLight(g, 0.1, '255,250,220');
    vignette(g, 0.25);
  },
};

// ───────────────────────── Naranja / Uva Academy plaza ─────────────────────────
const academy: Design = {
  ground(m) {
    const plaza = tiles(['#c8a07a', '#d8b08a', '#e4c09a'], m.seed, 14, { B: ['#c09670', '#d0a880', '#dcb890'], grout: '#a8805a', noise: 0.08 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) {
        // Paldea court: terracotta with lighter inner court
        const inner = sdRect(x, y, { x0: F.x0 + 14, y0: F.y0 + 14, x1: F.x1 - 14, y1: F.y1 - 14 }, 6) < 0;
        const c = pick(inner ? [0xd87a48, 0xe08a58, 0xe89a68] : [0xb85a32, 0xc86a3a, 0xd47a48], 0.5 + (vnoise(x, y, 10, m.seed) - 0.5) * 0.4, x, y, 0.4);
        return c;
      }
      if (d < 5) return d < 2 ? 0xffffff : 0x8a5a3a;
      // grand stairs up to the academy
      if (y < 70 && y > 40 && Math.abs(x - F.cx) < 120) return ((y - 40) % 5 === 0) ? 0x9a8a7a : (y - 40) % 5 === 1 ? 0xf4ece0 : 0xd8cebe;
      return plaza(x, y);
    });
    fieldLines(m, '#ffffff', { inset: 14, circle: 0, centre: false, boxes: true, alpha: 0.9 });
  },
  props(m) {
    const g = m.g;
    // academy facade at the top
    R(g, 120, 0, 400, 42, '#3a2a20');
    R(g, 122, 0, 396, 40, '#f4ece0');
    R(g, 122, 0, 396, 6, '#e8682a');
    R(g, 122, 6, 396, 2, '#a83a1a');
    for (let x = 134; x < 510; x += 26) {
      if (Math.abs(x + 6 - F.cx) < 30) continue;
      R(g, x, 14, 12, 18, '#3a5a8a');
      R(g, x + 1, 15, 10, 6, '#8ad0ff');
      VL(g, x + 6, 14, 31, '#f4ece0');
    }
    // clock + doors
    ell(g, F.cx, 16, 10, 10, '#3a2a20');
    ell(g, F.cx, 16, 9, 9, '#f8f0d8');
    VL(g, F.cx, 9, 16, '#3a2a20');
    HL(g, F.cx, F.cx + 5, 16, '#3a2a20');
    R(g, F.cx - 14, 28, 28, 12, '#5a3a20');
    R(g, F.cx - 13, 29, 12, 11, '#8a5a30');
    R(g, F.cx + 1, 29, 12, 11, '#8a5a30');
    banner(g, 140, 8, 12, 26, '#e8682a', 'stripe');
    banner(g, 488, 8, 12, 26, '#8a3ac8', 'stripe');
    // planters with palms, benches, fountains
    for (const [x, y] of [[40, 90], [600, 90], [40, 340], [600, 340]]) {
      R(g, x - 12, y - 6, 24, 10, '#8a6a4a');
      R(g, x - 11, y - 6, 22, 3, '#3a7a32');
      tree(g, x, y - 4, 10, { leaf: '#3a9a3a', trunk: '#8a6a3a' }, x + y);
    }
    for (const [x, y] of [[30, 214], [610, 214]]) {
      ell(g, x + 2, y + 2, 20, 12, 'rgba(0,0,0,0.3)');
      ell(g, x, y, 20, 12, '#d8cebe');
      ell(g, x, y, 17, 10, '#4aa8e0');
      ell(g, x, y - 1, 4, 3, '#d8cebe');
      shimmerOn(m, 8, (px, py) => sdEllipse(px, py, x, y, 15, 8) < 0, '#ffffff');
      m.anim.ripples.push({ x, y, r: 10, ph: x * 0.01, c: '#ffffff' });
    }
    for (const x of [140, 460]) {
      R(g, x, 360, 40, 6, '#5a3a20');
      R(g, x, 360, 40, 2, '#a8784a');
    }
    floorLight(g, 0.12, '255,240,210');
    vignette(g, 0.25);
  },
};

export const NEWGEN: Record<string, Design> = {
  'unova-league': unovaLeague,
  'nimbasa-gym': nimbasaGym,
  'prism-tower': prismTower,
  'mount-lanakila': lanakila,
  'battle-tree': battleTree,
  'wild-area': wildArea,
  'mesagoza-academy': academy,
};
