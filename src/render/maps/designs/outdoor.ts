// Outdoor arenas (old generation): Pallet Town, Viridian Forest, Cinnabar Volcano, Safari Zone, Spear Pillar.

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, floorCracks, floorLight, impact, shimmerOn, vignette } from '../common';
import { bricks, caveRock, cosmos, dirt, grass, lava, sand, slabs, snow, tallGrass, water } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise } from '../px';
import { HL, P, R, VL, blob, crystalCluster, ell, fenceH, fenceV, flowerBed, hedge, house, pillar, pine, poly, ring, rock, shadow, sign, softGlow, stalagmite, tree, tuft } from '../kit';

// ───────────────────────── Pallet Town ─────────────────────────
const pallet: Design = {
  ground(m) {
    const lawn = grass(['#4c9a3e', '#5aac48', '#6abc56', '#94d878'], m.seed, { tufts: 0.3 });
    const field = grass(['#5aac48', '#68ba54', '#78c862', '#9ee088'], m.seed + 1, { stripes: 24, tufts: 0.12 });
    const path = dirt(['#c8a870', '#d8b880', '#e4c892', '#f2dcb0'], m.seed + 2, 0.01);
    const beach = sand(['#e0cc96', '#ecdaa8', '#f6e8c0'], m.seed + 3);
    const sea = water(['#2a6ad0', '#3a86e8', '#8ad0ff', '#ffffff'], m.seed + 4, { foam: 1.5 });
    m.buf.all((x, y) => {
      const shore = 360 + Math.sin(x * 0.05) * 3 + vnoise(x, 0, 20, m.seed) * 4;
      if (y > shore + 6) return sea(x, y, y - shore - 6);
      if (y > shore) return beach(x, y);
      const d = dFloor(x, y, 6);
      if (d < 0) return field(x, y);
      if (d < 9) return d < 1 ? 0xa88850 : path(x, y);
      // path down to the beach and up to the lab
      if ((y > F.y1 && Math.abs(x - F.cx) < 12) || (y < F.y0 && Math.abs(x - F.cx) < 12 && y > 60)) return path(x, y);
      return lawn(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // Prof. Oak's lab (top centre) and the two houses
    house(g, F.cx - 62, 2, 124, 66, '#5a8a9a', '#f2efe6', { windows: 4, door: '#6a5a4a' });
    R(g, F.cx - 30, 4, 60, 3, '#8ab8c8');
    house(g, 40, 6, 76, 60, '#d84838', '#f0e4cc', { windows: 2, chimney: true });
    house(g, W - 116, 6, 76, 60, '#3a6ad0', '#f0e4cc', { windows: 2, chimney: true });
    // fences + flowers
    fenceH(g, 12, 150, 86);
    fenceH(g, W - 150, W - 12, 86);
    for (const [x, y] of [[132, 50], [500, 50]]) sign(g, x, y);
    // mailbox
    R(g, 200, 52, 2, 14, '#5a3a1e'); R(g, 196, 46, 10, 7, '#3a5ab8'); R(g, 196, 46, 10, 2, '#6a8ae8');
    const cols = ['#ff4a4a', '#ffd23a', '#ffffff', '#ff8ac8'];
    flowerBed(g, 170, 68, 70, 14, cols, 1, 0.7);
    flowerBed(g, 400, 68, 70, 14, cols, 2, 0.7);
    flowerBed(g, 4, 96, 48, 60, cols, 3, 0.5);
    flowerBed(g, W - 52, 250, 48, 60, cols, 4, 0.5);
    // the tree line along both sides
    for (let y = 120; y <= 340; y += 34) {
      tree(g, 16, y, 11, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, y);
      tree(g, W - 16, y + 14, 11, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, y + 1);
    }
    tree(g, 40, 356, 10, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, 77);
    tree(g, W - 40, 354, 10, { leaf: '#3c8a3a', trunk: '#7a4a2a' }, 78);
    for (let i = 0; i < 30; i++) {
      const x = m.r.range(60, W - 60), y = m.r.range(88, 350);
      if (dFloor(x, y) > 12) tuft(g, x, y, '#4c9a3e');
    }
    shimmerOn(m, 50, (x, y) => y > 370, '#ffffff', { x0: 0, y0: 366, x1: W, y1: H });
    for (let i = 0; i < 8; i++) m.anim.pulses.push({ x: i * 82 + 10, y: 365, w: 30, h: 1, c: '#ffffff', ph: i * 0.8, spd: 1.2, a: 0.7 });
    floorLight(g, 0.1, '255,250,210');
    vignette(g, 0.25);
  },
};

// ───────────────────────── Viridian Forest ─────────────────────────
const viridianForest: Design = {
  ground(m) {
    const under = grass(['#1e4a22', '#28582a', '#326634', '#4a8a44'], m.seed, { tufts: 0.2 });
    const tall = tallGrass(['#123a18', '#2a6a2a', '#3e8a38', '#6ab858'], m.seed + 1);
    const clearing = dirt(['#6e5030', '#7e5e3a', '#8e6c46', '#b09068'], m.seed + 2, 0.015);
    const edgeGrass = grass(['#3a6a2a', '#4a7c34', '#5a8e40', '#7aae58'], m.seed + 3, { tufts: 0.4 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 14);
      const n = (vnoise(x, y, 12, m.seed) - 0.5) * 16;
      if (d < -10 + n * 0.6) return clearing(x, y);
      if (d < 0) return edgeGrass(x, y);
      if (d < 18 + n) return tall(x, y);
      return under(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 6, '#5a4024', '#a08058', [3, 6]);
    for (let i = 0; i < 30; i++) {
      const x = m.r.range(F.x0 + 20, F.x1 - 20), y = m.r.range(F.y0 + 16, F.y1 - 12);
      if (Math.abs(y - F.cy) < 24 && (x < F.x0 + 40 || x > F.x1 - 40)) continue;
      R(g, x, y, 2, 1, '#a88a62');
      P(g, x, y + 1, '#5a4024');
    }
    // dense tree wall: back row first, front row last
    const leaf = ['#2c6a2a', '#357a30', '#2a5e2e'];
    const trees: [number, number, number][] = [];
    for (let x = -6; x < W + 20; x += 26) {
      trees.push([x, 26 + (x % 52 ? 6 : 0), 15]);
      trees.push([x + 13, 62, 13]);
    }
    for (let y = 100; y < 330; y += 30) {
      trees.push([10, y, 13]);
      trees.push([W - 10, y + 12, 13]);
    }
    trees.sort((a, b) => a[1] - b[1]);
    for (const [i, [x, y, s]] of trees.entries()) {
      if (y > 50 && Math.abs(x - F.cx) < 24) continue; // the path north
      tree(g, x, y, s, { leaf: leaf[i % 3], trunk: '#4a2e1a' }, i * 7 + 3);
    }
    // bottom row: trunks on the bg, canopies in the foreground overlay
    for (const [i, x] of [-4, 30, 610, 644].entries()) {
      tree(g, x, 392, 14, { leaf: leaf[i % 3], trunk: '#4a2e1a' }, 300 + i, 'trunk');
      tree(m.fg, x, 392, 14, { leaf: leaf[i % 3], trunk: '#4a2e1a' }, 300 + i, 'canopy');
    }
    m.useFg();
    sign(g, F.cx + 26, 88);
    // sunbeams through the canopy
    for (const [x, tx] of [[150, 190], [330, 360], [500, 520]]) m.anim.beams.push({ x, y: 0, tx, ty: 260, w: 26, c: '#fff6b0', ph: x });
    for (let i = 0; i < 16; i++) m.anim.glints.push({ x: Math.round(m.r.range(20, W - 20)), y: Math.round(m.r.range(90, 360)), c: '#e8ff8a', ph: i * 4 });
    vignette(g, 0.55, 0.38, '0,20,0');
  },
};

// ───────────────────────── Cinnabar Volcano ─────────────────────────
const cinnabarVolcano: Design = {
  ground(m) {
    const rockS = caveRock(['#100808', '#2a1414', '#3c1c18', '#552820', '#74382a'], m.seed, 13);
    const ash = dirt(['#3a2e2c', '#4a3c38', '#5a4a44', '#7a6a62'], m.seed + 1, 0.02);
    const basalt = slabs(['#ff7a2f', '#4a3430', '#5a403a', '#6a4c44', '#86645a'], m.seed + 2, 50, { gaps: 0.58, speckle: 0.03 });
    const lv = lava(['#2a1210', '#4a201a', '#d8301a', '#ff7a2f', '#ffd27a'], m.seed + 3);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 8);
      if (d < 0) return d > -2 ? 0x2a1814 : basalt(x, y);
      if (d < 10) return d < 1.5 || d > 8.5 ? 0x1a0c08 : lv(x, y);
      // crater mouth spilling lava at the top centre
      const cr = y < 62 && Math.abs(x - F.cx) < 84 ? sdEllipse(x, y, F.cx, 30, 80, 28) : 99;
      if (cr < -4) return lv(x, y);
      if (cr < 0) return 0x1a0c08;
      for (const [cx, cy, rx, ry] of POOLS) {
        if (Math.abs(x - cx) > rx + 2 || Math.abs(y - cy) > ry + 2) continue;
        const e = sdEllipse(x, y, cx, cy, rx, ry);
        if (e < -2) return lv(x, y);
        if (e < 0) return 0x1a0c08;
      }
      const rim = (y < F.y0 ? 22 : y > F.y1 ? 34 : 16) + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (d < rim) return ash(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    impact(g, F.x0 + 140, F.y0 + 140, 9, 5, '#ff7a2f', '#2a1814');
    impact(g, F.x1 - 170, F.y0 + 70, 8, 6, '#ff7a2f', '#2a1814');
    for (const [i, [x, y, s]] of ([[40, 54, 10], [150, 40, 8], [520, 46, 9], [610, 64, 11], [20, 200, 8], [620, 220, 9], [30, 360, 10], [600, 362, 9], [250, 372, 6]] as const).entries()) rock(g, x, y, s, s * 0.75, '#4a2420', i * 11 + 2);
    for (const [cx, cy] of POOLS) {
      m.anim.glows.push({ x: cx, y: cy, r: 36, c: '#ff5a1f', ph: cx, spd: 1.3, lo: 0.25, hi: 0.5 });
      for (let i = 0; i < 2; i++) m.anim.bubbles.push({ x: cx + (i ? 6 : -8), y: cy + (i ? -2 : 2), ph: (cx + i * 50) * 0.01, c: '#ffe17a' });
    }
    m.anim.glows.push({ x: F.cx, y: 30, r: 90, c: '#ff6a2a', ph: 0, spd: 0.8, lo: 0.3, hi: 0.55 });
    for (let i = 0; i < 6; i++) m.anim.bubbles.push({ x: F.cx - 50 + i * 20, y: 26 + (i % 2) * 8, ph: i * 0.17, c: '#ffe17a' });
    // glowing seams around the floor
    for (let i = 0; i < 14; i++) m.anim.pulses.push({ x: F.x0 + i * 37, y: F.y0 - 6, w: 20, h: 2, c: '#ffd27a', ph: i, spd: 1.4, a: 0.5 });
    for (let i = 0; i < 14; i++) m.anim.pulses.push({ x: F.x0 + 10 + i * 37, y: F.y1 + 4, w: 20, h: 2, c: '#ffd27a', ph: i + 2, spd: 1.4, a: 0.5 });
    m.anim.fog.push({ y: 20, h: 40, c: '#3a2a2a', a: 0.35, spd: 8, n: 5 }, { y: 370, h: 24, c: '#4a3030', a: 0.25, spd: -10, n: 5 });
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.06;
    g.fillStyle = '#ff5a1f';
    g.fillRect(F.x0, F.y0, F.x1 - F.x0, 8);
    g.fillRect(F.x0, F.y1 - 8, F.x1 - F.x0, 8);
    g.restore();
    vignette(g, 0.55, 0.42, '30,0,0');
  },
};
const POOLS: [number, number, number, number][] = [[30, 130, 22, 30], [612, 150, 22, 34], [60, 300, 28, 18], [590, 300, 30, 18]];

// ───────────────────────── Safari Zone ─────────────────────────
// Dry savanna: no standing water. Sun-cracked mud flats, termite mounds, thorn bushes and a lookout tower.
const safari: Design = {
  ground(m) {
    const savanna = grass(['#7a8a3a', '#8a9a44', '#9aaa52', '#c4c878'], m.seed, { tufts: 0.4 });
    const tall = tallGrass(['#3a4a1a', '#6a7a2a', '#8a9a3a', '#b8c060'], m.seed + 1);
    const clearing = sand(['#c0a060', '#ceb070', '#dcc084'], m.seed + 2);
    const mud = sand(['#8a6a3c', '#9a7848', '#a88654'], m.seed + 3);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 10);
      if (d < 0) return clearing(x, y);
      if (d < 6) return d < 2 ? 0xa88850 : pick([0xd8c08a, 0xe4cc96], hash(x >> 1, y >> 1, 4), x, y);
      for (const [cx, cy, rx, ry] of MUDFLATS) {
        if (Math.abs(x - cx) > rx + 3 || Math.abs(y - cy) > ry + 3) continue;
        const e = sdEllipse(x, y, cx, cy, rx, ry);
        if (e < 0) {
          // sun-baked mud: polygon cracks where the cell noise crosses its midline
          const n = vnoise(x, y, 7, m.seed + 9);
          if (Math.abs(n - 0.5) < 0.035) return 0x5a4224;
          if (Math.abs(n - 0.5) < 0.06) return 0x7a5a32;
          return mud(x, y);
        }
        if (e < 2) return 0x9a8448;
      }
      const t = fbm(x, y, 30, m.seed + 5);
      if (t > 0.56 && d > 30) return tall(x, y);
      return savanna(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 8, '#a88850', '#ecd8a8', [3, 7]);
    // rest house + gate sign
    house(g, 18, 4, 70, 56, '#8a6a3a', '#e8d8b0', { windows: 2, door: '#5a3a1e' });
    sign(g, 110, 62);
    // safari fence along the top
    fenceH(g, 120, W - 20, 30, '#8a6a3a', 10);
    // acacia-like trees with flat canopies
    for (const [i, [x, y, s]] of ([[180, 64, 14], [470, 60, 16], [600, 84, 12], [26, 340, 14], [612, 344, 15], [150, 376, 10], [470, 376, 11]] as const).entries())
      tree(g, x, y, s, { leaf: '#6a8a2a', trunk: '#6a4a2a', spread: 1.2 }, 400 + i);
    // termite mounds on and around the mud flats
    for (const [x, y, w, h] of ([[24, 172, 9, 22], [46, 206, 7, 15], [604, 238, 10, 24], [626, 274, 7, 16], [372, 34, 8, 18], [430, 30, 6, 13]] as const)) {
      shadow(g, x, y + 1, w * 0.9, 3);
      stalagmite(g, x, y, w, h, '#b07a44');
    }
    // dry thorn bushes
    for (const [i, [x, y, rx, ry]] of ([[60, 150, 9, 6], [588, 214, 10, 6], [342, 46, 9, 5], [58, 236, 8, 5], [596, 300, 9, 5]] as const).entries()) {
      shadow(g, x, y + ry * 0.6, rx, ry * 0.5);
      blob(g, x, y, rx, ry, 700 + i, '#6a7a2a');
      blob(g, x - 2, y - 2, rx * 0.6, ry * 0.6, 720 + i, '#8a9a3a');
    }
    // wooden lookout tower (top right, behind the fence)
    lookout(g, 548, 6);
    for (const [i, [x, y]] of ([[300, 70], [360, 74], [320, 360]] as const).entries()) rock(g, x, y, 5, 4, '#9a8a6a', i);
    // heat haze over the savanna instead of water shimmer
    m.anim.fog.push({ y: 16, h: 34, c: '#e8d090', a: 0.12, spd: 6, n: 4 });
    floorLight(g, 0.12, '255,240,190');
    vignette(g, 0.3, 0.45, '40,30,0');
  },
};
const MUDFLATS: [number, number, number, number][] = [[34, 190, 26, 40], [614, 256, 24, 42], [400, 34, 44, 14]];

/** A small wooden lookout tower: four posts, cross-braces and a thatched platform roof. */
function lookout(g: CanvasRenderingContext2D, x: number, y: number) {
  const wood = '#7a5432';
  const dark = '#4a3018';
  shadow(g, x + 14, y + 52, 16, 4);
  for (const px of [x + 2, x + 24]) R(g, px, y + 14, 3, 38, wood);
  for (let i = 0; i < 3; i++) {
    const yy = y + 22 + i * 10;
    HL(g, x + 2, x + 27, yy, dark);
  }
  R(g, x - 2, y + 12, 34, 4, wood);
  R(g, x - 2, y + 12, 34, 1, '#a07a4a');
  poly(g, [x - 4, y + 12, x + 15, y, x + 34, y + 12], '#c8a858');
  poly(g, [x + 15, y, x + 34, y + 12, x + 15, y + 12], '#a88a40');
}

// ───────────────────────── Spear Pillar ─────────────────────────
const spearPillar: Design = {
  ground(m) {
    const sky = cosmos(['#06041a', '#140c3a', '#3a1a6a', '#1a3a8a'], m.seed);
    const floor = bricks(['#6a6656', '#9a968a', '#aaa696', '#bab6a4', '#d4d0be'], m.seed + 1, 20, 10, F.x0, F.y0);
    const plat = bricks(['#5a5648', '#8a8678', '#9a9686', '#a8a494', '#c0bcaa'], m.seed + 2, 16, 8);
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) {
        return floor(x, y);
      }
      // the platform edge crumbles into the void; its thickness shows on the near (bottom) side
      const rimW = (y < F.y0 ? 32 : y > F.y1 ? 30 : 22) + (vnoise(x, y, 8, m.seed) - 0.5) * 10;
      // top-centre extension where the great columns stand
      const ext = sdRect(x, y, { x0: F.cx - 120, y0: 6, x1: F.cx + 120, y1: F.y0 }, 4) + (vnoise(x, y, 6, m.seed + 3) - 0.5) * 6;
      if (d < 2) return d < 1 ? 0xe8e4d4 : 0x6a6656;
      if (d < rimW || ext < 0) return plat(x, y);
      if (y > F.y1 && d < rimW + 10 && Math.abs(x - F.cx) < F.x1 - F.cx + rimW) return pick([0x2a2638, 0x3a3648, 0x4a4658], (rimW + 10 - d) / 10, x, y);
      return sky(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 16, '#6a6656', '#d4d0be', [4, 10]);
    // rows of ancient columns, many broken
    const cols: [number, number, number | undefined][] = [
      [F.cx - 100, 84, undefined], [F.cx - 60, 84, 30], [F.cx + 60, 84, undefined], [F.cx + 100, 84, 22],
      [F.cx - 100, 40, 14], [F.cx + 100, 40, undefined],
      [30, 88, 28], [W - 30, 90, undefined], [30, 352, undefined], [W - 30, 350, 34],
    ];
    for (const [i, [x, y, br]] of cols.entries()) pillar(g, x, y, 12, 58, '#d8d4c8', { broken: br, seed: i * 5 + 1 });
    // fallen column pieces
    for (const [x, y] of [[100, 70], [540, 72], [160, 352]]) {
      shadow(g, x + 3, y + 3, 12, 3);
      R(g, x - 10, y - 4, 20, 8, '#8a8678');
      R(g, x - 10, y - 4, 20, 3, '#e4e0d4');
      R(g, x + 8, y - 4, 3, 8, '#bab6a8');
    }
    // the altar between the great columns: a glowing rune ring
    ring(g, F.cx, 40, 30, 12, '#b8d0ff');
    ring(g, F.cx, 40, 18, 7, '#b8d0ff');
    m.anim.glows.push({ x: F.cx, y: 40, r: 40, c: '#8ab4ff', ph: 0, spd: 1, lo: 0.2, hi: 0.45 });
    m.anim.rings.push({ x: F.cx, y: 40, rx: 30, ry: 12, c: '#d8e4ff', ph: 0 });
    m.anim.glows.push({ x: 120, y: 360, r: 60, c: '#5a3aaa', ph: 1, spd: 0.5, lo: 0.1, hi: 0.25 }, { x: 560, y: 20, r: 60, c: '#3a5aaa', ph: 2, spd: 0.5, lo: 0.1, hi: 0.25 });
    for (let i = 0; i < 70; i++) {
      const x = Math.round(m.r.range(0, W)), y = Math.round(m.r.range(0, H));
      const d = dFloor(x, y);
      if (d > 40) m.anim.stars.push({ x, y, ph: i * 1.3, c: i % 4 ? '#ffffff' : '#b8d0ff' });
    }
    m.anim.fog.push({ y: 370, h: 30, c: '#c8c0ff', a: 0.12, spd: 6, n: 6 });
    vignette(g, 0.45, 0.42, '10,0,40');
  },
};

export const OUTDOOR: Record<string, Design> = {
  'pallet-town': pallet,
  'viridian-forest': viridianForest,
  'cinnabar-volcano': cinnabarVolcano,
  'safari-zone': safari,
  'spear-pillar': spearPillar,
};
