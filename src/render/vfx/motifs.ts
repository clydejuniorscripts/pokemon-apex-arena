// Motif tier: the middle layer between the per-type looks (./looks) and the bespoke signatures
// (./signature, ./bespoke). Every move resolves to a motif (punch, kick, bite, claw, blade, horn,
// slam, wing, tail, spin, sound, pulse, wind, bomb, multi, shot, buff, debuff, hex, screen, utility…)
// derived from Showdown move flags + category + fx kind. The motif supplies the geometry; the type
// supplies the palette and particle shapes, so 18 types × ~25 motifs need no per-pair code.
//
// Render-only: reads move data, never touches sim state, and uses the VFX-local rnd().

import type { MoveInfo, TypeName } from '../../types';
import { DEX } from '../../data/dex';
import { EL, F, L, S, type Vfx, ramp } from './index';
import { PAL, type Pal, glyphFx } from './looks';
import type { ActionLike, Actor, ImpactOpts, MoveFx, Signature } from './moves';
import { bolt } from './lightning';
import { TAU, bell, clamp, easeOut, lighten, rnd, rr } from './util';

export type Motif =
  | 'punch' | 'kick' | 'bite' | 'claw' | 'blade' | 'horn' | 'slam' | 'wing' | 'tail' | 'spin' | 'strike'
  | 'sound' | 'pulse' | 'wind' | 'bomb' | 'multi' | 'drain' | 'shot' | 'beam' | 'nova' | 'quake' | 'rain'
  | 'buff' | 'heal' | 'screen' | 'weather' | 'debuff' | 'hex' | 'hazard' | 'utility';

// ───────────────────────── classification ─────────────────────────

const KICK = /kick|stomp|axekick|tropkick|triplekick|blazekick|jumpkick|lowsweep|rollingkick|doublekick|thunderouskick|pyroball/;
const CLAW = /claw|slash|fury(swipes|cutter)|scratch|crushclaw|shadowclaw|dragonclaw|metalclaw|honeclaws|xscissor|crosspoison|nightslash|falseswipe|direclaw/;
const BLADE = /blade|sword|cleave|cut|psychocut|sacredsword|razorshell|aquacutter|bitterblade|ceaselessedge|stoneaxe|kowtow|secretsword|solarblade|behemothblade|airslash|aircutter/;
const HORN = /horn|drill|jab|peck|smartstrike|spike|needle|pin|furyattack|glaiverush|megahorn|poisonsting|twineedle|fellstinger/;
const WING = /wing|aerialace|acrobatics|skyattack|bravebird|fly$|bounce|pluck|dragonascent|beakblast/;
const TAIL = /tail|whip|vinewhip|powerwhip|slam$|dragontail|liquidation|wavecrash|waterfall|aquatail/;
const SPIN = /spin|gyroball|rollout|iceball|tripleaxel|spinout|mortalspin|flipturn|circlethrow|rapidspin|uturn/;
const BIG_IDS = new Set(['explosion', 'selfdestruct', 'mistyexplosion', 'finalgambit', 'memento', 'healingwish', 'lunardance']);
const SCREEN_IDS = /^(reflect|lightscreen|auroraveil|safeguard|mist|wideguard|quickguard|matblock|craftyshield|substitute|luckychant)$/;
const HAZARD_IDS = /^(stealthrock|spikes|toxicspikes|stickyweb)$/;
const HEAVY_SLAM = /^(bodyslam|heavyslam|heatcrash|gigaimpact|rockclimb|highhorsepower|stomp|drumbeating|bodypress|stompingtantrum)$/;

const motifCache = new Map<string, Motif>();

interface Flags { [k: string]: 1 | undefined }
function flagsOf(id: string): Flags {
  try {
    const d = DEX.moves.get(id);
    return (d?.exists ? (d.flags as Flags) : {}) ?? {};
  } catch {
    return {};
  }
}

/** Resolve a move to its motif (cached per id + type + fx). */
export function motifOf(m: MoveInfo): Motif {
  const key = `${m.id}|${m.fx}|${m.category}`;
  let mo = motifCache.get(key);
  if (!mo) {
    mo = classify(m);
    motifCache.set(key, mo);
  }
  return mo;
}

function classify(m: MoveInfo): Motif {
  const id = m.id.replace(/^sg-/, '');
  const fl = flagsOf(id);
  if (m.category === 'Status') {
    if (m.heal) return 'heal';
    if (m.weather) return 'weather';
    if (HAZARD_IDS.test(id)) return 'hazard';
    if (SCREEN_IDS.test(id) || /protect|detect|shield|guard|bunker/.test(id)) return 'screen';
    if (m.fx === 'self') return 'buff';
    if (m.status || m.secondary?.volatile || /confuse|attract|yawn|hypnosis|sing|lovelykiss|sweetkiss|supersonic|swagger|flatter|curse|nightmare|torment|disable|embargo|healblock/.test(id)) return 'hex';
    if (m.boosts) return fl.sound ? 'sound' : 'debuff';
    return 'utility';
  }
  if (BIG_IDS.has(id)) return 'nova';
  if (m.drain && m.fx !== 'melee') return 'drain';
  switch (m.fx) {
    case 'beam':
      return fl.sound ? 'sound' : fl.pulse ? 'pulse' : 'beam';
    case 'rain':
      return 'rain';
    case 'aoe':
      if (fl.sound) return 'sound';
      if (fl.wind) return 'wind';
      if (m.type === 'Ground' || m.type === 'Rock') return 'quake';
      return 'nova';
    case 'melee': {
      if (fl.punch) return 'punch';
      if (fl.bite) return 'bite';
      if (KICK.test(id)) return 'kick';
      if (SPIN.test(id)) return 'spin';
      if (HORN.test(id)) return 'horn';
      if (WING.test(id)) return 'wing';
      if (TAIL.test(id)) return 'tail';
      if (CLAW.test(id)) return 'claw';
      if (fl.slicing || BLADE.test(id)) return 'blade';
      if (m.drain) return 'drain';
      if (m.multihit) return 'multi';
      if (m.basePower >= 80 || /tackle|slam|bash|crash|charge|head|body|impact|rush|ram|smash|press|wildcharge|takedown|doubleedge/.test(id)) return 'slam';
      return 'strike';
    }
    default: {
      // projectiles
      if (fl.sound) return 'sound';
      if (fl.pulse) return 'pulse';
      if (fl.wind) return 'wind';
      if (fl.slicing || BLADE.test(id)) return 'blade';
      if (fl.bullet) return m.multihit ? 'multi' : 'bomb';
      if (m.multihit) return 'multi';
      if (HORN.test(id)) return 'horn';
      return 'shot';
    }
  }
}

