// Kanto gym interiors.

import type { Design, MapCtx } from '../core';
import { F, FR, H, W, dFloor, fieldLines, floorCracks, floorLight, impact, sample, shimmerOn, vignette } from '../common';
import { bricks, caveRock, dirt, flat, grass, hazard, metal, planks, slabs, tiles, water } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise } from '../px';
import {
  HL, P, R, VL, banner, brazier, crystalCluster, ell, flowerBed, generator, hedge, machine, pillar, poly, polyO, ring, rock, shadow, sign, softGlow, stamp, statue, trashcan, tree, wallBand,
} from '../kit';

/** Back wall band at the top of a gym: wall face from y=0 to y=h with skirting. */
function backWall(m: MapCtx, h: number, face: string[], seed: number, kind: 'tile' | 'brick' | 'wood' | 'panel' = 'tile') {
  const sh = kind === 'brick' ? bricks(face, seed, 16, 8) : kind === 'wood' ? planks(face, seed, 8, 0, 0, true) : kind === 'panel' ? metal(face, seed, 24) : tiles(face.slice(1, 4), seed, 12, { grout: face[0], noise: 0.05 });
  const sk = hex(face[0]);
  m.buf.shade(0, 0, W, h, (x, y) => (y >= h - 3 ? (y === h - 3 ? hex(face[3]) : sk) : sh(x, y)));
}

