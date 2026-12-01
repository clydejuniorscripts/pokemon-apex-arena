// Arena events: mid-battle map transformations driven by battle.arenaEvent / battle.hazards.
//  flood      floor splits down the half-way line, halves slide into the stands, a pool fills; rafts bob
//  eruption   glowing lava cracks spread, heat tint + embers; geyser telegraphs → lava columns
//  freeze     frost creeps in from the edges into a glossy rink; skate scratches + sparkles
//  storm      dark clouds, drifting cloud shadows, rain, sheet lightning; bolt telegraphs → sky bolts
//  meteor     red sky; growing shadow + target ring → a flaming rock falls in at an angle
//  overgrowth grass and flowers sweep across the floor, vines creep in from the edges
// Everything is world-space over the floor (drawn after decals, before actors) except the sky tints.

import { FLOOR, WORLD } from '../../sim/arena';
import { EL, F, L, S, type Vfx, ramp } from './index';
import { bolt } from './lightning';
import { meteor as drawMeteor } from './looks';
import { TAU, bell, clamp, easeIn, easeInOut, easeOut, makeCanvas, rnd, rr, seeded } from './util';

export type ArenaEventKind = 'flood' | 'eruption' | 'freeze' | 'storm' | 'meteor' | 'overgrowth';

export interface ArenaEventLike {
  kind: ArenaEventKind;
  phase: 'warn' | 'active' | 'ending';
  startAt: number;
  activeAt: number;
  endAt: number;
  rafts: { x: number; y: number; r: number }[];
}
export interface HazardLike {
  id: number;
  kind: 'geyser' | 'bolt' | 'meteor';
  x: number;
  y: number;
  r: number;
  at: number;
  done: boolean;
}
/** What we read from the battle (the gallery passes a mock with the same shape). */
export interface ArenaBattleLike {
  time: number;
  arenaEvent: ArenaEventLike | null;
  hazards: HazardLike[];
}
interface Swimmer {
  x: number;
  y: number;
  types: string[];
  ability?: string;
  uid?: number;
}

const FW = FLOOR.x1 - FLOOR.x0;
const FH = FLOOR.y1 - FLOOR.y0;
const MIDX = (FLOOR.x0 + FLOOR.x1) / 2;
const WARN = 2.6;
const OUT = 2.2;

export class ArenaFx {
  kind: ArenaEventKind | null = null;
  phase: 'none' | 'warn' | 'active' | 'ending' = 'none';
  /** 0 = normal arena, 1 = fully transformed */
  open = 0;
  /** progress through the current transition (0..1) */
  trans = 0;
  private rafts: { x: number; y: number; r: number }[] = [];
  private time = 0;
  private caustic: HTMLCanvasElement | null = null;
  private veg: HTMLCanvasElement | null = null;
  private cracks: Float32Array[] = [];
  private vines: Float32Array[] = [];
  private lastPos = new Map<number, { x: number; y: number }>();
  private nextFlash = 0;
  private lastEventKey = '';

  constructor(readonly v: Vfx) {}

  /** Debug snapshot (exposed via renderer.arenaVisualState()). */
  state() {
    return { kind: this.kind, phase: this.phase, open: +this.open.toFixed(3), trans: +this.trans.toFixed(3), rafts: this.rafts.length, env: { ...this.v.env } };
  }

  update(b: ArenaBattleLike, dt: number) {
    this.time = b.time;
    const ev = b.arenaEvent;
    if (ev) {
      if (`${ev.kind}@${ev.startAt}` !== this.lastEventKey) this.begin(ev);
      this.kind = ev.kind;
      this.phase = ev.phase;
      this.rafts = ev.rafts;
      if (ev.phase === 'warn') {
        this.trans = clamp((b.time - ev.startAt) / WARN, 0, 1);
        this.open = this.trans;
      } else if (ev.phase === 'active') {
        this.trans = 1;
        this.open = 1;
      } else {
        this.trans = clamp((b.time - ev.endAt) / OUT, 0, 1);
        this.open = 1 - this.trans;
      }
    } else if (this.kind) {
      // ended: finish whatever is left of the way out, then clear
      this.open = Math.max(0, this.open - dt / 0.4);
      this.phase = this.open > 0 ? 'ending' : 'none';
      if (this.open <= 0) this.kind = null;
    }
    const env = this.v.env;
    env.flood = env.eruption = env.freeze = env.storm = env.meteor = env.overgrowth = 0;
    if (this.kind) env[this.kind] = this.kind === 'flood' ? this.waterLevel() : this.open;
    if (dt > 0 && this.kind) this.ambient(dt);
  }

  private begin(ev: ArenaEventLike) {
    this.lastEventKey = `${ev.kind}@${ev.startAt}`;
    const r = seeded((ev.startAt * 1000) | 0);
    if (ev.kind === 'flood') this.caustic ??= buildCaustic();
    if (ev.kind === 'eruption') this.cracks = buildCracks(r);
    if (ev.kind === 'overgrowth') {
      this.veg = buildVeg(r);
      this.vines = buildVines(r);
    }
    if (ev.kind === 'flood') this.v.requestShake(6);
  }

  /** Flood: how full the pool is (0..1). The split happens first, then the water rises. */
  waterLevel() {
    if (this.kind !== 'flood') return 0;
    return easeInOut(clamp((this.open - 0.42) / 0.58, 0, 1));
  }
  /** Flood: how far apart the floor halves are (0..1). */
  private split() {
    return easeInOut(clamp(this.open / 0.5, 0, 1));
  }