/** "Main powerful" moves get a screen-level beat (flash, impact frame, speed lines, bigger shake). */
export function isBig(m: MoveInfo) {
  return m.category !== 'Status' && (m.basePower >= 110 || m.recharge || m.charge || BIG_IDS.has(m.id));
}

// ───────────────────────── type flavour ─────────────────────────

/** The particle shape that reads as each type. */
export const TSHAPE: Record<string, number> = {
  Normal: S.STAR4, Fire: S.FLAME, Water: S.DROP, Electric: S.STREAK, Grass: S.LEAF, Ice: S.SHARD,
  Fighting: S.STAR5, Poison: S.BUBBLE, Ground: S.ROCK, Flying: S.FEATHER, Psychic: S.RING, Bug: S.DOT,
  Rock: S.ROCK, Ghost: S.WISP, Dragon: S.SCALE, Dark: S.CRESCENT, Steel: S.GEAR, Fairy: S.HEART,
};

export function pal(type: string): Pal {
  return PAL[type] ?? PAL.Normal;
}

/** Burst of type-shaped particles with physics that suits the shape. */
export function typeBits(v: Vfx, x: number, y: number, type: TypeName | string, n: number, speed = 220, dir?: number, spread = Math.PI, up = 0) {
  const p = pal(type);
  const shape = TSHAPE[type] ?? S.STAR4;
  const base = { x, y, n, shape, dir, spread, r: 6 } as const;
  switch (shape) {
    case S.FLAME:
      v.emit({ ...base, ramp: ramp(p.core, p.mid, p.edge), speed: [speed * 0.3, speed], life: [0.3, 0.6], size: [6, 11], grow: 0.3, g: -260, layer: L.GLOW, flags: F.ORIENT, up });
      break;
    case S.DROP:
      v.emit({ ...base, ramp: ramp(p.core, p.mid), speed: [speed * 0.4, speed * 1.2], life: [0.4, 0.8], size: [3, 5], g: 700, up: up - 120, layer: L.MAIN, flags: F.ORIENT });
      break;
    case S.LEAF:
      v.emit({ ...base, ramp: ramp(p.mid, p.edge), speed: [speed * 0.3, speed], life: [0.6, 1.1], size: [4, 6], g: 40, drag: 2, spin: 8, layer: L.MAIN, flags: F.WOBBLE, up });
      break;
    case S.SHARD:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid), speed: [speed * 0.5, speed * 1.3], life: [0.35, 0.7], size: [3, 6], drag: 2.5, g: 300, layer: L.MAIN, flags: F.ORIENT, up });
      break;
    case S.STREAK:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid, p.edge), speed: [speed * 0.6, speed * 1.6], life: [0.12, 0.3], size: [2.5, 4], drag: 3, layer: L.ADD, flags: F.STRETCH | F.BLOOM, up });
      break;
    case S.BUBBLE:
      v.emit({ ...base, ramp: ramp(p.mid), speed: [speed * 0.2, speed * 0.6], life: [0.5, 1], size: [3, 6], drag: 2, up: up - 60, layer: L.MAIN });
      break;
    case S.ROCK:
      v.emit({ ...base, ramp: ramp(p.mid, p.edge), speed: [speed * 0.3, speed * 0.8], life: [0.7, 1.2], size: [3, 6], squash: 0.6, g: 900, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: 10, vh: [120, 300], spin: 10, drag: 0.6 });
      break;
    case S.FEATHER:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid), speed: [speed * 0.3, speed * 0.8], life: [0.8, 1.3], size: [4, 6], g: 60, drag: 2.5, spin: 4, layer: L.MAIN, flags: F.WOBBLE, up });
      break;
    case S.RING:
      v.emit({ ...base, ramp: ramp(p.core, p.mid), speed: [speed * 0.1, speed * 0.4], life: [0.4, 0.7], size: [4, 8], grow: 2.5, layer: L.GLOW, up });
      break;
    case S.WISP:
      v.emit({ ...base, ramp: ramp(p.mid, p.dark), speed: [speed * 0.2, speed * 0.6], life: [0.6, 1], size: [6, 10], grow: 1.6, drag: 2, up: up - 60, layer: L.MAIN, alpha: 0.85 });
      break;
    case S.SCALE:
      v.emit({ ...base, ramp: ramp(p.core, p.mid, p.edge), speed: [speed * 0.4, speed], life: [0.4, 0.8], size: [4, 6], drag: 2, spin: 12, layer: L.GLOW, flags: F.FLICKER, up });
      break;
    case S.CRESCENT:
      v.emit({ ...base, ramp: ramp(p.core, p.mid, p.edge), speed: [speed * 0.4, speed], life: [0.25, 0.45], size: [6, 10], drag: 3, spin: 14, layer: L.ADD, flags: F.BLOOM, up });
      break;
    case S.GEAR:
      v.emit({ ...base, ramp: ramp('#ffffff', p.edge), speed: [speed * 0.3, speed * 0.8], life: [0.6, 1], size: [3, 5], squash: 0.6, g: 900, layer: L.MAIN, flags: F.BOUNCE | F.SHADOW, h: 10, vh: [140, 320], spin: 12 });
      break;
    case S.HEART:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid, p.edge), speed: [speed * 0.2, speed * 0.6], life: [0.6, 1], size: [4, 7], drag: 2, up: up - 50, layer: L.GLOW, flags: F.FLICKER });
      break;
    case S.STAR5:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid), speed: [speed * 0.4, speed], life: [0.25, 0.45], size: [5, 9], drag: 3, spin: 6, layer: L.MAIN, up });
      break;
    case S.DOT:
      v.emit({ ...base, ramp: ramp(p.core, p.mid), speed: [speed * 0.4, speed * 1.2], life: [0.4, 0.8], size: [1.5, 2.5], drag: 2, layer: L.MAIN, flags: F.FLICKER, up });
      break;
    default:
      v.emit({ ...base, ramp: ramp('#ffffff', p.mid), speed: [speed * 0.3, speed], life: [0.3, 0.6], size: [4, 7], drag: 2.5, layer: L.GLOW, flags: F.FLICKER, up });
  }
}

