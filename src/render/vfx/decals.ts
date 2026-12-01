// Persistent floor marks (scorch, cracks, frost, puddles, slime, leaf litter…) that fade over ~6–10 s.
// Textures are generated once per (kind, variant, colour) at half resolution and drawn with
// nearest-neighbour scaling so they match the pixel-art floor.

import { WORLD } from '../../sim/arena';
import { TAU, darken, hexA, lighten, makeCanvas, seeded } from './util';
import { paintFissure, paintRockCrack, paintRockCrater } from './rockcrack';

/** Expired decals are baked into a persistent "scars" layer at this opacity, so marks build up over a match. */
const BAKE = 0.42;

export type DecalKind =
  | 'scorch' | 'crack' | 'crater' | 'fissure' | 'frost' | 'puddle' | 'slime' | 'leaves' | 'zap' | 'stain' | 'rune' | 'rubble' | 'petals' | 'feathers' | 'sand' | 'icepath';

interface Decal {
  kind: DecalKind;
  x: number;
  y: number;
  s: number;
  rot: number;
  age: number;
  life: number;
  tex: HTMLCanvasElement;
  glow: string | null;
  grow: number;
  /** length multiplier for strip decals ('icepath'), drawn along `rot` without floor squash */
  lx: number;
}

const MAX = 64;
const VARIANTS = 3;
const texCache = new Map<string, HTMLCanvasElement>();

export class Decals {
  list: Decal[] = [];
  private scars: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private scarred = false;

  constructor() {
    [this.scars, this.sctx] = makeCanvas(WORLD.w, WORLD.h);
    this.sctx.imageSmoothingEnabled = false;
  }

  clear() {
    this.list.length = 0;
    this.sctx.clearRect(0, 0, WORLD.w, WORLD.h);
    this.scarred = false;
  }

  add(kind: DecalKind, x: number, y: number, scale = 1, color = '#000000', life = 8, rot?: number, lx = 1) {
    if (kind === 'crack' || kind === 'crater' || kind === 'fissure') scale = Math.min(scale, 1.1);
    const v = (Math.random() * VARIANTS) | 0;
    const key = `${kind}|${v}|${color}`;
    let tex = texCache.get(key);
    if (!tex) {
      tex = build(kind, v, color);
      texCache.set(key, tex);
    }
    if (this.list.length >= MAX) this.bake(this.list.shift()!);
    const glow = kind === 'scorch' ? '#ff7a2a' : kind === 'zap' ? '#fff27a' : kind === 'rune' ? color : kind === 'frost' ? '#bff4ff' : null;
    this.list.push({
      kind, x, y, s: scale, rot: rot ?? (kind === 'crack' || kind === 'fissure' || kind === 'zap' || kind === 'scorch' ? Math.random() * TAU : 0),
      lx, age: 0, life, tex, glow, grow: kind === 'fissure' ? 0.35 : kind === 'crack' || kind === 'frost' || kind === 'puddle' || kind === 'slime' ? 0.25 : 0.06,
    });
  }

  update(dt: number) {
    let w = 0;
    for (let i = 0; i < this.list.length; i++) {
      const d = this.list[i];
      d.age += dt;
      if (d.age < d.life) this.list[w++] = d;
      else this.bake(d);
    }
    this.list.length = w;
  }

  private bake(d: Decal) {
    this.drawOne(this.sctx, d, BAKE);
    this.scarred = true;
  }

  /** Floor pass (main canvas, world transform; imageSmoothing off). */
  draw(ctx: CanvasRenderingContext2D) {
    if (this.scarred) ctx.drawImage(this.scars, 0, 0, WORLD.w, WORLD.h);
    for (const d of this.list) {
      const k = d.age / d.life;
      this.drawOne(ctx, d, k > 0.7 ? 1 - ((k - 0.7) / 0.3) * (1 - BAKE) : 1);
    }
    ctx.globalAlpha = 1;
  }

