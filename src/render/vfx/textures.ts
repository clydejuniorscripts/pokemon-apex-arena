// Procedural particle textures, rendered once per (shape, colour) and cached.
// Every texture is drawn centred; its nominal radius is R (so a particle of size s draws s*2 wide).

import { TAU, darken, hexA, lighten, makeCanvas, rgb, seeded, starPath } from './util';

export const S = {
  SOFT: 0, // radial glow with a hot white core (additive)
  GLOW: 1, // pure colour halo, no core (additive)
  DOT: 2, // hard pixel square (crisp)
  STREAK: 3, // elongated spark, stretched along velocity
  STAR4: 4, // 4-point twinkle (additive)
  STAR5: 5, // cartoon impact star, white with coloured rim
  FLAME: 6, // teardrop flame lick (additive)
  SMOKE: 7, // lumpy puff (normal blend)
  LEAF: 8,
  PETAL: 9,
  FEATHER: 10,
  SHARD: 11, // faceted ice crystal
  ROCK: 12, // shaded rubble chunk
  BUBBLE: 13,
  DROP: 14, // water droplet
  FLAKE: 15, // snowflake
  HEART: 16,
  GEAR: 17,
  CRESCENT: 18, // slash crescent (additive)
  RING: 19, // thin ring
  GLYPH: 20, // rune circle
  SCALE: 21, // dragon scale diamond
  ARROW: 22, // stat arrow
  SLIME: 23, // sludge glob
  HEX: 24, // hex cell outline
  WISP: 25, // ghost wisp (dark, normal blend)
  SPIKE: 26, // steel spike / caltrop
  NOTE: 27, // music note (sound moves)
  SEED: 28,
  MOTE: 29, // tiny hard bright pixel w/ halo (additive)
} as const;
export type Shape = (typeof S)[keyof typeof S];

export const R = 16; // texture radius in px (textures are 2R+pad square)
const PAD = 2;

const cache = new Map<number, HTMLCanvasElement>();
const colorIds = new Map<string, number>();
const colorList: string[] = [];

/** Interns a colour string → small integer id. */
export function colorId(c: string): number {
  let id = colorIds.get(c);
  if (id === undefined) {
    id = colorList.length;
    colorList.push(c);
    colorIds.set(c, id);
  }
  return id;
}
export const colorOf = (id: number) => colorList[id] ?? '#ffffff';

export function tex(shape: number, color: number): HTMLCanvasElement {
  const key = shape * 4096 + color;
  let c = cache.get(key);
  if (!c) {
    c = build(shape, colorOf(color));
    cache.set(key, c);
  }
  return c;
}

/**
 * Texture atlas: every (shape, colour) texture is packed into a few big canvases so thousands of
 * drawImage calls share one source image (the GPU canvas backend batches those far better).
 */
export interface TexRef {
  img: HTMLCanvasElement;
  sx: number;
  sy: number;
  w: number;
  h: number;
}
const ATLAS = 2048;
const SLOT = 72; // fits the big (68px) textures; small ones use a quarter slot
const atlases: { c: HTMLCanvasElement; g: CanvasRenderingContext2D }[] = [];
let slotIdx = 0;
let quad: { x: number; y: number; img: HTMLCanvasElement; g: CanvasRenderingContext2D; n: number } | null = null;
const refs: (TexRef | undefined)[][] = [];

function allocSlot() {
  const per = Math.floor(ATLAS / SLOT);
  const perAtlas = per * per;
  const ai = Math.floor(slotIdx / perAtlas);
  if (!atlases[ai]) {
    const c = document.createElement('canvas');
    c.width = c.height = ATLAS;
    atlases[ai] = { c, g: c.getContext('2d')! };
  }
  const k = slotIdx % perAtlas;
  slotIdx++;
  const a = atlases[ai];
  return { img: a.c, g: a.g, x: (k % per) * SLOT, y: Math.floor(k / per) * SLOT };
}

export function texRef(shape: number, color: number): TexRef {
  let row = refs[shape];
  if (!row) row = refs[shape] = [];
  let r = row[color];
  if (r) return r;
  const c = tex(shape, color);
  let x: number;
  let y: number;
  let img: HTMLCanvasElement;
  let g: CanvasRenderingContext2D;
  if (c.width <= SLOT / 2) {
    // small textures: 4 per slot
    if (!quad || quad.n >= 4) {
      const s = allocSlot();
      quad = { ...s, n: 0 };
    }
    x = quad.x + (quad.n % 2) * (SLOT / 2);
    y = quad.y + Math.floor(quad.n / 2) * (SLOT / 2);
    img = quad.img;
    g = quad.g;
    quad.n++;
  } else {
    const s = allocSlot();
    x = s.x;
    y = s.y;
    img = s.img;
    g = s.g;
  }
  g.drawImage(c, x, y);
  r = { img, sx: x, sy: y, w: c.width, h: c.height };
  row[color] = r;
  return r;
}