// ───────────────────────── motif geometry ─────────────────────────

/** Cartoon "pow" star that pops and fades (main + bloom). */
export function pow(v: Vfx, x: number, y: number, r: number, col: string, life = 0.22, delay = 0) {
  const rot = rnd() * TAU;
  r *= 0.5;
  v.fx(EL.TOP, life, (k) => {
    const s = r * (0.6 + 0.6 * easeOut(Math.min(1, k * 3)));
    const a = 1 - k * k;
    v.sprite(v.g, S.STAR5, col, x, y, s * 1.4, rot, a * 0.6);
    v.sprite(v.main, S.STAR5, col, x, y, s, rot, a * 0.85);
  }, delay);
}

/** Forward cone of shockwave arcs (punch / horn / pulse fronts). */
export function arcs(v: Vfx, x: number, y: number, ang: number, col: string, n = 3, r0 = 14, gap = 16, life = 0.3, spread = 1.1, delay = 0) {
  v.fx(EL.TOP, life, (k) => {
    const g = v.g;
    const m = v.main;
    for (let i = 0; i < n; i++) {
      const kk = clamp(k * 1.6 - i * 0.18, 0, 1);
      if (kk <= 0 || kk >= 1) continue;
      const r = r0 + i * gap + easeOut(kk) * gap * 2;
      const a = 1 - kk;
      g.globalAlpha = a;
      g.strokeStyle = col;
      g.lineWidth = 6 * a + 1;
      g.beginPath();
      g.arc(x, y, r, ang - spread / 2, ang + spread / 2);
      g.stroke();
      m.globalAlpha = a * 0.9;
      m.strokeStyle = '#ffffff';
      m.lineWidth = 1.5;
      m.beginPath();
      m.arc(x, y, r, ang - spread / 2, ang + spread / 2);
      m.stroke();
    }
    g.globalAlpha = m.globalAlpha = 1;
  }, delay);
}

/** Parallel claw rakes that draw on in sequence. */
export function claws(v: Vfx, x: number, y: number, ang: number, p: Pal, n = 3, len = 64, life = 0.4, scale = 1) {
  const dir = ang + (Math.cos(ang) >= 0 ? -0.9 : 0.9);
  const nx = -Math.sin(dir);
  const ny = Math.cos(dir);
  v.fx(EL.TOP, life, (k) => {
    for (let i = 0; i < n; i++) {
      const st = i * 0.08;
      const kk = clamp((k - st) / 0.3, 0, 1);
      if (kk <= 0) continue;
      const fade = k > 0.5 ? 1 - (k - 0.5) / 0.5 : 1;
      const off = (i - (n - 1) / 2) * 13 * scale;
      const cx = x + nx * off;
      const cy = y + ny * off;
      const L0 = -len / 2 * scale;
      const L1 = L0 + len * scale * easeOut(kk);
      const ax = cx + Math.cos(dir) * L0;
      const ay = cy + Math.sin(dir) * L0;
      const bx = cx + Math.cos(dir) * L1;
      const by = cy + Math.sin(dir) * L1;
      for (const [ctx, w, col, al] of [[v.g, 9 * scale, p.edge, 0.9], [v.main, 2.6 * scale, '#ffffff', 1]] as const) {
        ctx.globalAlpha = al * fade;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) / 2 + nx * w, (ay + by) / 2 + ny * w, bx, by);
        ctx.quadraticCurveTo((ax + bx) / 2 - nx * w * 0.2, (ay + by) / 2 - ny * w * 0.2, ax, ay);
        ctx.fill();
      }
    }
    v.g.globalAlpha = v.main.globalAlpha = 1;
  });
}

/** Two rows of fangs clamping shut on (x, y). */
export function jaws(v: Vfx, x: number, y: number, p: Pal, scale = 1, life = 0.36) {
  const W = 30 * scale;
  const nT = 4;
  v.fx(EL.TOP, life, (k) => {
    const close = easeOut(clamp(k / 0.45, 0, 1));
    const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
    const gap = (30 - 22 * close) * scale;
    const m = v.main;
    const g = v.g;
    for (const s of [-1, 1]) {
      const by = y + s * gap;
      // gum band (bloom only, so the target stays readable)
      g.globalAlpha = 0.8 * fade;
      g.strokeStyle = p.edge;
      g.lineWidth = 6 * scale;
      g.beginPath();
      g.moveTo(x - W, by + s * 6 * scale);
      g.quadraticCurveTo(x, by + s * 14 * scale, x + W, by + s * 6 * scale);
      g.stroke();
      // separate fangs, outlined
      m.globalAlpha = fade;
      m.fillStyle = '#ffffff';
      m.strokeStyle = '#2a1a30';
      m.lineWidth = 1.5;
      for (let i = 0; i < nT; i++) {
        const tx = x - W + ((i + 0.5) / nT) * W * 2;
        const curve = Math.abs((i + 0.5) / nT - 0.5) * 2;
        const ty = by + s * (curve * curve * 6 * scale);
        const tip = (i === 0 || i === nT - 1 ? 13 : 9) * scale;
        const hw = 4.5 * scale;
        m.beginPath();
        m.moveTo(tx - hw, ty);
        m.lineTo(tx, ty - s * tip);
        m.lineTo(tx + hw, ty);
        m.closePath();
        m.fill();
        m.stroke();
      }
    }
    g.globalAlpha = m.globalAlpha = 1;
  });
}

