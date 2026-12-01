// Original arena concepts (tools/arena_prompts.json): crystal grotto, night summit, clay amphitheatre,
// candlelit hall, desert canyon, sunset shrine, moonlit observatory, clockwork throne hall, neon night arena.

import type { Design, MapCtx } from '../core';
import { F, H, W, dFloor, floorCracks, floorLight, impact, shimmerOn, vignette } from '../common';
import { caveRock, dirt, flat, grass, planks, sand, slabs, snow, tiles, water } from '../ground';
import { fbm, hash, hex, mix, pick, ramp, sdEllipse, sdRect, vnoise, type RGB } from '../px';
import {
  HL, P, R, VL, bell, bleachers, bleachersV, blob, crystalCluster, ell, floodlight, gear, gatePosts, paperLantern, pillar, poly, ring, rock, shadow, throne, tree,
} from '../kit';

const glow = (m: MapCtx, x: number, y: number, r: number, c: string, lo = 0.2, hi = 0.4, spd = 1.5) => m.anim.glows.push({ x, y, r, c, ph: x * 0.1 + y, spd, lo, hi });
const flame = (m: MapCtx, x: number, y: number, s = 3) => {
  m.anim.flames.push({ x, y, s, ph: x * 0.29 + y * 0.13 });
  glow(m, x, y - s, s * 6, '#ffb060', 0.25, 0.42, 6);
};

/** Pointy-top hexagon cell for (x, y): centre, local offset and distance to the cell edge. */
function hexAt(x: number, y: number, s: number) {
  const fq = ((Math.sqrt(3) / 3) * x - y / 3) / s, fr = ((2 / 3) * y) / s, fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr);
  const sr = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(sr - fs);
  if (dq > dr && dq > ds) q = -r - sr;
  else if (dr > ds) r = -q - sr;
  const hx = s * Math.sqrt(3) * (q + r / 2), hy = s * 1.5 * r;
  const px = x + 0.5 - hx, py = y + 0.5 - hy;
  const p = Math.max(Math.abs(px), Math.abs(px * 0.5 + py * 0.866), Math.abs(px * 0.5 - py * 0.866));
  return { q, r, hx, hy, px, py, edge: (s * Math.sqrt(3)) / 2 - p };
}

// ───────────────────────── Sunken crystal grotto (cerulean-cave) ─────────────────────────
const HEX = 9;
/** island = the floor plus a rim of lower columns (wider top/bottom for spectators) */
function onIsland(hx: number, hy: number) {
  const d = dFloor(hx, hy);
  const rim = hy < F.y0 ? 30 : hy > F.y1 ? 32 : 12;
  return d < rim + (hash(Math.round(hx), Math.round(hy), 5) - 0.5) * 8;
}
const grotto: Design = {
  ground(m) {
    const ceiling = (x: number, y: number) => pick([0x0c0e16, 0x161a26, 0x20263a], 0.5 + (vnoise(x, y, 6, m.seed) - 0.5) * 0.9, x, y);
    m.buf.all((x, y) => {
      const h = hexAt(x, y, HEX);
      if (onIsland(h.hx, h.hy)) {
        const inner = dFloor(h.hx, h.hy) < 0;
        if (h.edge < 0.9) return 0x0a0c12;
        const base = inner ? [0x3a3f4c, 0x444a58, 0x4e5464] : [0x2a2e3a, 0x323744, 0x3a3f4c];
        const lit = 0.5 + (hash(h.q, h.r, m.seed) - 0.5) * (inner ? 0.35 : 0.6) + (vnoise(x, y, 5, m.seed) - 0.5) * 0.2;
        if (h.edge < 2 && h.px + h.py < 0) return mix(base[2], 0xffffff, 0.12);
        if (h.edge < 2 && h.px + h.py > 0) return base[0];
        return pick(base, lit, x, y, 0.5);
      }
      // column side faces seen just below island columns
      for (let k = 1; k <= 5; k++) {
        const up = hexAt(x, y - k, HEX);
        if (onIsland(up.hx, up.hy) && up.edge > 0.9) return k === 5 ? 0x06070c : (x % 3 === 0 ? 0x14161e : 0x1c1f2a);
      }
      // ceiling rock along the top edge
      if (y < 14 + vnoise(x, 0, 12, m.seed) * 8) return ceiling(x, y);
      // still black water with faint blue reflections
      const n = vnoise(x * 0.4, y * 2, 8, m.seed + 3);
      if (n > 0.72 && hash(x >> 2, y, 4) < 0.5) return 0x18304a;
      return pick([0x04060c, 0x080c16, 0x0c1422], 0.35 + (vnoise(x, y, 30, m.seed + 4) - 0.5) * 0.6, x, y, 0.9);
    });
  },
  props(m) {
    const g = m.g;
    // hanging moss and roots from the ceiling edge
    for (let x = 2; x < W; x += 3) {
      const len = 6 + Math.floor(hash(x, 0, 21) * 22);
      const root = hash(x, 1, 21) < 0.25;
      const top = 12 + Math.floor(vnoise(x, 0, 12, m.seed) * 8);
      for (let y = top; y < top + len; y++) {
        const sway = Math.round(Math.sin(y * 0.3 + x) * 0.6);
        P(g, x + sway, y, root ? (y % 4 ? '#4a3420' : '#6a4a2a') : y > top + len - 3 ? '#9ad070' : y % 3 ? '#2e5a2a' : '#4a8a3a');
      }
    }
    // tall blue-white crystal spires rising out of the water
    const spires: [number, number, number][] = [[22, 120, 11], [28, 230, 9], [18, 320, 12], [618, 110, 12], [622, 220, 10], [614, 330, 11], [110, 40, 8], [520, 44, 9], [200, 376, 8], [450, 378, 9]];
    for (const [i, [x, y, s]] of spires.entries()) {
      crystalCluster(g, x, y, s, i % 2 ? '#cfe8ff' : '#a8d8ff', 3000 + i);
      m.anim.glints.push({ x: x + (hash(i, 2, 3) - 0.5) * s, y: y - s * 2, c: '#ffffff', ph: i * 1.9 });
      glow(m, x, y - s, s * 3.2, '#9fd0ff', 0.08, 0.22, 0.8);
    }
    // reflections of the spires in the water
    for (const [x, y, s] of spires) { g.fillStyle = 'rgba(160,210,255,0.12)'; g.fillRect(x - 2, y + 2, 4, s * 1.4); }
    // crumbling stone archway at the bottom edge
    const stone = ramp('#5a5e6a');
    for (const x of [F.cx - 38, F.cx + 30]) {
      shadow(g, x + 6, 380, 8, 3);
      R(g, x - 1, 352, 10, 28, stone.o);
      R(g, x, 352, 8, 28, stone.m);
      R(g, x, 352, 2, 28, stone.l);
      for (let y = 356; y < 380; y += 6) HL(g, x, x + 7, y, stone.d);
    }
    for (let i = 0; i < 9; i++) {
      if (i === 5) continue; // a missing block
      const bx = F.cx - 38 + i * 8, by = 346 + (i % 2);
      R(g, bx - 1, by - 1, 9, 8, stone.o);
      R(g, bx, by, 7, 6, stone.m);
      R(g, bx, by, 7, 1, stone.h);
    }
    rock(g, F.cx + 6, 372, 4, 3, '#5a5e6a', 77);
    // mist + water glints
    shimmerOn(m, 40, (x, y) => { const h = hexAt(x, y, HEX); return !onIsland(h.hx, h.hy) && y > 30; }, '#9fd0ff');
    m.anim.fog.push({ y: 60, h: 40, c: '#9fc8ff', a: 0.12, spd: 4, n: 6 }, { y: 360, h: 34, c: '#9fc8ff', a: 0.14, spd: -3, n: 6 });
    floorLight(g, 0.06, '180,210,255');
    vignette(g, 0.6, 0.38, '0,6,20');
  },
};

