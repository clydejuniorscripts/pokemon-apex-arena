// Broadcast overlay: the battle presentation drawn straight onto the battle canvas (so recorded videos include it).
// Layout "scoreboard dock": one centred bar with both sides' active Pokémon, segmented HP, party pips and the
// clock; move names float over the Pokémon that used them; banners sweep across as a slanted band; a VS intro card
// and (for recordings) a winner card. Interactive parts (control bar, buttons, results) stay in the DOM HUD.

import type { BattleEvent, Side, TrainerDef, TypeName } from '../types';
import type { Battle, Fighter } from '../sim/battle';
import type { Era } from '../data/era';
import { getMove, TYPE_COLORS } from '../data/dex';
import { trainerOverworld, type OverworldSheet } from '../data/overworlds';
import { img, portraitUrl, spriteEntry } from './sprites';

const UI_FONT = '"Barlow Condensed", "Inter", sans-serif';
const DISPLAY_FONT = '"Luckiest Guy", "Lilita One", Impact, sans-serif';

const EVENT_LOOK: Record<string, { title: string; chip: string; color: string; line: string }> = {
  flood: { title: 'FLOODED ARENA!', chip: 'FLOOD', color: '#3aa0ff', line: 'The floor opens up — the arena floods!' },
  eruption: { title: 'ERUPTION!', chip: 'ERUPTION', color: '#ff6a2a', line: 'Lava breaks through the arena floor!' },
  freeze: { title: 'DEEP FREEZE!', chip: 'ICE RINK', color: '#8fe3ff', line: 'The whole arena freezes over!' },
  storm: { title: 'THUNDERSTORM!', chip: 'STORM', color: '#ffe24a', line: 'A storm rolls in over the arena!' },
  meteor: { title: 'METEOR SHOWER!', chip: 'METEORS', color: '#ff4d6d', line: 'Meteors rain down on the arena!' },
  overgrowth: { title: 'OVERGROWTH!', chip: 'OVERGROWTH', color: '#5fd35a', line: 'The arena is overgrown!' },
};

/** Narrator lines (original wording) — {a} first name, {b} second name/move/trainer. */
const LINES = {
  open: ['{a} kicks things off with {b}!', '{a} strikes first — {b}!', 'And we\'re off! {a} leads with {b}!'],
  send: ['{b} sends out {a}!', '{a} enters the arena for {b}!', 'Here comes {a}!'],
  recall: ['{b} calls {a} back!', 'A swap! {b} recalls {a}!'],
  faint: ['{a} is down!', '{a} can\'t continue!', 'That\'s it for {a}!'],
  mega: ['{a} Mega Evolves!', 'Mega Evolution! {a} transforms!'],
  clash: ['The beams collide!', 'Head-on clash — {a} vs {b}!'],
  win: ['{a} takes the match!', 'Victory for {a}!'],
} as const;

const STATUS_LABEL: Record<string, [string, string]> = {
  brn: ['BRN', '#ef6a3a'], par: ['PAR', '#e8c22c'], psn: ['PSN', '#a259d9'], tox: ['TOX', '#7b2fbf'], slp: ['SLP', '#8a94ad'], frz: ['FRZ', '#58c7e8'],
};

interface Palette {
  panel: string;
  edge: string;
  accent: string;
  accent2: string;
  sides: [string, string];
}
const PALETTE: Record<Era, Palette> = {
  old: { panel: 'rgba(14, 20, 44, 0.9)', edge: '#2a75bb', accent: '#ffcb05', accent2: '#2a75bb', sides: ['#3d8be0', '#e0483d'] },
  new: { panel: 'rgba(22, 14, 42, 0.9)', edge: '#7b3fe4', accent: '#ff7a45', accent2: '#2ee6d6', sides: ['#2ee6d6', '#ff6a8a'] },
};

export type BroadcastMode = 'play' | 'watch' | 'video';
type BannerKind = 'fight' | 'ko' | 'win' | 'mega' | 'event' | 'clash';

interface Banner {
  text: string;
  color: string;
  t: number;
  dur: number;
}
interface MoveTag {
  side: Side;
  text: string;
  color: string;
  t: number;
}
interface Splash {
  side: Side;
  text: string;
  sub: string;
  t: number;
}

const BALL_ICONS = `${import.meta.env.BASE_URL}ui/emerald/`;

/** Vector Poké Ball (used until the pixel icon has loaded). */
function drawMiniBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, out: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI, 0);
  ctx.fillStyle = out ? '#6b6f80' : '#e8413a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI);
  ctx.fillStyle = out ? '#9aa0b4' : '#f4f4f4';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.strokeStyle = '#141020';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.moveTo(x - r, y);
  ctx.lineTo(x + r, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#f4f4f4';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - (1 - t) ** 3;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** Black or white text for a background colour. */
function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#141020' : '#ffffff';
}

/** Narrowest dock half (CSS px) that fits the trainer card; narrower halves (phones) get the compact badge + tag. */
const CARD_MIN_HALF = 240;
const trainerLabel = (t: TrainerDef) => t.name.replace(/^Professor\s+/i, '');

// Recordings carry a channel bug, bottom centre: the logo plus the site address.
const BRAND_LOGO = `${import.meta.env.BASE_URL}ui/apex-logo.png`;
const BRAND_URL = 'pokemonapexarena.com';