// ───────────────────────── Cerulean Gym ─────────────────────────
const CG = {
  deck: ['#c9d6e2', '#e8eef4', '#f6f9fc'],
  grout: '#a8bccc',
  pool: ['#1d6fd6', '#2f8fec', '#86d4ff', '#eaf8ff'],
  plat: ['#7cc4e4', '#94d2ee', '#b4e2f6'],
  platB: ['#6ab6dc', '#84c8e8', '#a2d8f0'],
};
const poolRect = { x0: F.x0 - 36, y0: F.y0 - 16, x1: F.x1 + 36, y1: F.y1 + 16 };
const ceruleanGym: Design = {
  ground(m) {
    const deck = tiles(CG.deck, m.seed, 16, { grout: CG.grout, noise: 0.08 });
    const plat = tiles(CG.plat, m.seed + 1, 20, { B: CG.platB, grout: '#5aa2c8', ox: F.x0, oy: F.y0, noise: 0.06 });
    const wat = water(CG.pool, m.seed, { foam: 1.2, waves: 1.6 });
    const wallTop = 46;
    m.buf.all((x, y) => {
      const df = dFloor(x, y, 4);
      if (df < -3) return plat(x, y);
      if (df < 0) return df < -2 ? 0xffffff : df < -1 ? 0xe2f2fa : 0x4a8ab0;
      const dp = sdRect(x, y, poolRect, 10);
      if (dp < -1) {
        // far (top) pool wall is visible in the 3/4 view
        if (y < poolRect.y0 + 5 && dp > -6) return ((x >> 3) & 1) ^ ((y >> 2) & 1) ? 0x1858b4 : 0x1d64c2;
        return wat(x, y, Math.min(-dp, df));
      }
      if (dp < 3) return dp < 0 ? 0x5a8aa8 : dp < 1.5 ? 0xffffff : 0xd6e6f0;
      if (y < wallTop) return -1;
      return deck(x, y);
    });
    // back wall: pale tiles with a band of tall windows
    backWall(m, 46, ['#7a9ab4', '#c8d8e6', '#dae6f0', '#eef4f8'], m.seed);
    m.buf.shade(0, 4, W, 34, (x, y) => {
      const lx = x % 40;
      if (lx < 4 || lx > 35) return -1;
      if (lx === 4 || lx === 35 || y === 4 || y === 33) return 0x7a9ab4;
      if (lx === 20 || y === 18) return 0xf4f8fc;
      const sky = y < 14 ? 0x8fd0ff : 0xb4e2ff;
      return (x + y * 2) % 23 < 2 ? 0xe8f8ff : sky;
    });
    fieldLines(m, '#ffffff', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.85 });
  },
  props(m) {
    const g = m.g;
    // wall: blue trim + Cascade badge emblem
    R(g, 0, 36, W, 3, '#2f8fec');
    HL(g, 0, W, 36, '#86d4ff');
    R(g, 0, 46, W, 2, 'rgba(20,40,80,0.25)');
    const bx = F.cx, by = 20;
    ell(g, bx, by, 15, 15, '#1d4f9a');
    ell(g, bx, by, 13, 13, '#e8f4ff');
    poly(g, [bx, by - 10, bx + 7, by + 2, bx + 6, by + 6, bx, by + 9, bx - 6, by + 6, bx - 7, by + 2], '#2f8fec');
    poly(g, [bx - 1, by - 6, bx - 4, by + 2, bx - 2, by + 5, bx - 1, by + 1], '#bfe8ff');
    // pool lane ropes in the side lanes + ladders
    for (const lx of [F.x0 - 18, F.x1 + 18]) {
      for (let y = poolRect.y0 + 6; y < poolRect.y1 - 4; y += 4) {
        const c = Math.floor(y / 4) % 4 < 2 ? '#e83838' : '#ffffff';
        R(g, lx - 1, y, 3, 3, '#183a70');
        R(g, lx - 1, y, 2, 2, c);
      }
    }
    for (const [lx, ly] of [[poolRect.x0 + 2, 130], [poolRect.x0 + 2, 290], [poolRect.x1 - 6, 130], [poolRect.x1 - 6, 290]]) {
      R(g, lx, ly, 4, 12, '#5a6a7a');
      R(g, lx + 1, ly, 2, 12, '#c8d4e0');
      for (let k = 2; k < 12; k += 4) HL(g, lx, lx + 3, ly + k, '#eef4fa');
    }
    // diving board at the top centre
    R(g, F.cx - 6, 50, 13, 20, '#3a5068');
    R(g, F.cx - 5, 50, 11, 30, '#f2f6fa');
    R(g, F.cx - 5, 50, 11, 2, '#ffffff');
    R(g, F.cx - 5, 78, 11, 2, '#b0c4d4');
    R(g, F.cx + 6, 52, 2, 28, 'rgba(10,30,60,0.3)');
    // poolside decor: palms in pots, float rings, a beach ball
    for (const [x, y] of [[22, 66], [618, 66], [24, 350], [616, 350]] as const) {
      shadow(g, x + 3, y + 1, 7, 2);
      R(g, x - 5, y - 8, 10, 9, '#a85a2a');
      R(g, x - 5, y - 8, 10, 2, '#d8884a');
      tree(g, x, y - 8, 8, { leaf: '#3fae4a', trunk: '#8a5a2a' }, x + y);
    }
    const ringAt = (x: number, y: number, c: string) => {
      shadow(g, x + 2, y + 2, 7, 3);
      ell(g, x, y, 7, 4, '#1a1a2a');
      ell(g, x, y, 6, 3, c);
      ell(g, x, y, 3, 1, '#c8e4f4');
      for (let i = -6; i <= 6; i += 4) R(g, x + i, y - 3, 2, 6, '#ffffff');
      ell(g, x, y, 3, 1, '#9ad0ee');
    };
    ringAt(96, 60, '#ff6a3a');
    ringAt(548, 360, '#ffd23a');
    ringAt(poolRect.x0 + 18, 250, '#ff5a8a');
    ell(g, 60, 360, 5, 5, '#1a1a2a');
    ell(g, 60, 360, 4, 4, '#ffffff');
    R(g, 56, 358, 4, 4, '#e83838');
    R(g, 60, 360, 4, 4, '#2f8fec');
    // entrance: mat + statues
    R(g, F.cx - 22, 366, 44, 14, '#2f6fb8');
    R(g, F.cx - 20, 368, 40, 12, '#3f86d4');
    statue(g, F.cx - 34, 376);
    statue(g, F.cx + 34, 376);
    // light from the windows
    for (let i = 0; i < 16; i++) m.anim.pulses.push({ x: i * 40 + 6, y: 6, w: 28, h: 26, c: '#ffffff', ph: i * 0.7, spd: 0.5, a: 0.08 });
    shimmerOn(m, 110, (x, y) => sdRect(x, y, poolRect, 10) < -3 && dFloor(x, y, 4) > 3 && y > poolRect.y0 + 6, '#ffffff');
    for (const [x, y] of [[F.x0 - 20, 160], [F.x1 + 20, 250], [F.x0 - 22, 300], [F.x1 + 16, 120], [200, F.y1 + 9], [460, F.y0 - 9]]) m.anim.ripples.push({ x, y, r: 12, ph: hash(x, y, 1), c: '#eaf8ff' });
    floorLight(g, 0.1);
    vignette(g, 0.3);
  },
};