  private drawOne(ctx: CanvasRenderingContext2D, d: Decal, a: number) {
    {
      const spread = d.grow > 0 ? Math.min(1, d.age / d.grow) : 1;
      const sc = d.s * (0.55 + 0.45 * (1 - Math.pow(1 - spread, 3)));
      const w = d.tex.width * 2 * sc;
      const h = d.tex.height * 2 * sc * 0.62; // floor perspective squash
      ctx.globalAlpha = a;
      if (d.kind === 'icepath') {
        // a long sheet of ice laid exactly along the beam: grows from the start point
        const L = d.tex.width * d.lx * Math.min(1, d.age / 0.18 + 0.05);
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        ctx.drawImage(d.tex, 0, 0, d.tex.width * Math.min(1, L / (d.tex.width * d.lx)), d.tex.height, 0, -d.tex.height * d.s * 0.5, L, d.tex.height * d.s);
        ctx.restore();
      } else if (d.rot) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.scale(1, 0.62);
        ctx.rotate(d.rot);
        ctx.drawImage(d.tex, -w / 2, -h / 0.62 / 2, w, h / 0.62);
        ctx.restore();
      } else ctx.drawImage(d.tex, d.x - w / 2, d.y - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /** Hot decals (fresh scorch embers, electric burns, runes) glow briefly. */
  drawGlow(ctx: CanvasRenderingContext2D, time: number): boolean {
    let any = false;
    for (const d of this.list) {
      if (!d.glow || d.age > 2.2) continue;
      const a = (1 - d.age / 2.2) * (d.kind === 'rune' ? 0.5 : 0.35) * (0.8 + 0.2 * Math.sin(time * 20 + d.x));
      const r = d.tex.width * d.s * (d.kind === 'scorch' ? 0.7 : 0.9);
      const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, r);
      g.addColorStop(0, hexA(d.glow, a));
      g.addColorStop(1, hexA(d.glow, 0));
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.scale(1, 0.62);
      ctx.translate(-d.x, -d.y);
      ctx.fillRect(d.x - r, d.y - r, r * 2, r * 2);
      ctx.restore();
      any = true;
    }
    return any;
  }
}

// ───────────────────────── texture generation ─────────────────────────

function build(kind: DecalKind, v: number, color: string): HTMLCanvasElement {
  if (kind === 'icepath') return buildIcePath(v);
  const size = kind === 'fissure' ? 150 : kind === 'crack' || kind === 'crater' ? 80 : kind === 'puddle' || kind === 'frost' ? 56 : 48;
  const [c, g] = makeCanvas(size, size);
  const r = seeded(v * 7919 + kind.length * 131 + color.charCodeAt(2));
  const cx = size / 2;
  const cy = size / 2;
  const blob = (x: number, y: number, rad: number, fill: string, n = 9, jag = 0.35) => {
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const d = rad * (1 - jag / 2 + r() * jag);
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath();
    g.fill();
  };
  const crackLines = (col: string, n: number, len: number, w: number) => {
    g.strokeStyle = col;
    g.lineCap = 'square';
    for (let i = 0; i < n; i++) {
      let a = (i / n) * TAU + r() * 0.5;
      let x = cx;
      let y = cy;
      let L = len * (0.6 + r() * 0.4);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      while (L > 0) {
        const step = 3 + r() * 4;
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        g.lineTo(x, y);
        L -= step;
        if (r() < 0.12) {
          // branch
          const ba = a + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.5);
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(ba) * 6, y + Math.sin(ba) * 6);
          g.moveTo(x, y);
        }
      }
      g.stroke();
    }
  };
  switch (kind) {
    case 'scorch': {
      blob(cx, cy, size * 0.42, 'rgba(30,26,30,0.22)', 11, 0.4);
      blob(cx, cy, size * 0.3, 'rgba(24,20,24,0.32)', 9, 0.45);
      blob(cx, cy, size * 0.16, 'rgba(16,12,14,0.42)', 7, 0.5);
      for (let i = 0; i < 7; i++) {
        const a = r() * TAU;
        const L = size * (0.3 + r() * 0.18);
        g.strokeStyle = 'rgba(24,20,24,0.3)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * size * 0.2, cy + Math.sin(a) * size * 0.2);
        g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
        g.stroke();
      }
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU;
        const d = r() * size * 0.3;
        g.fillStyle = r() < 0.5 ? 'rgba(255,120,40,0.85)' : 'rgba(255,200,90,0.8)';
        g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1);
      }
      break;
    }
    case 'crack':
      paintRockCrack(g, r, size);
      break;
    case 'fissure':
      paintFissure(g, r, size);
      break;
    case 'crater': {
      paintRockCrater(g, r, size);
      break;
    }
    case 'rubble-old-crater' as DecalKind: {
      blob(cx, cy, size * 0.36, 'rgba(0,0,0,0.28)', 12, 0.25);
      blob(cx, cy + 1, size * 0.26, 'rgba(0,0,0,0.38)', 10, 0.3);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(cx, cy - 1, size * 0.33, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
      crackLines('rgba(14,10,8,0.4)', 5, size * 0.44, 1);
      break;
    }
    case 'frost': {
      blob(cx, cy, size * 0.44, 'rgba(200,240,255,0.25)', 12, 0.35);
      blob(cx, cy, size * 0.3, 'rgba(225,250,255,0.38)', 10, 0.35);
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + r() * 0.3;
        const L = size * (0.25 + r() * 0.2);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
        for (let j = 1; j < 3; j++) {
          const px = cx + Math.cos(a) * L * (j / 3);
          const py = cy + Math.sin(a) * L * (j / 3);
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a + 0.7) * 4, py + Math.sin(a + 0.7) * 4);
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a - 0.7) * 4, py + Math.sin(a - 0.7) * 4);
        }
        g.stroke();
      }
      break;
    }
    case 'puddle': {
      const col = color === '#000000' ? '#3f8ae0' : color;
      blob(cx, cy, size * 0.42, hexA(darken(col, 0.2), 0.45), 12, 0.3);
      blob(cx + 2, cy - 1, size * 0.3, hexA(col, 0.4), 10, 0.3);
      g.fillStyle = hexA(lighten(col, 0.7), 0.6);
      g.fillRect(cx - 8, cy - 6, 6, 1);
      g.fillRect(cx + 3, cy + 3, 4, 1);
      break;
    }
    case 'slime': {
      const col = color === '#000000' ? '#8a3fc4' : color;
      blob(cx, cy, size * 0.36, hexA(darken(col, 0.3), 0.7), 10, 0.45);
      for (let i = 0; i < 6; i++) {
        const a = r() * TAU;
        const d = size * (0.32 + r() * 0.12);
        blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2 + r() * 3, hexA(col, 0.75), 6, 0.4);
      }
      blob(cx, cy, size * 0.22, hexA(col, 0.65), 9, 0.4);
      g.fillStyle = hexA(lighten(col, 0.6), 0.8);
      g.fillRect(cx - 4, cy - 4, 2, 2);
      g.fillRect(cx + 5, cy + 1, 1, 1);
      break;
    }
    case 'leaves':
    case 'petals':
    case 'feathers': {
      const cols = kind === 'leaves' ? ['#3f9a2f', '#6cc24a', '#2f7a24', '#a8d86a'] : kind === 'petals' ? ['#ff9ec7', '#ffc4dd', '#ff7ab0', '#ffffff'] : ['#f2f2f2', '#d8d8e0', '#ffffff', '#bfc8d8'];
      for (let i = 0; i < 14; i++) {
        const a = r() * TAU;
        const d = r() * size * 0.4;
        const x = cx + Math.cos(a) * d;
        const y = cy + Math.sin(a) * d;
        g.save();
        g.translate(x, y);
        g.rotate(r() * TAU);
        g.fillStyle = cols[(r() * cols.length) | 0];
        g.beginPath();
        g.ellipse(0, 0, kind === 'feathers' ? 4 : 3, 1.5, 0, 0, TAU);
        g.fill();
        g.restore();
      }
      break;
    }
    case 'zap': {
      blob(cx, cy, size * 0.18, 'rgba(10,8,0,0.45)', 8, 0.4);
      g.strokeStyle = 'rgba(20,16,0,0.65)';
      g.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        let a = r() * TAU;
        let x = cx;
        let y = cy;
        g.beginPath();
        g.moveTo(x, y);
        for (let j = 0; j < 5; j++) {
          a += (r() - 0.5) * 1.4;
          x += Math.cos(a) * 4;
          y += Math.sin(a) * 4;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      break;
    }
    case 'stain':
      blob(cx, cy, size * 0.38, hexA(color, 0.3), 11, 0.4);
      blob(cx, cy, size * 0.22, hexA(color, 0.35), 9, 0.4);
      break;
    case 'rune': {
      g.strokeStyle = hexA(color, 0.7);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(cx, cy, size * 0.44, 0, TAU);
      g.stroke();
      g.beginPath();
      g.arc(cx, cy, size * 0.34, 0, TAU);
      g.stroke();
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i * 3 * TAU) / 7;
        g.lineTo(cx + Math.cos(a) * size * 0.34, cy + Math.sin(a) * size * 0.34);
      }
      g.closePath();
      g.stroke();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        g.fillStyle = hexA(lighten(color, 0.4), 0.85);
        g.fillRect(Math.round(cx + Math.cos(a) * size * 0.39), Math.round(cy + Math.sin(a) * size * 0.39), 1, 1);
      }
      break;
    }
    case 'rubble': {
      blob(cx, cy, size * 0.3, 'rgba(0,0,0,0.25)', 10, 0.3);
      for (let i = 0; i < 10; i++) {
        const a = r() * TAU;
        const d = r() * size * 0.34;
        const s = 2 + r() * 4;
        const base = color === '#000000' ? '#8a7a66' : color;
        g.fillStyle = darken(base, 0.35);
        g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d) + 1, Math.round(s), Math.round(s * 0.7));
        g.fillStyle = base;
        g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), Math.round(s), Math.round(s * 0.6));
        g.fillStyle = lighten(base, 0.3);
        g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), Math.max(1, Math.round(s * 0.5)), 1);
      }
      break;
    }
    case 'sand':
      blob(cx, cy, size * 0.4, 'rgba(214,180,110,0.35)', 12, 0.4);
      blob(cx, cy, size * 0.25, 'rgba(232,200,130,0.35)', 10, 0.4);
      break;
  }
  return c;
}