  // ───────────────────────── floor pass (after decals, before actors) ─────────────────────────

  drawFloor(bg: CanvasImageSource | null, hazards: HazardLike[]) {
    if (this.kind && this.open > 0) {
      const m = this.v.main;
      m.save();
      switch (this.kind) {
        case 'flood':
          this.drawFlood(bg);
          break;
        case 'eruption':
          this.drawEruption();
          break;
        case 'freeze':
          this.drawFreeze();
          break;
        case 'storm':
          this.drawStorm();
          break;
        case 'meteor':
          this.drawMeteorFloor();
          break;
        case 'overgrowth':
          this.drawOvergrowth();
          break;
      }
      m.restore();
    }
    for (const h of hazards) if (!h.done) this.drawTelegraph(h);
  }

  private drawFlood(bg: CanvasImageSource | null) {
    const v = this.v;
    const m = v.main;
    const t = this.time;
    const sp = this.split();
    const lvl = this.waterLevel();
    // the opening: a dark pit with the water rising in it
    m.fillStyle = '#05070f';
    m.fillRect(FLOOR.x0, FLOOR.y0, FW, FH);
    if (lvl > 0) {
      m.globalAlpha = lvl;
      const gr = m.createLinearGradient(0, FLOOR.y0, 0, FLOOR.y1);
      gr.addColorStop(0, '#1d5fb8');
      gr.addColorStop(0.5, '#1a4fa0');
      gr.addColorStop(1, '#123c86');
      m.fillStyle = gr;
      m.fillRect(FLOOR.x0, FLOOR.y0, FW, FH);
      // caustics: two scrolling layers, additive
      if (this.caustic) {
        m.save();
        m.beginPath();
        m.rect(FLOOR.x0, FLOOR.y0, FW, FH);
        m.clip();
        m.globalCompositeOperation = 'lighter';
        const T = this.caustic.width;
        for (let layer = 0; layer < 2; layer++) {
          const ox = ((t * (layer ? -14 : 22)) % T) - T;
          const oy = ((t * (layer ? 9 : -6)) % T) - T;
          m.globalAlpha = lvl * (layer ? 0.18 : 0.26);
          for (let x = FLOOR.x0 + ox; x < FLOOR.x1; x += T) for (let y = FLOOR.y0 + oy; y < FLOOR.y1; y += T) m.drawImage(this.caustic, x, y);
        }
        m.restore();
      }
      // drifting surface glints
      m.globalAlpha = lvl * 0.55;
      m.fillStyle = '#cfe8ff';
      const r = seeded(77);
      for (let i = 0; i < 60; i++) {
        const x = FLOOR.x0 + ((r() * FW + t * 12) % FW);
        const y = FLOOR.y0 + r() * FH;
        const w = 4 + r() * 10;
        if (Math.sin(t * 2 + i) > 0.2) m.fillRect(x, y, w, 1.5);
      }
      // foam at the pool walls
      m.globalAlpha = lvl * 0.85;
      m.strokeStyle = '#eaf8ff';
      m.lineWidth = 4;
      m.setLineDash([10, 7, 4, 9]);
      m.lineDashOffset = -t * 30;
      m.strokeRect(FLOOR.x0 + 3, FLOOR.y0 + 3, FW - 6, FH - 6);
      m.setLineDash([6, 12]);
      m.lineDashOffset = t * 22;
      m.globalAlpha = lvl * 0.45;
      m.lineWidth = 2;
      m.strokeRect(FLOOR.x0 + 10, FLOOR.y0 + 10, FW - 20, FH - 20);
      m.setLineDash([]);
      m.globalAlpha = 1;
    }
    // the two floor halves sliding apart and sinking into the stands
    if (bg && sp < 1) {
      const half = FW / 2;
      const off = sp * (half + 60);
      const sink = 1 - 0.12 * sp;
      const a = 1 - easeIn(clamp((sp - 0.55) / 0.45, 0, 1));
      m.globalAlpha = a;
      for (const side of [-1, 1]) {
        const sx = side < 0 ? FLOOR.x0 : MIDX;
        const dx = sx + side * off;
        m.save();
        m.translate(dx + half / 2, FLOOR.y0 + FH / 2);
        m.scale(sink, sink);
        // slab thickness / shadow edge on the inner seam
        m.fillStyle = 'rgba(0,0,0,0.55)';
        m.fillRect(-half / 2 + (side < 0 ? half - 2 : -6), -FH / 2, 8, FH);
        m.drawImage(bg, sx * (bgScaleX(bg)), FLOOR.y0 * bgScaleY(bg), half * bgScaleX(bg), FH * bgScaleY(bg), -half / 2, -FH / 2, half, FH);
        // darken as it sinks
        m.fillStyle = `rgba(0,0,0,${0.5 * sp})`;
        m.fillRect(-half / 2, -FH / 2, half, FH);
        m.restore();
      }
      m.globalAlpha = 1;
    }
    // seams: dust + grinding while the halves move
    if (this.phase !== 'active' && sp > 0.02 && sp < 0.98 && rnd() < 0.7) {
      const off = sp * (FW / 2 + 60);
      for (const x of [MIDX - off, MIDX + off]) {
        const y = rr(FLOOR.y0, FLOOR.y1);
        v.p({ x, y, vx: rr(-30, 30), vy: -rr(10, 40), drag: 2, life: rr(0.6, 1), size: rr(8, 12), size1: 22, shape: S.SMOKE, ramp: ramp('#bfb4a0'), layer: L.MAIN, alpha: 0.6 });
        if (rnd() < 0.4) v.p({ x, y, vx: rr(-60, 60), vy: rr(-40, 10), g: 900, life: 0.8, size: rr(2, 4), rot: rnd() * 6, vr: 8, shape: S.ROCK, ramp: ramp('#7a6a58'), layer: L.MAIN, flags: F.BOUNCE, h: 4, vh: rr(80, 200) });
      }
      v.requestShake(3);
    }
    // ripples on the surface
    if (lvl > 0.5 && rnd() < 0.15) v.p({ x: rr(FLOOR.x0 + 20, FLOOR.x1 - 20), y: rr(FLOOR.y0 + 20, FLOOR.y1 - 20), life: 1.2, size: 3, size1: 22, shape: S.RING, ramp: ramp('#bfe0ff'), layer: L.GROUND, alpha: 0.5 });
    // rafts
    for (let i = 0; i < this.rafts.length; i++) this.drawRaft(this.rafts[i], i, lvl);
  }