// ───────────────────────── shared gym bits ─────────────────────────
/** Badge emblem plaque on a back wall. */
function plaque(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: string, draw: () => void) {
  const f = ramp(frame);
  ell(g, cx + 2, cy + 2, r + 2, r + 2, 'rgba(0,0,0,0.35)');
  ell(g, cx, cy, r + 2, r + 2, f.o);
  ell(g, cx, cy, r + 1, r + 1, f.m);
  ell(g, cx - 1, cy - 1, r, r, f.l);
  ell(g, cx, cy, r - 1, r - 1, f.d);
  draw();
}
/** Wall torch / sconce with a flickering flame. */
function sconce(m: MapCtx, x: number, y: number, hue: 'fire' | 'blue' | 'purple' = 'fire') {
  R(m.g, x - 2, y, 5, 3, '#3a3030');
  R(m.g, x - 1, y + 3, 3, 4, '#5a4a40');
  m.anim.flames.push({ x, y, s: 3, ph: x * 0.37 + y, hue });
  m.anim.glows.push({ x, y: y - 3, r: 20, c: hue === 'fire' ? '#ff9a3a' : hue === 'blue' ? '#4aa8ff' : '#b04aff', ph: x, spd: 5, lo: 0.25, hi: 0.4 });
}
function pottedPlant(g: CanvasRenderingContext2D, x: number, y: number, leaf = '#3fae4a') {
  shadow(g, x + 3, y + 1, 7, 2);
  R(g, x - 5, y - 8, 10, 9, '#6a3a1a');
  R(g, x - 4, y - 8, 8, 8, '#a85a2a');
  R(g, x - 4, y - 8, 8, 2, '#d8884a');
  tree(g, x, y - 8, 7, { leaf, trunk: '#6a4a2a' }, x * 3 + y);
}

// ───────────────────────── Pewter Gym ─────────────────────────
const pewterGym: Design = {
  ground(m) {
    const rockG = dirt(['#5c4430', '#6e5238', '#7e6044', '#a8906c'], m.seed, 0.02);
    const floor = dirt(['#8c6a48', '#9c7a56', '#ae8c66', '#d0b48c'], m.seed + 1, 0.008);
    const edge = slabs(['#3a2a1e', '#7a7468', '#8a8478', '#9c968a', '#b8b2a4'], m.seed + 2, 9, { speckle: 0 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 3);
      if (d < 0) return floor(x, y);
      if (d < 7) return edge(x, y);
      return rockG(x, y);
    });
    backWall(m, 40, ['#3a2a1e', '#6e5640', '#806448', '#987a5a', '#b09474'], m.seed, 'brick');
  },
  props(m) {
    const g = m.g;
    R(g, 0, 40, W, 3, 'rgba(0,0,0,0.3)');
    plaque(g, F.cx, 19, 13, '#d8b23a', () => {
      poly(g, [F.cx - 6, 19, F.cx - 3, 13, F.cx + 3, 13, F.cx + 6, 19, F.cx + 3, 25, F.cx - 3, 25], '#8a8e98');
      poly(g, [F.cx - 5, 19, F.cx - 3, 14, F.cx, 14, F.cx - 2, 19], '#c8ccd4');
    });
    for (const x of [60, 160, 480, 580]) sconce(m, x, 22);
    floorCracks(m, 12, '#6e5238', '#c0a07a', [4, 9]);
    for (let i = 0; i < 26; i++) {
      const x = m.r.range(F.x0 + 8, F.x1 - 8), y = m.r.range(F.y0 + 8, F.y1 - 8);
      R(g, x, y, 2, 1, '#c8aa84');
      P(g, x, y + 1, '#6e5238');
    }
    // big boulder formations around the edge
    const bs: [number, number, number][] = [[24, 60, 13], [70, 54, 9], [130, 62, 8], [520, 58, 10], [600, 64, 14], [18, 170, 9], [24, 250, 11], [620, 150, 10], [614, 260, 12], [40, 340, 12], [110, 362, 9], [200, 372, 8], [440, 372, 8], [530, 360, 10], [610, 352, 13]];
    for (const [i, [x, y, s]] of bs.entries()) rock(g, x, y, s, s * 0.78, '#8a8070', i * 5 + 3, { crack: s > 10 });
    for (const [x, y] of [[96, 70], [560, 360], [150, 352], [598, 214]]) {
      rock(g, x, y, 4, 3, '#9a9080', x);
      rock(g, x + 7, y + 2, 3, 2, '#9a9080', y);
    }
    // a rocky platform with Onix-grey stalagmites at the top centre
    rock(g, F.cx - 60, 66, 9, 7, '#8a8070', 91);
    rock(g, F.cx + 60, 66, 9, 7, '#8a8070', 92);
    statue(g, F.cx - 36, 376);
    statue(g, F.cx + 36, 376);
    R(g, F.cx - 18, 368, 36, 12, '#5c4430');
    R(g, F.cx - 16, 370, 32, 10, '#7e6044');
    vignette(g, 0.45);
  },
};