/** Spiral ring that winds around the user (spin moves). */
export function swirl(v: Vfx, x: number, y: number, R: number, p: Pal, life = 0.45, turns = 2) {
  v.fx(EL.TOP, life, (k, t) => {
    const g = v.g;
    const a = bell(k);
    g.globalAlpha = a;
    g.strokeStyle = p.mid;
    g.lineWidth = 6;
    const rot = t * turns * TAU * 2;
    g.beginPath();
    g.ellipse(x, y, R, R * 0.45, 0, rot, rot + Math.PI * 1.3);
    g.stroke();
    v.main.globalAlpha = a;
    v.main.strokeStyle = '#ffffff';
    v.main.lineWidth = 2;
    v.main.beginPath();
    v.main.ellipse(x, y, R, R * 0.45, 0, rot + 0.4, rot + Math.PI * 1.1);
    v.main.stroke();
    g.globalAlpha = v.main.globalAlpha = 1;
  });
}

/** Sound: concentric full rings travelling out from a point. */
export function soundRings(v: Vfx, x: number, y: number, col: string, n = 3, R = 90, life = 0.5) {
  for (let i = 0; i < n; i++) v.ring(x, y, 6, R, life, col, 5, { squash: 0.85, delay: i * 0.09 });
}

/** Explosion cloud: flash + smoke puffs + ring. */
export function boom(v: Vfx, x: number, y: number, feetY: number, p: Pal, power: number) {
  v.flashOrb(x, y, 30 + power * 34, p.mid, 0.3);
  v.ring(x, y, 8, 50 + power * 40, 0.35, p.mid, 7, { squash: 1 });
  v.emit({ x, y, n: 8 + power * 6, shape: S.SMOKE, ramp: ramp(lighten(p.dark, 0.55), lighten(p.dark, 0.3)), speed: [40, 140], life: [0.5, 0.9], size: [8, 13], grow: 2, drag: 3, layer: L.MAIN, alpha: 0.6, up: -20 });
  v.decals.add('stain', x, feetY + 2, 0.6 + power * 0.2, p.dark, 6);
}

/** A big move landing: screen flash, impact frame, speed lines, a punch zoom. */
export function bigBeat(v: Vfx, x: number, y: number, p: Pal, power = 1) {
  v.screen.flash(lighten(p.mid, 0.6), 0.28, 3.5);
  v.screen.impactFrame(0.1, 0.8);
  v.speedLinesAt(x, y, 0.3, lighten(p.mid, 0.5));
  v.requestShake(8 + power * 6);
  v.requestPunch(x, y, 1.1, 0.35);
}

// ───────────────────────── per-motif hooks ─────────────────────────

type Hooks = Signature;
const sideAng = (a: ActionLike) => Math.atan2(a.ay, a.ax);

function meleeRelease(fn: (v: Vfx, f: Actor, a: ActionLike, p: Pal, ang: number, top: number) => void): Hooks['release'] {
  return (fx, f, a, top) => {
    fn(fx.v, f, a, pal(a.move.type), sideAng(a), top);
    return true;
  };
}

function impactAdd(fn: (v: Vfx, x: number, y: number, m: MoveInfo, o: ImpactOpts, p: Pal, ang: number, feetY: number) => void): Hooks['impact'] {
  return (fx, x, y, m, o) => {
    fn(fx.v, x, y, m, o, pal(m.type), o.ang ?? 0, o.feetY ?? y + 22);
    return false; // the type look still draws its burst underneath
  };
}