// ───────────────────────── Night summit plateau (mt-silver) ─────────────────────────
const nightSummit: Design = {
  ground(m) {
    const peaks = (x: number, y: number) => pick([0x0a0e1a, 0x141a2c, 0x1e263c, 0x2c3650], 0.4 + (vnoise(x, y, 7, m.seed) - 0.5) * 0.9, x, y);
    const rockFloor = slabs(['#0e1420', '#26303e', '#2c3746', '#343f50', '#4a5668'], m.seed + 1, 30, { gaps: 0.55, varAmt: 0.2, speckle: 0.03 });
    m.buf.all((x, y) => {
      // aurora sky band along the top
      const ridge = 26 + Math.abs(Math.sin(x * 0.05)) * 12 + (vnoise(x, 0, 18, m.seed) - 0.5) * 18;
      if (y < ridge - 10) {
        const t = y / ridge;
        const a = Math.sin(x * 0.03 + Math.sin(x * 0.011) * 3);
        const c = a > 0 ? mix(0x0a1020, 0x3aff9a, Math.max(0, 0.55 - t) * a) : mix(0x0a1020, 0xa86aff, Math.max(0, 0.5 - t) * -a);
        return hash(x, y, 3) < 0.004 ? 0xffffff : c;
      }
      const d = dFloor(x, y, 6);
      if (d < 0) {
        const c = rockFloor(x, y);
        // wind-carved snow ripples
        const rip = Math.sin(x * 0.07 - y * 0.18 + vnoise(x, y, 26, m.seed + 5) * 7);
        if (rip > 0.93 && vnoise(x, y, 18, m.seed + 6) > 0.45) return mix(c, 0xc8d8ec, Math.min(0.6, (rip - 0.93) * 9));
        return c;
      }
      if (d < 3) return d < 1 ? 0x060a12 : 0x6a7890;
      if (y < ridge) return peaks(x, y);
      // jagged dark rock around the plateau with snow in the hollows
      const s = vnoise(x, y, 10, m.seed + 7);
      const rim = (y < F.y0 ? 28 : y > F.y1 ? 32 : 16) + (s - 0.5) * 10;
      if (d < rim) return s > 0.64 ? pick([0x8a9ab4, 0xb8c8dc], (s - 0.64) * 3, x, y) : rockFloor(x, y);
      return peaks(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // jagged peaks silhouettes along the ridge
    for (let i = 0; i < 9; i++) {
      const x = 20 + i * 76 + hash(i, 1, 4) * 20, h = 18 + hash(i, 2, 4) * 16;
      poly(g, [x - 22, 40, x - 4, 40 - h, x + 2, 40 - h + 4, x + 24, 40], '#121828');
      poly(g, [x - 4, 40 - h, x + 2, 40 - h + 4, x - 2, 40 - h + 8, x - 8, 40 - h + 7], '#d8e4f0');
    }
    for (const [i, [x, y, s]] of ([[30, 80, 10], [610, 84, 11], [24, 200, 8], [616, 220, 9], [36, 348, 10], [600, 352, 11], [200, 372, 7], [440, 374, 7]] as const).entries())
      rock(g, x, y, s, s * 0.78, '#2c3650', 3100 + i, { snow: true });
    // frozen prayer-flag poles at the corners
    const pole = (x: number, y: number, tx: number, ty: number) => {
      R(g, x - 1, y - 30, 3, 30, '#3a3a44');
      P(g, x - 1, y - 30, '#e8f0ff');
      const n = 8;
      for (let k = 1; k < n; k++) {
        const fx = x + ((tx - x) * k) / n, fy = y - 28 + ((ty - y) * k) / n + Math.sin((k / n) * Math.PI) * 6;
        const c = ['#c84a4a', '#e8c04a', '#4a8ac8', '#4ab86a', '#f0f0f0'][k % 5];
        R(g, fx - 2, fy, 4, 5, c);
        P(g, fx - 2, fy, '#ffffff');
      }
      m.anim.glints.push({ x, y: y - 30, c: '#ffffff', ph: x });
    };
    pole(14, 92, 70, 92);
    pole(W - 14, 92, W - 70, 92);
    pole(14, 370, 70, 368);
    pole(W - 14, 370, W - 70, 368);
    // aurora shimmer + stars
    for (let i = 0; i < 12; i++) m.anim.pulses.push({ x: i * 54, y: 2, w: 40, h: 16, c: i % 2 ? '#3aff9a' : '#a86aff', ph: i * 0.9, spd: 0.6, a: 0.12 });
    for (let i = 0; i < 30; i++) m.anim.stars.push({ x: Math.round(m.r.range(0, W)), y: Math.round(m.r.range(0, 22)), ph: i * 1.7, c: '#ffffff' });
    m.anim.fog.push({ y: 90, h: 30, c: '#c8d8f0', a: 0.12, spd: 16, n: 6 }, { y: 350, h: 30, c: '#c8d8f0', a: 0.12, spd: 20, n: 6 });
    floorLight(g, 0.05, '160,200,255');
    vignette(g, 0.55, 0.4, '0,4,20');
  },
};

// ───────────────────────── Clay amphitheatre (indigo-plateau) ─────────────────────────
const amphitheatre: Design = {
  ground(m) {
    const clay = (x: number, y: number) => {
      const drag = Math.sin(y * 0.9 + vnoise(x, y, 40, m.seed) * 4) > 0.93 ? 0.12 : 0;
      return pick([0xa8542e, 0xb8623a, 0xc87048, 0xd8845a], 0.45 + (vnoise(x, y, 10, m.seed) - 0.5) * 0.5 + drag, x, y, 0.6);
    };
    const plaza = tiles(['#c8b48c', '#d8c49c', '#e4d2ac'], m.seed + 1, 18, { grout: '#a8946c', noise: 0.08 });
    m.buf.all((x, y) => {
      // distant blue mountains beyond the top edge
      if (y < 16) {
        const mtn = 9 + Math.abs(Math.sin(x * 0.02)) * 6 + Math.sin(x * 0.07) * 2;
        return y > 16 - mtn ? (y > 16 - mtn * 0.5 ? 0x5a78a8 : 0x7a98c8) : mix(0xa8d0f0, 0xe8f4ff, y / 16);
      }
      const d = dFloor(x, y);
      if (d < 0) return clay(x, y);
      if (d < 5) return d < 1 ? 0x8a7a5a : d < 4 ? (hash(x >> 3, y >> 3, 2) < 0.5 ? 0xece4d0 : 0xf4ecda) : 0x9a8a68;
      return plaza(x, y);
    });
  },
  props(m) {
    const g = m.g;
    const seats = ['#d8b884', '#e4c894', '#ccaa74'];
    // horseshoe of stepped sandstone bleachers: top + both sides (bottom stays open)
    bleachers(g, 0, 16, W, 44, seats, 'up', m.seed, '#9a7a4a', 0.35, ['#c84a4a', '#4a8ac8', '#e8c04a', '#4ab86a', '#f0f0f0']);
    bleachersV(g, 0, 60, 38, 250, seats, 'left', m.seed + 1, '#9a7a4a', 0.35, ['#c84a4a', '#4a8ac8', '#e8c04a']);
    bleachersV(g, W - 38, 60, 38, 250, seats, 'right', m.seed + 2, '#9a7a4a', 0.35, ['#c84a4a', '#4a8ac8', '#e8c04a']);
    // striped awnings over the top stand
    for (let i = 0; i < 6; i++) {
      const x = 20 + i * 104, w = 80;
      R(g, x + 3, 30, w, 4, 'rgba(0,0,0,0.25)');
      for (let k = 0; k < w; k++) R(g, x + k, 18, 1, 12, Math.floor(k / 8) % 2 ? '#f4ecda' : (i % 2 ? '#c84a3a' : '#3a7ac8'));
      for (let k = 0; k < w; k += 8) poly(g, [x + k, 30, x + k + 4, 33, x + k + 8, 30], Math.floor(k / 8) % 2 ? '#f4ecda' : (i % 2 ? '#c84a3a' : '#3a7ac8'));
      HL(g, x, x + w - 1, 18, '#ffffff');
    }
    // pennant poles at the horseshoe ends and along the front
    for (const [x, y] of [[44, 318], [W - 44, 318], [44, 66], [W - 44, 66], [160, 66], [480, 66]]) {
      R(g, x, y - 30, 2, 30, '#6a5a44');
      poly(g, [x + 2, y - 30, x + 14, y - 27, x + 2, y - 24], ['#c84a3a', '#3a7ac8', '#e8c04a'][(x + y) % 3]);
      m.anim.pulses.push({ x: x + 2, y: y - 30, w: 10, h: 6, c: '#ffffff', ph: x, spd: 2.5, a: 0.15 });
    }
    // open bottom: a sunny plaza with planters
    for (const x of [90, 200, 440, 550]) {
      R(g, x - 10, 362, 20, 10, '#8a6a4a');
      blob(g, x, 360, 9, 5, x, '#3a8a3a', 0.3);
      blob(g, x - 2, 358, 6, 3, x, '#5aaa4a', 0.3);
    }
    floorLight(g, 0.12, '255,240,210');
    vignette(g, 0.25, 0.45, '40,20,0');
  },
};

// ───────────────────────── Candlelit hall (champion-room) ─────────────────────────
const candleHall: Design = {
  ground(m) {
    const B = 4; // herringbone block
    const outer = slabs(['#121014', '#26222a', '#2c2830', '#343038', '#46404c'], m.seed, 22, { gaps: 0.6, speckle: 0.02 });
    m.buf.all((x, y) => {
      if (y < 44) return -1;
      const d = dFloor(x, y);
      if (d < 0) {
        // brass inlay lines just inside the edge
        if (d > -1 || (d < -8 && d > -9)) return 0xc8a050;
        const lx = x - F.x0, ly = y - F.y0;
        const bx = Math.floor(lx / B), by = Math.floor(ly / B);
        const s = (((bx + by) % 4) + 4) % 4;
        const horiz = s < 2;
        // seams: start of each 2-block plank
        const seam = horiz ? (s === 0 && lx % B === 0) || ly % B === 0 : (s === 2 && ly % B === 0) || lx % B === 0;
        if (seam) return 0x0e0a0c;
        const grain = vnoise(horiz ? x * 0.2 : x * 2, horiz ? y * 2 : y * 0.2, 3, m.seed + bx * 3 + by);
        const pal = horiz ? [0x6a141c, 0x7e1c24, 0x8e2630] : [0x2a2628, 0x343032, 0x3e3a3c];
        return pick(pal, 0.5 + (grain - 0.5) * 0.7 + (hash(bx, by, 9) - 0.5) * 0.25, x, y, 0.4);
      }
      if (d < 4) return d < 1 ? 0x080608 : 0x5a4a30;
      return outer(x, y);
    });
    // back wall with tall arched night windows
    m.buf.shade(0, 0, W, 44, (x, y) => {
      const lx = x % 64;
      const inWin = lx > 14 && lx < 50 && (y > 14 || sdEllipse(lx, y, 32, 14, 18, 12) < 0) && y < 40;
      if (inWin) {
        if (lx === 32 || y === 26) return 0x2a2228;
        return hash(x, y, 7) < 0.02 ? 0xffffff : mix(0x0a1030, 0x2a2a60, y / 40);
      }
      return pick([0x1a161c, 0x221e26, 0x2a2630], 0.5 + (vnoise(x, y, 6, m.seed) - 0.5) * 0.6 + ((y % 10) === 0 ? -0.4 : 0), x, y);
    });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 42, W, 3, '#0a080a');
    HL(g, 0, W, 42, '#c8a050');
    // raised dais with two empty high-backed chairs
    R(g, F.cx - 56, 46, 112, 40, '#0e0c10');
    for (let i = 0; i < 3; i++) {
      R(g, F.cx - 54 + i * 5, 76 - i * 9, 108 - i * 10, 9, i % 2 ? '#3a3440' : '#4a4452');
      HL(g, F.cx - 54 + i * 5, F.cx + 53 - i * 5, 76 - i * 9, '#c8a050');
    }
    throne(g, F.cx - 18, 62, '#3a2a2a', '#8e2630');
    throne(g, F.cx + 18, 62, '#3a2a2a', '#8e2630');
    // heavy dark stone columns down both sides
    for (const x of [22, W - 22]) for (const y of [120, 200, 280, 360]) pillar(g, x, y, 16, 46, '#3a3640', { cap: '#5a5462' });
    // hanging lanterns + candle stands
    for (const x of [90, 190, 450, 550]) {
      VL(g, x, 44, 54, '#2a2228');
      paperLantern(g, x, 60, '#c8a050');
      glow(m, x, 60, 18, '#ffc870', 0.3, 0.5, 2.5);
    }
    for (const [x, y] of [[F.cx - 64, 82], [F.cx + 64, 82]]) {
      R(g, x - 1, y - 12, 3, 12, '#c8a050');
      R(g, x - 3, y - 1, 7, 2, '#8a6a30');
      flame(m, x, y - 12, 2);
    }
    for (const wx of [32, 96, 160, 480, 544, 608]) m.anim.stars.push({ x: wx - 6, y: 22, ph: wx, c: '#ffffff' }, { x: wx + 7, y: 30, ph: wx + 2, c: '#ffffff' });
    floorLight(g, 0.12, '255,200,140');
    vignette(g, 0.55, 0.4, '20,4,4');
  },
};

// ───────────────────────── Desert canyon (meteor-falls) ─────────────────────────
const canyon: Design = {
  ground(m) {
    const floor = dirt(['#a8743a', '#c08848', '#d09a58', '#e8bc80'], m.seed, 0.01);
    const ledge = sand(['#b88448', '#c8945a', '#d8a46a'], m.seed + 1);
    const pool = water(['#1a5a7a', '#2a7a9a', '#8ad0e0', '#ffffff'], m.seed + 2, { foam: 2 });
    const strata = (x: number, y: number) => {
      const band = y * 0.32 + vnoise(x, y * 0.3, 30, m.seed + 3) * 5;
      const pal = [0x7a2a1a, 0x9a3a22, 0xb8542e, 0xc86a3a, 0x8a3420, 0xd88a50];
      const c = pal[((Math.floor(band) % 6) + 6) % 6];
      return (hash(x, y, 4) < 0.08) ? mix(c, 0x000000, 0.2) : c;
    };
    m.buf.all((x, y) => {
      // waterfall + pool on the right side
      const pe = sdEllipse(x, y, 614, 236, 30, 42);
      if (pe < 0) return pool(x, y, -pe);
      if (x > 596 && x < 632 && y < 236) {
        const k = (x * 5 + Math.floor(y * 0.5 + hash(x, 0, 2) * 10)) % 9;
        return k < 2 ? 0xffffff : k < 4 ? 0xa8e0f0 : 0x5aa8d0;
      }
      const d = dFloor(x, y, 4);
      if (d < 0) {
        const c = floor(x, y);
        return hash(x >> 2, y >> 2, 6) < 0.012 ? mix(c, 0x2a2024, 0.7) : c;
      }
      if (d < 2) return 0x8a5a2a;
      const rimTop = 24 + (vnoise(x, 0, 16, m.seed) - 0.5) * 10, rimBot = 30 + (vnoise(x, 9, 16, m.seed) - 0.5) * 10;
      if ((y < F.y0 && d < rimTop) || (y > F.y1 && d < rimBot) || (y >= F.y0 && y <= F.y1 && d < 18)) return ledge(x, y);
      if (pe < 4) return ledge(x, y);
      return strata(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 16, '#8a5a2a', '#f0cc90', [4, 9]);
    // dark meteorite fragments
    for (let i = 0; i < 18; i++) {
      const x = m.r.range(F.x0 + 12, F.x1 - 12), y = m.r.range(F.y0 + 10, F.y1 - 10);
      if (Math.abs(y - F.cy) < 26 && (x < F.x0 + 44 || x > F.x1 - 44)) continue;
      rock(g, x, y, 2 + (i % 3), 2, '#2a2430', 3200 + i, { shadow: true });
      if (i % 4 === 0) glow(m, x, y, 6, '#ff8a3a', 0.05, 0.2, 0.7);
    }
    // a large meteorite in a scorched crater at the top left + one bottom right
    for (const [x, y, s] of [[90, 60, 12], [540, 360, 10]] as const) {
      ell(g, x, y + 3, s + 8, (s + 8) * 0.45, 'rgba(60,20,10,0.35)');
      rock(g, x, y, s, s * 0.8, '#2a2430', 3300 + x, { crack: true });
      glow(m, x, y, s * 3, '#ff7a2a', 0.08, 0.25, 0.9);
    }
    for (const [i, [x, y]] of ([[30, 70], [160, 40], [480, 44], [30, 360], [250, 372]] as const).entries()) rock(g, x, y, 7, 5, '#a85a32', 3400 + i);
    shimmerOn(m, 30, (x, y) => sdEllipse(x, y, 614, 236, 26, 38) < -2 || (x > 598 && x < 630 && y < 236), '#ffffff');
    m.anim.ripples.push({ x: 614, y: 236, r: 20, ph: 0, c: '#ffffff' }, { x: 610, y: 244, r: 16, ph: 0.5, c: '#ffffff' });
    m.anim.fog.push({ y: 236, h: 30, c: '#ffffff', a: 0.12, spd: 3, n: 3 }, { y: 200, h: 120, c: '#e8b880', a: 0.08, spd: 12, n: 6 });
    floorLight(g, 0.12, '255,230,180');
    vignette(g, 0.3, 0.45, '60,20,0');
  },
};

// ───────────────────────── Sunset shrine courtyard (mt-pyre) ─────────────────────────
const shrineCourt: Design = {
  ground(m) {
    const flags = slabs(['#3a6a2a', '#8a8070', '#968c7a', '#a49a86', '#c4b8a0'], m.seed, 24, { speckle: 0.02, varAmt: 0.25 });
    const gravel = dirt(['#8a8478', '#9a9488', '#aaa498', '#c8c2b4'], m.seed + 1, 0.04);
    const moss = grass(['#3a5a2a', '#4a6a34', '#5a7a40', '#7a9a58'], m.seed + 2, { tufts: 0.3 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 4);
      if (d < 0) return flags(x, y);
      if (d < 4) return d < 1 ? 0x4a4438 : 0xb8ae98;
      const rim = (y < F.y0 ? 26 : y > F.y1 ? 30 : 16);
      if (d < rim) return gravel(x, y);
      return moss(x, y);
    });
  },
  props(m) {
    const g = m.g;
    // shrine gate at the top centre
    gatePosts(g, F.cx - 24, 66, 48, 30, '#c0402a');
    // rows of stone lanterns
    const lantern = (x: number, y: number) => {
      shadow(g, x + 3, y + 1, 7, 2);
      R(g, x - 5, y - 4, 10, 4, '#6e6a62'); R(g, x - 5, y - 4, 10, 1, '#9a958a');
      R(g, x - 2, y - 10, 4, 6, '#7e7a70');
      R(g, x - 5, y - 16, 10, 6, '#5a564e'); R(g, x - 3, y - 15, 6, 4, '#ffd27a');
      poly(g, [x - 8, y - 16, x, y - 22, x + 8, y - 16], '#6e6a62');
      glow(m, x, y - 13, 12, '#ffb347', 0.25, 0.42, 3);
    };
    for (const x of [40, 120, 200, 440, 520, 600]) lantern(x, 90);
    for (const x of [40, 140, 240, 400, 500, 600]) lantern(x, 376);
    // maples with red leaves
    for (const [i, [x, y, s]] of ([[16, 60, 13], [624, 60, 13], [14, 210, 12], [626, 230, 12], [20, 340, 12], [620, 340, 12]] as const).entries())
      tree(g, x, y, s, { leaf: i % 2 ? '#c83a1e' : '#e0602a', trunk: '#4a2e1a' }, 3500 + i);
    // wind chimes on the gate
    for (const x of [F.cx - 16, F.cx + 16]) {
      for (let k = -2; k <= 2; k += 2) VL(g, x + k, 38, 42 + Math.abs(k), '#c8b88a');
      m.anim.glints.push({ x, y: 42, c: '#fff6c0', ph: x });
    }
    // incense burner with curling smoke
    for (const x of [F.cx - 50, F.cx + 50]) {
      ell(g, x, 84, 6, 3, '#3a3030');
      R(g, x - 4, 78, 9, 6, '#7a6a4a'); R(g, x - 4, 78, 9, 1, '#a8946a');
      P(g, x, 76, '#ff8a3a');
      glow(m, x, 76, 6, '#ff8a3a', 0.2, 0.4, 3);
    }
    // fallen red leaves on the stones
    for (let i = 0; i < 40; i++) {
      const x = m.r.range(4, W - 4), y = m.r.range(40, H - 4);
      P(g, x, y, i % 3 ? '#d84a22' : '#f08a3a');
    }
    m.anim.fog.push({ y: 70, h: 20, c: '#f0e0d0', a: 0.14, spd: 3, n: 4 });
    // sunset light
    const sg = g.createLinearGradient(0, 0, W, H);
    sg.addColorStop(0, 'rgba(255,170,90,0.18)');
    sg.addColorStop(1, 'rgba(120,40,80,0.18)');
    g.fillStyle = sg;
    g.fillRect(0, 0, W, H);
    vignette(g, 0.35, 0.42, '60,10,20');
  },
};

// ───────────────────────── Moonlit observatory (sinnoh-champion-room) ─────────────────────────
const observatory: Design = {
  ground(m) {
    const slate = tiles(['#262a34', '#2c303a', '#323642'], m.seed, 40, { grout: '#1a1d24', ox: F.x0, oy: F.y0, noise: 0.06, bevel: false });
    const wood = planks(['#1a120c', '#3a2a1e', '#443224', '#4e3a2a'], m.seed + 1, 8);
    m.buf.all((x, y) => {
      // glass dome edge along the top: curved panes with stars
      if (y < 40) {
        const lx = (x - W / 2) / (W / 2);
        const curve = 34 - lx * lx * 14;
        if (y > curve) return 0x2a2630;
        const rib = Math.abs(((Math.atan2(y - 120, x - W / 2) * 12) / Math.PI) % 1) < 0.03;
        if (rib || Math.abs(y - curve * 0.5) < 0.6) return 0x5a5470;
        return hash(x, y, 3) < 0.012 ? 0xffffff : mix(0x0a0e24, 0x1e1a40, y / 40);
      }
      const d = dFloor(x, y);
      if (d < 0) return slate(x, y);
      if (d < 4) return d < 1 ? 0x0e1014 : 0x8a8ea0;
      return wood(x, y);
    });
    // faint silver star-chart engraving: constellations, graticule arcs and meridians
    const stars: [number, number][] = [];
    for (let i = 0; i < 40; i++) stars.push([F.x0 + 20 + hash(i, 1, 9) * (F.x1 - F.x0 - 40), F.y0 + 14 + hash(i, 2, 9) * (F.y1 - F.y0 - 28)]);
    for (const [sx, sy] of stars) for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) m.buf.set(Math.round(sx) + ox, Math.round(sy) + oy, ox || oy ? 0x8a92a8 : 0xe0e8f8);
    m.buf.shade(F.x0, F.y0, F.x1, F.y1, (x, y) => {
      // graticule: two shallow arcs, very faint
      const ar = Math.sqrt((x - F.cx) ** 2 + ((y - F.y1 - 260) * 1) ** 2);
      if (Math.abs(ar - 330) < 0.5 || Math.abs(ar - 420) < 0.5) return mix(m.buf.get(x, y), 0xa8b0c4, 0.35);
      return -1;
    });
    // constellation lines between nearby stars
    for (let i = 0; i < stars.length; i++) {
      const [ax, ay] = stars[i];
      let best = -1, bd = 1e9;
      for (let j = 0; j < stars.length; j++) {
        if (j === i) continue;
        const dd = Math.hypot(stars[j][0] - ax, stars[j][1] - ay);
        if (dd < bd && dd < 80) { bd = dd; best = j; }
      }
      if (best < 0 || best < i) continue;
      const [bx, by] = stars[best];
      const n = Math.ceil(bd);
      for (let k = 0; k <= n; k += 2) {
        const x = Math.round(ax + ((bx - ax) * k) / n), y = Math.round(ay + ((by - ay) * k) / n);
        m.buf.set(x, y, mix(m.buf.get(x, y), 0xa8b0c4, 0.4));
      }
    }
  },
  props(m) {
    const g = m.g;
    R(g, 0, 38, W, 4, '#1a161e');
    HL(g, 0, W, 38, '#8a8070');
    // bookshelves along both sides
    for (const x of [6, W - 26]) for (let y = 70; y < 350; y += 46) {
      R(g, x + 2, y + 40, 20, 3, 'rgba(0,0,0,0.3)');
      R(g, x - 1, y - 1, 22, 42, '#1a120c');
      R(g, x, y, 20, 40, '#4a3424');
      for (let sy = y + 3; sy < y + 38; sy += 9) {
        for (let bx = x + 2; bx < x + 18; bx += 2) R(g, bx, sy, 2, 7, ['#7a2a2a', '#2a4a7a', '#3a6a3a', '#8a6a2a', '#5a3a6a'][Math.floor(hash(bx, sy, 4) * 5)]);
        HL(g, x + 1, x + 18, sy + 7, '#2a1a10');
      }
    }
    // brass telescopes on tripods
    const scope = (x: number, y: number, dir: number) => {
      shadow(g, x + 4, y + 1, 9, 3);
      for (const lx of [-6, 0, 6]) for (let k = 0; k < 10; k++) P(g, x + (lx * k) / 10, y - 10 + k, '#5a4a30');
      poly(g, [x - 2 * dir, y - 10, x + 14 * dir, y - 20, x + 16 * dir, y - 17, x, y - 8], '#8a6a2a');
      poly(g, [x - 1 * dir, y - 10, x + 14 * dir, y - 19, x + 14 * dir, y - 18, x, y - 9], '#e8c060');
      ell(g, x + 15 * dir, y - 18, 2, 2, '#c8a040');
      m.anim.glints.push({ x: x + 15 * dir, y: y - 19, c: '#ffffff', ph: x });
    };
    scope(80, 80, 1); scope(560, 80, -1); scope(60, 360, 1); scope(580, 360, -1);
    // armillary spheres
    for (const [x, y] of [[180, 74], [460, 74], [200, 360], [440, 360]]) {
      shadow(g, x + 3, y + 2, 9, 3);
      R(g, x - 1, y - 2, 3, 4, '#5a4a30');
      ring(g, x, y - 10, 8, 8, '#c8a040');
      ring(g, x, y - 10, 8, 3, '#e8c060');
      ring(g, x, y - 10, 3, 8, '#a8802a');
      ell(g, x, y - 10, 1, 1, '#fff0b0');
    }
    // moonlight from the dome
    m.anim.beams.push({ x: 200, y: 20, tx: 260, ty: 260, w: 46, c: '#c8d8ff', ph: 0 }, { x: 440, y: 20, tx: 400, ty: 260, w: 40, c: '#c8d8ff', ph: 2 });
    for (let i = 0; i < 26; i++) m.anim.stars.push({ x: Math.round(m.r.range(10, W - 10)), y: Math.round(m.r.range(2, 26)), ph: i * 1.3, c: '#ffffff' });
    floorLight(g, 0.06, '200,215,255');
    vignette(g, 0.55, 0.4, '0,4,20');
  },
};

// ───────────────────────── Clockwork throne hall (ns-castle) ─────────────────────────
const clockwork: Design = {
  ground(m) {
    const S = 16; // parquet squares of alternating plank direction
    m.buf.all((x, y) => {
      if (y < 44) return -1;
      const d = dFloor(x, y);
      if (d < 0) {
        const lx = x - F.x0, ly = y - F.y0;
        const cx = Math.floor(lx / S), cy = Math.floor(ly / S);
        const vert = (cx + cy) & 1;
        const a = vert ? lx : ly;
        if (a % 4 === 0) return 0x140c08;
        if (lx % S === 0 || ly % S === 0) return 0x0e0806;
        const grain = vnoise(vert ? x * 2 : x * 0.2, vert ? y * 0.2 : y * 2, 3, m.seed + cx * 7 + cy);
        return pick([0x3a2214, 0x462a1a, 0x523220, 0x603c26], 0.5 + (grain - 0.5) * 0.7 + (hash(cx, cy, 3) - 0.5) * 0.2, x, y, 0.4);
      }
      if (d < 4) return d < 1 ? 0x080404 : d < 2.5 ? 0xd8b04a : 0x6a4a1a;
      return pick([0x24141a, 0x2c1a22, 0x34202a], 0.5 + (vnoise(x, y, 8, m.seed + 4) - 0.5) * 0.5, x, y);
    });
    // gold gear inlays near the floor corners (flat decals; the centre stays clear for the court lines)
    for (const [gx, gy] of [[F.x0 + 60, F.y0 + 44], [F.x1 - 60, F.y0 + 44], [F.x0 + 60, F.y1 - 44], [F.x1 - 60, F.y1 - 44]]) {
      m.buf.shade(gx - 22, gy - 22, gx + 22, gy + 22, (x, y) => {
        const dx = x + 0.5 - gx, dy = y + 0.5 - gy, r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
        const tooth = Math.cos(a * 10) > 0.3 ? 20 : 17;
        if ((r < tooth && r > tooth - 1.2) || Math.abs(r - 8) < 0.6 || (r < 16 && Math.abs(Math.sin(a * 3)) < 0.06 && r > 8)) return 0xc8a040;
        return -1;
      });
    }
    // wall: violet velvet curtains between giant clock faces
    m.buf.shade(0, 0, W, 44, (x, y) => {
      const fold = Math.sin(x * 0.6) * 0.5 + 0.5;
      return pick([0x2a0e3a, 0x3e164e, 0x521e66, 0x6a2a80], fold * 0.8 + y / 300, x, y, 0.5);
    });
  },
  props(m) {
    const g = m.g;
    R(g, 0, 42, W, 3, '#140a10');
    HL(g, 0, W, 42, '#d8b04a');
    const clock = (cx: number, cy: number, r: number) => {
      ell(g, cx + 2, cy + 2, r + 2, r + 2, 'rgba(0,0,0,0.35)');
      ell(g, cx, cy, r + 2, r + 2, '#6a4a1a');
      ell(g, cx, cy, r + 1, r + 1, '#d8b04a');
      ell(g, cx, cy, r - 1, r - 1, '#f4ead0');
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        P(g, cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3), '#3a2a1a');
        if (k % 3 === 0) P(g, cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4), '#3a2a1a');
      }
      const a1 = hash(cx, 0, 2) * Math.PI * 2, a2 = hash(cx, 1, 2) * Math.PI * 2;
      for (let k = 0; k < r * 0.55; k++) P(g, cx + Math.cos(a1) * k, cy + Math.sin(a1) * k, '#2a1a10');
      for (let k = 0; k < r * 0.8; k++) P(g, cx + Math.cos(a2) * k, cy + Math.sin(a2) * k, '#2a1a10');
      ell(g, cx, cy, 1, 1, '#d8b04a');
    };
    clock(90, 20, 16);
    clock(550, 20, 16);
    // brass gears turning on the walls (glinting teeth)
    for (const [x, y, r] of [[30, 22, 12], [150, 30, 9], [180, 14, 6], [460, 30, 9], [490, 14, 6], [610, 22, 12]] as const) {
      gear(g, x, y, r, '#c8a040');
      m.anim.glints.push({ x: x - r * 0.5, y: y - r * 0.4, c: '#fff6c0', ph: x * 0.3 });
    }
    // a lone throne on steps at the top
    R(g, F.cx - 40, 46, 80, 40, '#140a10');
    for (let i = 0; i < 4; i++) {
      R(g, F.cx - 38 + i * 5, 78 - i * 8, 76 - i * 10, 8, i % 2 ? '#3a2430' : '#4a2e3c');
      HL(g, F.cx - 38 + i * 5, F.cx + 37 - i * 5, 78 - i * 8, '#d8b04a');
    }
    throne(g, F.cx, 60, '#c8a040', '#521e66');
    // side gears + pendulum clocks down the walls
    for (const [x, y] of [[20, 140], [620, 140], [20, 290], [620, 290]]) {
      gear(g, x, y, 10, '#a8802a');
      gear(g, x + (x < W / 2 ? 12 : -12), y + 12, 6, '#c8a040');
    }
    for (const x of [24, W - 24]) {
      R(g, x - 8, 330, 16, 44, '#2a160c');
      R(g, x - 7, 331, 14, 42, '#4a2e1a');
      ell(g, x, 340, 5, 5, '#f4ead0');
      VL(g, x, 346, 364, '#c8a040');
      ell(g, x, 366, 3, 3, '#d8b04a');
      m.anim.pulses.push({ x: x - 3, y: 363, w: 6, h: 6, c: '#fff6c0', ph: x, spd: 3.2, a: 0.4 });
    }
    floorLight(g, 0.1, '255,230,190');
    vignette(g, 0.55, 0.4, '20,0,30');
  },
};

