// Broken-ground decals for Ground/Rock moves (Earthquake, Rock Slide…). Reads as SHATTERED STONE, not lines:
// rings of displaced slab shards (lit top-left rims, shadowed bottom-right rims, dark gaps between them),
// a few short angular fault cracks that end in a point (no branching), and chunky 3-tone rubble.
// Top-down, light from the top-left; translucent so it sits on any floor material.

import { TAU } from './util';

type G = CanvasRenderingContext2D;
type Rng = () => number;

const GAP = 'rgba(34,22,14,0.82)';
const LIT = 'rgba(255,240,214,0.5)';
const SHADE = 'rgba(20,12,6,0.55)';
const ROCK_TOP = ['#b3a58e', '#a49680', '#bfb29a'];
const ROCK_SIDE = ['#6e6252', '#615646', '#786b59'];

type Pt = [number, number];

function poly(g: G, pts: Pt[], ox = 0, oy = 0) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy)));
  g.closePath();
}

/** Short angular fault: 2-4 long straight segments, wedge-shaped (wide at the root, sharp tip). */
function fault(g: G, r: Rng, x0: number, y0: number, ang: number, len: number, w0: number) {
  const segs = 2 + Math.floor(r() * 3);
  const pts: Pt[] = [[x0, y0]];
  let x = x0;
  let y = y0;
  for (let i = 0; i < segs; i++) {
    const a = ang + (r() - 0.5) * 0.6;
    const step = len / segs;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    pts.push([x, y]);
  }
  const L: Pt[] = [];
  const R: Pt[] = [];
  pts.forEach(([px, py], i) => {
    const [qx, qy] = pts[Math.min(pts.length - 1, i + 1)];
    const [ox, oy] = pts[Math.max(0, i - 1)];
    let dx = qx - ox;
    let dy = qy - oy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const w = i === pts.length - 1 ? 0 : w0 * (1 - i / (pts.length - 1)) + 0.6;
    L.push([px - dy * w, py + dx * w]);
    R.push([px + dy * w, py - dx * w]);
  });
  const shape: Pt[] = [...L, ...R.reverse()];
  g.fillStyle = GAP;
  poly(g, shape);
  g.fill();
  // far wall lit, near lip in shadow (1px each) — gives the gap depth
  const lit = Math.cos(ang) + Math.sin(ang) > 0 ? L : R.slice().reverse();
  g.strokeStyle = LIT;
  g.lineWidth = 1;
  g.beginPath();
  lit.forEach(([px, py], i) => (i ? g.lineTo(px + 0.7, py + 0.7) : g.moveTo(px + 0.7, py + 0.7)));
  g.stroke();
}

/** Ring of displaced slab shards between radii r0..r1 (the "shattered floor" look). */
function shards(g: G, r: Rng, cx: number, cy: number, r0: number, r1: number, n: number, lift = 1.6) {
  const start = r() * TAU;
  const gapA = 0.05 + (r() * 0.03);
  for (let i = 0; i < n; i++) {
    const a0 = start + (i / n) * TAU + gapA;
    const a1 = start + ((i + 1) / n) * TAU - gapA;
    const am = (a0 + a1) / 2 + (r() - 0.5) * 0.15;
    const ri = r0 * (0.92 + r() * 0.16);
    const ro = r1 * (0.85 + r() * 0.3);
    const pts: Pt[] = [
      [cx + Math.cos(a0) * ri, cy + Math.sin(a0) * ri],
      [cx + Math.cos(a0 + 0.02) * ro * (0.9 + r() * 0.12), cy + Math.sin(a0 + 0.02) * ro * (0.9 + r() * 0.12)],
      [cx + Math.cos(am) * ro * (1.04 + r() * 0.1), cy + Math.sin(am) * ro * (1.04 + r() * 0.1)],
      [cx + Math.cos(a1 - 0.02) * ro * (0.9 + r() * 0.12), cy + Math.sin(a1 - 0.02) * ro * (0.9 + r() * 0.12)],
      [cx + Math.cos(a1) * ri, cy + Math.sin(a1) * ri],
    ];
    // dark gap/shadow under the lifted shard
    g.fillStyle = GAP;
    poly(g, pts, lift, lift);
    g.fill();
    // shard face: slight tilt tint (some catch light, some face away)
    const tilt = Math.cos(am - Math.PI * 1.25); // facing top-left = brighter
    g.fillStyle = tilt > 0 ? `rgba(255,244,224,${0.1 + tilt * 0.12})` : `rgba(30,20,12,${0.08 - tilt * 0.12})`;
    poly(g, pts);
    g.fill();
    // lit top-left rim / shaded bottom-right rim
    g.lineWidth = 1;
    for (let k = 0; k < pts.length; k++) {
      const [x1, y1] = pts[k];
      const [x2, y2] = pts[(k + 1) % pts.length];
      const nx = y2 - y1;
      const ny = -(x2 - x1); // outward-ish normal (clockwise polygon)
      const facesLight = nx + ny < 0;
      g.strokeStyle = facesLight ? LIT : SHADE;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  }
}

/** Chunky rubble: dark side face, lighter top face, crisp outline. */
function rock(g: G, r: Rng, x: number, y: number, s: number) {
  const n = 5 + Math.floor(r() * 2);
  const rot = r() * TAU;
  const top: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const d = s * (0.7 + r() * 0.45);
    top.push([x + Math.cos(a) * d, y + Math.sin(a) * d * 0.75]);
  }
  const k = Math.floor(r() * ROCK_TOP.length);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  poly(g, top, 1.5, 2);
  g.fill();
  g.fillStyle = ROCK_SIDE[k];
  poly(g, top, 0, Math.max(1, s * 0.45));
  g.fill();
  g.fillStyle = ROCK_TOP[k];
  poly(g, top);
  g.fill();
  g.strokeStyle = 'rgba(40,28,18,0.85)';
  g.lineWidth = 0.8;
  poly(g, top, 0, 0);
  g.stroke();
  g.fillStyle = 'rgba(255,250,236,0.65)';
  g.fillRect(Math.round(x - s * 0.4), Math.round(y - s * 0.35), Math.max(1, Math.round(s * 0.55)), 1);
}