function build(shape: number, col: string): HTMLCanvasElement {
  const big = shape === S.SMOKE || shape === S.SOFT || shape === S.GLOW || shape === S.FLAME || shape === S.WISP;
  const r = big ? R * 2 : R; // higher-res for big soft things
  const size = r * 2 + PAD * 2;
  const [c, g] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const rnd = seeded(shape * 977 + col.length * 31 + rgb(col)[0]);
  g.translate(cx, cy);
  const sc = r / R; // so drawing code below can use R-space units
  g.scale(sc, sc);
  switch (shape) {
    case S.SOFT: {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.18, lighten(col, 0.6));
      gr.addColorStop(0.42, hexA(col, 0.75));
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
      break;
    }
    case S.GLOW: {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, hexA(col, 0.9));
      gr.addColorStop(0.35, hexA(col, 0.45));
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
      break;
    }
    case S.DOT:
      g.fillStyle = col;
      g.fillRect(-R * 0.7, -R * 0.7, R * 1.4, R * 1.4);
      break;
    case S.MOTE: {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, hexA(col, 0.5));
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
      g.fillStyle = '#ffffff';
      g.fillRect(-R * 0.25, -R * 0.25, R * 0.5, R * 0.5);
      break;
    }
    case S.STREAK: {
      // horizontal spindle; drawn stretched along velocity
      g.save();
      g.scale(1, 0.28);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.3, lighten(col, 0.4));
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, R, 0, TAU);
      g.fill();
      g.restore();
      break;
    }
    case S.STAR4: {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.45);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
      g.fillStyle = lighten(col, 0.7);
      for (let i = 0; i < 4; i++) {
        g.save();
        g.rotate((i * Math.PI) / 2);
        g.beginPath();
        g.moveTo(0, -R);
        g.quadraticCurveTo(R * 0.12, -R * 0.12, R * 0.0, 0);
        g.quadraticCurveTo(-R * 0.12, -R * 0.12, 0, -R);
        g.fill();
        g.beginPath();
        g.moveTo(-R * 0.13, 0);
        g.lineTo(0, -R);
        g.lineTo(R * 0.13, 0);
        g.fill();
        g.restore();
      }
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, R * 0.16, 0, TAU);
      g.fill();
      break;
    }
    case S.STAR5: {
      g.lineJoin = 'round';
      starPath(g, 0, 0, R * 0.92, 5, 0.48);
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = R * 0.14;
      g.strokeStyle = col;
      g.stroke();
      starPath(g, 0, 0, R * 0.5, 5, 0.48);
      g.fillStyle = lighten(col, 0.55);
      g.fill();
      break;
    }
    case S.FLAME: {
      // teardrop pointing up (-y); drawn rotated so the tip trails motion
      // a licking teardrop: crisp silhouette, hot core near the base, a flicked tip
      const gr = g.createRadialGradient(0, R * 0.45, 0, 0, R * 0.3, R * 1.25);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.22, lighten(col, 0.6));
      gr.addColorStop(0.55, col);
      gr.addColorStop(1, hexA(col, 0.35));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(R * 0.12, -R);
      g.bezierCurveTo(R * 0.3, -R * 0.55, R * 0.72, -R * 0.15, R * 0.6, R * 0.45);
      g.bezierCurveTo(R * 0.5, R * 0.92, -R * 0.5, R * 0.92, -R * 0.6, R * 0.45);
      g.bezierCurveTo(-R * 0.7, R * 0.0, -R * 0.25, -R * 0.35, -R * 0.05, -R * 0.55);
      g.quadraticCurveTo(R * 0.05, -R * 0.75, R * 0.12, -R);
      g.fill();
      // inner hot tongue
      g.fillStyle = hexA(lighten(col, 0.75), 0.85);
      g.beginPath();
      g.moveTo(0, -R * 0.2);
      g.bezierCurveTo(R * 0.3, R * 0.1, R * 0.32, R * 0.6, 0, R * 0.68);
      g.bezierCurveTo(-R * 0.32, R * 0.6, -R * 0.3, R * 0.1, 0, -R * 0.2);
      g.fill();
      break;
    }
    case S.SMOKE: {
      // lumpy cloud of overlapping soft circles
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const d = rnd() * R * 0.4;
        const rr = R * (0.38 + rnd() * 0.3);
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const gr = g.createRadialGradient(x - rr * 0.2, y - rr * 0.25, 0, x, y, rr);
        gr.addColorStop(0, hexA(lighten(col, 0.25), 0.55));
        gr.addColorStop(0.6, hexA(col, 0.35));
        gr.addColorStop(1, hexA(col, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, rr, 0, TAU);
        g.fill();
      }
      break;
    }
    case S.WISP: {
      const gr = g.createRadialGradient(0, R * 0.2, 0, 0, 0, R);
      gr.addColorStop(0, hexA(darken(col, 0.6), 0.95));
      gr.addColorStop(0.5, hexA(col, 0.55));
      gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -R);
      g.bezierCurveTo(R * 0.7, -R * 0.4, R * 0.9, R * 0.5, 0, R * 0.8);
      g.bezierCurveTo(-R * 0.9, R * 0.5, -R * 0.7, -R * 0.4, 0, -R);
      g.fill();
      break;
    }
    case S.LEAF: {
      g.rotate(-0.5);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-R * 0.95, 0);
      g.quadraticCurveTo(0, -R * 0.75, R * 0.95, 0);
      g.quadraticCurveTo(0, R * 0.75, -R * 0.95, 0);
      g.fill();
      g.fillStyle = lighten(col, 0.35);
      g.beginPath();
      g.moveTo(-R * 0.8, 0);
      g.quadraticCurveTo(0, -R * 0.6, R * 0.8, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = darken(col, 0.4);
      g.lineWidth = R * 0.09;
      g.beginPath();
      g.moveTo(-R * 0.95, 0);
      g.lineTo(R * 0.8, 0);
      g.stroke();
      break;
    }
    case S.PETAL: {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, R * 0.9);
      g.bezierCurveTo(R * 0.9, R * 0.2, R * 0.6, -R * 0.9, 0, -R * 0.55);
      g.bezierCurveTo(-R * 0.6, -R * 0.9, -R * 0.9, R * 0.2, 0, R * 0.9);
      g.fill();
      g.fillStyle = hexA('#ffffff', 0.45);
      g.beginPath();
      g.ellipse(-R * 0.15, -R * 0.1, R * 0.18, R * 0.42, -0.3, 0, TAU);
      g.fill();
      break;
    }
    case S.FEATHER: {
      g.rotate(0.6);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -R);
      g.quadraticCurveTo(R * 0.45, -R * 0.1, 0, R * 0.85);
      g.quadraticCurveTo(-R * 0.45, -R * 0.1, 0, -R);
      g.fill();
      g.strokeStyle = darken(col, 0.35);
      g.lineWidth = R * 0.07;
      g.beginPath();
      g.moveTo(0, -R * 0.9);
      g.lineTo(0, R);
      for (let i = -3; i <= 3; i++) {
        g.moveTo(0, i * R * 0.2);
        g.lineTo(R * 0.3, i * R * 0.2 - R * 0.15);
        g.moveTo(0, i * R * 0.2);
        g.lineTo(-R * 0.3, i * R * 0.2 - R * 0.15);
      }
      g.stroke();
      break;
    }
    case S.SHARD: {
      // elongated crystal with two-tone facets
      const L = R * 0.98;
      const W = R * 0.36;
      g.fillStyle = lighten(col, 0.55);
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(W, -L * 0.15);
      g.lineTo(0, L);
      g.closePath();
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(-W, -L * 0.15);
      g.lineTo(0, L);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = R * 0.07;
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(W, -L * 0.15);
      g.lineTo(0, L);
      g.lineTo(-W, -L * 0.15);
      g.closePath();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fillRect(W * 0.15, -L * 0.55, W * 0.3, L * 0.35);
      break;
    }
    case S.ROCK: {
      const n = 7;
      const pts: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd() * 0.4;
        const d = R * (0.68 + rnd() * 0.3);
        pts.push(Math.cos(a) * d, Math.sin(a) * d);
      }
      const poly = (s: number, ox: number, oy: number) => {
        g.beginPath();
        for (let i = 0; i < n; i++) g.lineTo(pts[i * 2] * s + ox, pts[i * 2 + 1] * s + oy);
        g.closePath();
      };
      poly(1, 0, 0);
      g.fillStyle = darken(col, 0.45);
      g.fill();
      poly(0.86, -R * 0.06, -R * 0.08);
      g.fillStyle = col;
      g.fill();
      poly(0.45, -R * 0.22, -R * 0.26);
      g.fillStyle = lighten(col, 0.3);
      g.fill();
      g.strokeStyle = darken(col, 0.6);
      g.lineWidth = R * 0.1;
      poly(1, 0, 0);
      g.stroke();
      break;
    }
    case S.BUBBLE: {
      const gr = g.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 0.9);
      gr.addColorStop(0, hexA(col, 0.1));
      gr.addColorStop(1, hexA(col, 0.55));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, R * 0.9, 0, TAU);
      g.fill();
      g.strokeStyle = lighten(col, 0.5);
      g.lineWidth = R * 0.1;
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(-R * 0.35, -R * 0.38, R * 0.2, R * 0.13, -0.6, 0, TAU);
      g.fill();
      break;
    }
    case S.DROP: {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -R);
      g.bezierCurveTo(R * 0.25, -R * 0.4, R * 0.62, R * 0.1, R * 0.62, R * 0.38);
      g.arc(0, R * 0.38, R * 0.62, 0, Math.PI);
      g.bezierCurveTo(-R * 0.62, R * 0.1, -R * 0.25, -R * 0.4, 0, -R);
      g.fill();
      g.fillStyle = lighten(col, 0.7);
      g.beginPath();
      g.ellipse(-R * 0.22, R * 0.2, R * 0.12, R * 0.22, 0.3, 0, TAU);
      g.fill();
      break;
    }
    case S.FLAKE: {
      g.strokeStyle = col;
      g.lineWidth = R * 0.14;
      g.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i * TAU) / 6);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -R * 0.9);
        g.moveTo(0, -R * 0.5);
        g.lineTo(R * 0.25, -R * 0.72);
        g.moveTo(0, -R * 0.5);
        g.lineTo(-R * 0.25, -R * 0.72);
        g.stroke();
        g.restore();
      }
      break;
    }
    case S.HEART: {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, R * 0.85);
      g.bezierCurveTo(-R * 1.1, R * 0.05, -R * 0.65, -R * 0.95, 0, -R * 0.35);
      g.bezierCurveTo(R * 0.65, -R * 0.95, R * 1.1, R * 0.05, 0, R * 0.85);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = R * 0.1;
      g.stroke();
      g.fillStyle = hexA('#ffffff', 0.8);
      g.beginPath();
      g.ellipse(-R * 0.38, -R * 0.25, R * 0.14, R * 0.2, -0.6, 0, TAU);
      g.fill();
      break;
    }
    case S.GEAR: {
      const teeth = 8;
      g.beginPath();
      for (let i = 0; i < teeth * 4; i++) {
        const a = (i / (teeth * 4)) * TAU;
        const rr2 = i % 4 < 2 ? R * 0.95 : R * 0.72;
        g.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
      }
      g.closePath();
      const gr = g.createLinearGradient(-R, -R, R, R);
      gr.addColorStop(0, lighten(col, 0.6));
      gr.addColorStop(0.5, col);
      gr.addColorStop(1, darken(col, 0.4));
      g.fillStyle = gr;
      g.fill();
      g.strokeStyle = darken(col, 0.55);
      g.lineWidth = R * 0.08;
      g.stroke();
      g.fillStyle = darken(col, 0.5);
      g.beginPath();
      g.arc(0, 0, R * 0.28, 0, TAU);
      g.fill();
      break;
    }
    case S.CRESCENT: {
      g.fillStyle = col;
      g.beginPath();
      g.arc(0, 0, R * 0.95, -Math.PI * 0.8, Math.PI * 0.8);
      g.arc(-R * 0.35, 0, R * 0.8, Math.PI * 0.72, -Math.PI * 0.72, true);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, R * 0.9, -Math.PI * 0.6, Math.PI * 0.6);
      g.arc(-R * 0.15, 0, R * 0.85, Math.PI * 0.52, -Math.PI * 0.52, true);
      g.closePath();
      g.fill();
      break;
    }
    case S.RING: {
      g.strokeStyle = col;
      g.lineWidth = R * 0.14;
      g.beginPath();
      g.arc(0, 0, R * 0.88, 0, TAU);
      g.stroke();
      g.strokeStyle = hexA('#ffffff', 0.7);
      g.lineWidth = R * 0.05;
      g.stroke();
      break;
    }
    case S.GLYPH: {
      g.strokeStyle = col;
      g.lineWidth = R * 0.07;
      g.beginPath();
      g.arc(0, 0, R * 0.92, 0, TAU);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, R * 0.7, 0, TAU);
      g.stroke();
      starPath(g, 0, 0, R * 0.7, 6, 0.5);
      g.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        g.fillStyle = col;
        g.fillRect(Math.cos(a) * R * 0.81 - R * 0.04, Math.sin(a) * R * 0.81 - R * 0.04, R * 0.08, R * 0.08);
      }
      break;
    }
    case S.SCALE: {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -R * 0.95);
      g.lineTo(R * 0.55, 0);
      g.lineTo(0, R * 0.95);
      g.lineTo(-R * 0.55, 0);
      g.closePath();
      g.fill();
      g.fillStyle = lighten(col, 0.6);
      g.beginPath();
      g.moveTo(0, -R * 0.95);
      g.lineTo(R * 0.55, 0);
      g.lineTo(0, -R * 0.1);
      g.closePath();
      g.fill();
      break;
    }
    case S.ARROW: {
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, -R * 0.95);
      g.lineTo(R * 0.8, -R * 0.1);
      g.lineTo(R * 0.32, -R * 0.1);
      g.lineTo(R * 0.32, R * 0.9);
      g.lineTo(-R * 0.32, R * 0.9);
      g.lineTo(-R * 0.32, -R * 0.1);
      g.lineTo(-R * 0.8, -R * 0.1);
      g.closePath();
      g.fillStyle = col;
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = R * 0.12;
      g.stroke();
      break;
    }
    case S.SLIME: {
      const gr = g.createRadialGradient(-R * 0.25, -R * 0.3, 0, 0, 0, R);
      gr.addColorStop(0, lighten(col, 0.5));
      gr.addColorStop(0.5, col);
      gr.addColorStop(1, darken(col, 0.45));
      g.fillStyle = gr;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const d = R * (0.75 + rnd() * 0.2);
        g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      g.closePath();
      g.fill();
      g.fillStyle = hexA('#ffffff', 0.75);
      g.beginPath();
      g.arc(-R * 0.3, -R * 0.32, R * 0.14, 0, TAU);
      g.fill();
      break;
    }
    case S.HEX: {
      g.strokeStyle = col;
      g.lineWidth = R * 0.12;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        g.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
      }
      g.closePath();
      g.fillStyle = hexA(col, 0.25);
      g.fill();
      g.stroke();
      break;
    }
    case S.SPIKE: {
      g.fillStyle = col;
      for (let i = 0; i < 4; i++) {
        g.save();
        g.rotate((i * TAU) / 4);
        g.beginPath();
        g.moveTo(0, -R * 0.95);
        g.lineTo(R * 0.22, 0);
        g.lineTo(-R * 0.22, 0);
        g.closePath();
        g.fill();
        g.restore();
      }
      g.fillStyle = lighten(col, 0.6);
      g.beginPath();
      g.arc(0, 0, R * 0.25, 0, TAU);
      g.fill();
      break;
    }
    case S.NOTE: {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(-R * 0.25, R * 0.5, R * 0.35, R * 0.26, -0.4, 0, TAU);
      g.fill();
      g.fillRect(R * 0.02, -R * 0.85, R * 0.14, R * 1.35);
      g.beginPath();
      g.moveTo(R * 0.16, -R * 0.85);
      g.quadraticCurveTo(R * 0.8, -R * 0.55, R * 0.5, -R * 0.1);
      g.lineTo(R * 0.16, -R * 0.45);
      g.fill();
      break;
    }
    case S.SEED: {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(0, 0, R * 0.45, R * 0.7, 0, 0, TAU);
      g.fill();
      g.fillStyle = lighten(col, 0.4);
      g.beginPath();
      g.ellipse(-R * 0.12, -R * 0.2, R * 0.13, R * 0.3, 0, 0, TAU);
      g.fill();
      break;
    }
  }
  return c;
}

/** Draw size factor: textures are 2R+pad wide in R-space. */
export const TEX_SCALE = (R * 2 + PAD * 2) / (R * 2);

/** Pre-built ramp: list of colour ids sampled over a particle's life. */
const ramps: number[][] = [];
const rampKeys = new Map<string, number>();
export function ramp(...cols: string[]): number {
  const k = cols.join('|');
  let id = rampKeys.get(k);
  if (id === undefined) {
    id = ramps.length;
    ramps.push(cols.map(colorId));
    rampKeys.set(k, id);
  }
  return id;
}
export const rampColors = (id: number) => ramps[id];