// ───────────────────────── Neon night arena (wyndon-stadium) ─────────────────────────
const neonArena: Design = {
  ground(m) {
    m.buf.all((x, y) => {
      const d = dFloor(x, y);
      if (d < 0) {
        // dark rubber with fine coloured granules
        const h = hash(x, y, m.seed);
        if (h < 0.025) return h < 0.008 ? 0x3a4a6a : 0x2a2a36;
        return pick([0x16161e, 0x1a1a24, 0x1e1e2a], 0.5 + (vnoise(x, y, 16, m.seed) - 0.5) * 0.4, x, y, 0.5);
      }
      if (d < 4) {
        // LED strips: cyan / magenta segments
        if (d < 1 || d >= 3) return 0x050508;
        const seg = Math.floor((x + y) / 24) & 1;
        return seg ? 0x2af0ff : 0xff3ad8;
      }
      return pick([0x0a0a10, 0x0e0e16, 0x12121c], 0.5 + (vnoise(x, y, 6, m.seed + 2) - 0.5) * 0.6, x, y);
    });
  },
  props(m) {
    const g = m.g;
    const dark = ['#14141e', '#1a1a26', '#202030'];
    const fans = ['#2a2a3a', '#343448', '#3a3a50'];
    bleachers(g, 0, 0, W, 66, dark, 'up', m.seed, '#0a0a12', 0.5, fans);
    bleachers(g, 0, 344, W, 36, dark, 'down', m.seed + 1, '#0a0a12', 0.5, fans);
    bleachersV(g, 0, 66, 40, 278, dark, 'left', m.seed + 2, '#0a0a12', 0.5, fans);
    bleachersV(g, W - 40, 66, 40, 278, dark, 'right', m.seed + 3, '#0a0a12', 0.5, fans);
    R(g, 0, 66, W, 2, '#2af0ff');
    R(g, 0, 342, W, 2, '#ff3ad8');
    // tiny phone lights in the dark stands
    for (let i = 0; i < 36; i++) {
      const top = i % 3 !== 0;
      const x = Math.round(m.r.range(2, W - 2)), y = Math.round(top ? m.r.range(2, 62) : m.r.range(348, 378));
      P(g, x, y, '#e8f0ff');
      m.anim.glints.push({ x, y, c: '#ffffff', ph: m.r.range(0, 60) });
    }
    // giant screens + spotlights at the corners
    for (const [x, y] of [[6, 6], [W - 66, 6], [6, 346], [W - 66, 346]]) {
      R(g, x - 2, y - 2, 64, 30, '#050508');
      const sg = g.createLinearGradient(x, y, x + 60, y + 26);
      sg.addColorStop(0, '#1a3a8a');
      sg.addColorStop(1, '#8a1a7a');
      g.fillStyle = sg;
      g.fillRect(x, y, 60, 26);
      for (let yy = y; yy < y + 26; yy += 2) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, yy, 60, 1); }
      m.anim.pulses.push({ x, y, w: 60, h: 26, c: '#ffffff', ph: x + y, spd: 1.3, a: 0.12 });
    }
    for (const [x, y] of [[70, 70], [W - 70, 70], [70, 340], [W - 70, 340]]) {
      ell(g, x, y, 4, 3, '#2a2a3a');
      ell(g, x, y, 2, 2, '#fffbe0');
      m.anim.beams.push({ x, y, tx: x < W / 2 ? F.cx - 80 : F.cx + 80, ty: F.cy, w: 50, c: x < W / 2 ? '#bff4ff' : '#ffc8f4', ph: x * 0.05 + y });
      glow(m, x, y, 16, '#ffffff', 0.35, 0.6, 2);
    }
    // LED strip chase
    for (let i = 0; i < 26; i++) {
      m.anim.pulses.push({ x: F.x0 + i * 20, y: F.y0 - 3, w: 8, h: 2, c: '#ffffff', ph: -i * 0.45, spd: 4, a: 0.7 });
      m.anim.pulses.push({ x: F.x1 - i * 20 - 8, y: F.y1 + 1, w: 8, h: 2, c: '#ffffff', ph: -i * 0.45, spd: 4, a: 0.7 });
    }
    glow(m, F.x0, F.cy, 40, '#2af0ff', 0.08, 0.2, 1.2);
    glow(m, F.x1, F.cy, 40, '#ff3ad8', 0.08, 0.2, 1.2);
    vignette(g, 0.45, 0.42, '0,0,10');
  },
};

export const ORIGINALS: Record<string, Design> = {
  'cerulean-cave': grotto,
  'mt-silver': nightSummit,
  'indigo-plateau': amphitheatre,
  'champion-room': candleHall,
  'meteor-falls': canyon,
  'mt-pyre': shrineCourt,
  'sinnoh-champion-room': observatory,
  'ns-castle': clockwork,
  'wyndon-stadium': neonArena,
};