function pit(g: G, r: Rng, cx: number, cy: number, rad: number) {
  const grad = g.createRadialGradient(cx + rad * 0.2, cy + rad * 0.2, 0, cx, cy, rad);
  grad.addColorStop(0, 'rgba(30,20,12,0.7)');
  grad.addColorStop(0.75, 'rgba(30,20,12,0.4)');
  grad.addColorStop(1, 'rgba(30,20,12,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, rad, 0, TAU);
  g.fill();
  // inside a pit the bottom-right wall catches the light
  g.strokeStyle = 'rgba(255,236,200,0.35)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(cx, cy, rad * 0.7, 0.05 * Math.PI, 0.65 * Math.PI);
  g.stroke();
  for (let i = 0; i < 3; i++) rock(g, r, cx + (r() - 0.5) * rad * 0.8, cy + (r() - 0.5) * rad * 0.8, 1.6 + r() * 1.2);
}

function rubbleRing(g: G, r: Rng, cx: number, cy: number, r0: number, r1: number, count: number, s0: number, s1: number) {
  for (let i = 0; i < count; i++) {
    const a = r() * TAU;
    const d = r0 + r() * (r1 - r0);
    rock(g, r, cx + Math.cos(a) * d, cy + Math.sin(a) * d, s0 + r() * (s1 - s0));
  }
}

/** Single impact: small pit, one shard ring, 3-4 short faults, rubble. */
export function paintRockCrack(g: G, r: Rng, size: number) {
  const c = size / 2;
  shards(g, r, c, c, size * 0.09, size * 0.24, 6, 1.4);
  pit(g, r, c, c, size * 0.1);
  const n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (r() - 0.5) * 0.6;
    fault(g, r, c + Math.cos(a) * size * 0.22, c + Math.sin(a) * size * 0.22, a, size * (0.12 + r() * 0.1), 1.8);
  }
  rubbleRing(g, r, c, c, size * 0.2, size * 0.42, 6, 1.8, 3.2);
}

/** Heavy slam: deeper pit, two shard rings, rubble spray. */
export function paintRockCrater(g: G, r: Rng, size: number) {
  const c = size / 2;
  shards(g, r, c, c, size * 0.22, size * 0.36, 8, 1.8);
  shards(g, r, c, c, size * 0.1, size * 0.22, 6, 1.4);
  pit(g, r, c, c, size * 0.12);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + r() * 0.7;
    fault(g, r, c + Math.cos(a) * size * 0.35, c + Math.sin(a) * size * 0.35, a, size * (0.08 + r() * 0.06), 1.6);
  }
  rubbleRing(g, r, c, c, size * 0.3, size * 0.47, 9, 1.8, 3.4);
}

/** Earthquake epicentre: shattered floor in two rings plus long fault lines running out across the arena. */
export function paintFissure(g: G, r: Rng, size: number) {
  const c = size / 2;
  shards(g, r, c, c, size * 0.12, size * 0.2, 9, 1.8);
  shards(g, r, c, c, size * 0.05, size * 0.12, 6, 1.4);
  pit(g, r, c, c, size * 0.06);
  const n = 5 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (r() - 0.5) * 0.4;
    fault(g, r, c + Math.cos(a) * size * 0.2, c + Math.sin(a) * size * 0.2, a, size * (0.2 + r() * 0.08), 3);
  }
  rubbleRing(g, r, c, c, size * 0.15, size * 0.45, 18, 2, 4);
}