// ───────────────────────── Vermilion Gym ─────────────────────────
const vermilionGym: Design = {
  ground(m) {
    const plate = metal(['#2a2e36', '#4a505c', '#565c68', '#666c78', '#9aa2b0'], m.seed, 16);
    const floor = tiles(['#a09a70', '#b0aa80', '#c4be94'], m.seed + 1, 20, { B: ['#9a9468', '#aaa478', '#bcb68c'], grout: '#6e6a4a', ox: F.x0, oy: F.y0, noise: 0.08 });
    const stripe = hazard('#f2c230', '#26221c', 4);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 6) return d < 1 || d >= 5 ? 0x1a1a1a : stripe(x, y);
      return plate(x, y);
    });
    backWall(m, 42, ['#22262e', '#3c424e', '#4a505c', '#5a6070', '#7a8090'], m.seed, 'panel');
  },
  props(m) {
    const g = m.g;
    plaque(g, F.cx, 20, 13, '#d8b23a', () => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        poly(g, [F.cx, 20, F.cx + Math.cos(a) * 9, 20 + Math.sin(a) * 9, F.cx + Math.cos(a + 0.4) * 5, 20 + Math.sin(a + 0.4) * 5], i % 2 ? '#f2c230' : '#ffe98a');
      }
      ell(g, F.cx, 20, 2, 2, '#fff');
    });
    // electric gate across the top: two pylons + a crackling beam
    for (const x of [F.cx - 90, F.cx + 90]) {
      R(g, x - 4, 46, 8, 26, '#26221c');
      R(g, x - 3, 47, 6, 24, '#5a6070');
      R(g, x - 3, 47, 2, 24, '#8a92a0');
      ell(g, x, 47, 4, 3, '#ffe14a');
      m.anim.glows.push({ x, y: 47, r: 12, c: '#ffe14a', ph: x, spd: 9, lo: 0.4, hi: 0.8 });
    }
    for (let x = F.cx - 86; x < F.cx + 86; x += 12) m.anim.sparks.push({ x, y: 48, r: 10, ph: x * 0.13, c: '#fff6a0' });
    m.anim.pulses.push({ x: F.cx - 86, y: 47, w: 172, h: 2, c: '#ffe14a', ph: 0, spd: 11, a: 0.8 });
    // the trash-can puzzle along both sides
    for (const x of [14, 36, 604, 626]) for (let y = 104; y <= 320; y += 27) trashcan(g, x, y);
    // generators in the corners + cables
    generator(g, 6, 50, 30, 22);
    generator(g, W - 36, 50, 30, 22);
    generator(g, 6, 344, 30, 22);
    generator(g, W - 36, 344, 30, 22);
    for (const [x, y] of [[21, 54], [W - 21, 54], [21, 348], [W - 21, 348]]) {
      m.anim.sparks.push({ x, y: y - 8, r: 7, ph: x + y, c: '#ffe14a' });
      m.anim.glows.push({ x, y: y + 4, r: 14, c: '#ffe14a', ph: y, spd: 3, lo: 0.1, hi: 0.25 });
    }
    for (const y of [86, 334]) { R(g, 40, y, W - 80, 2, '#1a1a1a'); HL(g, 40, W - 41, y, '#3a3a3a'); }
    statue(g, F.cx - 36, 376);
    statue(g, F.cx + 36, 376);
    floorLight(g, 0.08, '255,240,160');
    vignette(g, 0.45);
  },
};

