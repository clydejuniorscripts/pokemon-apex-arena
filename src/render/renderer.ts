// Canvas renderer for the arena. Reads Battle state each frame and turns BattleEvents into FX.
// The heavy lifting lives in ./vfx (particles, glow/bloom, decals, screen fx, per-type move looks);
// this file is the adapter: camera, actors (fighters, trainers, crowd), events → vfx, HUD-ish text.

import type { AnimKey, BattleEvent, Dir8, Side, SpriteEntry, TrainerDef, TypeName } from '../types';
import type { Battle, Fighter } from '../sim/battle';
import { FLOOR, SEND_OUT_POS, TRAINER_POS, WORLD } from '../sim/arena';
import { Rng } from '../sim/rng';
import * as ArenaMod from './arena';
import type { ArenaTheme } from './arena';
import { drawFrame, frameIndex, img, spriteEntry } from './sprites';
import { TYPE_COLORS, getMove } from '../data/dex';
import { trainerOverworld, type OverworldSheet } from '../data/overworlds';
import type { Era } from '../data/era';
import { L, Vfx } from './vfx/index';
import { setTextScale, textScale, tpx } from './textscale';
import { MoveFx, type ProjLike } from './vfx/moves';
import { WeatherFx } from './vfx/weather';
import { Crowd, type CrowdTheme } from './vfx/crowd';
import { ArenaFx, type ArenaBattleLike } from './vfx/arenaevents';
import { prewarmTextures } from './vfx/looks';
import { colorId, texRef } from './vfx/textures';

let prewarmed = false;
import { TAU, clamp, easeOut, easeOutBack, lighten, roundRect, rr } from './vfx/util';

const SPRITE_SCALE = 2;
const PIXEL_FONT = '"Pixelify Sans", "Silkscreen", monospace';
const DISPLAY_FONT = '"Luckiest Guy", "Lilita One", Impact, sans-serif';
const THROW_DUR = 0.42;
const MEGA_SWAP = 0.75;

/** Optional per-frame hooks + helpers the arena module may export (it is being rewritten in parallel). */
type ArenaExt = {
  drawArenaAnimated?: (ctx: CanvasRenderingContext2D, theme: ArenaTheme, t: number) => void;
  drawArenaForeground?: (ctx: CanvasRenderingContext2D, theme: ArenaTheme, t: number) => void;
  loadArenaLayers?: (theme: ArenaTheme) => Promise<{ backdrop?: HTMLImageElement; floor?: HTMLImageElement }>;
};
const ARENA = ArenaMod as unknown as ArenaExt;

interface TextPop {
  kind: 'num' | 'text' | 'zzz' | 'tag';
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  size: number;
  color: string;
  text: string;
  crit: boolean;
  big: boolean;
  /** for 'tag': outline colour */
  stroke?: string;
  align?: CanvasTextAlign;
}

interface Throw {
  side: Side;
  t: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  kind: 'out' | 'recall';
  burst: boolean;
}

interface Ghost {
  e: SpriteEntry;
  key: AnimKey;
  dir: Dir8;
  x: number;
  y: number;
  t: number;
}

interface Callout {
  side: Side;
  text: string;
  t: number;
}

interface FighterTrack {
  stage: string | null;
  entered: boolean;
  faintFx: number;
  hist: number[]; // x,y pairs for melee afterimages
  /** mega evolution: time since it started (9 = none) and the pre-mega sprite */
  megaT: number;
  megaFrom: SpriteEntry | undefined;
  megaHit: boolean;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bg: HTMLCanvasElement;
  private theme: ArenaTheme;
  private trainers: [TrainerDef, TrainerDef];
  readonly vfx = new Vfx();
  readonly moves = new MoveFx(this.vfx);
  private weather = new WeatherFx(this.vfx);
  /** mid-battle arena transformations (flood, eruption, freeze, storm, meteor, overgrowth) */
  readonly arenaFx = new ArenaFx(this.vfx);
  private crowd = new Crowd();
  private texts: TextPop[] = [];
  private throws: Throw[] = [];
  private ghosts: Ghost[] = [];
  private callouts: Callout[] = [];
  private trainerAnim = [
    { throwT: 9, callT: 9 },
    { throwT: 9, callT: 9 },
  ];
  private track = new Map<number, FighterTrack>();
  private seen = new Map<number, { stamp: number; hit: boolean; landed: boolean }>();
  private stamp = 0;
  private rng = new Rng(1234);
  private cam = { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 1, shake: 0 };
  private punchFocus = { x: WORLD.w / 2, y: WORLD.h / 2, until: 0, zoom: 1 };
  private dpr = 1;
  private vw = 0;
  /** CSS px at the top covered by the HUD (scoreboard dock); throw arcs stay below it */
  safeTop = 0;
  /** screen px covered by the touch controls at the bottom (portrait phones centre the arena above them) */
  safeBottom = 0;
  private vh = 0;
  /** exact output size in pixels (video recording); null = follow the canvas' CSS size × DPR */
  private fixed: { w: number; h: number } | null = null;
  /** portrait screens show this many arena units across (Shorts recordings zoom in closer) */
  portraitSpan = 700;
  /** screen-space overlay drawn last each frame (the broadcast HUD), in CSS px */
  overlay: ((ctx: CanvasRenderingContext2D, w: number, h: number) => void) | null = null;
  private realTime = 0;
  private lastSim = -1;
  private simRate = 1;
  private entries = new Map<string, SpriteEntry | undefined>();
  private _era: Era = 'old';
  private mouse: { x: number; y: number } | null = null;
  private perf = { on: false, frames: 0, acc: 0, ms: 0, max: 0, worst: 0, fps: 0, fpsAcc: 0, fpsN: 0 };
  slowmo = 0;
  opts = { shake: true, numbers: true, tags: true };