  private drawRaft(rf: { x: number; y: number; r: number }, i: number, lvl: number) {
    if (lvl <= 0.05) return;
    const m = this.v.main;
    const t = this.time;
    // rafts surface as the water rises and sink as it drains
    const rise = clamp((lvl - 0.25) / 0.75, 0, 1);
    const bob = Math.sin(t * 2 + i * 1.7) * 2 * rise;
    const R = rf.r;
    const Ry = R * 0.7;
    const x = rf.x;
    const y = rf.y + bob + (1 - rise) * 10;
    m.save();
    m.globalAlpha = rise;
    // shadow / dark water under it
    m.fillStyle = 'rgba(5,20,50,0.45)';
    m.beginPath();
    m.ellipse(x + 4, y + 9, R * 1.02, Ry * 1.02, 0, 0, TAU);
    m.fill();
    // side thickness
    m.fillStyle = '#5a3a1e';
    m.beginPath();
    m.ellipse(x, y + 6, R, Ry, 0, 0, TAU);
    m.fill();
    // top deck: planks
    m.beginPath();
    m.ellipse(x, y, R, Ry, 0, 0, TAU);
    m.save();
    m.clip();
    m.fillStyle = '#b7834a';
    m.fillRect(x - R, y - Ry, R * 2, Ry * 2);
    const pw = 13;
    for (let px = x - R, k = 0; px < x + R; px += pw, k++) {
      m.fillStyle = k % 2 ? '#a8763f' : '#c08d52';
      m.fillRect(px, y - Ry, pw - 1, Ry * 2);
      m.fillStyle = 'rgba(60,30,10,0.55)';
      m.fillRect(px + pw - 1, y - Ry, 1, Ry * 2);
      // nail heads
      m.fillStyle = '#5a3a1e';
      m.fillRect(px + pw / 2 - 1, y - Ry * 0.55, 2, 2);
      m.fillRect(px + pw / 2 - 1, y + Ry * 0.45, 2, 2);
    }
    // cross beam
    m.fillStyle = 'rgba(80,45,15,0.6)';
    m.fillRect(x - R, y - 3, R * 2, 6);
    // top light
    const gl = m.createLinearGradient(0, y - Ry, 0, y + Ry);
    gl.addColorStop(0, 'rgba(255,240,200,0.25)');
    gl.addColorStop(1, 'rgba(0,0,0,0.2)');
    m.fillStyle = gl;
    m.fillRect(x - R, y - Ry, R * 2, Ry * 2);
    m.restore();
    // rope rim
    m.strokeStyle = '#e8d8a8';
    m.lineWidth = 3;
    m.setLineDash([5, 3]);
    m.beginPath();
    m.ellipse(x, y, R - 2, Ry - 2, 0, 0, TAU);
    m.stroke();
    m.setLineDash([]);
    m.strokeStyle = '#4a2c12';
    m.lineWidth = 1.5;
    m.beginPath();
    m.ellipse(x, y, R, Ry, 0, 0, TAU);
    m.stroke();
    // water-line ripple
    m.globalAlpha = rise * (0.5 + 0.3 * Math.sin(t * 3 + i));
    m.strokeStyle = '#eaf8ff';
    m.lineWidth = 2;
    m.beginPath();
    m.ellipse(x, y + 7, R + 6 + Math.sin(t * 2.5 + i) * 2, Ry + 5, 0, 0.1, Math.PI - 0.1);
    m.stroke();
    m.restore();
  }