const M: Partial<Record<Motif, Hooks>> = {
  punch: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      const x = f.x + Math.cos(ang) * 22;
      const y = f.y - top * 0.5 + Math.sin(ang) * 10;
      // thrust lines behind the fist
      v.fx(EL.TOP, 0.18, (k) => {
        const g = v.g;
        g.globalAlpha = 1 - k;
        g.strokeStyle = p.mid;
        g.lineWidth = 3;
        g.beginPath();
        for (let i = -1; i <= 1; i++) {
          const ox = -Math.sin(ang) * i * 9;
          const oy = Math.cos(ang) * i * 9;
          g.moveTo(x + ox - Math.cos(ang) * (40 - 20 * k), y + oy - Math.sin(ang) * (40 - 20 * k));
          g.lineTo(x + ox + Math.cos(ang) * 10, y + oy + Math.sin(ang) * 10);
        }
        g.stroke();
        g.globalAlpha = 1;
      });
      v.flashOrb(x, y, 18, p.mid, 0.14);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      pow(v, x, y, 20 + o.power * 12, p.mid);
      arcs(v, x - Math.cos(ang) * 6, y - Math.sin(ang) * 6, ang, p.mid, 3, 14, 14, 0.3);
      typeBits(v, x, y, m.type, 8 + o.power * 6, 240, ang, 0.9);
    }),
  },
  kick: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      v.slash(f.x + Math.cos(ang) * 16, f.y - top * 0.25, ang, 30, p.mid, 0.24, 10, Math.cos(ang) < 0, 0, 3);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang, feetY) => {
      v.slash(x, y + 6, ang - Math.PI / 2, 34, p.mid, 0.26, 9, false, 0, 2.6);
      pow(v, x, y - 4, 16 + o.power * 10, p.mid);
      v.ring(x, feetY, 8, 60, 0.35, p.mid, 4, { layer: EL.GROUND });
      v.dust(x, feetY, 5, lighten(p.dark, 0.5), 0.7);
      typeBits(v, x, y, m.type, 8, 200, ang - 0.6, 0.7);
    }),
  },
  bite: {
    impact: impactAdd((v, x, y, m, o, p) => {
      jaws(v, x, y, p, 0.8 + o.power * 0.25);
      v.fx(EL.TOP, 0.01, () => {
        v.flashOrb(x, y, 24, p.edge, 0.2);
        typeBits(v, x, y, m.type, 10, 200);
      }, 0.14);
    }),
  },
  claw: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      v.slash(f.x + Math.cos(ang) * 14, f.y - top * 0.5, ang, 30, p.mid, 0.2, 8, false);
      v.slash(f.x + Math.cos(ang) * 14, f.y - top * 0.5, ang, 26, p.edge, 0.2, 6, true, 0.06);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      claws(v, x, y, ang, p, 3, 56 + o.power * 16);
      typeBits(v, x, y, m.type, 8, 180, ang, 1);
    }),
  },
  blade: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      v.slash(f.x + Math.cos(ang) * 18, f.y - top * 0.5, ang, 44, p.mid, 0.26, 7, false, 0, 2.8);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      const d = ang + Math.PI / 2 + rr(-0.5, 0.5);
      const len = 70 + o.power * 30;
      v.fx(EL.TOP, 0.32, (k) => {
        const e = easeOut(Math.min(1, k * 4));
        const fade = k > 0.4 ? 1 - (k - 0.4) / 0.6 : 1;
        const cx = Math.cos(d) * len * 0.5;
        const cy = Math.sin(d) * len * 0.5;
        for (const [ctx, w, col] of [[v.g, 7, p.edge], [v.main, 2, '#ffffff']] as const) {
          ctx.globalAlpha = fade;
          ctx.strokeStyle = col;
          ctx.lineWidth = w * (1 - k * 0.5);
          ctx.beginPath();
          ctx.moveTo(x - cx, y - cy);
          ctx.lineTo(x - cx + cx * 2 * e, y - cy + cy * 2 * e);
          ctx.stroke();
        }
        v.g.globalAlpha = v.main.globalAlpha = 1;
      });
      v.flashOrb(x, y, 30, p.mid, 0.2, 0.08);
      v.sparks(x, y, 10, p.mid, 320, d + Math.PI / 2, 0.4, 0, 0.3);
      typeBits(v, x, y, m.type, 6, 160, d, 0.3);
    }),
  },
  horn: {
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      // piercing spike that punches through, spiral rings, exit spray
      const L0 = 50 + o.power * 30;
      v.fx(EL.TOP, 0.26, (k) => {
        const e = easeOut(Math.min(1, k * 3));
        const a = 1 - k;
        const tipx = x + Math.cos(ang) * L0 * e;
        const tipy = y + Math.sin(ang) * L0 * e;
        const bx = x - Math.cos(ang) * 30;
        const by = y - Math.sin(ang) * 30;
        const nx = -Math.sin(ang) * 9;
        const ny = Math.cos(ang) * 9;
        for (const [ctx, s, col] of [[v.g, 1.4, p.edge], [v.main, 0.5, '#ffffff']] as const) {
          ctx.globalAlpha = a;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(bx + nx * s, by + ny * s);
          ctx.lineTo(tipx, tipy);
          ctx.lineTo(bx - nx * s, by - ny * s);
          ctx.closePath();
          ctx.fill();
        }
        v.g.globalAlpha = v.main.globalAlpha = 1;
      });
      for (let i = 0; i < 3; i++) {
        const d = 10 + i * 18;
        v.ring(x + Math.cos(ang) * d, y + Math.sin(ang) * d, 4, 22 - i * 4, 0.25, p.mid, 3, { squash: 2.2, delay: i * 0.04 });
      }
      v.sparks(x, y, 12, p.mid, 420, ang, 0.25, 0, 0.3);
      typeBits(v, x + Math.cos(ang) * 20, y + Math.sin(ang) * 20, m.type, 8, 260, ang, 0.4);
    }),
  },
  slam: {
    impact: impactAdd((v, x, y, m, o, p, ang, feetY) => {
      // extras.ts already draws a heavy body-slam for these: only add the type flavour
      if (HEAVY_SLAM.test(m.id)) return typeBits(v, x, y, m.type, 6 + o.power * 4, 200, ang, 1.2);
      pow(v, x, y, 22 + o.power * 14, p.mid, 0.26);
      v.ring(x, y, 10, 60 + o.power * 30, 0.32, p.mid, 8, { squash: 1 });
      v.ring(x, feetY, 10, 90 + o.power * 40, 0.45, p.mid, 6, { layer: EL.GROUND });
      v.dust(x, feetY, 6 + o.power * 4, lighten(p.dark, 0.5), 0.9);
      typeBits(v, x, y, m.type, 8 + o.power * 6, 240, ang, 1.2);
      v.requestShake(4 + o.power * 4);
    }),
  },
  strike: {
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      pow(v, x, y, 14 + o.power * 10, p.mid, 0.2);
      arcs(v, x, y, ang, p.mid, 2, 12, 14, 0.25, 1.4);
      typeBits(v, x, y, m.type, 6 + o.power * 4, 200, ang, 1);
    }),
  },
  wing: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      typeBits(v, f.x, f.y - top * 0.5, 'Flying', 6, 120, ang + Math.PI, 0.8);
      v.slash(f.x, f.y - top * 0.5, ang, 30, p.mid, 0.22, 8);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      v.slash(x, y, ang - 0.6, 30, p.mid, 0.24, 8, false);
      v.slash(x, y, ang + 0.6, 30, p.mid, 0.24, 8, true, 0.05);
      v.emit({ x, y, n: 8 + o.power * 6, shape: S.FEATHER, ramp: ramp('#ffffff', p.mid), speed: [60, 200], dir: ang, spread: 1.2, life: [0.8, 1.3], size: [4, 6], g: 60, drag: 2.5, spin: 4, layer: L.MAIN, flags: F.WOBBLE });
      if (m.type !== 'Flying') typeBits(v, x, y, m.type, 6, 180, ang, 0.8);
    }),
  },
  tail: {
    release: meleeRelease((v, f, _a, p, ang, top) => {
      v.slash(f.x - Math.cos(ang) * 6, f.y - top * 0.3, ang, 48, p.mid, 0.3, 9, Math.cos(ang) < 0, 0, 3.4);
    }),
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      v.slash(x - Math.cos(ang) * 20, y, ang, 44, p.edge, 0.28, 8, false, 0, 3);
      pow(v, x, y, 18 + o.power * 10, p.mid, 0.22, 0.05);
      typeBits(v, x, y, m.type, 10 + o.power * 4, 240, ang, 0.7);
    }),
  },
  spin: {
    release: meleeRelease((v, f, _a, p, _ang, top) => {
      swirl(v, f.x, f.y - top * 0.3, Math.max(30, top * 0.7), p, 0.45, 2);
      swirl(v, f.x, f.y - top * 0.6, Math.max(24, top * 0.55), p, 0.4, 2.5);
    }),
    impact: impactAdd((v, x, y, m, o, p) => {
      swirl(v, x, y, 36 + o.power * 10, p, 0.35, 3);
      // tangential flick-off
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        typeBits(v, x + Math.cos(a) * 20, y + Math.sin(a) * 12, m.type, 2, 220, a + Math.PI / 2, 0.2);
      }
    }),
  },
  multi: {
    impact: impactAdd((v, x, y, m, o, p) => {
      for (let i = 0; i < 4; i++) {
        const ox = rr(-20, 20);
        const oy = rr(-18, 14);
        v.flashOrb(x + ox, y + oy, 14 + o.power * 6, p.mid, 0.16, i * 0.06);
        v.fx(EL.TOP, 0.01, () => typeBits(v, x + ox, y + oy, m.type, 4, 160), i * 0.06);
      }
    }),
  },
  sound: {
    release(fx, f, a, top) {
      const v = fx.v;
      const p = pal(a.move.type);
      const x = f.x + a.ax * 18;
      const y = f.y - top * 0.55;
      soundRings(v, x, y, p.mid, 3, 70, 0.45);
      v.emit({ x, y, n: 6, shape: S.NOTE, ramp: ramp('#ffffff', p.mid), speed: [80, 180], dir: sideAng(a), spread: 0.6, life: [0.6, 0.9], size: [5, 7], drag: 1.5, layer: L.MAIN, flags: F.WOBBLE });
      if (a.move.category === 'Status') {
        // the waves wash over the foe
        v.fx(EL.TOP, 0.01, () => soundRings(v, a.tx, a.ty - 24, p.mid, 2, 50, 0.4), 0.25);
        return true;
      }
      return false;
    },
    impact: impactAdd((v, x, y, m, _o, p) => {
      soundRings(v, x, y, p.mid, 3, 64, 0.4);
      v.emit({ x, y, n: 5, shape: S.NOTE, ramp: ramp('#ffffff', p.mid), speed: [60, 140], life: [0.6, 0.9], size: [5, 7], up: -40, drag: 1.5, layer: L.MAIN, flags: F.WOBBLE });
      typeBits(v, x, y, m.type, 5, 160);
    }),
  },
  pulse: {
    tick(fx, p, dt) {
      if (p.kind !== 'projectile' || p.hit) return false;
      if (rnd() < dt * 14) fx.v.p({ x: p.x, y: p.y, life: 0.4, size: 8, size1: 26, shape: S.RING, ramp: ramp(pal(p.move.type).mid), layer: L.GLOW });
      return false;
    },
    impact: impactAdd((v, x, y, m, o, p) => {
      for (let i = 0; i < 3; i++) v.ring(x, y, 8, 50 + i * 22 + o.power * 20, 0.35 + i * 0.06, i === 1 ? p.edge : p.mid, 6, { squash: 1, delay: i * 0.06 });
      typeBits(v, x, y, m.type, 8, 220);
    }),
  },
  wind: {
    tick(fx, p, dt) {
      if (p.kind !== 'projectile' || p.hit || rnd() > dt * 20) return false;
      fx.v.p({ x: p.x + rr(-10, 10), y: p.y + rr(-10, 10), vx: -p.vx * 0.1, vy: -p.vy * 0.1, vr: 16, life: 0.3, size: 7, shape: S.CRESCENT, ramp: ramp('#ffffff', pal(p.move.type).mid), layer: L.ADD, flags: F.BLOOM });
      return false;
    },
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      for (let i = 0; i < 4; i++) v.slash(x + rr(-10, 10), y + rr(-12, 12), ang + rr(-0.8, 0.8), 22 + i * 4, p.mid, 0.22, 5, i % 2 === 1, i * 0.04);
      v.emit({ x, y, n: 10 + o.power * 6, shape: S.STREAK, ramp: ramp('#ffffff', p.mid), speed: [200, 420], dir: ang, spread: 0.5, life: [0.2, 0.35], size: [2.5, 4], layer: L.ADD, flags: F.STRETCH | F.BLOOM });
      typeBits(v, x, y, m.type, 6, 220, ang, 0.6);
    }),
  },
  bomb: {
    impact: impactAdd((v, x, y, m, o, p, ang, feetY) => {
      boom(v, x, y, feetY, p, o.power);
      typeBits(v, x, y, m.type, 10 + o.power * 6, 260, ang, Math.PI);
    }),
  },
  drain: {
    impact: impactAdd((v, x, y, m, o, p) => {
      // siphon spiral on the target (motes back to the user come from the default impact)
      v.fx(EL.TOP, 0.55, (k, t) => {
        const a = bell(k);
        for (let i = 0; i < 6; i++) {
          const an = t * 9 + (i / 6) * TAU;
          const r = 34 * (1 - k * 0.7);
          v.sprite(v.g, S.SOFT, i % 2 ? p.mid : '#7dffb0', x + Math.cos(an) * r, y + Math.sin(an) * r * 0.6, 5, 0, a);
        }
      });
      typeBits(v, x, y, m.type, 6, 140);
      void o;
    }),
  },
  shot: {
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      v.ring(x, y, 6, 40 + o.power * 24, 0.28, p.mid, 5, { squash: 1 });
      typeBits(v, x, y, m.type, 10 + o.power * 6, 240, ang, 1.2);
    }),
  },
  beam: {
    impact: impactAdd((v, x, y, m, o, p, ang) => {
      // burn-through: a cone spraying out behind the target
      v.sparks(x, y, 10 + o.power * 6, p.mid, 420, ang, 0.35, 0, 0.35);
      v.ring(x, y, 6, 46, 0.3, p.edge, 5, { squash: 1 });
      typeBits(v, x, y, m.type, 6, 260, ang, 0.5);
    }),
  },
  nova: {
    impact: impactAdd((v, x, y, m, o, _p, ang) => {
      typeBits(v, x, y, m.type, 8 + o.power * 4, 200, ang, 1.4);
    }),
  },
  quake: {
    impact: impactAdd((v, x, y, m, o, p, _ang, feetY) => {
      v.debris(x, feetY, 6 + o.power * 4, p.edge, 0.8);
      typeBits(v, x, y, m.type, 4, 160);
    }),
  },
  rain: {
    impact: impactAdd((v, x, y, m, o) => {
      typeBits(v, x, y - 10, m.type, 6 + o.power * 4, 200, -Math.PI / 2, 1.2);
    }),
  },

  // ── status motifs (release on the user / travel to the foe) ──
  buff: {
    release(fx, f, a, top) {
      buffCast(fx.v, f, a.move, top);
      return true;
    },
  },
  screen: {
    release(fx, f, a, top) {
      screenCast(fx.v, f, a, top);
      return true;
    },
  },
  debuff: {
    release(fx, f, a, top) {
      return travelCast(fx, f, a, top, 'debuff');
    },
  },
  hex: {
    release(fx, f, a, top) {
      return travelCast(fx, f, a, top, 'hex');
    },
  },
  utility: {
    release(fx, f, a, top) {
      return travelCast(fx, f, a, top, 'utility');
    },
  },
};