// ───────────────────────── Celadon Gym ─────────────────────────
const celadonGym: Design = {
  ground(m) {
    const lawn = grass(['#3e8a3a', '#4f9e44', '#62b252', '#8ad070'], m.seed, { tufts: 0.35 });
    const field = grass(['#58aa48', '#66ba54', '#76c862', '#9ade80'], m.seed + 1, { stripes: 20, tufts: 0.1 });
    const path = slabs(['#8a8070', '#c8bea8', '#d6ccb6', '#e2d8c4', '#f0e8d8'], m.seed + 2, 10, { speckle: 0.02 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) {
        const chk = (Math.floor((x - F.x0) / 26) + Math.floor((y - F.y0) / 26)) & 1;
        const c = field(x, y);
        return chk ? mix(c, 0xffffff, 0.06) : c;
      }
      if (d < 4) return path(x, y);
      // stone path from the entrance
      if (y > F.y1 && Math.abs(x - F.cx) < 16) return path(x, y);
      return lawn(x, y);
    });
    // greenhouse glass wall
    m.buf.shade(0, 0, W, 44, (x, y) => {
      const lx = x % 32, ly = y % 22;
      if (lx < 2 || ly < 2) return lx === 0 || ly === 0 ? 0xc8d8c8 : 0xffffff;
      const sky = mix(0xbfe8d0, 0x88c8a8, y / 44);
      return (x - y * 2) % 37 < 3 ? 0xe8fff0 : sky;
    });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 42, W, 4, '#5a6a5a');
    HL(g, 0, W, 42, '#a8b8a8');
    // vines on the glass
    for (let x = 6; x < W; x += 47) for (let y = 2; y < 40; y += 2) if (hash(x, y, 5) < 0.6) P(g, x + Math.round(Math.sin(y * 0.4 + x) * 2), y, hash(x, y, 6) < 0.5 ? '#3e8a3a' : '#62b252');
    // hedges framing the field (broken at the trainer ends)
    hedge(g, F.x0 + 16, F.y0 - 15, 180, 9, '#3a8a3a', 1);
    hedge(g, F.x1 - 196, F.y0 - 15, 180, 9, '#3a8a3a', 2);
    hedge(g, F.x0 + 16, F.y1 + 7, 200, 9, '#3a8a3a', 3);
    hedge(g, F.x1 - 216, F.y1 + 7, 200, 9, '#3a8a3a', 4);
    // flower beds
    const cols = ['#ff6fa8', '#ffd23a', '#ffffff', '#ff4a4a', '#c88aff'];
    flowerBed(g, 6, 50, 48, 40, cols, 1, 0.75);
    flowerBed(g, W - 54, 50, 48, 40, cols, 2, 0.75);
    flowerBed(g, 6, 300, 48, 40, cols, 3, 0.75);
    flowerBed(g, W - 54, 300, 48, 40, cols, 4, 0.75);
    flowerBed(g, 100, 352, 160, 22, cols, 5, 0.6);
    flowerBed(g, 380, 352, 160, 22, cols, 6, 0.6);
    flowerBed(g, 4, 120, 46, 160, cols, 7, 0.35);
    flowerBed(g, W - 50, 120, 46, 160, cols, 8, 0.35);
    // little trees + Erika's lily pond
    tree(g, 22, 120, 11, { leaf: '#4aa24a', trunk: '#7a4a2a' }, 11);
    tree(g, 618, 120, 11, { leaf: '#4aa24a', trunk: '#7a4a2a' }, 12);
    for (const [x, y] of [[30, 230], [610, 230]]) {
      ell(g, x, y, 20, 12, '#3a6a3a');
      ell(g, x, y, 18, 10, '#4a9ad0');
      ell(g, x - 3, y - 2, 12, 5, '#6ab8e8');
      ell(g, x + 7, y + 3, 3, 2, '#4aa24a');
      ell(g, x - 8, y + 4, 2, 1, '#4aa24a');
      flower(g, x + 7, y + 2, '#ffb3d9');
      m.anim.ripples.push({ x, y, r: 10, ph: x * 0.01, c: '#d8f4ff' });
    }
    statue(g, F.cx - 34, 376);
    statue(g, F.cx + 34, 376);
    for (let i = 0; i < 8; i++) m.anim.pulses.push({ x: i * 80 + 8, y: 4, w: 30, h: 36, c: '#ffffff', ph: i, spd: 0.4, a: 0.1 });
    floorLight(g, 0.1, '255,255,220');
    vignette(g, 0.3);
  },
};
function flower(g: CanvasRenderingContext2D, x: number, y: number, c: string) {
  P(g, x, y - 1, c); P(g, x - 1, y, c); P(g, x + 1, y, c); P(g, x, y + 1, c); P(g, x, y, '#ffe86a');
}