  private drawEruption() {
    const v = this.v;
    const m = v.main;
    const g = v.g;
    const t = this.time;
    const prog = easeOut(this.open);
    // heat tint on the floor
    m.fillStyle = `rgba(120,30,0,${0.18 * this.open})`;
    m.fillRect(FLOOR.x0, FLOOR.y0, FW, FH);
    const pulse = 0.75 + 0.25 * Math.sin(t * 3);
    for (const c of this.cracks) {
      const n = c.length / 2;
      const upto = Math.floor(n * prog);
      if (upto < 2) continue;
      for (let pass = 0; pass < 3; pass++) {
        const ctx = pass === 1 ? g : m;
        ctx.strokeStyle = pass === 0 ? '#2a0800' : pass === 1 ? '#ff6a1a' : '#ffd060';
        ctx.lineWidth = pass === 0 ? 8 : pass === 1 ? 10 : 2.4;
        ctx.globalAlpha = pass === 1 ? pulse * this.open : pass === 2 ? pulse : 0.9;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(c[0], c[1]);
        for (let i = 1; i < upto; i++) ctx.lineTo(c[i * 2], c[i * 2 + 1]);
        ctx.stroke();
      }
      // a glowing tip while spreading
      if (this.phase === 'warn' && upto < n) v.sprite(g, S.SOFT, '#ff8a2a', c[upto * 2 - 2], c[upto * 2 - 1], 10);
    }
    m.globalAlpha = g.globalAlpha = 1;
  }