// ───────────────────────── status casts ─────────────────────────

/** Self stat-up, flavoured by type: a column, a helix of type particles, a ground glyph, a type accent. */
function buffCast(v: Vfx, f: Actor, m: MoveInfo, top: number) {
  const p = pal(m.type);
  const shape = TSHAPE[m.type] ?? S.STAR4;
  const cy = f.y - top * 0.5;
  v.pillar(f.x, f.y, 22, top + 50, p.mid, 0.6, 0, 0.2);
  glyphFx(v, f.x, f.y, 46, p.mid, 0.9);
  // helix of type-shaped particles climbing the body
  v.fx(EL.TOP, 0.75, (k, t) => {
    const a = bell(k);
    const R = Math.max(22, top * 0.45);
    for (let i = 0; i < 6; i++) {
      const h = ((i / 6 + k * 1.4) % 1);
      const an = t * 8 + i * 2.1;
      const x = f.x + Math.cos(an) * R;
      const y = f.y + 4 - h * (top + 30) + Math.sin(an) * R * 0.25;
      const ctx = shape === S.ROCK || shape === S.GEAR || shape === S.LEAF || shape === S.FEATHER || shape === S.DROP || shape === S.SHARD || shape === S.BUBBLE ? v.main : v.g;
      v.sprite(ctx, shape, i % 2 ? p.mid : p.edge, x, y, 6, an, a * (Math.sin(an) > 0 ? 1 : 0.55));
    }
  });
  switch (m.type) {
    case 'Fire':
      v.emit({ x: f.x, y: f.y, n: 18, shape: S.FLAME, ramp: ramp(p.core, p.mid, p.edge), speed: [20, 60], r: 30, squash: 0.4, life: [0.4, 0.7], size: [7, 11], g: -260, layer: L.GLOW, flags: F.ORIENT });
      break;
    case 'Electric':
      for (let i = 0; i < 3; i++) {
        const seed = (rnd() * 1e6) | 0;
        const an = rnd() * TAU;
        v.fx(EL.TOP, 0.2, (k, t) => bolt(v.main, v.g, f.x, cy, f.x + Math.cos(an) * 40, cy + Math.sin(an) * 34, { seed: seed + Math.floor(t * 30), color: p.mid, width: 2, depth: 4, branches: 1, alpha: 1 - k }), i * 0.1);
      }
      break;
    case 'Steel':
    case 'Rock':
      // armour plates snap on
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * TAU;
        v.fx(EL.TOP, 0.5, (k) => {
          const e = easeOut(Math.min(1, k * 2.5));
          const r = 70 - 40 * e;
          v.sprite(v.main, S.HEX, p.edge, f.x + Math.cos(an) * r, cy + Math.sin(an) * r * 0.7, 9, 0, 1 - k * 0.6);
        }, i * 0.03);
      }
      break;
    case 'Water':
    case 'Ice':
      v.emit({ x: f.x, y: f.y, n: 14, shape: m.type === 'Ice' ? S.FLAKE : S.BUBBLE, ramp: ramp('#ffffff', p.mid), speed: [10, 40], r: 30, squash: 0.5, life: [0.6, 1], size: [3, 6], up: -80, drag: 1, layer: L.MAIN });
      break;
    case 'Psychic':
    case 'Ghost':
    case 'Dark':
      v.ring(f.x, cy, 70, 10, 0.5, p.mid, 4, { squash: 1, ease: (k) => k });
      v.ring(f.x, cy, 90, 10, 0.55, p.edge, 3, { squash: 1, ease: (k) => k, delay: 0.1 });
      break;
    case 'Fighting':
    case 'Normal':
    case 'Dragon':
      v.ring(f.x, f.y, 10, 80, 0.4, p.mid, 6, { layer: EL.GROUND });
      v.dust(f.x, f.y, 6, '#d8d0c0', 0.8);
      break;
    default:
      v.emit({ x: f.x, y: cy, n: 16, shape: S.MOTE, ramp: ramp(p.core, p.mid), speed: [5, 30], r: 26, life: [0.6, 1], size: [2.5, 4], up: -80, layer: L.GLOW, flags: F.FADEIN });
  }
}