// ───────────────────────── Fuchsia Gym ─────────────────────────
const fuchsiaGym: Design = {
  ground(m) {
    const wood = planks(['#5a3a1e', '#a8784a', '#b88a58', '#ca9e6a'], m.seed, 7, F.x0, F.y0);
    const mat = (x: number, y: number) => {
      const lx = (x + 4) % 48, ly = (y + 2) % 24;
      if (lx < 2 || ly < 2) return 0x4a3a2a;
      const v = vnoise(x * 0.3, y * 3, 2, m.seed);
      return pick([0x9a9a5a, 0xaaa866, 0xb8b674], 0.5 + (v - 0.5) * 0.8, x, y, 0.5);
    };
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return wood(x, y);
      if (d < 6) return d < 1 ? 0x1a100a : d < 2 ? 0x8a5a34 : 0x3a2414;
      return mat(x, y);
    });
    // shoji screens
    m.buf.shade(0, 0, W, 44, (x, y) => {
      if (y > 40) return 0x2a1a10;
      const lx = x % 64;
      if (lx < 3 || y < 3 || y > 37) return lx === 1 || y === 1 ? 0x8a5a34 : 0x5a3a1e;
      if (lx % 10 === 3 || y % 9 === 3) return 0x7a5232;
      return y < 20 ? 0xf2ecdc : 0xe8e0cc;
    });
  },
  props(m) {
    const g = m.g;
    // stone lanterns (tōrō) and bonsai
    const lantern = (x: number, y: number) => {
      shadow(g, x + 3, y + 1, 7, 2);
      R(g, x - 5, y - 4, 10, 4, '#6e6a62'); R(g, x - 5, y - 4, 10, 1, '#9a958a');
      R(g, x - 2, y - 10, 4, 6, '#7e7a70');
      R(g, x - 5, y - 16, 10, 6, '#5a564e'); R(g, x - 3, y - 15, 6, 4, '#ffd27a');
      poly(g, [x - 8, y - 16, x, y - 22, x + 8, y - 16], '#6e6a62');
      m.anim.glows.push({ x, y: y - 13, r: 12, c: '#ffb347', ph: x, spd: 4, lo: 0.25, hi: 0.4 });
    };
    for (const [x, y] of [[20, 66], [620, 66], [20, 366], [620, 366]]) lantern(x, y);
    pottedPlant(g, 110, 70, '#2f7a3a');
    pottedPlant(g, 530, 70, '#2f7a3a');
    // Koga's invisible walls — barely-there glass panels on the tatami
    for (const [x, y, w, h] of [[8, 96, 3, 60], [40, 200, 3, 70], [600, 110, 3, 64], [628, 230, 3, 60], [160, 336, 70, 3], [420, 340, 80, 3], [80, 52, 60, 3], [500, 48, 60, 3]] as const) {
      g.fillStyle = 'rgba(220,200,255,0.18)';
      g.fillRect(x, y, w, h);
      m.anim.glints.push({ x: x + (w > h ? w / 2 : 1), y: y + (h > w ? h / 2 : 1), c: '#e8d8ff', ph: x + y });
    }
    banner(g, F.cx - 50, 6, 14, 30, '#6c3483', 'none');
    banner(g, F.cx + 36, 6, 14, 30, '#6c3483', 'none');
    plaque(g, F.cx, 20, 11, '#d8b23a', () => {
      ell(g, F.cx, 20, 6, 6, '#e05aa0');
      ell(g, F.cx, 20, 3, 3, '#ff9ad0');
    });
    m.anim.fog.push({ y: 350, h: 30, c: '#b070ff', a: 0.12, spd: 8, n: 6 }, { y: 70, h: 24, c: '#b070ff', a: 0.08, spd: -6, n: 5 });
    statue(g, F.cx - 34, 376);
    statue(g, F.cx + 34, 376);
    floorLight(g, 0.08, '255,230,190');
    vignette(g, 0.45);
  },
};