/** Long cracked-ice strip (256×40), drawn from its left edge along the beam direction. */
function buildIcePath(v: number): HTMLCanvasElement {
  const W = 256;
  const H = 40;
  const [c, g] = makeCanvas(W, H);
  const r = seeded(4242 + v * 31);
  // ragged sheet outline
  g.beginPath();
  g.moveTo(0, H * 0.5);
  for (let x = 0; x <= W; x += 8) g.lineTo(x, H * 0.18 + r() * H * 0.12 + (x < 16 ? H * 0.2 : 0));
  for (let x = W; x >= 0; x -= 8) g.lineTo(x, H * 0.82 - r() * H * 0.12 - (x < 16 ? H * 0.2 : 0));
  g.closePath();
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, 'rgba(230,250,255,0.85)');
  gr.addColorStop(0.5, 'rgba(170,225,250,0.75)');
  gr.addColorStop(1, 'rgba(120,190,235,0.8)');
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1.5;
  g.stroke();
  // cracks across the sheet
  g.strokeStyle = 'rgba(70,140,190,0.7)';
  g.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = r() * W;
    let y = H * 0.25 + r() * H * 0.5;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 3; j++) {
      x += (r() - 0.5) * 18;
      y += (r() - 0.5) * 12;
      g.lineTo(x, Math.max(H * 0.2, Math.min(H * 0.8, y)));
    }
    g.stroke();
  }
  // glints
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 10; i++) g.fillRect(Math.round(r() * W), Math.round(H * 0.3 + r() * H * 0.25), 2 + Math.round(r() * 5), 1);
  return c;
}