  constructor(canvas: HTMLCanvasElement, theme: ArenaTheme, trainers: [TrainerDef, TrainerDef]) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.theme = theme;
    this.trainers = trainers;
    this.bg = ArenaMod.paintArena(theme);
    this.loadLayers(theme);
    this.buildCrowd();
    for (const t of trainers) {
      const ow = this.trainerSheet(t);
      if (ow) img(ow.src);
      else img(t.art);
    }
    try {
      this.perf.on = /(^|[?&])fps\b/.test(location.search);
    } catch {
      this.perf.on = false;
    }
    window.addEventListener('mousemove', this.onMouse, { passive: true });
    if (!prewarmed) {
      prewarmed = true;
      prewarmTextures((shape, color) => texRef(shape, colorId(color)));
    }
    this.resize();
  }

  /** Which generation's trainers fill the stands. */
  get era(): Era {
    return this._era;
  }
  set era(v: Era) {
    if (v === this._era) return;
    this._era = v;
    this.buildCrowd();
  }

  setTheme(theme: ArenaTheme) {
    this.theme = theme;
    this.bg = ArenaMod.paintArena(theme);
    this.loadLayers(theme);
    this.vfx.clear();
    this.buildCrowd();
  }

  private loadLayers(theme: ArenaTheme) {
    if (!ARENA.loadArenaLayers) return;
    ARENA.loadArenaLayers(theme)
      .then((l) => {
        if ((l.backdrop || l.floor) && this.theme === theme) this.bg = (ArenaMod.paintArena as (t: ArenaTheme, s?: number, l?: unknown) => HTMLCanvasElement)(theme, 7, l);
      })
      .catch(() => undefined);
  }

  private buildCrowd() {
    // never let a battling trainer stand in the crowd: exclude by id, overworld key and plain name
    // (Journey trainer ids are keys like "violet-gym/falkner-1")
    const norm = (s?: string) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
    const exclude = this.trainers.flatMap((t) => [t.id, t.overworld ?? '', norm(t.name.replace(/\s*\d+$|\s*\(.*\)$/g, ''))]).filter(Boolean);
    this.crowd.build(this.theme as unknown as CrowdTheme, this._era, exclude);
  }

  /** Render at exactly w×h pixels regardless of the on-screen size (recording). null = back to normal. */
  setFixedSize(size: { w: number; h: number } | null) {
    this.fixed = size;
    this.resize();
  }

  resize() {
    if (this.fixed) {
      this.dpr = 1;
      this.vw = this.fixed.w;
      this.vh = this.fixed.h;
      this.canvas.width = this.fixed.w;
      this.canvas.height = this.fixed.h;
      this.vfx.glow.resize(this.canvas.width, this.canvas.height);
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.vw = Math.max(1, r.width);
    this.vh = Math.max(1, r.height);
    this.canvas.width = Math.round(this.vw * this.dpr);
    this.canvas.height = Math.round(this.vh * this.dpr);
    this.vfx.glow.resize(this.canvas.width, this.canvas.height);
  }

  private onMouse = (e: MouseEvent) => {
    if (!this.canvas.isConnected) {
      window.removeEventListener('mousemove', this.onMouse);
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    if (sx < 0 || sy < 0 || sx > r.width || sy > r.height) {
      this.mouse = null;
      return;
    }
    this.mouse = { x: (sx - this.vw / 2) / this.cam.zoom + this.cam.x, y: (sy - this.vh / 2) / this.cam.zoom + this.cam.y };
  };

  /** Sprite entry, re-resolved when the species changes (Mega Evolution, forme changes). */
  private entry(f: Fighter) {
    const key = `${f.uid}:${f.species.id}`;
    if (!this.entries.has(key)) this.entries.set(key, spriteEntry(f.species.id, f.species.baseSpecies));
    return this.entries.get(key);
  }

  private tr(f: Fighter): FighterTrack {
    let t = this.track.get(f.uid);
    if (!t) {
      t = { stage: null, entered: false, faintFx: 0, hist: [], megaT: 9, megaFrom: undefined, megaHit: true };
      this.track.set(f.uid, t);
    }
    return t;
  }

  private trainerSheet(t: TrainerDef): OverworldSheet | undefined {
    return trainerOverworld(t.id) ?? (t.overworld ? trainerOverworld(t.overworld) : undefined);
  }

  // ───────────────────────── events → FX ─────────────────────────

  onEvents(b: Battle, events: BattleEvent[]) {
    const v = this.vfx;
    for (const e of events) {
      switch (e.t) {
        case 'sendOut': {
          const tp = TRAINER_POS[e.side];
          this.throws.push({ side: e.side, t: 0, fx: tp.x + (e.side ? -10 : 10), fy: tp.y - 34, tx: e.x, ty: e.y, kind: 'out', burst: false });
          this.trainerAnim[e.side].throwT = 0;
          const f = b.teams[e.side][e.slot];
          if (f) {
            this.tr(f).entered = false;
            // "Go, <name>!" in pink/white italic beside the trainer
            this.texts.push({
              // beside the trainer, but nudged inside the view when the camera has cropped the trainer out
              kind: 'tag',
              x: e.side
                ? Math.min(tp.x - 24, this.cam.x + this.vw / 2 / this.cam.zoom - 16 / this.cam.zoom)
                : Math.max(tp.x + 24, this.cam.x - this.vw / 2 / this.cam.zoom + 16 / this.cam.zoom),
              y: tp.y - 62, vx: 0, vy: -6, t: 0, life: 1.7, size: 15,
              color: '#ffd6ec', stroke: '#c0306e', text: `Go, ${f.name}!`, crit: false, big: true, align: e.side ? 'right' : 'left',
            });
          }
          break;
        }
        case 'recall': {
          const f = b.teams[e.side][e.slot];
          if (f.hp > 0) {
            // switched out: red beam + the sprite shrinks into red light
            const tp = TRAINER_POS[e.side];
            this.throws.push({ side: e.side, t: 0, fx: tp.x + (e.side ? -10 : 10), fy: tp.y - 34, tx: f.x, ty: f.y, kind: 'recall', burst: false });
            this.trainerAnim[e.side].throwT = 0;
            const en = this.entry(f);
            if (en) this.ghosts.push({ e: en, key: 'Idle', dir: f.facing, x: f.x, y: f.y, t: 0 });
            v.flashOrb(f.x, f.y - 24, 40, '#ff4a4a', 0.4, 0.12);
          }
          break;
        }
        case 'moveUse': {
          // the HUD shows the move pill; the trainer gets a "!" bubble
          this.trainerAnim[e.side].callT = 0;
          break;
        }
        case 'hit': {
          const f = b.active[e.side];
          if (!f) break;
          const m = getMove(e.move) ?? null;
          const att = b.active[(1 - e.side) as Side];
          const cx = f.x;
          const cy = f.y - this.bodyMid(f);
          if (e.damage > 0) {
            const frac = clamp(e.damage / f.maxHp, 0, 1);
            if (!m) {
              // residual damage (burn, poison, sandstorm, Leech Seed…): small status tick
              this.moves.residual(cx, cy, e.move, frac);
              this.addNum(f.x + rr(-14, 14), f.y - this.bodyTop(f) - 8, e.damage, false, 1, '#ffb4b4');
              break;
            }
            const ang = att ? Math.atan2(f.y - att.y, f.x - att.x) : f.side === 0 ? Math.PI : 0;
            const power = clamp(0.25 + frac * 2.2, 0.25, 1.6) * (e.eff > 1 ? 1.3 : e.eff < 1 ? 0.75 : 1);
            this.moves.impact(cx, cy, m, { power, crit: e.crit, eff: e.eff, ang, feetY: f.y, from: att ?? undefined, target: f });
            this.addNum(f.x + rr(-14, 14), f.y - this.bodyTop(f) - 8, e.damage, e.crit, e.eff, null);
            this.cam.shake = Math.min(20, this.cam.shake + 3 + frac * 36 + (e.crit ? 6 : 0));
            if (e.crit || e.eff > 1 || frac > 0.3) this.crowd.react(Math.min(1, frac * 2 + (e.crit ? 0.4 : 0)), '!', f.x);
            if (frac > 0.15 || e.crit) this.crowd.disturb(cx, cy, 120 + frac * 160);
            if (e.crit) {
              v.screen.impactFrame(0.16, 1);
              const s = this.toScreen(cx, cy);
              v.screen.speedLines(s.x, s.y, 0.32);
              this.punch(cx, cy, 1.25, 0.35);
              this.addText(f.x, f.y - this.bodyTop(f) - 40, 'CRITICAL!', '#ff6a4a', true);
            } else if (e.eff > 1 && frac > 0.2) {
              const s = this.toScreen(cx, cy);
              v.screen.speedLines(s.x, s.y, 0.22, lighten(m.color, 0.6));
            }
          } else if (e.eff === 0) {
            this.addText(f.x, f.y - 70, 'NO EFFECT', '#c8c8d0');
          }
          break;
        }
        case 'miss': {
          const f = b.active[(1 - e.side) as Side];
          if (f) this.addText(f.x, f.y - 60, 'MISS!', '#d8e2ff');
          break;
        }
        case 'heal': {
          const f = b.active[e.side];
          if (!f) break;
          this.moves.heal(f.x, f.y, this.bodyTop(f));
          this.addNum(f.x, f.y - this.bodyTop(f) - 8, e.amount, false, 1, '#7dffb0', '+');
          break;
        }
        case 'boost': {
          const f = b.active[e.side];
          if (f) this.moves.boost(f.x, f.y, this.bodyTop(f), e.amount);
          break;
        }
        case 'status': {
          const f = b.active[e.side];
          if (f && e.status) this.moves.statusOn(f.x, f.y, this.bodyTop(f), e.status);
          break;
        }
        case 'faint': {
          const f = b.teams[e.side][e.slot];
          const cy = f.y - this.bodyMid(f);
          this.moves.ko(f.x, cy, f.y, TYPE_COLORS[f.types[0] as TypeName] ?? '#ffffff');
          if (this.vfx.env.flood > 0.5 && !this.onRaft(b, f)) this.moves.splash(f.x, f.y, 1.6);
          this.punch(f.x, cy, 1.45, 1.1);
          v.screen.impactFrame(0.22, 1.2);
          v.screen.flash('#ffffff', 0.5, 2.2);
          v.screen.pulse('#ffffff', 0.8);
          const s = this.toScreen(f.x, cy);
          v.screen.speedLines(s.x, s.y, 0.6);
          this.slowmo = 0.9;
          this.crowd.react(1, '!', f.x);
          break;
        }
        case 'ability': {
          const f = b.active[e.side];
          if (f) {
            this.punch(f.x, f.y - 20, 1.3, 0.8);
            this.moves.abilityPop(f.x, f.y, this.bodyTop(f), TYPE_COLORS[f.types[0] as TypeName] ?? '#ffe066');
            // small blue italic tag near the Pokemon ("TOUGH CLAWS!"); the HUD does the big splash
            let near = 0;
            for (const p of this.texts) if (p.kind === 'tag' && p.t < 0.8 && Math.abs(p.x - f.x) < 120) near++;
            this.texts.push({
              kind: 'tag', x: f.x - 30, y: f.y - this.bodyTop(f) - 26 - near * 16, vx: 0, vy: -10, t: 0, life: 1.8, size: 13,
              color: '#bfe0ff', stroke: '#1d3f8a', text: `${e.ability.toUpperCase()}!`, crit: false, big: false, align: 'center',
            });
          }
          break;
        }
        case 'weather':
          this.weather.start(e.weather);
          if (e.weather) this.crowd.react(0.5, '!');
          break;
        case 'text': {
          const f = e.side !== undefined ? b.active[e.side] : null;
          if (f && f.phase !== 'gone') this.addText(f.x, f.y - 92, e.text.toUpperCase(), '#ffe066', true);
          break;
        }
        case 'arena': {
          if (e.state === 'warn') {
            this.crowd.react(0.8, '!');
            if (e.kind === 'flood' || e.kind === 'eruption') v.requestShake(8);
          }
          break;
        }
        case 'hazardHit':
          this.arenaFx.hazardHit(e.kind, e.x, e.y, e.r);
          this.crowd.disturb(e.x, e.y, (e.r ?? 60) + 70);
          this.crowd.react(0.4, '!', e.x);
          break;
        case 'clash': {
          // two beams met: unstable orb, crackle, then a shockwave (steam / discharge for the right pairs)
          this.moves.clash(e.x, e.y, e.types[0], e.types[1], e.winner);
          this.crowd.disturb(e.x, e.y, 200);
          this.punch(e.x, e.y, 1.3, 0.8);
          this.slowmo = Math.max(this.slowmo, 0.6);
          this.crowd.react(0.9, '!', e.x);
          this.texts.push({
            kind: 'tag', x: e.x, y: e.y - 46, vx: 0, vy: -14, t: 0, life: 1.4, size: 22,
            color: '#fff2a8', stroke: '#8a2a10', text: 'CLASH!', crit: false, big: true, align: 'center',
          });
          break;
        }
        case 'win':
          this.crowd.react(1, '!');
          v.screen.flash('#fff6c8', 0.35, 1.2);
          break;
        default: {
          const ev = e as unknown as { t: string; side: Side; slot: number; from?: string; to?: string };
          if (ev.t === 'mega') this.startMega(b, ev.side, ev.slot);
          break;
        }
      }
    }
  }

  /** Mega Evolution: white silhouette, rainbow keystone burst + DNA helix, shockwave as the new sprite resolves. */
  private startMega(b: Battle, side: Side, slot: number) {
    const f = b.teams[side]?.[slot];
    if (!f) return;
    const tr = this.tr(f);
    // the pre-mega entry is whatever we cached for this fighter under a different species id
    let from: SpriteEntry | undefined;
    for (const [k, en] of this.entries) if (k.startsWith(`${f.uid}:`) && !k.endsWith(`:${f.species.id}`)) from = en;
    tr.megaFrom = from ?? this.entry(f);
    tr.megaT = 0;
    tr.megaHit = false;
    const top = this.bodyTop(f);
    this.moves.megaStart(f, top);
    this.punch(f.x, f.y - top * 0.5, 1.5, 1.4);
    this.slowmo = Math.max(this.slowmo, 0.8);
    this.crowd.react(1, '!', f.x);
    this.texts.push({
      kind: 'tag', x: f.x, y: f.y - top - 34, vx: 0, vy: -8, t: 0, life: 2, size: 18,
      color: '#fff0a8', stroke: '#7a2aa8', text: 'MEGA EVOLUTION!', crit: false, big: true, align: 'center',
    });
  }

  private onRaft(b: Battle, f: Fighter): boolean {
    const fn = (b as unknown as { onRaft?: (f: Fighter) => boolean }).onRaft;
    return typeof fn === 'function' ? fn.call(b, f) : false;
  }

  private bodyTop(f: Fighter) {
    const e = this.entry(f);
    return e ? Math.max(24, e.bodyH * SPRITE_SCALE) : 44;
  }
  private bodyMid(f: Fighter) {
    return this.bodyTop(f) * 0.5;
  }

  private addNum(x: number, y: number, n: number, crit: boolean, eff: number, color: string | null, prefix = '') {
    const col = color ?? (crit ? '#ff5a3c' : eff > 1 ? '#ffd84a' : eff < 1 ? '#c8c8d0' : '#ffffff');
    const size = (crit ? 24 : eff > 1 ? 20 : eff < 1 ? 13 : 16) + Math.min(10, n / 60);
    this.texts.push({ kind: 'num', x, y, vx: rr(-30, 30), vy: -150, t: 0, life: 1.05, size, color: col, text: prefix + n, crit, big: eff > 1 });
  }

  private addText(x: number, y: number, text: string, color: string, outline = false) {
    let near = 0;
    for (const p of this.texts) if (p.kind === 'text' && p.t < 0.6 && Math.abs(p.x - x) < 200) near++;
    this.texts.push({ kind: 'text', x, y: y - near * 22, vx: 0, vy: -16, t: 0, life: 1.6, size: outline ? 20 : 16, color, text, crit: false, big: false });
  }

  punch(x: number, y: number, zoom: number, dur: number) {
    this.punchFocus = { x, y, until: this.realTime + dur, zoom };
  }

  // ───────────────────────── frame ─────────────────────────

  render(b: Battle, dt: number) {
    const t0 = performance.now();
    this.realTime += dt;
    // FX follow the sim's clock (slow-mo, speed-up, hit-stop) but never fully freeze
    const simD = this.lastSim < 0 ? 0 : b.time - this.lastSim;
    this.lastSim = b.time;
    if (dt > 0) this.simRate += (clamp(simD / dt, 0.04, 4.5) - this.simRate) * 0.35;
    const fxDt = dt > 0 ? Math.min(0.1, dt * this.simRate) : 0;
    this.update(b, dt, fxDt);

    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b0912';
    ctx.fillRect(0, 0, W, H);

    const z = this.cam.zoom * this.dpr;
    const shake = this.opts.shake ? this.cam.shake : 0;
    const sx = (this.rng.next() - 0.5) * shake;
    const sy = (this.rng.next() - 0.5) * shake;
    const ox = W / 2 - (this.cam.x + sx) * z;
    const oy = H / 2 - (this.cam.y + sy) * z;
    // fill any space the arena doesn't cover (tall phones) with a blurred, darkened copy of it
    if (WORLD.h * z < H - 1 || WORLD.w * z < W - 1) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const cs = Math.max(W / WORLD.w, H / WORLD.h);
      if ('filter' in ctx) ctx.filter = 'blur(14px) brightness(0.45) saturate(0.8)';
      ctx.drawImage(this.bg, (W - WORLD.w * cs) / 2, (H - WORLD.h * cs) / 2, WORLD.w * cs, WORLD.h * cs);
      ctx.filter = 'none';
      ctx.restore();
    }
    ctx.setTransform(z, 0, 0, z, ox, oy);
    this.vfx.dpr = this.dpr;
    this.vfx.begin(ctx, z, ox, oy, W, H);

    ctx.drawImage(this.bg, 0, 0, WORLD.w, WORLD.h);
    if (ARENA.drawArenaAnimated) {
      ctx.save();
      ARENA.drawArenaAnimated(ctx, this.theme, this.realTime);
      ctx.restore();
      ctx.imageSmoothingEnabled = false;
    }
    // (if arena.ts doesn't export drawArenaAnimated / drawArenaForeground, these hooks are skipped)
    const sky = b.weather ?? this.arenaFx.skyWeather();
    this.weather.drawGround(sky);
    this.vfx.drawGround(() => this.arenaFx.drawFloor(this.bg, (b as unknown as ArenaBattleLike).hazards ?? []));
    this.drawTelegraphs(b);
    for (const p of b.projs) this.moves.drawGround(p as unknown as ProjLike);
    this.crowd.hover = this.mouse;
    this.crowd.draw(ctx, false, this.cam.zoom);

    // y-sorted actors: trainers + fighters
    const actors: { y: number; side: number; f: Fighter | null }[] = [];
    for (const s of [0, 1] as Side[]) actors.push({ y: TRAINER_POS[s].y, side: s, f: null });
    for (const f of b.active) if (f && f.phase !== 'pending' && f.phase !== 'gone') actors.push({ y: f.y, side: f.side, f });
    actors.sort((a, c) => a.y - c.y);
    for (const a of actors) {
      if (a.f) this.drawFighter(b, a.f);
      else this.drawTrainer(a.side as Side);
    }
    this.drawGhosts();
    this.crowd.draw(ctx, true, this.cam.zoom);
    if (ARENA.drawArenaForeground) {
      ctx.save();
      ARENA.drawArenaForeground(ctx, this.theme, this.realTime);
      ctx.restore();
      ctx.imageSmoothingEnabled = false;
    }

    for (const p of b.projs) this.moves.drawTop(p as unknown as ProjLike);
    for (const f of b.active) if (f && f.phase !== 'pending' && f.phase !== 'gone') this.drawFighterOverlay(f);
    for (const t of this.throws) this.drawThrow(t);
    this.vfx.drawTop();
    this.vfx.composite(W, H);
    ctx.imageSmoothingEnabled = false;

    this.drawTrainerBubbles();
    if (b.playerSide !== null && this.opts.tags) this.drawNameTags(b);
    this.drawTexts();
    this.drawCallouts();

    // screen-space overlays
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.weather.drawSky(b.weather ?? this.arenaFx.skyWeather(), ctx, this.vw, this.vh, this.realTime);
    this.arenaFx.drawSky(ctx, this.vw, this.vh);
    const amb = (this.theme as unknown as { ambient?: string }).ambient;
    if (amb) {
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }
    this.vfx.screen.draw(ctx, this.canvas, this.vw, this.vh, this.dpr, this.opts.shake);
    if (this.overlay) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.save();
      this.overlay(ctx, this.vw, this.vh);
      ctx.restore();
    }
    const ms = performance.now() - t0;
    this.governor(ms, dt);
    if (this.perf.on) this.drawPerf(ms);
  }

  private governor(ms: number, dt: number) {
    const p = this.perf;
    p.frames++;
    p.acc += ms;
    p.max = Math.max(p.max, ms);
    if (dt > 0) {
      p.fpsAcc += dt;
      p.fpsN++;
    }
    if (p.frames >= 30) {
      p.ms = p.acc / p.frames;
      p.worst = p.max;
      p.fps = p.fpsAcc > 0 ? p.fpsN / p.fpsAcc : 0;
      p.frames = 0;
      p.acc = 0;
      p.max = 0;
      p.fpsAcc = 0;
      p.fpsN = 0;
      // shed optional particles when the renderer itself gets slow
      const q = this.vfx.quality;
      if (p.ms > 11) this.vfx.quality = Math.max(0.35, q - 0.1);
      else if (p.ms < 6) this.vfx.quality = Math.min(1, q + 0.05);
    }
  }

  private drawPerf(ms: number) {
    const ctx = this.ctx;
    const p = this.perf;
    const lines = [
      `${p.fps.toFixed(0)} fps  render ${p.ms.toFixed(2)} ms (max ${p.worst.toFixed(1)})  now ${ms.toFixed(1)}`,
      `particles ${this.vfx.parts.n}  effects ${this.vfx.effects.length}  decals ${this.vfx.decals.list.length}  dropped ${this.vfx.parts.dropped}`,
      `q ${this.vfx.quality.toFixed(2)}  ${this.canvas.width}x${this.canvas.height}  simRate ${this.simRate.toFixed(2)}`,
    ];
    ctx.save();
    ctx.font = `12px monospace`;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(6, 52, 430, lines.length * 15 + 8);
    ctx.fillStyle = '#9dff9d';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, 12, 56 + i * 15));
    ctx.restore();
  }

  /** Arena-event visual state, for debugging from the console. */
  arenaVisualState() {
    return this.arenaFx.state();
  }

  /** Perf numbers for tooling (gallery / console). */
  get stats() {
    return { fps: this.perf.fps, ms: this.perf.ms, maxMs: this.perf.worst, particles: this.vfx.parts.n, effects: this.vfx.effects.length, quality: this.vfx.quality };
  }

  private update(b: Battle, dt: number, fxDt: number) {
    // camera: fit the arena, drift toward the action, punch in on big moments
    const cover = Math.max(this.vw / WORLD.w, this.vh / WORLD.h) * 1.02;
    const fitFloor = this.vw / (FLOOR.x1 - FLOOR.x0 + 140);
    const portrait = this.vw < this.vh;
    // portrait phones: show ~820 units of the arena (not the whole 1280) and follow the fighters fully
    const base = portrait ? Math.max(fitFloor, this.vw / this.portraitSpan) : cover;
    let tx = WORLD.w / 2;
    let ty = WORLD.h / 2 + 10;
    let tz = base;
    const a0 = b.active[0];
    const a1 = b.active[1];
    const live0 = !!a0 && a0.phase !== 'pending' && a0.phase !== 'gone';
    const live1 = !!a1 && a1.phase !== 'pending' && a1.phase !== 'gone';
    if (live0 && live1) {
      const mx = (a0!.x + a1!.x) / 2;
      const my = (a0!.y + a1!.y) / 2;
      const follow = portrait ? 1 : 0.35;
      tx = WORLD.w / 2 + (mx - WORLD.w / 2) * follow;
      ty = WORLD.h / 2 + (my - WORLD.h / 2) * follow;
      const d = Math.hypot(a0!.x - a1!.x, a0!.y - a1!.y);
      tz = base * (1 + Math.max(0, 0.14 - d / 4000));
    }
    const pr = this.vfx.punchReq;
    if (pr) {
      if (this.realTime >= this.punchFocus.until || pr.zoom >= this.punchFocus.zoom) this.punch(pr.x, pr.y, pr.zoom, pr.dur);
      this.vfx.punchReq = null;
    }
    if (this.realTime < this.punchFocus.until) {
      tx = this.punchFocus.x;
      ty = this.punchFocus.y;
      tz = base * this.punchFocus.zoom;
    }
    const k = Math.min(1, dt * 4);
    setTextScale(Math.min(2.4, Math.max(1, 0.95 / Math.max(0.05, this.cam.zoom))));
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.cam.zoom += (tz - this.cam.zoom) * k;
    const hw = this.vw / 2 / this.cam.zoom;
    const hh = this.vh / 2 / this.cam.zoom;
    this.cam.x = Math.min(WORLD.w - hw, Math.max(hw, this.cam.x));
    this.cam.y = Math.min(WORLD.h - hh, Math.max(hh, this.cam.y));
    if (hw * 2 > WORLD.w) this.cam.x = WORLD.w / 2;
    // world shorter than the view (portrait): centre it in the band between the scoreboard and the controls
    if (hh * 2 > WORLD.h) this.cam.y = WORLD.h / 2 + (this.safeBottom - this.safeTop) / 2 / this.cam.zoom;
    if (this.vfx.shake > 0) {
      this.cam.shake = Math.max(this.cam.shake, this.vfx.shake);
      this.vfx.shake = 0;
    }
    this.cam.shake = Math.min(24, this.cam.shake * Math.pow(0.0015, dt));
    this.slowmo = Math.max(0, this.slowmo - dt);

    this.vfx.update(fxDt);
    this.vfx.screen.update(dt);
    // spectators step out of the way of Pokémon that come close (read-only positions; cosmetic)
    const near: { x: number; y: number }[] = [];
    for (const f of b.active) if (f && f.phase !== 'gone' && f.phase !== 'pending') near.push({ x: f.x, y: f.y });
    this.crowd.update(dt, near);
    this.arenaFx.update(b as unknown as ArenaBattleLike, fxDt);
    this.weather.update(b.weather ?? this.arenaFx.skyWeather(), fxDt);
    if (fxDt > 0) this.weather.ambient((this.theme as unknown as { particles?: string }).particles, fxDt, b.weather === 'snow');

    // texts
    let w = 0;
    for (const p of this.texts) {
      p.t += fxDt;
      p.x += p.vx * fxDt;
      p.y += p.vy * fxDt;
      if (p.kind === 'num') {
        p.vy = Math.min(30, p.vy + 330 * fxDt);
        p.vx *= 1 - Math.min(1, 3 * fxDt);
      }
      if (p.t < p.life) this.texts[w++] = p;
    }
    this.texts.length = w;
    w = 0;
    for (const t of this.throws) {
      t.t += fxDt;
      if (t.t < (t.kind === 'out' ? THROW_DUR + 0.5 : 0.6)) this.throws[w++] = t;
    }
    this.throws.length = w;
    w = 0;
    for (const g of this.ghosts) {
      g.t += fxDt;
      if (g.t < 0.45) this.ghosts[w++] = g;
    }
    this.ghosts.length = w;
    w = 0;
    for (const c of this.callouts) {
      c.t += dt;
      if (c.t < 1.6) this.callouts[w++] = c;
    }
    this.callouts.length = w;
    // only the newest callout per side
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      for (let j = i - 1; j >= 0; j--) if (this.callouts[j].side === c.side) this.callouts[j].t = 9;
    }
    for (const ta of this.trainerAnim) {
      ta.throwT += dt;
      ta.callT += dt;
    }

    // projectiles: one-shot spawn/landing/end hooks + per-frame emitters
    this.stamp++;
    for (const p0 of b.projs) {
      const p = p0 as unknown as ProjLike;
      let s = this.seen.get(p.id);
      if (!s) {
        s = { stamp: this.stamp, hit: p.hit, landed: false };
        this.seen.set(p.id, s);
        this.moves.spawn(p);
      }
      s.stamp = this.stamp;
      if (p.kind === 'projectile' && p.hit && !s.hit) this.moves.projEnd(p);
      s.hit = p.hit;
      if (p.kind === 'rain' && !s.landed && p.t >= p.delay) {
        s.landed = true;
        this.moves.landed(p);
      }
      if (fxDt > 0) this.moves.tick(p, fxDt);
    }
    if (this.seen.size > b.projs.length) for (const [id, s] of this.seen) if (s.stamp !== this.stamp) this.seen.delete(id);

    // fighters: stage transitions, telegraph emitters, status ambience
    const v = this.vfx;
    for (const f of b.active) {
      if (!f || f.phase === 'gone' || f.phase === 'pending') continue;
      const tr = this.tr(f);
      const a = f.action;
      const stage = a ? a.stage : null;
      if (a && stage === 'release' && tr.stage !== 'release') this.moves.release(f, a, this.bodyTop(f));
      tr.stage = stage;
      if (a && fxDt > 0) this.moves.acting(f, a, fxDt, this.bodyTop(f));
      // afterimage trail for lunges
      if (a && a.move.fx === 'melee' && (stage === 'windup' || stage === 'approach')) {
        tr.hist.push(f.x, f.y);
        if (tr.hist.length > 10) tr.hist.splice(0, 2);
      } else if (tr.hist.length) tr.hist.length = 0;
      if (f.phase !== 'fainted' && f.phase !== 'entering') this.arenaFx.fighterFx(f, this.bodyTop(f), this.onRaft(b, f), fxDt);
      if (fxDt > 0 && f.phase !== 'fainted' && f.phase !== 'entering') this.moves.statusAura(f, fxDt, this.bodyTop(f), f.phase === 'asleep', f.phase === 'frozen');
      if (f.phase === 'fainted') {
        if (tr.faintFx === 0 && f.phaseT > 0.5) {
          tr.faintFx = 1;
          v.dust(f.x, f.y, 10, '#cfc6b8', 1.1, L.MAIN);
          v.ring(f.x, f.y, 10, 70, 0.5, '#ffffff', 4);
        }
        if (tr.faintFx === 1 && f.phaseT > 0.9) {
          tr.faintFx = 2;
          const tp = TRAINER_POS[f.side];
          this.throws.push({ side: f.side, t: 0, fx: tp.x + (f.side ? -10 : 10), fy: tp.y - 34, tx: f.x, ty: f.y, kind: 'recall', burst: false });
          this.trainerAnim[f.side].throwT = 0;
        }
      } else tr.faintFx = 0;
      if (tr.megaT < 9) {
        tr.megaT += fxDt;
        if (!tr.megaHit && tr.megaT >= MEGA_SWAP) {
          tr.megaHit = true;
          this.moves.megaResolve(f, this.bodyTop(f));
          if (this.opts.shake) this.cam.shake = Math.max(this.cam.shake, 14);
        }
        if (tr.megaT > 2) tr.megaT = 9;
      }
      if (f.phase === 'entering' && !tr.entered && f.phaseT >= THROW_DUR) {
        tr.entered = true;
        this.moves.sendOutBurst(f.x, f.y, this.bodyTop(f));
      }
    }
  }

  // ───────────────────────── actors ─────────────────────────

  private drawTrainer(side: Side) {
    this.drawTrainerSprite(side);
    // name plate under the trainer (readable on phones too)
    const tp = TRAINER_POS[side];
    const name = this.trainers[side].name.replace(/^Professor\s+/i, '').toUpperCase();
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `bold ${tpx(12)}px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(name).width + tpx(10);
    const h = tpx(16);
    const y = tp.y + 10 + h / 2;
    ctx.fillStyle = 'rgba(14,12,24,0.82)';
    roundRect(ctx, tp.x - w / 2, y - h / 2, w, h, tpx(4));
    ctx.fill();
    ctx.fillStyle = side === 0 ? '#ffcb05' : '#ff6b6b';
    ctx.fillText(name, tp.x, y + 1);
    ctx.restore();
  }

  private drawTrainerSprite(side: Side) {
    const ctx = this.ctx;
    const tp = TRAINER_POS[side];
    const t = this.trainers[side];
    const ta = this.trainerAnim[side];
    const throwing = ta.throwT < 0.5;
    const hop = throwing ? Math.sin(Math.min(1, ta.throwT / 0.3) * Math.PI) * 5 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y + 3, 17 - hop, 5.5, 0, 0, TAU);
    ctx.fill();
    // Gen 4 overworld: pick the row that faces the arena (never mirror an overworld sheet)
    const ow = this.trainerSheet(t);
    if (ow) {
      const im = img(ow.src);
      if (im.complete && im.naturalWidth) {
        const row = side === 0 ? ow.dirRow.right : ow.dirRow.left;
        const cols = Math.max(1, ow.cols);
        const col = throwing ? (ta.throwT < 0.25 ? 1 % cols : 3 % cols) : 0;
        const s = 1.25 * Math.min(1, 64 / Math.max(ow.fw, ow.fh));
        const w = ow.fw * s;
        const h = ow.fh * s;
        // anchor: frame bottom-centre at the trainer's feet
        ctx.drawImage(im, col * ow.fw, row * ow.fh, ow.fw, ow.fh, Math.round(tp.x - w / 2), Math.round(tp.y + 4 - h - hop), w, h);
        return;
      }
    }
    const im = img(t.art);
    if (im.complete && im.naturalWidth) {
      // Showdown trainer art faces the viewer's left: mirror the LEFT trainer so both face the centre.
      // Drawn small (~overworld height) so it reads like the rest of the arena.
      const target = 66;
      const s = target / (im.naturalHeight * 0.85);
      const w = im.naturalWidth * s;
      const h = im.naturalHeight * s;
      ctx.save();
      ctx.translate(tp.x, 0);
      if (side === 0) ctx.scale(-1, 1);
      ctx.drawImage(im, Math.round(-w / 2), Math.round(tp.y + 4 - h * 0.97 - hop), w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = t.color;
      ctx.fillRect(tp.x - 8, tp.y - 34, 16, 34);
    }
  }

  /** "!" bubble when a trainer calls a move. */
  private drawTrainerBubbles() {
    const ctx = this.ctx;
    for (const s of [0, 1] as Side[]) {
      const ta = this.trainerAnim[s];
      if (ta.callT > 0.9) continue;
      const tp = TRAINER_POS[s];
      const pop = easeOutBack(Math.min(1, ta.callT / 0.18));
      const a = ta.callT > 0.7 ? 1 - (ta.callT - 0.7) / 0.2 : 1;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(tp.x + (s ? -12 : 12), tp.y - 96);
      ctx.scale(pop, pop);
      ctx.fillStyle = '#fff';
      roundRect(ctx, -9, -11, 18, 20, 5);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, 8);
      ctx.lineTo(s ? 5 : -7, 15);
      ctx.lineTo(3, 8);
      ctx.fill();
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 2;
      roundRect(ctx, -9, -11, 18, 20, 5);
      ctx.stroke();
      ctx.fillStyle = '#e23b3b';
      ctx.font = `bold ${tpx(15)}px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, -1);
      ctx.restore();
    }
  }

  private drawFighter(b: Battle, f: Fighter) {
    const ctx = this.ctx;
    const e = this.entry(f);
    const now = b.time;
    let alpha = 1;
    let scale = SPRITE_SCALE;
    let flash = 0;
    let tint: string | undefined;
    let tintAmt = 0;
    let sink = 0;
    let sqx = 1;
    if (f.phase === 'entering') {
      // hidden while the ball is in the air, then a white silhouette that resolves into the sprite
      if (f.phaseT < THROW_DUR) return;
      const k = Math.min(1, (f.phaseT - THROW_DUR) / 0.26);
      scale *= 0.15 + 0.85 * easeOutBack(k);
      flash = 1 - easeOut(Math.min(1, (f.phaseT - THROW_DUR) / 0.4));
    }
    if (f.phase === 'fainted') {
      const t = f.phaseT;
      if (t < 0.35) flash = (t * 16) % 2 < 1 ? 0.9 : 0;
      sink = Math.max(0, t - 0.25) * 10;
      sqx = 1 + Math.min(0.15, Math.max(0, t - 0.3) * 0.3);
      alpha = Math.max(0, 1 - Math.max(0, t - 0.8) / 0.45);
      if (t > 0.9) {
        const k = Math.min(1, (t - 0.9) / 0.35);
        scale *= 1 - k * 0.85;
        tint = '#ff3030';
        tintAmt = k;
      }
    }
    if (now - f.hurtAt < 0.3) flash = Math.max(flash, ((now - f.hurtAt) * 20) % 2 < 1 ? 0.85 : 0);
    const trk = this.tr(f);
    let drawEntry = e;
    if (trk.megaT < 9) {
      const mt = trk.megaT;
      if (mt < MEGA_SWAP) {
        drawEntry = trk.megaFrom ?? e;
        flash = Math.min(1, mt / 0.15);
        scale *= 1 + 0.08 * Math.sin(mt * 40) * Math.min(1, mt / 0.3);
      } else {
        flash = Math.max(flash, 1 - (mt - MEGA_SWAP) / 0.45);
        scale *= 1 + 0.25 * Math.max(0, 1 - (mt - MEGA_SWAP) / 0.2);
      }
    }
    const shadowW = [12, 18, 26][e?.shadowSize ?? 1] ?? 18;
    // flood: wading fighters sit ~35% under water (clipped), Water-types swim lower; rafts keep you dry
    const water = this.arenaFx.kind === 'flood' ? this.arenaFx.waterFor(f, this.onRaft(b, f)) : null;
    const top = this.bodyTop(f);
    const bobW = water && water.cut > 0 ? Math.sin(this.realTime * 3 + f.uid) * 1.5 : 0;
    if (!water || water.cut <= 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 2, shadowW * (scale / SPRITE_SCALE), shadowW * 0.38 * (scale / SPRITE_SCALE), 0, 0, TAU);
      ctx.fill();
    }

    if (drawEntry) {
      const e2 = drawEntry;
      const sheet = e2.anims[f.anim.key] ?? e2.anims.Idle;
      const fr = frameIndex(sheet, f.anim, now);
      if (!tint) {
        if (f.phase === 'frozen') { tint = '#9fe6ff'; tintAmt = 0.55; }
        else if (f.status === 'par') { tint = '#ffe24a'; tintAmt = 0.12 + 0.2 * Math.max(0, Math.sin(this.realTime * 12)); }
        else if (f.status === 'psn' || f.status === 'tox') { tint = '#b05cff'; tintAmt = 0.12 + 0.06 * Math.sin(this.realTime * 4); }
        else if (f.status === 'brn') { tint = '#ff5a2a'; tintAmt = 0.1 + 0.08 * Math.sin(this.realTime * 9); }
      }
      // melee lunge afterimages
      const tr = trk;
      if (tr.hist.length >= 4 && f.action) {
        const col = f.action.move.color;
        for (let i = 0; i + 1 < tr.hist.length - 2; i += 4) {
          const hx = tr.hist[i];
          const hy = tr.hist[i + 1];
          if (Math.hypot(hx - f.x, hy - f.y) < 6) continue;
          drawFrame(ctx, e2, f.anim.key, f.facing, fr, hx, hy - 8, { scale, alpha: 0.2 + i * 0.03, tint: col, tintAmt: 0.85 });
        }
      }
      const anchorY = f.y - 8 * (scale / SPRITE_SCALE) + sink;
      const ai = this.moves.afterimages(f);
      if (ai) for (let i = 0; i < ai.n; i++) {
        const o = ai.list[i];
        drawFrame(ctx, e2, f.anim.key, f.facing, fr, f.x + o.x, anchorY + o.y, { scale, alpha: o.a, tint: ai.color, tintAmt: 0.55 });
      }
      // ice rink: a faint mirrored reflection under the feet
      if (this.arenaFx.kind === 'freeze' && this.arenaFx.open > 0.5) {
        ctx.save();
        ctx.translate(0, f.y * 2 + 4);
        ctx.scale(1, -1);
        drawFrame(ctx, e2, f.anim.key, f.facing, fr, f.x, anchorY, { scale, alpha: 0.22 * this.arenaFx.open * alpha, tint: '#bfe8ff', tintAmt: 0.35 });
        ctx.restore();
      }
      const wl = water && water.cut > 0 ? f.y - top * water.cut + bobW : 0;
      if (wl) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(f.x - 300, f.y - 600, 600, wl - (f.y - 600));
        ctx.clip();
      }
      if (sqx !== 1) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(sqx, 2 - sqx);
        ctx.translate(-f.x, -f.y);
      }
      drawFrame(ctx, e2, f.anim.key, f.facing, fr, f.x, anchorY + bobW, { scale, alpha, flash, tint, tintAmt });
      if (sqx !== 1) ctx.restore();
      if (wl) {
        ctx.restore();
        // the water line: a ripple ring around the body
        const rw = Math.max(16, top * 0.45);
        ctx.strokeStyle = 'rgba(235,248,255,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(f.x, wl, rw + Math.sin(this.realTime * 4) * 1.5, rw * 0.32, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(30,90,170,0.35)';
        ctx.beginPath();
        ctx.ellipse(f.x, wl + 1, rw, rw * 0.3, 0, 0, Math.PI);
        ctx.fill();
      }
    } else {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = TYPE_COLORS[f.types[0] as TypeName] ?? '#888';
      ctx.beginPath();
      ctx.arc(f.x, f.y - 20, 20 * (scale / SPRITE_SCALE), 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${tpx(12)}px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(f.name.slice(0, 3).toUpperCase(), f.x, f.y - 16);
      ctx.globalAlpha = 1;
    }
  }

  /** Things drawn over a fighter after all actors: shields, ice shells. */
  private drawFighterOverlay(f: Fighter) {
    if (f.phase === 'fainted' || (f.phase === 'entering' && f.phaseT < THROW_DUR)) return;
    const top = this.bodyTop(f);
    if (f.protectT > 0) this.moves.shield(f.x, f.y, top, f.protectT);
    if (f.phase === 'frozen') this.moves.iceShell(f.x, f.y, top);
  }

  private drawGhosts() {
    const ctx = this.ctx;
    for (const g of this.ghosts) {
      const k = Math.min(1, g.t / 0.4);
      drawFrame(ctx, g.e, g.key, g.dir, 0, g.x, g.y - 8 - k * 10, { scale: SPRITE_SCALE * (1 - k * 0.9), alpha: 1 - k * 0.5, tint: '#ff3030', tintAmt: Math.min(1, 0.4 + k) });
    }
  }

  // ───────────────────────── telegraphs / throws ─────────────────────────

  /** Ground markers: player aim ring, and wind-up telegraphs you can react to. */
  private drawTelegraphs(b: Battle) {
    const ctx = this.ctx;
    for (const f of b.active) {
      if (!f || f.phase === 'gone' || f.phase === 'pending' || f.phase === 'fainted') continue;
      if (f.controlled) {
        const pulse = 0.6 + 0.4 * Math.sin(this.realTime * 5);
        ctx.save();
        ctx.strokeStyle = `rgba(242,214,117,${0.55 + 0.3 * pulse})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 2, 30, 12, 0, 0, TAU);
        ctx.stroke();
        const ax = f.aimX;
        const ay = f.aimY;
        const cx = f.x + ax * 46;
        const cy = f.y + 2 + ay * 18;
        ctx.fillStyle = 'rgba(242,214,117,0.9)';
        ctx.beginPath();
        ctx.moveTo(cx + ax * 10, cy + ay * 4);
        ctx.lineTo(cx - ay * 7 - ax * 4, cy + ax * 3 - ay * 2);
        ctx.lineTo(cx + ay * 7 - ax * 4, cy - ax * 3 - ay * 2);
        ctx.closePath();
        ctx.fill();
        const g = ctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, 160);
        g.addColorStop(0, 'rgba(255,240,190,0.16)');
        g.addColorStop(1, 'rgba(255,240,190,0)');
        ctx.fillStyle = g;
        const a = Math.atan2(ay, ax);
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.arc(f.x, f.y, 160, a - 0.35, a + 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const a = f.action;
      if (a && (a.stage === 'windup' || a.stage === 'charge')) this.moves.telegraph(f, a, this.bodyTop(f));
    }
  }

  private drawThrow(t: Throw) {
    const ctx = this.ctx;
    const v = this.vfx;
    if (t.kind === 'out') {
      const k = Math.min(1, t.t / THROW_DUR);
      if (k < 1) {
        // arc with spin + motion-blur ghosts. Keep it in view: start from the screen edge when the camera has
        // cropped the trainer out, and cap the arc so its peak stays below the scoreboard (safeTop).
        const z = this.cam.zoom;
        const viewL = this.cam.x - this.vw / 2 / z + 24 / z;
        const viewR = this.cam.x + this.vw / 2 / z - 24 / z;
        const viewT = this.cam.y - this.vh / 2 / z + (this.safeTop + 16) / z;
        const fx = Math.min(viewR, Math.max(viewL, t.fx));
        const arc = Math.max(24, Math.min(130, (t.fy + t.ty - 22) / 2 - viewT));
        const px = (kk: number) => fx + (t.tx - fx) * kk;
        const py = (kk: number) => t.fy + (t.ty - 22 - t.fy) * kk - Math.sin(kk * Math.PI) * arc;
        for (let i = 4; i >= 1; i--) {
          const kk = Math.max(0, k - i * 0.035);
          ctx.globalAlpha = 0.12 * (5 - i);
          drawBall(ctx, px(kk), py(kk), 7, this.realTime * 22 - i * 0.6);
        }
        ctx.globalAlpha = 1;
        drawBall(ctx, px(k), py(k), 7, this.realTime * 22);
        v.bloom(px(k), py(k), 10, '#ffffff', 0.35, false);
      } else {
        if (!t.burst) {
          t.burst = true;
          v.flashOrb(t.tx, t.ty - 24, 60, '#ffffff', 0.35);
          v.rays(t.tx, t.ty - 24, 12, 90, '#bfe6ff', 0.35, 4);
        }
        const a = 1 - (t.t - THROW_DUR) / 0.5;
        if (a > 0) {
          ctx.globalAlpha = Math.max(0, a);
          drawBall(ctx, t.tx, t.ty - 50 - (1 - a) * 18, 6, 0, true);
          ctx.globalAlpha = 1;
        }
      }
    } else {
      // red recall beam from the trainer's ball
      const a = 1 - Math.max(0, (t.t - 0.18) / 0.22);
      if (a <= 0) return;
      const x0 = t.fx;
      const y0 = t.fy;
      const g = v.g;
      g.globalAlpha = a;
      g.lineCap = 'round';
      g.strokeStyle = '#ff3030';
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(x0, y0);
      for (let i = 1; i <= 10; i++) {
        const kk = i / 10;
        g.lineTo(x0 + (t.tx - x0) * kk + Math.sin(kk * 9 + this.realTime * 30) * 3 * (1 - kk), y0 + (t.ty - 24 - y0) * kk);
      }
      g.stroke();
      g.globalAlpha = 1;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ff8a8a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(t.tx, t.ty - 24);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      drawBall(ctx, x0, y0, 6, 0, true);
      v.bloom(t.tx, t.ty - 24, 26 * a, '#ff4040', a);
    }
  }

  // ───────────────────────── text ─────────────────────────

  private drawNameTags(b: Battle) {
    const ctx = this.ctx;
    for (const f of b.active) {
      if (!f || f.phase === 'gone' || f.phase === 'pending' || f.phase === 'fainted' || (f.phase === 'entering' && f.phaseT < THROW_DUR)) continue;
      const top = f.y - this.bodyTop(f) - 18;
      const w = 64 * textScale;
      ctx.save();
      ctx.font = `bold ${tpx(11)}px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(14,12,24,0.75)';
      ctx.fillRect(f.x - w / 2 - 2, top - 13 * textScale, w + 4, 20 * textScale);
      ctx.fillStyle = f.controlled ? '#f2d675' : '#ffffff';
      ctx.fillText(f.name.toUpperCase(), f.x, top - 3);
      ctx.fillStyle = '#3a1d24';
      ctx.fillRect(f.x - w / 2, top + 2, w, 3);
      const pct = f.hp / f.maxHp;
      ctx.fillStyle = pct > 0.5 ? '#4ade6b' : pct > 0.2 ? '#f2b31b' : '#e8392b';
      ctx.fillRect(f.x - w / 2, top + 2, w * pct, 3);
      ctx.restore();
    }
  }

  private drawTexts() {
    const ctx = this.ctx;
    for (const p of this.texts) {
      const k = p.t / p.life;
      const a = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      if (p.kind === 'num') {
        if (!this.opts.numbers) continue;
        // pop with squash & stretch, then settle
        const t = p.t;
        const s = t < 0.07 ? 0.4 + (t / 0.07) * 1.1 : 1 + 0.5 * Math.exp(-(t - 0.07) * 14) * Math.cos((t - 0.07) * 32);
        const wob = 0.2 * Math.exp(-t * 12) * Math.sin(t * 40);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(s * (1 + wob), s * (1 - wob));
        if (p.crit) ctx.rotate(-0.08);
        outlinedText(ctx, p.text, 0, 0, `bold ${tpx(p.size)}px ${PIXEL_FONT}`, p.color, '#14101f', a, p.crit || p.big ? 6 : 4);
        if (p.crit && t < 0.6) outlinedText(ctx, 'CRIT', 0, -p.size * 0.85, `bold ${tpx(10)}px ${PIXEL_FONT}`, '#ffffff', '#b0201a', a, 3);
        ctx.restore();
      } else if (p.kind === 'tag') {
        const pop = easeOutBack(Math.min(1, p.t / 0.16));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(pop, pop);
        outlinedText(ctx, p.text, 0, 0, `italic bold ${tpx(p.size)}px ${PIXEL_FONT}`, p.color, p.stroke ?? '#14101f', a, p.big ? 5 : 4, p.align ?? 'center');
        ctx.restore();
      } else if (p.kind === 'zzz') {
        outlinedText(ctx, p.text, p.x, p.y, `bold ${tpx(p.size)}px ${PIXEL_FONT}`, p.color, '#14101f', a, 4);
      } else {
        const pop = easeOutBack(Math.min(1, p.t / 0.18));
        outlinedText(ctx, p.text, p.x, p.y, `${tpx(p.size * (0.6 + 0.4 * pop))}px ${DISPLAY_FONT}`, p.color, '#2a1440', Math.min(1, (1 - k) * 2), 6);
      }
    }
  }

  private drawCallouts() {
    for (const c of this.callouts) {
      if (c.t > 1.6) continue;
      const tp = TRAINER_POS[c.side];
      const a = c.t < 1.2 ? 1 : 1 - (c.t - 1.2) / 0.4;
      const pop = easeOutBack(Math.min(1, c.t / 0.15));
      const x = c.side === 0 ? tp.x + 26 : tp.x - 26;
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, tp.y - 66);
      ctx.scale(pop, pop);
      outlinedText(ctx, c.text, 0, 0, `bold ${tpx(16)}px ${PIXEL_FONT}`, '#ffffff', '#14101f', a, 5, c.side === 0 ? 'left' : 'right');
      ctx.restore();
    }
  }

  /** World → CSS pixel position (for anchoring DOM overlays). */
  toScreen(x: number, y: number) {
    return { x: (x - this.cam.x) * this.cam.zoom + this.vw / 2, y: (y - this.cam.y) * this.cam.zoom + this.vh / 2 };
  }

  sendOutPos(side: Side) {
    return SEND_OUT_POS[side];
  }
}

// ───────────────────────── small utils ─────────────────────────

export function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, open = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const lid = open ? -r * 0.35 : 0;
  ctx.fillStyle = '#e8393b';
  ctx.beginPath();
  ctx.arc(0, lid, r, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, lid, r, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillRect(-r * 0.55, -r * 0.65 + lid, r * 0.35, r * 0.25);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function outlinedText(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, fill: string, stroke: string, alpha: number, w: number, align: CanvasTextAlign = 'center',
) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = w;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}