// ───────────────────────── Saffron Gym ─────────────────────────
const saffronGym: Design = {
  ground(m) {
    const room = tiles(['#4a3270', '#563a80', '#644690'], m.seed, 16, { grout: '#3a2660', noise: 0.05 });
    const floor = tiles(['#7a58ac', '#8a68bc', '#9c7ccc'], m.seed + 1, 26, { B: ['#704ea0', '#805eb0', '#906ec0'], grout: '#563a80', ox: F.x0, oy: F.y0, noise: 0.05 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 5) return d < 1.5 ? 0xf2d36a : d < 3 ? 0xb08a2a : 0x24163a;
      // room walls on a 72px grid
      const lx = ((x - 4) % 72 + 72) % 72, ly = ((y - 2) % 64 + 64) % 64;
      if ((lx < 4 && (ly < 20 || ly > 44)) || (ly < 4 && (lx < 26 || lx > 46))) return lx < 4 ? (lx === 0 ? 0x8a6ac0 : 0x2c1c48) : (ly === 0 ? 0x8a6ac0 : 0x2c1c48);
      return room(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // warp pads in every room
    const pads: [number, number][] = [];
    for (let ry = 0; ry < 6; ry++) for (let rx = 0; rx < 9; rx++) {
      const x = 4 + rx * 72 + 36, y = 2 + ry * 64 + 32;
      if (dFloor(x, y) < 18) continue;
      if (Math.abs(x - F.cx) < 50 && y < 60) continue;
      pads.push([x, y]);
    }
    for (const [i, [x, y]] of pads.entries()) {
      ell(g, x, y, 9, 6, '#24163a');
      ell(g, x, y, 8, 5, '#d8b23a');
      ell(g, x, y, 6, 4, '#3a2660');
      ell(g, x, y, 4, 2, '#ff7af0');
      ell(g, x, y, 1, 1, '#ffffff');
      m.anim.glows.push({ x, y, r: 12, c: '#ff7af0', ph: i * 0.9, spd: 2, lo: 0.08, hi: 0.35 });
    }
    plaque(g, F.cx, 22, 13, '#d8b23a', () => {
      ell(g, F.cx, 22, 8, 8, '#e8b030');
      ell(g, F.cx, 22, 5, 5, '#f8d860');
      ell(g, F.cx, 22, 2, 2, '#fff');
    });
    for (const x of [F.cx - 40, F.cx + 40]) sconce(m, x, 16, 'purple');
    vignette(g, 0.5, 0.4, '20,0,40');
  },
};

// ───────────────────────── Cinnabar Gym ─────────────────────────
const cinnabarGym: Design = {
  ground(m) {
    const surround = tiles(['#2a1e1e', '#342626', '#3e2e2c'], m.seed, 16, { grout: '#1a1010', noise: 0.08 });
    const floor = tiles(['#7c4838', '#905846', '#a46a54'], m.seed + 1, 26, { B: ['#704030', '#844e3e', '#965e4a'], grout: '#4a2a1e', ox: F.x0, oy: F.y0, noise: 0.1 });
    const lavaS = lavaShader(m.seed);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return floor(x, y);
      if (d < 6) {
        // floor grating with lava glow beneath
        if (d < 1) return 0x1a1010;
        return ((x + y) & 3) === 0 || (x & 3) === 0 ? 0x5a4a44 : 0xff7a2f;
      }
      for (const [cx, cy] of LAVA_POOLS) {
        if (Math.abs(x - cx) > 34 || Math.abs(y - cy) > 20) continue;
        const e = sdEllipse(x, y, cx, cy, 30, 16);
        if (e < 0) return e > -2 ? 0x1a0e0a : lavaS(x, y);
        if (e < 3) return 0x2a1a14;
      }
      return surround(x, y);
    });
    backWall(m, 44, ['#1a1010', '#4a2a22', '#5a342a', '#6a3e32', '#8a5040'], m.seed, 'brick');
    fieldLines(m, '#ffd8a0', { inset: 8, circle: 0, centre: false, boxes: true, alpha: 0.6 });
  },
  props(m) {
    const g = m.g;
    // quiz machines along the back
    for (let i = 0; i < 6; i++) {
      const x = 40 + i * 104 + (i >= 3 ? 30 : 0);
      if (Math.abs(x + 12 - F.cx) < 40) continue;
      machine(g, x, 48, 24, 24, '#c9ccd6', i % 2 ? '#ff9a4a' : '#4ad0ff');
      m.anim.pulses.push({ x: x + 3, y: 52, w: 18, h: 9, c: '#ffffff', ph: i, spd: 3, a: 0.25 });
    }
    plaque(g, F.cx, 22, 13, '#d8b23a', () => {
      poly(g, [F.cx, 12, F.cx + 7, 22, F.cx + 4, 30, F.cx - 4, 30, F.cx - 7, 22], '#e8402a');
      poly(g, [F.cx, 18, F.cx + 4, 25, F.cx, 30, F.cx - 4, 25], '#ffb347');
    });
    for (const [cx, cy] of LAVA_POOLS) {
      for (let i = 0; i < 3; i++) m.anim.bubbles.push({ x: cx + (i - 1) * 12, y: cy + (i % 2) * 4 - 2, ph: i * 0.33 + cx * 0.01, c: '#ffe17a' });
      m.anim.glows.push({ x: cx, y: cy, r: 40, c: '#ff6a2a', ph: cx, spd: 1.2, lo: 0.2, hi: 0.4 });
    }
    for (const [x, y] of [[100, 352], [540, 352], [16, 200], [624, 200]]) {
      brazier(g, x, y);
      m.anim.flames.push({ x, y: y - 13, s: 4, ph: x });
      m.anim.glows.push({ x, y: y - 16, r: 22, c: '#ff9a3a', ph: x, spd: 6, lo: 0.25, hi: 0.4 });
    }
    m.anim.pulses.push({ x: F.x0 - 5, y: F.y0 - 5, w: F.x1 - F.x0 + 10, h: 4, c: '#ffb347', ph: 0, spd: 1.5, a: 0.25 });
    m.anim.pulses.push({ x: F.x0 - 5, y: F.y1 + 1, w: F.x1 - F.x0 + 10, h: 4, c: '#ffb347', ph: 1, spd: 1.5, a: 0.25 });
    statue(g, F.cx - 34, 376);
    statue(g, F.cx + 34, 376);
    vignette(g, 0.5, 0.42, '40,0,0');
  },
};
const LAVA_POOLS: [number, number][] = [[34, 120], [606, 120], [34, 290], [606, 290]];
function lavaShader(seed: number) {
  const P2 = [0x2a1210, 0x4a201a, 0xd8301a, 0xff7a2f, 0xffd27a];
  return (x: number, y: number) => {
    const f = fbm(x + Math.sin(y * 0.2) * 3, y, 10, seed + 3);
    if (f < 0.36) return f < 0.3 ? P2[0] : P2[1];
    return pick([P2[2], P2[3], P2[4]], (f - 0.36) * 2.4, x, y, 0.8);
  };
}

