// Cave arenas: Mt. Moon, Victory Road, Seafoam Islands, Dragon's Den, Area Zero.

import type { Design, MapCtx } from '../core';
import { F, FR, H, W, dFloor, floorCracks, impact, shimmerOn, vignette } from '../common';
import { caveRock, dirt, ice, slabs, water, flat } from '../ground';
import { fbm, grow, hash, hex, mix, pick, sdEllipse, sdRect, vnoise } from '../px';
import { R, P, HL, VL, altar, crystalCluster, ell, ledge, poly, ring, rock, shadow, shrine, softGlow, stalagmite, stamp } from '../kit';
import { ramp } from '../px';

// ───────────────────────── shared cave helpers ─────────────────────────
/** Raised-floor lip: the floor sits on a stone step (light top edge, dark face below). */
function lip(d: number, y: number, top: string, face: string, out: string): number {
  if (d < 1) return hex(top);
  if (y > F.y1 && d < 6) return d < 5 ? hex(face) : hex(out);
  if (d < 2.5) return hex(out);
  return -1;
}
/** Ladder hole in the cave floor. */
function hole(g: CanvasRenderingContext2D, x: number, y: number, rim: string) {
  const p = ramp(rim);
  ell(g, x, y, 10, 6, p.o);
  ell(g, x, y, 9, 5, '#0a0806');
  ell(g, x, y - 1, 9, 4, '#000');
  R(g, x - 4, y - 5, 2, 9, '#a87a4a');
  R(g, x + 2, y - 5, 2, 9, '#a87a4a');
  for (let k = -4; k < 4; k += 3) HL(g, x - 3, x + 2, y + k, '#d8a870');
  ell(g, x - 2, y - 6, 5, 1, p.l);
}
function moonStone(m: MapCtx, x: number, y: number, s = 4) {
  rock(m.g, x, y, s, s * 0.8, '#c8ccdc', x * 3 + y, { shadow: true });
  P(m.g, x - 1, y - 2, '#ffffff');
  m.anim.glows.push({ x, y, r: s * 4, c: '#d8e0ff', ph: x, spd: 1.1, lo: 0.08, hi: 0.3 });
  m.anim.glints.push({ x: x - 1, y: y - 2, c: '#ffffff', ph: x + y });
}
/** Fossil imprint stamped on rock. */
function fossil(g: CanvasRenderingContext2D, x: number, y: number, kind: 'spiral' | 'dome') {
  // generic fossils: a ribbed coiled shell, and a segmented dome shell
  const c = { a: '#3a2c20', b: '#c8b494', c: '#e8d8b8' };
  if (kind === 'spiral')
    stamp(g, x - 5, y - 5, ['...aaaa...', '..abcbca..', '.abaaaaba.', 'acabbbaca.', 'abacacabca', 'acabaabaca', 'abaabbbaba', '.acaaaaca.', '..abcbca..', '...aaaa...'], c);
  else stamp(g, x - 5, y - 4, ['...aaaa...', '..acccca..', '.abababab.', 'abcbcbcbca', 'ababababba', 'abcbcbcbca', '.aabbbbaa.', '...aaaa...'], c);
}