export class Broadcast {
  /** where the dock sits; 'top' in play mode (the control bar owns the bottom) */
  dock: 'top' | 'bottom';
  private pal: Palette;
  private banner: Banner | null = null;
  private tags: MoveTag[] = [];
  private splashes: Splash[] = [];
  private caption = { text: '', t: 0 };
  private captionCd = 0;
  private opened = false;
  private lagHp: [number, number] = [1, 1];
  private hurt: [number, number] = [0, 0];
  private lastUid: [number, number] = [-1, -1];
  private swapT: [number, number] = [0, 0];
  private time = 0;
  /** last drawn dock rect (CSS px) — the DOM HUD keeps its buttons clear of it */
  lastDock = { x: 0, y: 0, w: 0, h: 0, W: 0 };
  /** world → screen (CSS px), supplied by the renderer */
  toScreen: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y });

  constructor(
    private trainers: [TrainerDef, TrainerDef],
    private era: Era,
    private arenaName: string,
    readonly mode: BroadcastMode,
  ) {
    this.pal = PALETTE[era] ?? PALETTE.old;
    this.dock = mode === 'play' ? 'top' : 'bottom';
    if (mode === 'video') img(BRAND_LOGO);
    // warm the image cache for the intro / outro
    for (const t of trainers) {
      const ow = this.sheet(t);
      if (ow) img(ow.src);
      for (const s of t.team) {
        const u = portraitUrl(spriteEntry(s.species));
        if (u) img(u);
      }
    }
  }

  // ───────────────────────── events ─────────────────────────

  showBanner(text: string, kind: BannerKind, dur: number, color?: string) {
    const c =
      color ??
      { fight: this.pal.accent, ko: '#ff4d4d', win: this.pal.accent, mega: '#a463ff', event: this.pal.accent2, clash: '#ff9a2e' }[kind];
    this.banner = { text, color: c, t: 0, dur };
  }

  private say(kind: keyof typeof LINES, a: string, b = '', important = false) {
    if (this.captionCd > 0 && !important) return;
    const pool = LINES[kind];
    this.caption = { text: pool[Math.floor(Math.random() * pool.length)].replace('{a}', a).replace('{b}', b), t: 2.8 };
    this.captionCd = 2.2;
  }

  onEvents(b: Battle, events: BattleEvent[]) {
    for (const e of events) {
      switch (e.t) {
        case 'arena':
          if (e.state === 'warn') {
            const look = EVENT_LOOK[e.kind];
            this.showBanner(look.title, 'event', 2.2, look.color);
            this.caption = { text: look.line, t: 3 };
            this.captionCd = 2.6;
          }
          break;
        case 'sendOut':
          this.say('send', b.teams[e.side][e.slot].name, trainerLabel(this.trainers[e.side]));
          break;
        case 'recall': {
          const f = b.teams[e.side][e.slot];
          if (f.hp > 0) this.say('recall', f.name, trainerLabel(this.trainers[e.side]), true);
          break;
        }
        case 'faint':
          this.say('faint', b.teams[e.side][e.slot].name, '', true);
          this.showBanner('K.O.!', 'ko', 1.3);
          break;
        case 'mega':
          this.say('mega', b.teams[e.side][e.slot].name, '', true);
          this.showBanner('MEGA EVOLUTION!', 'mega', 1.8);
          break;
        case 'clash':
          this.say('clash', e.moves[0], e.moves[1], true);
          this.showBanner('CLASH!', 'clash', 1.1);
          break;
        case 'win':
          this.say('win', trainerLabel(this.trainers[e.side]), '', true);
          break;
        case 'moveUse': {
          if (!this.opened) {
            this.opened = true;
            const f = b.active[e.side];
            if (f) this.say('open', f.name, e.move, true);
          }
          const m = getMove(e.move);
          const color = (m && TYPE_COLORS[m.type as TypeName]) || '#cfd5ea';
          this.tags = this.tags.filter((t) => t.side !== e.side);
          this.tags.push({ side: e.side, text: e.move.replace(/!$/, '').toUpperCase(), color, t: 0 });
          break;
        }
        case 'ability':
          this.splashes = this.splashes.filter((s) => s.side !== e.side);
          this.splashes.push({ side: e.side, text: e.ability.toUpperCase(), sub: (e.text ?? '').toUpperCase(), t: 0 });
          break;
        case 'hit':
          if (e.damage > 0) this.hurt[e.side] = 0.35;
          break;
        default:
          break;
      }
    }
  }

  update(b: Battle, dt: number) {
    this.time += dt;
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur + 0.3) this.banner = null;
    }
    for (const t of this.tags) t.t += dt;
    this.tags = this.tags.filter((t) => t.t < 1.5);
    for (const s of this.splashes) s.t += dt;
    this.splashes = this.splashes.filter((s) => s.t < 1.8);
    this.caption.t -= dt;
    this.captionCd -= dt;
    for (const side of [0, 1] as Side[]) {
      this.hurt[side] = Math.max(0, this.hurt[side] - dt);
      this.swapT[side] = Math.max(0, this.swapT[side] - dt);
      const f = this.shown(b, side);
      const pct = f ? Math.max(0, f.hp / f.maxHp) : 0;
      if (f && f.uid !== this.lastUid[side]) {
        this.lastUid[side] = f.uid;
        this.lagHp[side] = pct;
        this.swapT[side] = 0.35;
      }
      this.lagHp[side] = pct < this.lagHp[side] ? Math.max(pct, this.lagHp[side] - dt * 0.35) : pct;
    }
  }

  private shown(b: Battle, side: Side): Fighter | undefined {
    return b.active[side] ?? b.teams[side].find((x) => x.hp > 0) ?? b.teams[side][0];
  }

  // ───────────────────────── layout ─────────────────────────

  /** UI scale for a W×H canvas (CSS px). */
  private metrics(W: number, H: number) {
    const portrait = H > W;
    const margin = Math.round(clamp(Math.min(W, H) * 0.02, 8, 36));
    const dockW = Math.min(W - margin * 2, portrait ? W : clamp(Math.min(W / 1600, H / 900), 0.5, 2) * 1180);
    const k = dockW / 1100;
    return { portrait, margin, dockW, k, s: portrait ? W / 1080 : clamp(Math.min(W / 1600, H / 900), 0.5, 2) };
  }

  /** Height of the bottom strip kept free for the channel bug (video mode only; 0 otherwise). */
  private brandH(W: number, H: number, m: ReturnType<Broadcast['metrics']>) {
    if (this.mode !== 'video') return 0;
    return m.portrait ? Math.round(64 * (W / 760)) : this.px(m.k, 50, 30);
  }

  /** Px size with a floor so text stays readable on phones. */
  private px(k: number, n: number, min: number) {
    return Math.round(Math.max(min, n * k));
  }

  // ───────────────────────── drawing ─────────────────────────

  /** Everything in the overlay for one frame. `ctx` is in CSS px (caller applied the DPR transform). */
  draw(ctx: CanvasRenderingContext2D, b: Battle, W: number, H: number) {
    const m = this.metrics(W, H);
    ctx.save();
    ctx.textBaseline = 'middle';
    this.drawTags(ctx, b, m.s);
    if (this.mode === 'video' && m.portrait) {
      // Shorts: a big panel per side above and below the arena, title + clock up top
      this.drawShorts(ctx, b, W, H, m);
      ctx.restore();
      return;
    }
    const dock = this.drawDock(ctx, b, W, H, m);
    this.drawSplashes(ctx, dock, m.k);
    this.drawCaption(ctx, W, dock, m.k);
    this.drawBanner(ctx, W, H, m.s);
    if (this.mode === 'video') this.drawWatermark(ctx, W, H, m);
    ctx.restore();
  }

  private drawDock(ctx: CanvasRenderingContext2D, b: Battle, W: number, H: number, m: ReturnType<Broadcast['metrics']>) {
    const { k, dockW, margin } = m;
    const h = this.px(k, 108, 66);
    const x = (W - dockW) / 2;
    const y = this.dock === 'top' ? margin : H - h - margin - this.brandH(W, H, m);
    const r = this.px(k, 18, 10);
    // body
    ctx.fillStyle = this.pal.panel;
    rr(ctx, x, y, dockW, h, r);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2.5 * k);
    ctx.strokeStyle = this.pal.edge;
    ctx.stroke();
    // centre clock
    const cw = this.px(k, 150, 74);
    const cx = W / 2;
    ctx.fillStyle = this.pal.accent;
    const tw = this.px(k, 104, 58);
    const th = this.px(k, 44, 26);
    rr(ctx, cx - tw / 2, y + h * 0.18, tw, th, th / 2);
    ctx.fill();
    const s = Math.floor(b.time);
    ctx.fillStyle = inkOn(this.pal.accent);
    ctx.font = `800 ${this.px(k, 30, 16)}px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, cx, y + h * 0.18 + th / 2 + 1);
    // arena event chip (or arena name)
    const ev = b.arenaEvent;
    ctx.font = `700 ${this.px(k, 15, 10)}px ${UI_FONT}`;
    if (ev && ev.phase !== 'ending') {
      const look = EVENT_LOOK[ev.kind];
      const left = Math.max(0, Math.ceil(ev.endAt - b.time));
      ctx.fillStyle = look.color;
      ctx.fillText(ev.phase === 'warn' ? `${look.chip} INCOMING` : `${look.chip} · ${left}s`, cx, y + h * 0.76);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      const name = this.arenaName.toUpperCase();
      ctx.fillText(name.length > 18 ? `${name.slice(0, 17)}…` : name, cx, y + h * 0.76, cw - 8);
    }
    // halves
    this.lastDock = { x, y, w: dockW, h, W };
    const halfW = (dockW - cw) / 2;
    this.drawHalf(ctx, b, 0, x, y, halfW, h, k);
    this.drawHalf(ctx, b, 1, x + dockW - halfW, y, halfW, h, k);
    // compact halves hang a trainer-name tag below a top dock: keep the corner buttons clear of it
    if (halfW < CARD_MIN_HALF && this.dock === 'top') this.lastDock.h = h + this.px(k, 17, 10) + 6;
    return { x, y, w: dockW, h };
  }

  /** Portrait video layout: side 0 panel on top, side 1 panel at the bottom, both full width. */
  private drawShorts(ctx: CanvasRenderingContext2D, b: Battle, W: number, H: number, m: ReturnType<Broadcast['metrics']>) {
    const k = W / 760;
    const margin = Math.round(W * 0.03);
    const pw = W - margin * 2;
    const ph = Math.round(118 * k);
    // title
    const tf = Math.round(40 * k);
    ctx.textAlign = 'center';
    ctx.font = `${tf}px ${DISPLAY_FONT}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = tf * 0.14;
    ctx.strokeStyle = '#0a0c18';
    const ty = margin + tf * 0.6;
    ctx.strokeText('POKÉMON APEX ARENA', W / 2, ty);
    ctx.fillStyle = this.pal.accent;
    ctx.fillText('POKÉMON APEX ARENA', W / 2, ty);
    const topY = ty + tf * 0.75;
    const botY = H - margin - ph - this.brandH(W, H, m);
    for (const side of [0, 1] as Side[]) {
      const y = side === 0 ? topY : botY;
      ctx.fillStyle = this.pal.panel;
      rr(ctx, margin, y, pw, ph, 18 * k);
      ctx.fill();
      ctx.lineWidth = 3 * k;
      ctx.strokeStyle = this.pal.sides[side];
      ctx.stroke();
      this.drawHalf(ctx, b, side, margin, y, pw, ph, k * 1.05);
    }
    // clock + event under the top panel
    const ch = Math.round(44 * k);
    const cw = Math.round(120 * k);
    const cy = topY + ph + 10 * k;
    ctx.fillStyle = this.pal.accent;
    rr(ctx, W / 2 - cw / 2, cy, cw, ch, ch / 2);
    ctx.fill();
    const sec = Math.floor(b.time);
    ctx.fillStyle = inkOn(this.pal.accent);
    ctx.font = `800 ${Math.round(30 * k)}px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, W / 2, cy + ch / 2 + 1);
    const ev = b.arenaEvent;
    if (ev && ev.phase !== 'ending') {
      const look = EVENT_LOOK[ev.kind];
      ctx.font = `800 ${Math.round(20 * k)}px ${UI_FONT}`;
      ctx.fillStyle = look.color;
      ctx.lineWidth = 5 * k;
      ctx.strokeStyle = '#0a0c18';
      const txt = ev.phase === 'warn' ? `${look.chip} INCOMING` : `${look.chip} · ${Math.max(0, Math.ceil(ev.endAt - b.time))}s`;
      ctx.strokeText(txt, W / 2, cy + ch + 20 * k);
      ctx.fillText(txt, W / 2, cy + ch + 20 * k);
    }
    // splashes / caption sit just above the bottom panel
    const dock = { x: margin, y: botY, w: pw, h: ph };
    const saved = this.dock;
    this.dock = 'bottom';
    this.drawSplashes(ctx, dock, k);
    this.drawCaption(ctx, W, dock, k);
    this.dock = saved;
    this.drawBanner(ctx, W, H, m.s * 1.2);
  }

  private drawHalf(ctx: CanvasRenderingContext2D, b: Battle, side: Side, x: number, y: number, w: number, h: number, k: number) {
    const f = this.shown(b, side);
    if (!f) return;
    const right = side === 1;
    const pad = this.px(k, 16, 8);
    const pd = this.px(k, 76, 40);
    const shake = this.hurt[side] > 0 ? Math.sin(this.time * 70) * 3 * (this.hurt[side] / 0.35) * Math.max(0.6, k) : 0;
    const pop = this.swapT[side] > 0 ? 1 + 0.12 * Math.sin((this.swapT[side] / 0.35) * Math.PI) : 1;
    const trainer = this.trainers[side];
    // trainer card (picture + name) at the outer end of the half; narrow docks (phones) get a badge on the disc instead
    const tb = w >= CARD_MIN_HALF ? this.px(k, 96, 56) : 0;
    if (tb) {
      const ox = right ? x + w - pad - tb : x + pad;
      const ph = Math.min(h * 0.62, tb * 0.82);
      const pw = ph;
      const px0 = ox + (tb - pw) / 2;
      const py0 = y + h * 0.1;
      this.drawTrainerPic(ctx, trainer, px0, py0, pw, ph, this.px(k, 10, 6), this.pal.sides[side], right);
      ctx.font = `800 ${this.px(k, 15, 9)}px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = this.pal.sides[side];
      ctx.fillText(trainerLabel(trainer).toUpperCase(), ox + tb / 2, y + h * 0.86, tb);
    }
    const inner = tb ? tb + this.px(k, 10, 6) : 0;
    // portrait disc with a type-coloured ring
    const pcx = (right ? x + w - pad - inner - pd / 2 : x + pad + inner + pd / 2) + shake;
    const pcy = y + h / 2;
    const ring = TYPE_COLORS[f.types[0] as TypeName] ?? '#888';
    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(pop, pop);
    ctx.fillStyle = '#0b0f1f';
    ctx.beginPath();
    ctx.arc(0, 0, pd / 2, 0, Math.PI * 2);
    ctx.fill();
    const pu = portraitUrl(spriteEntry(f.species.id, f.species.baseSpecies));
    const pim = pu ? img(pu) : null;
    if (pim && pim.complete && pim.naturalWidth) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, pd / 2 - 3, 0, Math.PI * 2);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      const ps = pd * 0.92;
      ctx.drawImage(pim, -ps / 2, -ps / 2, ps, ps);
      ctx.restore();
    }
    ctx.lineWidth = Math.max(3, 5 * k);
    ctx.strokeStyle = ring;
    ctx.beginPath();
    ctx.arc(0, 0, pd / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.stroke();
    if (!tb) {
      // compact: the trainer's face as a small badge on the outer-bottom of the disc
      const bs = pd * 0.62;
      const bx = (right ? pd * 0.5 - bs * 0.55 : -pd * 0.5 - bs * 0.45);
      this.drawTrainerPic(ctx, trainer, bx, pd * 0.5 - bs * 0.8, bs, bs, bs / 2, this.pal.sides[side], right);
    }
    ctx.restore();

    // text block
    const tx0 = right ? x + pad : x + pad + inner + pd + this.px(k, 14, 7);
    const tx1 = right ? x + w - pad - inner - pd - this.px(k, 14, 7) : x + w - pad;
    const tw = tx1 - tx0;
    const align: CanvasTextAlign = right ? 'right' : 'left';
    const ax = right ? tx1 : tx0;
    // line 1: Pokémon name + level / status
    const nameSize = this.px(k, 28, 14);
    ctx.font = `800 ${nameSize}px ${UI_FONT}`;
    ctx.textAlign = align;
    ctx.fillStyle = '#ffffff';
    const name = f.name.toUpperCase();
    const l1y = y + h * 0.27;
    ctx.fillText(name, ax + shake, l1y, tw * 0.7);
    const nameW = Math.min(ctx.measureText(name).width, tw * 0.7);
    ctx.font = `700 ${this.px(k, 16, 10)}px ${UI_FONT}`;
    let extra = `LV ${f.set.level}`;
    if (f.status) extra = `${STATUS_LABEL[f.status]?.[0] ?? ''}  ${extra}`;
    ctx.fillStyle = f.status ? STATUS_LABEL[f.status]?.[1] ?? '#ccc' : 'rgba(255,255,255,0.6)';
    const gap = this.px(k, 10, 5);
    ctx.fillText(extra, right ? ax - nameW - gap : ax + nameW + gap, l1y + 1);

    // line 2: segmented HP
    const pct = Math.max(0, f.hp / f.maxHp);
    const segs = 12;
    const sg = Math.max(1.5, 3 * k);
    const bh = this.px(k, 16, 8);
    const by = y + h * 0.5 - bh / 2;
    const segW = (tw - sg * (segs - 1)) / segs;
    const col = pct > 0.5 ? '#46d483' : pct > 0.2 ? '#f2c230' : '#f04a4a';
    for (let i = 0; i < segs; i++) {
      const idx = right ? segs - 1 - i : i; // fill from the portrait side outward
      const sx = tx0 + i * (segW + sg);
      const lo = idx / segs;
      const fill = clamp((pct - lo) * segs, 0, 1);
      const lag = clamp((this.lagHp[side] - lo) * segs, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(sx, by, segW, bh);
      if (lag > fill) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        const lw = segW * lag;
        ctx.fillRect(right ? sx + segW - lw : sx, by, lw, bh);
      }
      if (fill > 0) {
        ctx.fillStyle = col;
        const fw = segW * fill;
        ctx.fillRect(right ? sx + segW - fw : sx, by, fw, bh);
      }
    }

    // line 3: party pips + trainer name
    const l3y = y + h * 0.77;
    const pip = this.px(k, 11, 6);
    const team = b.teams[side];
    // party: one Poké Ball per Pokémon (status / fainted variants), the active one lifted with a glow
    for (let i = 0; i < team.length; i++) {
      const t = team[i];
      const px = right ? tx1 - pip - i * (pip * 2.2) : tx0 + pip + i * (pip * 2.2);
      const active = t === b.active[side];
      const icon = img(`${BALL_ICONS}${t.hp <= 0 ? 'icon_ball_faint' : t.status ? 'icon_ball_status' : 'icon_ball'}.png`);
      const sz = pip * (active ? 2.1 : 1.75);
      const cy = l3y - (active ? pip * 0.15 : 0);
      if (active) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(px, cy, sz * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
      if (icon.complete && icon.naturalWidth) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = t.hp <= 0 ? 0.55 : 1;
        ctx.drawImage(icon, px - sz / 2, cy - sz / 2, sz, sz);
        ctx.restore();
      } else {
        drawMiniBall(ctx, px, cy, sz / 2, t.hp <= 0);
      }
    }
    if (!tb) {
      // compact docks (phones) have no room for the trainer card: the name hangs as a tag off the dock's outer edge
      const fs = this.px(k, 17, 10);
      ctx.font = `800 ${fs}px ${UI_FONT}`;
      const label = trainerLabel(trainer).toUpperCase();
      const lw = Math.min(ctx.measureText(label).width, w - pad * 2);
      const th = fs + 6;
      const tx = right ? x + w - pad - lw - 12 : x + pad;
      const ty = this.dock === 'top' ? y + h - 3 : y - th + 3;
      ctx.fillStyle = this.pal.sides[side];
      rr(ctx, tx, ty, lw + 12, th, th / 2);
      ctx.fill();
      ctx.fillStyle = inkOn(this.pal.sides[side]);
      ctx.textAlign = 'center';
      ctx.fillText(label, tx + (lw + 12) / 2, ty + th / 2 + 1, lw);
    }
  }

  /** Trainer head-and-shoulders crop of the trainer art in a framed box (r = corner radius; r = w/2 → round). */
  private drawTrainerPic(ctx: CanvasRenderingContext2D, t: TrainerDef, x: number, y: number, w: number, h: number, r: number, edge: string, flip: boolean) {
    ctx.save();
    ctx.fillStyle = '#0b0f1f';
    rr(ctx, x, y, w, h, r);
    ctx.fill();
    const im = img(t.art);
    if (im.complete && im.naturalWidth) {
      ctx.save();
      rr(ctx, x, y, w, h, r);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      // trainer sprites are full-body squares: take the top-centre 60% (head and shoulders)
      const iw = im.naturalWidth;
      const ih = im.naturalHeight;
      const sw = iw * 0.6;
      const sh = Math.min(ih, sw * (h / w));
      ctx.translate(x + w / 2, 0);
      if (flip) ctx.scale(-1, 1); // both trainers face the centre of the dock
      ctx.drawImage(im, (iw - sw) / 2, ih * 0.02, sw, sh, -w / 2, y, w, h);
      ctx.restore();
    }
    ctx.lineWidth = Math.max(2, w * 0.05);
    ctx.strokeStyle = edge;
    rr(ctx, x, y, w, h, r);
    ctx.stroke();
    ctx.restore();
  }

  /** Move names floating over the Pokémon that used them. */
  private drawTags(ctx: CanvasRenderingContext2D, b: Battle, s: number) {
    for (const tag of this.tags) {
      const f = b.active[tag.side];
      if (!f) continue;
      const p = this.toScreen(f.x, f.y - 92);
      const a = tag.t < 0.12 ? tag.t / 0.12 : tag.t > 1.15 ? Math.max(0, 1 - (tag.t - 1.15) / 0.35) : 1;
      const rise = ease(Math.min(1, tag.t / 0.4)) * 14 * s;
      const fs = Math.round(clamp(22 * s, 13, 40));
      ctx.font = `800 ${fs}px ${UI_FONT}`;
      const w = ctx.measureText(tag.text).width + fs * 0.9;
      const h = fs * 1.5;
      ctx.globalAlpha = a;
      ctx.fillStyle = tag.color;
      rr(ctx, p.x - w / 2, p.y - rise - h, w, h, h / 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(10,12,24,0.75)';
      ctx.stroke();
      ctx.fillStyle = inkOn(tag.color);
      ctx.textAlign = 'center';
      ctx.fillText(tag.text, p.x, p.y - rise - h / 2 + 1);
      ctx.globalAlpha = 1;
    }
  }

  /** Ability call-outs: a slanted tag above that side of the dock. */
  private drawSplashes(ctx: CanvasRenderingContext2D, dock: { x: number; y: number; w: number; h: number }, k: number) {
    for (const sp of this.splashes) {
      const a = sp.t < 0.15 ? sp.t / 0.15 : sp.t > 1.45 ? Math.max(0, 1 - (sp.t - 1.45) / 0.35) : 1;
      const fs = this.px(k, 26, 14);
      ctx.font = `800 ${fs}px ${UI_FONT}`;
      const text = `${sp.text}!`;
      const w = ctx.measureText(text).width + fs * 1.6;
      const h = fs * (sp.sub ? 2.3 : 1.5);
      const slide = (1 - ease(Math.min(1, sp.t / 0.25))) * 40 * (sp.side === 0 ? -1 : 1);
      const x = sp.side === 0 ? dock.x + 10 + slide : dock.x + dock.w - w - 10 + slide;
      const y = this.dock === 'top' ? dock.y + dock.h + 10 : dock.y - h - 10;
      ctx.globalAlpha = a;
      ctx.fillStyle = this.pal.sides[sp.side];
      ctx.beginPath();
      ctx.moveTo(x + h * 0.3, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w - h * 0.3, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = inkOn(this.pal.sides[sp.side]);
      ctx.textAlign = 'center';
      ctx.fillText(text, x + w / 2, y + fs * 0.8);
      if (sp.sub) {
        ctx.font = `700 ${Math.round(fs * 0.55)}px ${UI_FONT}`;
        ctx.fillText(sp.sub, x + w / 2, y + fs * 1.75, w - fs);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Narrator caption next to the dock. */
  private drawCaption(ctx: CanvasRenderingContext2D, W: number, dock: { x: number; y: number; w: number; h: number }, k: number) {
    if (this.caption.t <= 0 || !this.caption.text) return;
    const a = Math.min(1, this.caption.t / 0.3, (2.8 - this.caption.t) / 0.2 + 0.001);
    const fs = this.px(k, 22, 13);
    ctx.font = `700 ${fs}px ${UI_FONT}`;
    const w = Math.min(W - 16, ctx.measureText(this.caption.text).width + fs * 1.6);
    const h = fs * 1.7;
    const y = this.dock === 'top' ? dock.y + dock.h + 10 + (this.splashes.length ? fs * 2.6 : 0) : dock.y - h - 10 - (this.splashes.length ? fs * 2.6 : 0);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.fillStyle = 'rgba(8,10,20,0.78)';
    rr(ctx, W / 2 - w / 2, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(this.caption.text, W / 2, y + h / 2 + 1, w - fs);
    ctx.globalAlpha = 1;
  }

  /** Slanted full-width band with big text: wipes in, holds, wipes out. */
  private drawBanner(ctx: CanvasRenderingContext2D, W: number, H: number, s: number) {
    const bn = this.banner;
    if (!bn) return;
    const tIn = Math.min(1, bn.t / 0.18);
    const tOut = bn.t > bn.dur ? Math.min(1, (bn.t - bn.dur) / 0.3) : 0;
    const bh = clamp(116 * s, 56, 220);
    const cy = H * 0.42;
    const skew = bh * 0.35;
    const x0 = -skew - W * (1 - ease(tIn)) + W * ease(tOut);
    ctx.save();
    ctx.globalAlpha = 1 - tOut;
    ctx.fillStyle = 'rgba(8,10,20,0.82)';
    ctx.beginPath();
    ctx.moveTo(x0 + skew, cy - bh / 2);
    ctx.lineTo(x0 + W + skew * 2, cy - bh / 2);
    ctx.lineTo(x0 + W + skew, cy + bh / 2);
    ctx.lineTo(x0, cy + bh / 2);
    ctx.closePath();
    ctx.fill();
    // accent edges
    ctx.fillStyle = bn.color;
    const e = Math.max(4, bh * 0.07);
    ctx.fillRect(x0 + skew, cy - bh / 2, W + skew, e);
    ctx.fillRect(x0, cy + bh / 2 - e, W + skew, e);
    // text pop
    const pop = 1 + 0.35 * (1 - ease(Math.min(1, bn.t / 0.25)));
    const fs = Math.round(bh * 0.62);
    ctx.translate(W / 2, cy + fs * 0.04);
    ctx.scale(pop, pop);
    ctx.font = `${fs}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = fs * 0.14;
    ctx.strokeStyle = '#0a0c18';
    ctx.strokeText(bn.text, 0, 0, W * 0.92);
    ctx.fillStyle = bn.color;
    ctx.fillText(bn.text, 0, 0, W * 0.92);
    ctx.restore();
  }

  private drawWatermark(ctx: CanvasRenderingContext2D, W: number, H: number, m: ReturnType<Broadcast['metrics']>) {
    const k = m.k;
    if (m.portrait) {
      // Shorts: a title band above the arena
      const fs = this.px(k, 54, 24);
      ctx.textAlign = 'center';
      ctx.font = `${fs}px ${DISPLAY_FONT}`;
      ctx.lineWidth = fs * 0.12;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0a0c18';
      const y = H * 0.09;
      ctx.strokeText('POKÉMON APEX ARENA', W / 2, y);
      ctx.fillStyle = this.pal.accent;
      ctx.fillText('POKÉMON APEX ARENA', W / 2, y);
      ctx.font = `800 ${this.px(k, 34, 16)}px ${UI_FONT}`;
      ctx.fillStyle = '#ffffff';
      const vs = `${trainerLabel(this.trainers[0]).toUpperCase()}  VS  ${trainerLabel(this.trainers[1]).toUpperCase()}`;
      ctx.fillText(vs, W / 2, y + fs * 0.95, W - 40);
      return;
    }
    const fs = this.px(k, 20, 12);
    ctx.font = `${fs}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = fs * 0.14;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0a0c18';
    const y = this.dock === 'top' ? H - m.margin - fs / 2 : m.margin + fs / 2;
    ctx.strokeText('POKÉMON APEX ARENA', m.margin, y);
    ctx.fillStyle = this.pal.accent;
    ctx.fillText('POKÉMON APEX ARENA', m.margin, y);
    ctx.globalAlpha = 1;
  }

  /** Channel bug for recordings: logo + site address in a pill, centred in the strip under the dock. */
  drawBrand(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const m = this.metrics(W, H);
    const bh = this.brandH(W, H, m);
    if (!bh) return;
    const margin = m.portrait ? Math.round(W * 0.03) : m.margin;
    const cy = H - (margin + bh) / 2;
    const ph = Math.round(bh * 0.84);
    const d = ph; // logo diameter = pill height, so the disc caps the pill's left end
    const fs = Math.round(ph * 0.5);
    ctx.save();
    ctx.font = `800 ${fs}px ${UI_FONT}`;
    const tw = ctx.measureText(BRAND_URL).width;
    const padR = ph * 0.45;
    const gap = ph * 0.28;
    const w = d + gap + tw + padR;
    const x0 = Math.round(W / 2 - w / 2);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(10,12,24,0.78)';
    rr(ctx, x0, cy - ph / 2, w, ph, ph / 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, ph * 0.06);
    ctx.strokeStyle = this.pal.accent;
    ctx.stroke();
    ctx.globalAlpha = 1;
    const logo = img(BRAND_LOGO);
    if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, x0, cy - d / 2, d, d);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(BRAND_URL, x0 + d + gap, cy + 1);
    ctx.restore();
  }

  // ───────────────────────── intro / outro ─────────────────────────

  private sheet(t: TrainerDef): OverworldSheet | undefined {
    return trainerOverworld(t.id) ?? (t.overworld ? trainerOverworld(t.overworld) : undefined);
  }

  /** Big trainer figure: the overworld sprite (front pose) scaled up, or the trainer art. */
  private drawFigure(ctx: CanvasRenderingContext2D, t: TrainerDef, cx: number, footY: number, height: number, flip: boolean) {
    const ow = this.sheet(t);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (ow) {
      const im = img(ow.src);
      if (im.complete && im.naturalWidth) {
        const sc = height / (ow.fh * 0.86);
        const w = ow.fw * sc;
        const h = ow.fh * sc;
        ctx.drawImage(im, 0, ow.dirRow.down * ow.fh, ow.fw, ow.fh, cx - w / 2, footY - h * 0.97, w, h);
        ctx.restore();
        return;
      }
    }
    const im = img(t.art);
    if (im.complete && im.naturalWidth) {
      const sc = height / im.naturalHeight;
      const w = im.naturalWidth * sc;
      ctx.translate(cx, 0);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(im, -w / 2, footY - height, w, height);
    }
    ctx.restore();
  }

  private teamRow(ctx: CanvasRenderingContext2D, t: TrainerDef, cx: number, y: number, size: number) {
    const n = t.team.length;
    const gap = size * 0.18;
    const total = n * size + (n - 1) * gap;
    for (let i = 0; i < n; i++) {
      const x = cx - total / 2 + i * (size + gap);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      rr(ctx, x, y, size, size, size * 0.2);
      ctx.fill();
      const u = portraitUrl(spriteEntry(t.team[i].species));
      const im = u ? img(u) : null;
      if (im && im.complete && im.naturalWidth) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(im, x + size * 0.06, y + size * 0.06, size * 0.88, size * 0.88);
      }
    }
  }

  /** VS card. `t` in seconds since the intro started; it lasts INTRO_SECS. */
  drawIntro(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
    const m = this.metrics(W, H);
    const inK = ease(clamp(t / 0.45, 0, 1));
    const outK = ease(clamp((t - (INTRO_SECS - 0.45)) / 0.45, 0, 1));
    ctx.save();
    ctx.globalAlpha = 1 - outK;
    ctx.fillStyle = 'rgba(6,8,16,0.82)';
    ctx.fillRect(0, 0, W, H);
    const s = m.s;
    for (const side of [0, 1] as Side[]) {
      const tr = this.trainers[side];
      const col = this.pal.sides[side];
      ctx.save();
      if (m.portrait) {
        // stacked: side 0 on top, side 1 below
        const y0 = side === 0 ? H * 0.16 : H * 0.53;
        const ph = H * 0.31;
        const off = (side === 0 ? -1 : 1) * W * (1 - inK);
        ctx.translate(off, 0);
        ctx.fillStyle = col;
        ctx.globalAlpha *= 0.9;
        ctx.beginPath();
        ctx.moveTo(0, y0 + ph * 0.08);
        ctx.lineTo(W, y0);
        ctx.lineTo(W, y0 + ph * 0.92);
        ctx.lineTo(0, y0 + ph);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1 - outK;
        this.drawFigure(ctx, tr, W * (side === 0 ? 0.27 : 0.73), y0 + ph * 0.86, ph * 0.72, side === 0);
        ctx.font = `${Math.round(70 * s)}px ${DISPLAY_FONT}`;
        ctx.lineWidth = 9 * s;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0a0c18';
        ctx.textAlign = 'center';
        const tx = side === 0 ? W * 0.68 : W * 0.32;
        ctx.strokeText(trainerLabel(tr).toUpperCase(), tx, y0 + ph * 0.36, W * 0.55);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(trainerLabel(tr).toUpperCase(), tx, y0 + ph * 0.36, W * 0.55);
        this.teamRow(ctx, tr, tx, y0 + ph * 0.52, 64 * s);
      } else {
        const x0 = side === 0 ? 0 : W * 0.5;
        const off = (side === 0 ? -1 : 1) * W * 0.6 * (1 - inK);
        ctx.translate(off, 0);
        ctx.fillStyle = col;
        ctx.globalAlpha *= 0.9;
        ctx.beginPath();
        if (side === 0) {
          ctx.moveTo(0, H * 0.1);
          ctx.lineTo(W * 0.55, H * 0.1);
          ctx.lineTo(W * 0.47, H * 0.9);
          ctx.lineTo(0, H * 0.9);
        } else {
          ctx.moveTo(W * 0.53, H * 0.1);
          ctx.lineTo(W, H * 0.1);
          ctx.lineTo(W, H * 0.9);
          ctx.lineTo(W * 0.45, H * 0.9);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1 - outK;
        const cx = x0 + W * 0.25;
        this.drawFigure(ctx, tr, cx, H * 0.66, H * 0.42, side === 0);
        ctx.font = `${Math.round(clamp(64 * s, 28, 130))}px ${DISPLAY_FONT}`;
        ctx.textAlign = 'center';
        ctx.lineWidth = clamp(8 * s, 4, 16);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0a0c18';
        ctx.strokeText(trainerLabel(tr).toUpperCase(), cx, H * 0.75, W * 0.4);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(trainerLabel(tr).toUpperCase(), cx, H * 0.75, W * 0.4);
        this.teamRow(ctx, tr, cx, H * 0.8, clamp(46 * s, 24, 90));
      }
      ctx.restore();
    }
    // centre VS diamond + arena
    const vsK = ease(clamp((t - 0.3) / 0.3, 0, 1));
    const d = clamp(150 * s, 70, 300) * (0.6 + 0.4 * vsK);
    const cx = W / 2;
    const cy = m.portrait ? H * 0.5 : H * 0.42;
    ctx.globalAlpha = (1 - outK) * vsK;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#0a0c18';
    ctx.fillRect(-d / 2, -d / 2, d, d);
    ctx.lineWidth = Math.max(3, d * 0.05);
    ctx.strokeStyle = this.pal.accent;
    ctx.strokeRect(-d / 2, -d / 2, d, d);
    ctx.restore();
    ctx.font = `${Math.round(d * 0.5)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = this.pal.accent;
    ctx.fillText('VS', cx, cy + d * 0.04);
    ctx.font = `800 ${Math.round(clamp(30 * s, 14, 60))}px ${UI_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(this.arenaName.toUpperCase(), cx, m.portrait ? H * 0.9 : H * 0.95);
    ctx.restore();
  }

  /** Winner card for recordings. `t` seconds since it started. */
  drawOutro(ctx: CanvasRenderingContext2D, b: Battle, W: number, H: number, t: number, winner: Side) {
    const m = this.metrics(W, H);
    // portrait (Shorts) is watched on phones: everything a size up
    const s = m.portrait ? m.s * 1.45 : m.s;
    const k = ease(clamp(t / 0.5, 0, 1));
    const tr = this.trainers[winner];
    ctx.save();
    ctx.fillStyle = `rgba(6,8,16,${0.8 * k})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = k;
    const col = this.pal.sides[winner];
    // band
    const bandY = m.portrait ? H * 0.28 : H * 0.18;
    const bandH = m.portrait ? H * 0.36 : H * 0.5;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, bandY + bandH * 0.1);
    ctx.lineTo(W, bandY);
    ctx.lineTo(W, bandY + bandH * 0.9);
    ctx.lineTo(0, bandY + bandH);
    ctx.closePath();
    ctx.fill();
    const figX = m.portrait ? W * 0.5 : W * 0.28;
    const figFoot = m.portrait ? bandY + bandH * 0.62 : bandY + bandH * 0.92;
    this.drawFigure(ctx, tr, figX, figFoot, m.portrait ? bandH * 0.5 : bandH * 0.8, false);
    const tx = m.portrait ? W / 2 : W * 0.64;
    const fs = Math.round(clamp((m.portrait ? 96 : 104) * s, 36, 210));
    ctx.font = `${fs}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = fs * 0.12;
    ctx.strokeStyle = '#0a0c18';
    const ty = m.portrait ? bandY + bandH * 0.78 : bandY + bandH * 0.38;
    const title = `${trainerLabel(tr).toUpperCase()} WINS!`;
    ctx.strokeText(title, tx, ty, m.portrait ? W * 0.9 : W * 0.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, tx, ty, m.portrait ? W * 0.9 : W * 0.6);
    const sec = Math.floor(b.time);
    ctx.font = `800 ${Math.round(clamp(32 * s, 14, 64))}px ${UI_FONT}`;
    ctx.fillStyle = inkOn(col) === '#ffffff' ? '#ffffff' : '#141020';
    ctx.fillText(`${b.remaining(winner)} POKÉMON LEFT · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, tx, ty + fs * 0.75);
    // MVP
    const all = b.teams.flat();
    const score = (x: Fighter) => (b.dealt.get(x.uid) ?? 0) + (b.kos.get(x.uid) ?? 0) * 500;
    const mvp = all.reduce((a, x) => (score(x) > score(a) ? x : a));
    const my = m.portrait ? H * 0.74 : bandY + bandH + H * 0.08;
    const ps = clamp(110 * s, 50, 220);
    const pu = portraitUrl(spriteEntry(mvp.species.id, mvp.species.baseSpecies));
    const pim = pu ? img(pu) : null;
    const mx = W / 2 - ps * 1.4;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    rr(ctx, mx - ps * 0.15, my - ps * 0.15, ps * 4.2, ps * 1.3, ps * 0.2);
    ctx.fill();
    if (pim && pim.complete && pim.naturalWidth) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pim, mx, my, ps, ps);
    }
    ctx.textAlign = 'left';
    ctx.font = `800 ${Math.round(ps * 0.22)}px ${UI_FONT}`;
    ctx.fillStyle = this.pal.accent;
    ctx.fillText('MVP', mx + ps * 1.2, my + ps * 0.18);
    ctx.font = `${Math.round(ps * 0.36)}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(mvp.name.toUpperCase(), mx + ps * 1.2, my + ps * 0.52, ps * 2.8);
    ctx.font = `700 ${Math.round(ps * 0.2)}px ${UI_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(`${b.dealt.get(mvp.uid) ?? 0} DAMAGE · ${b.kos.get(mvp.uid) ?? 0} K.O.`, mx + ps * 1.2, my + ps * 0.85);
    // call to action
    // recordings: the CTA carries the site address (the channel bug is hidden on the winner card)
    const cta = this.mode === 'video' ? `PLAY FREE AT ${BRAND_URL.toUpperCase()}` : 'PLAY FREE IN YOUR BROWSER · POKÉMON APEX ARENA';
    ctx.font = `800 ${Math.round(clamp(30 * s, 14, 60))}px ${UI_FONT}`;
    ctx.textAlign = 'center';
    const cw = Math.min(W - 40, ctx.measureText(cta).width + 60);
    const ch = clamp(56 * s, 30, 110);
    const cy = m.portrait ? H * 0.9 : H * 0.92;
    ctx.fillStyle = this.pal.accent;
    rr(ctx, W / 2 - cw / 2, cy - ch / 2, cw, ch, ch / 2);
    ctx.fill();
    ctx.fillStyle = inkOn(this.pal.accent);
    ctx.fillText(cta, W / 2, cy + 1, cw - 30);
    ctx.restore();
  }
}

/** Length of the VS intro (seconds). */
export const INTRO_SECS = 3.2;
/** Length of the winner card in recordings (seconds). */
export const OUTRO_SECS = 6;