// ───────────────────────── Viridian Gym ─────────────────────────
const viridianGym: Design = {
  ground(m) {
    const surround = tiles(['#1e1e24', '#26262e', '#2e2e38'], m.seed, 16, { grout: '#121216', noise: 0.04 });
    const floor = tiles(['#3a3a44', '#44444e', '#50505a'], m.seed + 1, 32, { B: ['#363640', '#40404a', '#4a4a54'], grout: '#24242c', ox: F.x0, oy: F.y0, noise: 0.05 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) return d > -2 ? 0xc02a2a : floor(x, y);
      if (d < 4) return d < 2 ? 0x101014 : 0x7a1a1a;
      return surround(x, y);
    });
    backWall(m, 44, ['#0e0e12', '#2a2a32', '#32323c', '#3c3c46', '#54545e'], m.seed, 'panel');
    fieldLines(m, '#c02a2a', { inset: 10, circle: 0, centre: false, boxes: true, alpha: 0.75 });
  },
  props(m) {
    const g = m.g;
    // spinner arrow tiles all around
    const arrow = (x: number, y: number, dir: number, i: number) => {
      R(g, x, y, 16, 16, '#14141a');
      R(g, x + 1, y + 1, 14, 14, '#2a2a36');
      R(g, x + 1, y + 1, 14, 1, '#4a4a58');
      const c = '#d8d8e8';
      const pts = [[8, 2, 14, 8, 10, 8, 10, 14, 6, 14, 6, 8, 2, 8]][0];
      const rot = pts.map((v, k) => {
        const px = k % 2 ? pts[k - 1] - 8 : v - 8, py = k % 2 ? v - 8 : pts[k + 1] - 8;
        const [rx, ry] = [[px, py], [-py, px], [-px, -py], [py, -px]][dir];
        return (k % 2 ? ry : rx) + (k % 2 ? y + 8 : x + 8);
      });
      poly(g, rot, c);
      m.anim.pulses.push({ x: x + 2, y: y + 2, w: 12, h: 12, c: '#ff3a3a', ph: i * 0.5, spd: 1.6, a: 0.25 });
    };
    let i = 0;
    for (let y = 56; y < 372; y += 20) for (const x of [6, 26]) arrow(x, y, (i++ + (y >> 4)) % 4, i);
    for (let y = 56; y < 372; y += 20) for (const x of [W - 42, W - 22]) arrow(x, y, (i++ + (y >> 3)) % 4, i);
    for (let x = 70; x < W - 70; x += 20) if (Math.abs(x + 8 - F.cx) > 50) arrow(x, 52, (i++) % 4, i);
    for (let x = 70; x < W - 70; x += 20) if (Math.abs(x + 8 - F.cx) > 50) arrow(x, 354, (i++ + 1) % 4, i);
    plaque(g, F.cx, 22, 14, '#d8b23a', () => {
      poly(g, [F.cx, 12, F.cx + 8, 22, F.cx, 32, F.cx - 8, 22], '#3aa84a');
      poly(g, [F.cx, 15, F.cx + 4, 22, F.cx, 29], '#7ad87a');
    });
    statue(g, F.cx - 40, 76);
    statue(g, F.cx + 40, 76);
    for (const x of [F.cx - 80, F.cx + 80]) sconce(m, x, 18);
    statue(g, F.cx - 34, 376);
    statue(g, F.cx + 34, 376);
    vignette(g, 0.6);
  },
};

export const GYMS: Record<string, Design> = {
  'cerulean-gym': ceruleanGym,
  'pewter-gym': pewterGym,
  'vermilion-gym': vermilionGym,
  'celadon-gym': celadonGym,
  'fuchsia-gym': fuchsiaGym,
  'saffron-gym': saffronGym,
  'cinnabar-gym': cinnabarGym,
  'viridian-gym': viridianGym,
};