  private drawFreeze() {
    const v = this.v;
    const m = v.main;
    const t = this.time;
    const inset = easeOut(this.open) * (Math.min(FW, FH) / 2 + 30);
    const ix0 = FLOOR.x0 + inset * (FW / FH);
    const ix1 = FLOOR.x1 - inset * (FW / FH);
    const iy0 = FLOOR.y0 + inset;
    const iy1 = FLOOR.y1 - inset;
    // the ice sheet: the floor minus the shrinking unfrozen rectangle
    m.beginPath();
    m.rect(FLOOR.x0, FLOOR.y0, FW, FH);
    if (ix1 > ix0 && iy1 > iy0) m.rect(ix0, iy0, ix1 - ix0, iy1 - iy0);
    const gr = m.createLinearGradient(FLOOR.x0, FLOOR.y0, FLOOR.x1, FLOOR.y1);
    gr.addColorStop(0, 'rgba(210,240,255,0.62)');
    gr.addColorStop(0.5, 'rgba(160,215,245,0.55)');
    gr.addColorStop(1, 'rgba(200,235,255,0.62)');
    m.fillStyle = gr;
    m.fill('evenodd');
    m.save();
    m.clip('evenodd');
    // glossy reflection bands sweeping slowly
    for (let i = 0; i < 3; i++) {
      const p = ((t * 0.08 + i / 3) % 1) * (FW + 400) - 200;
      const bx = FLOOR.x0 + p;
      const gb = m.createLinearGradient(bx - 60, 0, bx + 60, 0);
      gb.addColorStop(0, 'rgba(255,255,255,0)');
      gb.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      gb.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = gb;
      m.beginPath();
      m.moveTo(bx - 60, FLOOR.y1);
      m.lineTo(bx + 60, FLOOR.y1);
      m.lineTo(bx + 200, FLOOR.y0);
      m.lineTo(bx + 80, FLOOR.y0);
      m.fill();
    }
    // fine cracks in the ice
    m.strokeStyle = 'rgba(255,255,255,0.35)';
    m.lineWidth = 1;
    const r = seeded(31);
    m.beginPath();
    for (let i = 0; i < 26; i++) {
      let x = FLOOR.x0 + r() * FW;
      let y = FLOOR.y0 + r() * FH;
      m.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (r() - 0.5) * 50;
        y += (r() - 0.5) * 26;
        m.lineTo(x, y);
      }
    }
    m.stroke();
    m.restore();
    // frosty crystals along the advancing edge
    if (this.open < 0.99 && ix1 > ix0) {
      const step = 26;
      for (let x = ix0; x <= ix1; x += step) {
        v.sprite(m, S.FLAKE, '#ffffff', x, iy0, 5, x * 0.1, 0.8);
        v.sprite(m, S.FLAKE, '#ffffff', x, iy1, 5, x * 0.1, 0.8);
      }
      for (let y = iy0; y <= iy1; y += step) {
        v.sprite(m, S.FLAKE, '#ffffff', ix0, y, 5, y * 0.1, 0.8);
        v.sprite(m, S.FLAKE, '#ffffff', ix1, y, 5, y * 0.1, 0.8);
      }
    }
  }

  private drawStorm() {
    const m = this.v.main;
    const t = this.time;
    // drifting cloud shadows over the floor
    for (let i = 0; i < 6; i++) {
      const x = FLOOR.x0 - 200 + ((t * (18 + i * 4) + i * 260) % (FW + 400));
      const y = FLOOR.y0 + ((i * 97) % FH);
      const R = 120 + (i % 3) * 50;
      const gr = m.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, `rgba(5,10,25,${0.32 * this.open})`);
      gr.addColorStop(1, 'rgba(5,10,25,0)');
      m.fillStyle = gr;
      m.save();
      m.translate(x, y);
      m.scale(1, 0.55);
      m.translate(-x, -y);
      m.fillRect(x - R, y - R, R * 2, R * 2);
      m.restore();
    }
    // wet sheen
    m.fillStyle = `rgba(40,60,100,${0.16 * this.open})`;
    m.fillRect(FLOOR.x0, FLOOR.y0, FW, FH);
  }

  private drawMeteorFloor() {
    const m = this.v.main;
    m.fillStyle = `rgba(90,20,10,${0.16 * this.open})`;
    m.fillRect(FLOOR.x0, FLOOR.y0, FW, FH);
  }

  private drawOvergrowth() {
    const v = this.v;
    const m = v.main;
    const t = this.time;
    const p = easeInOut(this.open);
    if (this.veg) {
      // a wave of grass sweeping across from the left, wavy front
      const front = FLOOR.x0 - 60 + p * (FW + 120);
      m.save();
      m.beginPath();
      m.moveTo(FLOOR.x0 - 10, FLOOR.y0);
      for (let y = FLOOR.y0; y <= FLOOR.y1; y += 20) m.lineTo(front + Math.sin(y * 0.03 + t * 2) * 26, y);
      m.lineTo(FLOOR.x0 - 10, FLOOR.y1);
      m.closePath();
      m.clip();
      m.imageSmoothingEnabled = false;
      m.drawImage(this.veg, FLOOR.x0, FLOOR.y0, FW, FH);
      m.restore();
      // leaves kicked up at the front
      if (this.phase === 'warn' && rnd() < 0.8) v.p({ x: front, y: rr(FLOOR.y0, FLOOR.y1), vx: rr(40, 120), vy: -rr(30, 90), g: 80, drag: 1, life: 1, size: rr(3, 5), rot: rnd() * 6, vr: rr(-8, 8), shape: S.LEAF, ramp: ramp('#6cc24a'), layer: L.MAIN, flags: F.WOBBLE });
    }
    // vines creeping in from the edges
    m.lineCap = 'round';
    for (const vn of this.vines) {
      const n = vn.length / 2;
      const upto = Math.max(0, Math.floor(n * p));
      if (upto < 2) continue;
      m.strokeStyle = '#1f5a1a';
      m.lineWidth = 6;
      m.beginPath();
      m.moveTo(vn[0], vn[1]);
      for (let i = 1; i < upto; i++) m.lineTo(vn[i * 2], vn[i * 2 + 1]);
      m.stroke();
      m.strokeStyle = '#4a9a30';
      m.lineWidth = 1.5;
      m.stroke();
      for (let i = 2; i < upto; i += 3) v.sprite(m, S.LEAF, i % 2 ? '#5aae3a' : '#3f9a2f', vn[i * 2], vn[i * 2 + 1], 5, i + t * 0.5);
    }
  }

  private drawTelegraph(h: HazardLike) {
    const v = this.v;
    const m = v.main;
    const g = v.g;
    const t = this.time;
    const lead = h.kind === 'bolt' ? 1.0 : 1.25;
    const k = clamp(1 - (h.at - t) / lead, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * (10 + k * 20));
    if (h.kind === 'geyser') {
      m.fillStyle = `rgba(255,90,20,${0.15 + 0.25 * k})`;
      m.beginPath();
      m.ellipse(h.x, h.y, h.r * (0.6 + 0.4 * k), h.r * 0.6 * (0.6 + 0.4 * k), 0, 0, TAU);
      m.fill();
      g.globalAlpha = 0.5 + 0.5 * pulse;
      g.strokeStyle = '#ff7a1a';
      g.lineWidth = 6;
      g.beginPath();
      g.ellipse(h.x, h.y, h.r, h.r * 0.6, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
      m.strokeStyle = '#ffd060';
      m.lineWidth = 1.5;
      m.stroke();
      if (rnd() < 0.3 + k) v.p({ x: h.x + rr(-h.r, h.r) * 0.6, y: h.y + rr(-h.r, h.r) * 0.3, vx: 0, vy: -rr(20, 60), life: 0.4, size: rr(2, 4), shape: S.BUBBLE, ramp: ramp('#ff9a3a'), layer: L.MAIN });
    } else if (h.kind === 'bolt') {
      const rot = t * 3;
      g.globalAlpha = 0.5 + 0.5 * pulse;
      g.strokeStyle = '#6ab8ff';
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(h.x, h.y, h.r, h.r * 0.6, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
      m.strokeStyle = '#e0f0ff';
      m.lineWidth = 1.5;
      m.setLineDash([8, 6]);
      m.lineDashOffset = -t * 40;
      m.beginPath();
      m.ellipse(h.x, h.y, h.r * 0.8, h.r * 0.48, 0, 0, TAU);
      m.stroke();
      m.setLineDash([]);
      // crackle around the rim
      const s = Math.floor(t * 20);
      for (let i = 0; i < 3; i++) {
        const a = rot + (i / 3) * TAU + s;
        const x0 = h.x + Math.cos(a) * h.r;
        const y0 = h.y + Math.sin(a) * h.r * 0.6;
        bolt(m, g, x0, y0, x0 + Math.cos(a + 1.6) * 24, y0 + Math.sin(a + 1.6) * 14, { seed: s * 5 + i, color: '#8ac8ff', width: 1.4, depth: 3, branches: 0, alpha: 0.4 + 0.6 * k });
      }
    } else {
      // meteor: growing shadow + red target ring, then the rock comes in at an angle
      m.fillStyle = `rgba(0,0,0,${0.2 + 0.4 * k})`;
      m.beginPath();
      m.ellipse(h.x, h.y, h.r * 0.9 * k, h.r * 0.5 * k, 0, 0, TAU);
      m.fill();
      g.globalAlpha = 0.5 + 0.5 * pulse;
      g.strokeStyle = '#ff3a2a';
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(h.x, h.y, h.r, h.r * 0.6, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
      m.strokeStyle = '#ffd0c0';
      m.lineWidth = 2;
      m.beginPath();
      m.moveTo(h.x - 16, h.y);
      m.lineTo(h.x + 16, h.y);
      m.moveTo(h.x, h.y - 9);
      m.lineTo(h.x, h.y + 9);
      m.stroke();
      const fall = clamp(1 - (h.at - t) / 0.6, 0, 1);
      if (fall > 0) {
        const e = easeIn(fall);
        const mx = h.x + (1 - e) * 280;
        const my = h.y - 14 - (1 - e) * 560;
        drawMeteor(v, mx, my, h.id, t, ramp('#fff0b0', '#ffb040', '#ff5a1a', '#8a2a10', '#2a1410'), '#ff6a2a', '#4a2a1a');
      }
    }
  }

  // ───────────────────────── hazard hits ─────────────────────────

  hazardHit(kind: 'geyser' | 'bolt' | 'meteor', x: number, y: number, r: number) {
    const v = this.v;
    if (kind === 'geyser') {
      v.pillar(x, y, 30, 230, '#ff7a1a', 0.7, 0, 0.08);
      v.emit({ x, y, n: 34, shape: S.FLAME, ramp: ramp('#fff2b0', '#ffc838', '#ff8a1a', '#f04a12', '#b0200a'), speed: [60, 220], dir: -Math.PI / 2, spread: 0.5, life: [0.5, 0.9], size: [10, 16], grow: 0.4, g: 300, layer: L.MAIN, flags: F.ORIENT | F.IMPORTANT, up: -260 });
      v.debris(x, y, 12, '#3a2a22', 1.4);
      v.emit({ x, y: y - 20, n: 10, shape: S.SMOKE, ramp: ramp('#3a302c'), speed: [20, 80], life: [1, 1.6], size: [14, 20], grow: 2, up: -60, layer: L.MAIN, alpha: 0.55 });
      v.decals.add('scorch', x, y + 2, 1.2);
      v.requestShake(10);
    } else if (kind === 'bolt') {
      const seed = (rnd() * 1e6) | 0;
      v.screen.flash('#dfeaff', 0.55, 4);
      v.fx(EL.TOP, 0.4, (k, t) => {
        const s = seed + Math.floor(t * 26);
        bolt(v.main, v.g, x + 30, y - 640, x, y - 4, { seed: s, color: '#8ac8ff', width: 9 * (1 - k * 0.7), depth: 7, branches: 5, jag: 0.09 });
      });
      v.pillar(x, y, 34, 560, '#cfe4ff', 0.3, 0, 0.03);
      v.flashOrb(x, y - 20, 70, '#8ac8ff', 0.35);
      v.sparks(x, y - 10, 30, '#8ac8ff', 520, -Math.PI / 2, 1.4, 900, 0.6);
      v.ring(x, y, 10, r * 1.6, 0.4, '#8ac8ff', 6, { layer: EL.GROUND });
      v.decals.add('zap', x, y + 2, 1.4);
      v.decals.add('scorch', x, y + 2, 0.9);
      v.requestShake(12);
    } else {
      v.screen.impactFrame(0.1, 0.7);
      v.flashOrb(x, y - 16, 80, '#ff7a2a', 0.4);
      v.emit({ x, y: y - 10, n: 36, shape: S.FLAME, ramp: ramp('#fff0b0', '#ffb040', '#ff5a1a', '#8a2a10'), speed: [100, 340], life: [0.35, 0.7], size: [10, 16], grow: 0.3, g: -200, squash: 0.6, drag: 2.5, layer: L.MAIN, flags: F.ORIENT | F.IMPORTANT });
      v.debris(x, y, 18, '#5a4a3a', 1.6);
      v.dust(x, y, 14, '#b8a890', 1.5);
      v.ring(x, y, 12, r * 1.9, 0.5, '#ffb07a', 9, { layer: EL.GROUND });
      v.decals.add('crater', x, y + 2, 1.1);
      v.decals.add('rubble', x, y + 3, 1, '#7a6a58');
      v.requestShake(16);
    }
  }

  // ───────────────────────── fighters ─────────────────────────

  /**
   * Flood: how much of a fighter's sprite sits under water (0 = none, else ~0.35) and whether it
   * leaves a swimming wake. `onRaft` comes from the sim.
   */
  waterFor(f: Swimmer, onRaft: boolean): { cut: number; wake: boolean } {
    const lvl = this.waterLevel();
    if (lvl < 0.6 || onRaft) return { cut: 0, wake: false };
    const floats = f.types.includes('Flying') || f.ability === 'levitate';
    if (floats) return { cut: 0, wake: false };
    if (f.types.includes('Water')) return { cut: 0.22 * lvl, wake: true };
    return { cut: 0.35 * lvl, wake: true };
  }

  /** Per-frame fighter ambience: wakes on water, skate scratches on ice. */
  fighterFx(f: Swimmer, top: number, onRaft: boolean, dt: number) {
    if (!this.kind || dt <= 0) return;
    const key = f.uid ?? 0;
    const lp = this.lastPos.get(key);
    this.lastPos.set(key, { x: f.x, y: f.y });
    if (!lp) return;
    const vx = (f.x - lp.x) / dt;
    const vy = (f.y - lp.y) / dt;
    const sp = Math.hypot(vx, vy);
    const v = this.v;
    if (this.kind === 'flood') {
      const w = this.waterFor(f, onRaft);
      if (w.cut > 0) {
        const wl = f.y - top * w.cut;
        if (rnd() < dt * 3) v.p({ x: f.x, y: wl + 4, life: 1, size: 8, size1: 30, shape: S.RING, ramp: ramp('#eaf8ff'), layer: L.MAIN, alpha: 0.6 });
        if (sp > 40 && rnd() < dt * 40) {
          const dx = vx / sp;
          const dy = vy / sp;
          for (const side of [-1, 1]) v.p({ x: f.x - dx * 14 + -dy * side * 10, y: wl + 4 - dy * 6 + dx * side * 4, vx: -dx * 30 + -dy * side * 40, vy: -dy * 20 + dx * side * 20, drag: 2, life: 0.9, size: 4, size1: 10, shape: S.SMOKE, ramp: ramp('#f0faff'), layer: L.MAIN, alpha: 0.7 });
        }
      }
    } else if (this.kind === 'freeze' && this.open > 0.8 && sp > 60) {
      // skate scratches + sparkles
      if (rnd() < dt * 30) v.p({ x: f.x, y: f.y + 2, vx: (vx / sp) * 0.01, vy: (vy / sp) * 0.01, life: 1.6, size: 6, shape: S.STREAK, ramp: ramp('#ffffff'), layer: L.GROUND, alpha: 0.7, flags: F.ORIENT });
      if (rnd() < dt * 12) v.p({ x: f.x + rr(-8, 8), y: f.y + rr(-2, 4), life: 0.4, size: rr(3, 5), shape: S.STAR4, ramp: ramp('#ffffff', '#bff4ff'), layer: L.GLOW });
    }
  }

  // ───────────────────────── ambience + sky ─────────────────────────

  private ambient(dt: number) {
    const v = this.v;
    const a = this.open;
    if (!v.parts.room(0.6)) return;
    switch (this.kind) {
      case 'eruption':
        if (rnd() < dt * 30 * a) v.p({ x: rr(FLOOR.x0, FLOOR.x1), y: rr(FLOOR.y0, FLOOR.y1 + 40), vx: rr(-10, 10), vy: -rr(40, 90), g: -20, life: rr(1.5, 3), size: rr(1.5, 3), shape: S.MOTE, ramp: ramp(rnd() < 0.5 ? '#ff7a2f' : '#ffd27a'), layer: L.GLOW, flags: F.FLICKER | F.WOBBLE });
        break;
      case 'overgrowth':
        if (rnd() < dt * 8 * a) v.p({ x: rr(-40, WORLD.w), y: rr(FLOOR.y0 - 80, FLOOR.y0), vx: rr(20, 50), vy: rr(18, 40), life: 10, size: rr(2.5, 4), rot: rnd() * 6, vr: rr(-3, 3), shape: rnd() < 0.5 ? S.PETAL : S.LEAF, ramp: ramp(rnd() < 0.5 ? '#ff9ec7' : '#6cc24a'), layer: L.MAIN, flags: F.WOBBLE });
        if (rnd() < dt * 6 * a) v.p({ x: rr(FLOOR.x0, FLOOR.x1), y: rr(FLOOR.y0, FLOOR.y1), vx: 0, vy: -rr(10, 25), life: 2, size: rr(2, 3), shape: S.MOTE, ramp: ramp('#c8ffd8', '#7dffb0'), layer: L.GLOW, flags: F.FADEIN });
        break;
      case 'freeze':
        if (rnd() < dt * 6 * a) v.p({ x: rr(FLOOR.x0, FLOOR.x1), y: rr(FLOOR.y0, FLOOR.y1), life: 0.6, size: rr(3, 6), shape: S.STAR4, ramp: ramp('#ffffff', '#bff4ff'), layer: L.GLOW, flags: F.FADEIN });
        break;
      case 'meteor':
        if (rnd() < dt * 10 * a) v.p({ x: rr(0, WORLD.w + 200), y: -10, vx: rr(-60, -30), vy: rr(40, 80), life: 10, size: rr(1.2, 2.4), shape: S.DOT, ramp: ramp('#5a4a48'), layer: L.MAIN, alpha: 0.8, flags: F.WOBBLE });
        break;
      case 'storm':
        if (this.phase === 'active' && this.time >= this.nextFlash) {
          this.nextFlash = this.time + rr(2.5, 6);
          v.screen.flash('#c8d8ff', 0.3, 3);
        }
        break;
    }
  }

  /** The weather the sky should show on top of the battle's own weather (storm → rain). */
  skyWeather(): 'rain' | null {
    return this.kind === 'storm' && this.open > 0.3 ? 'rain' : null;
  }

  /** Screen-space tints (CSS px). */
  drawSky(ctx: CanvasRenderingContext2D, vw: number, vh: number) {
    if (!this.kind || this.open <= 0) return;
    const a = this.open;
    if (this.kind === 'storm') {
      ctx.fillStyle = `rgba(8,12,30,${0.32 * a})`;
      ctx.fillRect(0, 0, vw, vh);
      // heavy clouds along the top
      const t = this.time;
      for (let i = 0; i < 9; i++) {
        const x = ((i / 8) * vw + t * 18 * (1 + (i % 3) * 0.3)) % (vw + 200) - 100;
        const R = 110 + (i % 4) * 30;
        const g = ctx.createRadialGradient(x, -20, 4, x, -20, R);
        g.addColorStop(0, `rgba(20,24,40,${0.75 * a})`);
        g.addColorStop(1, 'rgba(20,24,40,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - R, -20 - R, R * 2, R * 2);
      }
    } else if (this.kind === 'meteor') {
      ctx.fillStyle = `rgba(90,10,0,${0.22 * a})`;
      ctx.fillRect(0, 0, vw, vh);
      const g = ctx.createLinearGradient(0, 0, 0, vh * 0.5);
      g.addColorStop(0, `rgba(160,30,10,${0.35 * a})`);
      g.addColorStop(1, 'rgba(160,30,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh * 0.5);
    } else if (this.kind === 'eruption') {
      const shimmer = 0.06 + 0.02 * Math.sin(this.time * 7);
      ctx.fillStyle = `rgba(255,90,20,${shimmer * a})`;
      ctx.fillRect(0, 0, vw, vh);
    } else if (this.kind === 'freeze') {
      ctx.fillStyle = `rgba(200,230,255,${0.08 * a})`;
      ctx.fillRect(0, 0, vw, vh);
    }
  }
}

// ───────────────────────── procedural assets ─────────────────────────

function bgScaleX(bg: CanvasImageSource) {
  const w = (bg as HTMLCanvasElement).width || WORLD.w;
  return w / WORLD.w;
}
function bgScaleY(bg: CanvasImageSource) {
  const h = (bg as HTMLCanvasElement).height || WORLD.h;
  return h / WORLD.h;
}

/** Tileable caustic web (bright wavy cells) for the pool floor. */
function buildCaustic(): HTMLCanvasElement {
  const T = 160;
  const [c, g] = makeCanvas(T, T);
  g.strokeStyle = 'rgba(190,230,255,0.9)';
  g.lineWidth = 2;
  g.lineJoin = 'round';
  const r = seeded(9);
  for (let i = 0; i < 18; i++) {
    const x0 = r() * T;
    const y0 = r() * T;
    const pts: number[] = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      const rad = 12 + r() * 12;
      pts.push(x0 + Math.cos(a) * rad, y0 + Math.sin(a) * rad * 0.8);
    }
    // draw the cell at every wrap offset so the tile is seamless
    for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
      g.beginPath();
      for (let k = 0; k < pts.length; k += 2) g.lineTo(pts[k] + ox, pts[k + 1] + oy);
      g.closePath();
      g.stroke();
    }
  }
  return c;
}

/** Lava crack network: a few random-walk fissures with branches, as flat point arrays. */
function buildCracks(r: () => number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < 12; i++) {
    let x = FLOOR.x0 + 40 + r() * (FW - 80);
    let y = FLOOR.y0 + 30 + r() * (FH - 60);
    let a = r() * TAU;
    const n = 14 + ((r() * 10) | 0);
    const pts: number[] = [x, y];
    for (let k = 0; k < n; k++) {
      a += (r() - 0.5) * 0.9;
      x = clamp(x + Math.cos(a) * 16, FLOOR.x0 + 6, FLOOR.x1 - 6);
      y = clamp(y + Math.sin(a) * 10, FLOOR.y0 + 6, FLOOR.y1 - 6);
      pts.push(x, y);
      if (r() < 0.12) out.push(new Float32Array([x, y, x + Math.cos(a + 1.2) * 18, y + Math.sin(a + 1.2) * 11, x + Math.cos(a + 1.1) * 34, y + Math.sin(a + 1.1) * 20]));
    }
    out.push(new Float32Array(pts));
  }
  return out;
}

/** Grass + flowers painted once at half resolution (drawn ×2, nearest-neighbour). */
function buildVeg(r: () => number): HTMLCanvasElement {
  const W = Math.round(FW / 2);
  const H = Math.round(FH / 2);
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = 'rgba(70,140,50,0.55)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H * 0.06; i++) {
    const x = (r() * W) | 0;
    const y = (r() * H) | 0;
    g.fillStyle = r() < 0.5 ? '#3f8a2a' : r() < 0.5 ? '#5aae3a' : '#2f6a22';
    g.fillRect(x, y, 1, 2);
    g.fillRect(x + 1, y - 1, 1, 2);
  }
  for (let i = 0; i < 320; i++) {
    const x = (r() * W) | 0;
    const y = (r() * H) | 0;
    const col = ['#ff9ec7', '#fff27a', '#ffffff', '#c8a0ff'][(r() * 4) | 0];
    g.fillStyle = col;
    g.fillRect(x - 1, y, 3, 1);
    g.fillRect(x, y - 1, 1, 3);
    g.fillStyle = '#ffd040';
    g.fillRect(x, y, 1, 1);
  }
  return c;
}

/** Vines creeping in from the floor edges. */
function buildVines(r: () => number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < 10; i++) {
    const edge = i % 4;
    let x = edge === 0 ? FLOOR.x0 : edge === 1 ? FLOOR.x1 : FLOOR.x0 + r() * FW;
    let y = edge === 2 ? FLOOR.y0 : edge === 3 ? FLOOR.y1 : FLOOR.y0 + r() * FH;
    let a = edge === 0 ? 0 : edge === 1 ? Math.PI : edge === 2 ? Math.PI / 2 : -Math.PI / 2;
    const pts: number[] = [x, y];
    for (let k = 0; k < 18; k++) {
      a += (r() - 0.5) * 0.8;
      x += Math.cos(a) * 12;
      y += Math.sin(a) * 8;
      pts.push(x, y);
    }
    out.push(new Float32Array(pts));
  }
  return out;
}

export { bell };