// ───────────────────────── Mt. Moon ─────────────────────────
const mtMoon: Design = {
  ground(m) {
    const rockS = caveRock(['#1a120c', '#3c2a1c', '#4e3826', '#644a32', '#7e6044'], m.seed, 12);
    const ground = dirt(['#5a4430', '#6a5038', '#7a5e42', '#a08460'], m.seed + 1, 0.015);
    const floor = slabs(['#5a4430', '#8a6c4c', '#9a7a58', '#ac8c68', '#c8a87e'], m.seed + 2, 40, { gaps: 0.45, speckle: 0.03 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) return floor(x, y);
      const l = lip(d, y, '#c8a87e', '#5a4430', '#2a1c12');
      if (l >= 0) return l;
      const rim = (y < F.y0 ? 26 : y > F.y1 ? 34 : 18) + (vnoise(x, y, 10, m.seed) - 0.5) * 12;
      // Mt. Moon Square crater (top centre)
      const cr = sdEllipse(x, y, F.cx, 40, 70, 26);
      if (cr < 0) return cr > -3 ? 0x3c2a1c : pick([0x6a5038, 0x7a5e42, 0x86684a], 0.5 + (F.cy - y) / 200 + (vnoise(x, y, 6, 3) - 0.5) * 0.4, x, y);
      if (d < rim) return ground(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 20, '#5a4430', '#c8a87e', [5, 11]);
    impact(g, F.x0 + 200, F.y0 + 60, 9, 11, '#5a4430', '#c8a87e');
    // the big Moon Stone in the crater
    rock(g, F.cx, 42, 14, 11, '#b8bccc', 77);
    P(g, F.cx - 6, 36, '#ffffff'); P(g, F.cx - 5, 35, '#ffffff');
    m.anim.glows.push({ x: F.cx, y: 40, r: 50, c: '#c8d4ff', ph: 0, spd: 0.8, lo: 0.15, hi: 0.4 });
    m.anim.glints.push({ x: F.cx - 5, y: 35, c: '#ffffff', ph: 1 });
    for (const [x, y] of [[40, 40], [150, 30], [600, 36], [500, 58], [20, 330], [614, 352], [210, 368], [432, 374]]) moonStone(m, x, y, 3 + ((x + y) % 2));
    for (const [x, y, k] of [[96, 18, 'spiral'], [560, 22, 'dome'], [16, 220, 'dome'], [626, 120, 'spiral'], [300, 372, 'spiral']] as const) fossil(g, x, y, k);
    for (const [x, y, w, h] of [[66, 70, 4, 12], [588, 72, 5, 14], [16, 120, 4, 10], [626, 300, 4, 11], [520, 376, 4, 10], [126, 376, 5, 11]]) stalagmite(g, x, y, w, h, '#5e4630');
    for (const [i, [x, y, s]] of ([[200, 28, 8], [420, 24, 9], [30, 280, 9], [612, 210, 8], [360, 368, 7], [560, 370, 8]] as const).entries()) rock(g, x, y, s, s * 0.75, '#6e5238', i * 9 + 4);
    hole(g, 30, 82, '#7a5e42');
    hole(g, 612, 340, '#7a5e42');
    // Team Rocket was here: a dropped crate
    R(g, 556, 48, 16, 12, '#3a2414'); R(g, 557, 49, 14, 10, '#8a5a30'); R(g, 557, 49, 14, 2, '#b07a44'); VL(g, 564, 49, 58, '#5a3a1e');
    vignette(g, 0.6);
  },
};

// ───────────────────────── Victory Road ─────────────────────────
const victoryRoad: Design = {
  ground(m) {
    const rockS = caveRock(['#14120e', '#2e2a22', '#3c382e', '#4c473b', '#625c4e'], m.seed, 15);
    const ground = dirt(['#4c463a', '#5a5446', '#686252', '#8a8270'], m.seed + 1, 0.02);
    const floor = slabs(['#4c463a', '#7a7060', '#8a806e', '#9c927e', '#b4aa94'], m.seed + 2, 32, { gaps: 0.35 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 3);
      if (d < 0) return floor(x, y);
      const l = lip(d, y, '#b4aa94', '#4c463a', '#1e1a14');
      if (l >= 0) return l;
      // terraces: cliff faces stepping up toward the top
      if (y < 70) for (const ty of [56, 30]) {
        const edge = ty + (vnoise(x, ty, 14, m.seed) - 0.5) * 6;
        if (y > edge && y < edge + 7) return pick([0x2e2a22, 0x3c382e, 0x4c473b], 0.3 + ((x * 7) % 5) / 10 - (y - edge) / 14, x, y);
        if (y >= edge - 1 && y <= edge) return 0x8a8270;
      }
      const rim = (y < F.y0 ? 22 : y > F.y1 ? 34 : 16) + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (d < rim || y < 56) return y < 56 && hash(x >> 4, y >> 4, 5) < 0.2 ? rockS(x, y) : ground(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 22, '#4c463a', '#b4aa94', [5, 12]);
    // strength boulders + floor switches
    const boulder = (x: number, y: number, s: number, i: number) => rock(g, x, y, s, s * 0.85, '#8a7c66', 50 + i, { crack: true });
    const sw = (x: number, y: number) => {
      ell(g, x, y, 7, 4, '#2e2a22');
      ell(g, x, y, 6, 3, '#6a6a7a');
      ell(g, x - 1, y - 1, 4, 2, '#9a9aaa');
    };
    for (const [i, [x, y, s]] of ([[24, 120, 11], [616, 150, 11], [100, 360, 10], [540, 362, 11], [470, 44, 9], [170, 46, 9], [612, 300, 9], [26, 300, 10]] as const).entries()) boulder(x, y, s, i);
    sw(64, 360); sw(580, 342); sw(24, 210);
    for (const [i, [x, y, s]] of ([[60, 20, 6], [250, 14, 7], [380, 18, 6], [580, 16, 8], [330, 376, 6], [210, 372, 5]] as const).entries()) rock(g, x, y, s, s * 0.75, '#4c473b', i * 13);
    hole(g, F.cx, 46, '#686252');
    // ladders up the terraces
    for (const x of [120, 520]) for (let y = 26; y < 66; y += 3) { R(g, x - 4, y, 2, 3, '#7a5432'); R(g, x + 3, y, 2, 3, '#7a5432'); HL(g, x - 3, x + 3, y, '#c89a62'); }
    for (const [x, y, w, h] of [[16, 70, 5, 14], [624, 72, 5, 13], [270, 52, 4, 10], [372, 54, 4, 10]]) stalagmite(g, x, y, w, h, '#4c473b');
    vignette(g, 0.6);
  },
};

// ───────────────────────── Seafoam Islands ─────────────────────────
const seafoam: Design = {
  ground(m) {
    const rockS = caveRock(['#0e1a2e', '#22385a', '#2c4668', '#3c5a80', '#5a7aa0'], m.seed, 13);
    const floor = ice(['#9cc8e4', '#b4dcf2', '#d0ecfa', '#ffffff'], m.seed + 1);
    const rim = slabs(['#3a5a80', '#c8dcec', '#dae8f4', '#e8f2fa', '#ffffff'], m.seed + 2, 12, { speckle: 0.02, gaps: 0.5 });
    const sea = water(['#0e3a6a', '#1a5a96', '#5aa8e0', '#d8f0ff'], m.seed + 3, { foam: 1.6 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 8);
      if (d < 0) return d > -2 ? 0xffffff : floor(x, y);
      if (d < 5) return d < 1.5 ? 0x5a7aa0 : d > 4 ? 0x3c5a80 : snowy(x, y, m.seed + 9);
      // the cold current flows along the bottom and up the right side
      const wd = Math.min(y - 350 - vnoise(x, 0, 30, m.seed) * 10, x - 596 - vnoise(0, y, 30, m.seed) * 8);
      const wv = Math.max(y - 350 - vnoise(x, 0, 30, m.seed) * 10, x - 596 - vnoise(0, y, 30, m.seed) * 8);
      if (wv > 0 && (y > 300 || x > 600)) {
        const dd = Math.max(0, wv);
        if ((x + Math.floor(y * 0.5)) % 26 < 2 && dd > 4) return 0x8ad0f8;
        return sea(x, y, dd);
      }
      void wd;
      const r = (y < F.y0 ? 24 : 16) + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (d < r) return snowy(x, y, m.seed);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 14, '#ffffff', undefined, [6, 14]);
    for (let i = 0; i < 18; i++) {
      const x = m.r.range(F.x0 + 10, F.x1 - 10), y = m.r.range(F.y0 + 10, F.y1 - 10);
      HL(g, x, x + m.r.int(3, 9), y, '#ffffff');
    }
    for (const [i, [x, y, s]] of ([[40, 40, 10], [130, 26, 8], [510, 30, 9], [598, 50, 11], [20, 190, 9], [30, 300, 10], [200, 20, 6]] as const).entries()) rock(g, x, y, s, s * 0.8, '#5a7aa0', i * 7 + 1, { snow: true });
    for (const [i, [x, y, s]] of ([[40, 86, 6], [600, 86, 6], [300, 52, 6], [350, 50, 5], [12, 120, 5], [620, 250, 5]] as const).entries()) {
      crystalCluster(g, x, y, s, '#9fe8ff', i * 5 + 3);
      m.anim.glints.push({ x, y: y - s * 1.5, c: '#ffffff', ph: i * 2 });
    }
    // rocks sticking out of the current
    for (const [i, [x, y]] of ([[120, 366], [260, 372], [420, 364], [620, 330], [612, 160]] as const).entries()) rock(g, x, y, 7, 5, '#3c5a80', 90 + i, { snow: true });
    shimmerOn(m, 70, (x, y) => (y > 356 || x > 604) && dFloor(x, y, 8) > 6, '#e8f8ff');
    for (let i = 0; i < 10; i++) m.anim.pulses.push({ x: 40 + i * 58, y: 368, w: 14, h: 1, c: '#ffffff', ph: i * 0.6, spd: 2.5, a: 0.6 });
    for (const y of [120, 200, 280]) m.anim.ripples.push({ x: 620, y, r: 10, ph: y * 0.01, c: '#d8f0ff' });
    m.anim.fog.push({ y: 360, h: 24, c: '#e8f4ff', a: 0.1, spd: 10, n: 6 });
    vignette(g, 0.5, 0.42, '0,10,40');
  },
};
function snowy(x: number, y: number, seed: number) {
  const n = vnoise(x, y, 14, seed + 5);
  if (hash(x, y, seed) < 0.01) return 0xffffff;
  return pick([0xa8c4dc, 0xc4dae8, 0xdae8f4, 0xeef6fc], 0.4 + (n - 0.5) * 1.1, x, y, 0.6);
}

// ───────────────────────── Dragon's Den ─────────────────────────
const dragonsDen: Design = {
  ground(m) {
    const rockS = caveRock(['#060e12', '#13262e', '#1a343e', '#24464f', '#346068'], m.seed, 14);
    const floor = slabs(['#2c383c', '#5a6a70', '#68787e', '#7a8a90', '#94a4aa'], m.seed + 1, 30, { gaps: 0.3 });
    const wat = water(['#08262e', '#0e3a44', '#3a8a8a', '#a8f0e0'], m.seed + 2, { foam: 1.2 });
    const bank = slabs(['#13262e', '#2c464e', '#34505a', '#3e5c66', '#4e6e78'], m.seed + 4, 12);
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < -2) return floor(x, y);
      if (d < 0) return d < -1 ? 0x94a4aa : 0x2c383c;
      // shrine island in the pool above the floor
      const isl = sdEllipse(x, y, F.cx, 40, 46, 20);
      if (isl < 0) return isl > -2 ? 0x7a8a90 : (hash(x >> 3, y >> 3, 3) < 0.5 ? 0x68787e : 0x5e6e74);
      // the den's water: a wide moat around the floor, pooling at the top
      const outer = Math.min(-sdRect(x, y, { x0: 14, y0: 6, x1: W - 14, y1: H - 26 }, 26), 999);
      const dw = Math.min(d, outer, isl);
      if (outer > 0 && (d < 14 || y < F.y0)) return wat(x, y, dw);
      const r = 14 + (vnoise(x, y, 10, m.seed) - 0.5) * 10;
      if (outer > -r) return bank(x, y);
      return rockS(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 18, '#2c383c', '#94a4aa');
    shrine(g, F.cx, 46);
    for (const x of [F.cx - 26, F.cx + 26]) {
      R(g, x - 1, 38, 3, 10, '#5a4a3a');
      R(g, x - 3, 33, 7, 6, '#3a3030');
      R(g, x - 2, 34, 5, 4, '#ffd27a');
      m.anim.glows.push({ x, y: 36, r: 14, c: '#ffc860', ph: x, spd: 3, lo: 0.3, hi: 0.5 });
    }
    // stepping stones from the floor to the island
    for (const [i, y] of [64, 74, 84].entries()) rock(g, F.cx + (i - 1) * 4, y, 5, 3, '#68787e', 120 + i, { shadow: false });
    for (const [i, [x, y, s]] of ([[30, 60, 7], [610, 64, 7], [20, 360, 8], [622, 360, 7]] as const).entries()) {
      crystalCluster(g, x, y, s, '#7af0d8', i * 3 + 7);
      m.anim.glints.push({ x, y: y - s * 1.6, c: '#ffffff', ph: i * 1.3 });
    }
    for (const [x, y, w, h] of [[10, 160, 5, 14], [630, 200, 5, 15], [10, 280, 4, 12], [628, 120, 4, 12]]) stalagmite(g, x, y, w, h, '#24464f');
    shimmerOn(m, 90, (x, y) => { const d = dFloor(x, y, 6); return d > 2 && (d < 13 || (y < F.y0 - 2 && sdEllipse(x, y, F.cx, 40, 50, 24) > 0)) && x > 20 && x < W - 20 && y > 10; }, '#a8f0e0');
    m.anim.ripples.push({ x: 140, y: 40, r: 14, ph: 0.2, c: '#a8f0e0' }, { x: 500, y: 34, r: 16, ph: 0.6, c: '#a8f0e0' }, { x: 200, y: 70, r: 10, ph: 0.9, c: '#a8f0e0' });
    // a whirlpool off to the side
    for (let k = 0; k < 3; k++) ring(g, 470, 56, 8 - k * 2.5, 4 - k * 1.2, '#3a8a8a');
    m.anim.rings.push({ x: 470, y: 56, rx: 12, ry: 6, c: '#a8f0e0', ph: 0.3 });
    m.anim.fog.push({ y: 30, h: 30, c: '#a8f0e0', a: 0.07, spd: 6, n: 5 });
    vignette(g, 0.6, 0.4, '0,10,12');
  },
};

// ───────────────────────── Area Zero ─────────────────────────
const TERA = ['#ff7ad8', '#8af0ff', '#ffe17a', '#a8ff8a', '#c8a0ff'];
const areaZero: Design = {
  ground(m) {
    const moss = grassLike(m.seed);
    const face = (x: number, y: number) => pick([0x1c3a36, 0x264c46, 0x30605a], 0.5 + Math.sin(y * 1.3 + vnoise(x, y, 8, m.seed) * 4) * 0.4, x, y, 0.4);
    const floor = slabs(['#2c5a5c', '#5a6a68', '#6a7a76', '#7a8a86', '#9aaaa6'], m.seed + 1, 38, { gaps: 0.4, speckle: 0.02 });
    m.buf.all((x, y) => {
      const d = dFloor(x, y, 6);
      if (d < 0) return floor(x, y);
      if (d < 6) {
        // terastal crystal rim: faceted segments in rotating hues
        const seg = Math.floor((x + y * 0.5) / 14);
        const base = hex(TERA[((seg % 5) + 5) % 5]);
        const lx = (x + y * 0.5) - seg * 14;
        if (d < 1 || d > 5) return mix(base, 0x102020, 0.5);
        return lx < 1 ? mix(base, 0xffffff, 0.6) : lx < 7 ? mix(base, 0xffffff, 0.25) : base;
      }
      const t = d - 6 + (vnoise(x, y, 16, m.seed) - 0.5) * 12;
      const k = ((t % 26) + 26) % 26;
      if (k > 20) return face(x, y);
      if (k > 19) return 0x8ad0a8;
      return moss(x, y);
    });
  },
  props(m) {
    const g = m.g;
    floorCracks(m, 10, '#4ad8e8', undefined, [5, 12]);
    // the Zero Lab dome at the top
    const cx = F.cx, cy = 40;
    shadow(g, cx + 8, cy + 18, 46, 8);
    ell(g, cx, cy + 6, 44, 20, '#5a6a78');
    ell(g, cx, cy, 42, 22, '#2a3440');
    ell(g, cx, cy, 40, 20, '#e8eef4');
    ell(g, cx - 8, cy - 6, 26, 10, '#ffffff');
    for (let i = -3; i <= 3; i++) R(g, cx + i * 11 - 3, cy + 10, 6, 4, '#1a2a3a');
    R(g, cx - 6, cy + 12, 12, 10, '#2a3a4a');
    R(g, cx - 5, cy + 13, 10, 8, '#8af0ff');
    m.anim.glows.push({ x: cx, y: cy + 16, r: 18, c: '#8af0ff', ph: 0, spd: 1, lo: 0.2, hi: 0.4 });
    // tera crystal formations
    const spots: [number, number, number][] = [[30, 50, 9], [120, 30, 7], [220, 60, 6], [430, 58, 6], [530, 28, 8], [612, 52, 9], [18, 170, 7], [24, 270, 8], [620, 160, 8], [616, 280, 7], [40, 366, 9], [160, 372, 7], [300, 376, 6], [470, 370, 8], [600, 368, 9]];
    for (const [i, [x, y, s]] of spots.entries()) {
      const c = TERA[i % 5];
      crystalCluster(g, x, y, s, c, i * 17 + 5);
      m.anim.glows.push({ x, y: y - s, r: s * 3.5, c, ph: i * 0.7, spd: 1.2, lo: 0.1, hi: 0.3 });
      m.anim.glints.push({ x, y: y - s * 1.7, c: '#ffffff', ph: i * 1.9 });
    }
    for (let i = 0; i < 40; i++) {
      const x = m.r.range(4, W - 4), y = m.r.range(4, H - 4);
      if (dFloor(x, y) < 10) continue;
      P(g, x, y, TERA[i % 5]);
      P(g, x + 1, y, '#ffffff');
    }
    for (let i = 0; i < 30; i++) {
      const x = Math.round(m.r.range(0, W)), y = Math.round(m.r.range(0, H));
      if (dFloor(x, y) > 12) m.anim.stars.push({ x, y, ph: i, c: TERA[i % 5] });
    }
    vignette(g, 0.5, 0.42, '0,20,20');
  },
};
function grassLike(seed: number) {
  return (x: number, y: number) => {
    const cx = Math.floor(x / 5), cy = Math.floor(y / 4);
    if (hash(cx, cy, seed) < 0.25 && y % 4 === 1 && (x % 5 === 1 || x % 5 === 3)) return 0x8ad070;
    return pick([0x2e6a3a, 0x3a7c44, 0x4a8e4e], 0.5 + (vnoise(x, y, 20, seed) - 0.5) * 0.9, x, y, 0.6);
  };
}

export const CAVES: Record<string, Design> = {
  'area-zero': areaZero,
  'mt-moon': mtMoon,
  'victory-road': victoryRoad,
  'seafoam-islands': seafoam,
  'dragons-den': dragonsDen,
};