/** Screens / guards: translucent panes snap up in front of the user. */
function screenCast(v: Vfx, f: Actor, a: ActionLike, top: number) {
  const p = pal(a.move.type);
  const col = a.move.id === 'lightscreen' ? '#ffd86a' : a.move.id === 'reflect' ? '#8ad8ff' : a.move.id === 'auroraveil' ? '#c4f6ff' : p.mid;
  const dir = a.ax >= 0 ? 1 : -1;
  const H = top + 30;
  for (let i = -1; i <= 1; i++) {
    v.fx(EL.TOP, 0.9, (k, t) => {
      const e = easeOut(Math.min(1, k * 4));
      const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      const x = f.x + dir * (34 + Math.abs(i) * -4);
      const y = f.y + i * 22;
      const h = H * e;
      const m = v.main;
      m.save();
      m.globalAlpha = 0.25 * fade;
      m.fillStyle = col;
      m.beginPath();
      m.moveTo(x - 4, y);
      m.lineTo(x + 4, y - 6);
      m.lineTo(x + 4, y - 6 - h);
      m.lineTo(x - 4, y - h);
      m.closePath();
      m.fill();
      m.globalAlpha = 0.9 * fade;
      m.strokeStyle = '#ffffff';
      m.lineWidth = 1.2;
      m.stroke();
      m.restore();
      v.sprite(v.g, S.GLOW, col, x, y - h * 0.5, h * 0.5, 0, 0.35 * fade, 0.3, 1);
      // shimmer running up the pane
      const sy = y - ((t * 1.6 + (i + 1) * 0.3) % 1) * h;
      v.sprite(v.g, S.SOFT, '#ffffff', x, sy, 6, 0, 0.8 * fade);
    }, (i + 1) * 0.05);
  }
  v.ring(f.x, f.y, 10, 70, 0.4, col, 4, { layer: EL.GROUND });
}

/** A status move that targets the foe: a type-shaped emissary travels over, then a type flourish lands. */
/** Field moves that MoveFx.fieldCast already draws bespoke. */
const FIELD_BESPOKE = /^(willowisp|thunderwave|glare|nuzzle|leechseed|toxic)$|powder|spore/;

function travelCast(fx: MoveFx, f: Actor, a: ActionLike, top: number, kind: 'debuff' | 'hex' | 'utility') {
  if (FIELD_BESPOKE.test(a.move.id)) return false;
  const v = fx.v;
  const m = a.move;
  const p = pal(m.type);
  const shape = TSHAPE[m.type] ?? S.STAR4;
  const sx = f.x;
  const sy = f.y - top * 0.5;
  const tx = a.tx;
  const ty = a.ty - 24;
  const life = kind === 'hex' ? 0.55 : 0.4;
  const n = kind === 'hex' ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const ph = (i / n) * TAU;
    v.fx(EL.TOP, life, (k, t) => {
      const e = easeOut(k);
      const wob = kind === 'hex' ? 14 : 0;
      const x = sx + (tx - sx) * e + Math.cos(t * 12 + ph) * wob;
      const y = sy + (ty - sy) * e - Math.sin(k * Math.PI) * (kind === 'utility' ? 50 : 26) + Math.sin(t * 12 + ph) * wob * 0.6;
      v.sprite(v.g, S.GLOW, p.mid, x, y, 16, 0, 0.9);
      v.sprite(shape === S.STREAK || shape === S.RING || shape === S.CRESCENT || shape === S.HEART || shape === S.STAR4 || shape === S.SCALE ? v.g : v.main, shape, p.mid, x, y, 8, t * 6, 1);
      v.sprite(v.main, S.SOFT, '#ffffff', x, y, 3);
    }, i * 0.05);
  }
  v.fx(EL.TOP, 0.01, () => {
    if (kind === 'debuff') {
      for (let i = 0; i < 3; i++) v.ring(tx, ty, 50, 8, 0.35, p.mid, 4, { squash: 0.8, ease: (k) => k, delay: i * 0.07 });
      typeBits(v, tx, ty, m.type, 8, 120, Math.PI / 2, 0.8);
    } else if (kind === 'hex') {
      glyphFx(v, tx, a.ty, 40, p.mid, 0.8);
      v.fx(EL.TOP, 0.7, (k, t) => {
        const al = bell(k);
        for (let j = 0; j < 4; j++) {
          const an = t * 7 + (j / 4) * TAU;
          v.sprite(v.g, shape === S.STREAK ? S.STAR4 : shape, p.mid, tx + Math.cos(an) * 26, ty - 10 + Math.sin(an) * 10, 7, an, al);
        }
      });
      v.flashOrb(tx, ty, 26, p.mid, 0.25);
    } else {
      v.flashOrb(tx, ty, 30, p.mid, 0.25);
      typeBits(v, tx, ty, m.type, 10, 160);
      v.ring(tx, ty, 6, 50, 0.3, p.mid, 4, { squash: 1 });
    }
  }, life);
  return true;
}

// ───────────────────────── big-move wrapper ─────────────────────────

const BIG: Hooks = {
  release(fx, f, a, top) {
    const v = fx.v;
    const p = pal(a.move.type);
    // speed lines are saved for the landing (bigBeat) so attempts and misses stay at sprite scale
    v.ring(f.x, f.y, 10, 110, 0.4, p.mid, 6, { layer: EL.GROUND });
    return false;
  },
  impact(fx, x, y, m, o) {
    bigBeat(fx.v, x, y, pal(m.type), o.power);
    return false;
  },
};

/** Motif hooks for a move (plus the big-move beat for "main powerful" moves). */
export function motifSig(m: MoveInfo): Signature | undefined {
  const base = M[motifOf(m)];
  if (!isBig(m)) return base;
  return chain(BIG, base);
}

/** Run `a`'s hook first; if it returns true the hook is handled, otherwise `b` runs. */
export function chain(a: Signature | undefined, b: Signature | undefined): Signature | undefined {
  if (!a) return b;
  if (!b) return a;
  type AnyHook = (...args: unknown[]) => boolean | void;
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const ha = (a as Record<string, unknown>)[k] as AnyHook | undefined;
    const hb = (b as Record<string, unknown>)[k] as AnyHook | undefined;
    out[k] = ha && hb ? (...args: unknown[]) => !!(ha(...args) || hb(...args)) : (ha ?? hb);
  }
  return out as Signature;
}

/** Debug helper: list motif counts for a set of moves. */
export function motifTable(moves: MoveInfo[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const m of moves) {
    const k = motifOf(m);
    t[k] = (t[k] ?? 0) + 1;
  }
  return t;
}

