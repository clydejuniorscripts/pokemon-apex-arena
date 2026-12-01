// Real-time 6v6 battle simulation. Headless: no DOM, no rendering.
// The renderer reads fighters/projectiles every frame; one-shot things go out as BattleEvents.

import type {
  AnimKey, BattleEvent, BoostId, Dir8, MoveInfo, PokemonSet, Side, SpeciesInfo, Stats, StatusId, TypeName, WeatherId,
} from '../types';
import { calcStats, getMove, getSpecies, typeEffectiveness } from '../data/dex';
import { FLOOR, SEND_OUT_POS, TRAINER_POS, clampToFloor } from './arena';
import { Rng, toId } from './rng';
import { PI, datan2, dcos, dhypot, dsin } from './dmath';

/** HP and damage are scaled up so numbers read like the videos (~1000-1500 HP). */
export const HP_MULT = 4;
/** Damage is softened so each Pokémon survives a few exchanges in real time. */
export const DMG_SCALE = 0.6;
/** Real seconds that count as one "turn" for weather, status and residual effects. */
export const TURN = 3;
const WEATHER_TURNS = 8;
const BODY_R = 24;

export type Phase = 'pending' | 'entering' | 'mega' | 'idle' | 'acting' | 'recharge' | 'asleep' | 'frozen' | 'fainted' | 'gone';

const PHASE_CODE: Record<Phase, number> = {
  pending: 1, entering: 2, mega: 3, idle: 4, acting: 5, recharge: 6, asleep: 7, frozen: 8, fainted: 9, gone: 10,
};

export interface AnimState {
  key: AnimKey;
  /** sim time the anim started */
  start: number;
  loop: boolean;
  /** If set, the renderer time-stretches the sheet so its HitFrame lands at start+hitAt and it ends at start+dur. */
  dur?: number;
  hitAt?: number;
}

export interface Action {
  move: MoveInfo;
  stage: 'charge' | 'approach' | 'windup' | 'release' | 'recover';
  t: number;
  windup: number;
  recover: number;
  hitsLeft: number;
  hitTimer: number;
  /** Aim direction (unit vector) locked when the windup starts — beams/melee/projectiles fire along it. */
  ax: number;
  ay: number;
  /** Locked ground target for 'rain' moves. */
  tx: number;
  ty: number;
}

export interface PlayerInput {
  /** movement vector, -1..1 */
  mx: number;
  my: number;
  /** queued move slot 0-3, consumed by the sim */
  move: number | null;
  dodge: boolean;
  /** -1 / +1 to cycle the active Pokémon, consumed by the sim */
  switchDir: number;
}

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Random arena events that transform the battlefield mid-match (seeded → replays stay exact). */
export type ArenaEventKind = 'flood' | 'eruption' | 'freeze' | 'storm' | 'meteor' | 'overgrowth';
export const ARENA_EVENT_KINDS: ArenaEventKind[] = ['flood', 'eruption', 'freeze', 'storm', 'meteor', 'overgrowth'];

export interface Raft {
  x: number;
  y: number;
  r: number;
}

export interface ArenaEventState {
  kind: ArenaEventKind;
  /** 'warn' = transition playing (no gameplay effect yet), 'active', 'ending' = transition back */
  phase: 'warn' | 'active' | 'ending';
  startAt: number;
  activeAt: number;
  endAt: number;
  rafts: Raft[];
}

/** A telegraphed strike on the floor (lava geyser, lightning bolt, meteor). */
export interface Hazard {
  id: number;
  kind: 'geyser' | 'bolt' | 'meteor';
  x: number;
  y: number;
  r: number;
  /** sim time it strikes */
  at: number;
  done: boolean;
}

const EVENT_TYPE: Record<ArenaEventKind, TypeName> = {
  flood: 'Water', eruption: 'Fire', freeze: 'Ice', storm: 'Electric', meteor: 'Rock', overgrowth: 'Grass',
};
const EVENT_TEXT: Record<ArenaEventKind, [string, string]> = {
  flood: ['The arena floor is opening — it\'s flooding!', 'The water drains away.'],
  eruption: ['The ground rumbles — lava bursts through the floor!', 'The lava cools and hardens.'],
  freeze: ['A freezing gale turns the arena into an ice rink!', 'The ice melts away.'],
  storm: ['Storm clouds gather — lightning crackles overhead!', 'The storm passes.'],
  meteor: ['The sky darkens — meteors are falling!', 'The meteor shower ends.'],
  overgrowth: ['Vines and grass burst across the arena!', 'The overgrowth withers back.'],
};
const HAZARD_NAME = { geyser: 'Lava Geyser', bolt: 'Lightning Strike', meteor: 'Meteor' } as const;

/**
 * One recorded change of the human player's input, applied at the start of sim step `tick`:
 * [tick, mx, my, move (-1 = none, 0-3), dodge (0/1), switchDir (-1/0/1)]. mx/my are quantised to 1/100.
 * The sim is deterministic, so seed + teams + this log replays a battle exactly (server-side win checks).
 */
export type InputFrame = [number, number, number, number, number, number];

/** Per-move cooldown (s) and PP, derived from power so big moves are rarer. */
export function moveCooldown(m: MoveInfo): number {
  if (m.category === 'Status') return m.heal ? 7 : 5;
  let cd = 1.1 + (m.basePower || 60) / 55;
  if (m.priority > 0) cd = 1.4;
  if (m.recharge) cd += 1.5;
  return Math.min(5.5, cd);
}
export function movePP(m: MoveInfo): number {
  if (m.category === 'Status') return 10;
  const bp = m.basePower || 60;
  return bp >= 120 ? 5 : bp >= 95 ? 10 : bp >= 70 ? 15 : 20;
}

export interface Fighter {
  uid: number;
  side: Side;
  slot: number;
  set: PokemonSet;
  species: SpeciesInfo;
  name: string;
  types: TypeName[];
  ability: string; // id
  abilityName: string;
  item: string; // id
  stats: Stats;
  maxHp: number;
  hp: number;
  boosts: Record<BoostId, number>;
  status: StatusId | null;
  statusT: number;
  toxicN: number;
  seeded: boolean;
  flashFire: boolean;
  phase: Phase;
  phaseT: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Dir8;
  anim: AnimState;
  action: Action | null;
  cooldown: number;
  moveCd: Record<string, number>;
  orbit: number;
  orbitDir: 1 | -1;
  protectT: number;
  pp: Record<string, number>;
  dodgeT: number;
  dodgeCd: number;
  dodgeVx: number;
  dodgeVy: number;
  controlled: boolean;
  /** last facing as a unit vector (player aim) */
  aimX: number;
  aimY: number;
  /** ids of threats the AI already reacted to */
  seenThreats: Set<number>;
  /** last time it took a hit, for hit-flash */
  hurtAt: number;
  koAt: number;
  /** Mega forme this fighter will turn into mid-battle (starts in base forme) */
  megaTo: SpeciesInfo | null;
}

export interface Projectile {
  id: number;
  kind: 'projectile' | 'beam' | 'aoe' | 'rain';
  move: MoveInfo;
  owner: Fighter;
  target: Fighter;
  x: number;
  y: number;
  /** origin, for beams */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  hit: boolean;
  radius: number;
  delay: number;
}

const BOOST_NAMES: Record<BoostId, string> = {
  atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', accuracy: 'accuracy', evasion: 'evasiveness',
};
const WEATHER_TEXT: Record<Exclude<WeatherId, null>, string> = {
  sun: 'The sunlight turned harsh!', rain: 'It started to rain!', sand: 'A sandstorm kicked up!', snow: 'It started to snow!',
};
const PROTECT = new Set(['protect', 'detect', 'kingsshield', 'spikyshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'obstruct']);
const SELF_KO = new Set(['explosion', 'selfdestruct', 'mistyexplosion', 'memento', 'finalgambit', 'healingwish', 'lunardance']);
const SOUND_IMMUNE = new Set(['soundproof']);
const INTIM_BLOCK = new Set(['clearbody', 'whitesmoke', 'hypercutter', 'innerfocus', 'oblivious', 'owntempo', 'scrappy', 'fullmetalbody', 'mirrorarmor', 'guarddog']);
const WEATHER_ABIL: Record<string, Exclude<WeatherId, null>> = {
  drought: 'sun', drizzle: 'rain', sandstream: 'sand', snowwarning: 'snow', orichalcumpulse: 'sun', desolateland: 'sun', primordialsea: 'rain',
};
const PINCH: Record<string, TypeName> = { blaze: 'Fire', torrent: 'Water', overgrow: 'Grass', swarm: 'Bug' };

const stageMult = (n: number) => (n >= 0 ? (2 + n) / 2 : 2 / (2 - n));
const accMult = (n: number) => (n >= 0 ? (3 + n) / 3 : 3 / (3 - n));

export function dirFromVec(dx: number, dy: number): Dir8 {
  const k = Math.round((datan2(dy, dx) * 180) / PI / 45);
  return ((((10 - k) % 8) + 8) % 8) as Dir8;
}

export interface BattleOptions {
  seed: number;
  teams: [PokemonSet[], PokemonSet[]];
  names?: [string, string];
  /** side controlled by the local human, if any (HUD / camera perspective) */
  playerSide?: Side | null;
  /** every human-controlled side (online PvP: [0, 1]); default [playerSide] */
  humans?: Side[];
  difficulty?: Difficulty;
  /** replay a recorded human input log instead of reading live input (playerSide's log) */
  replay?: InputFrame[];
  /** per-side input logs to play from (online lockstep: the driver keeps appending with feed()) */
  replays?: [InputFrame[] | null, InputFrame[] | null];
  /** random arena events (flood, eruption, …); default on */
  arenaEvents?: boolean;
}

/** CPU skill vs a human. AI-vs-AI (Watch, Studio, the homepage demo) keeps AI_VS_AI so those battles look as before. */
interface AiSkill {
  /** chance to dodge each incoming attack it notices */
  dodge: number;
  /** aim wobble in radians (±) */
  aim: number;
  /** multiplier on the pause between moves */
  think: number;
}
const AI_SKILL: Record<Difficulty, AiSkill> = {
  easy: { dodge: 0.08, aim: 0.28, think: 1.35 },
  normal: { dodge: 0.2, aim: 0.15, think: 1.15 },
  hard: { dodge: 0.45, aim: 0.05, think: 1.05 },
};
const AI_VS_AI: AiSkill = { dodge: 0.3, aim: 0.1, think: 1 };

export class Battle {
  time = 0;
  rng: Rng;
  teams: [Fighter[], Fighter[]];
  active: [Fighter | null, Fighter | null] = [null, null];
  projs: Projectile[] = [];
  events: BattleEvent[] = [];
  weather: WeatherId = null;
  weatherTurns = 0;
  over = false;
  winner: Side | null = null;
  names: [string, string];
  playerSide: Side | null;
  /** human-controlled sides */
  humans: Side[];
  difficulty: Difficulty;
  /** live input per side (only human sides are read) */
  inputs: [PlayerInput, PlayerInput] = [
    { mx: 0, my: 0, move: null, dodge: false, switchDir: 0 },
    { mx: 0, my: 0, move: null, dodge: false, switchDir: 0 },
  ];
  /** switch cooldown per side */
  switchCds: [number, number] = [0, 0];
  /** stats for the results screen */
  dealt: Map<number, number> = new Map();
  kos: Map<number, number> = new Map();
  private turnT = 0;
  /** current arena event (null between events) */
  arenaEvent: ArenaEventState | null = null;
  hazards: Hazard[] = [];
  private eventsOn = true;
  private nextEventAt = 0;
  private lastEventKind: ArenaEventKind | null = null;
  private nextHazardAt = 0;
  /** sim steps taken (input log timebase) */
  tick = 0;
  /** recorded input changes per side (empty in watch mode / for sides played from a log) */
  inputLogs: [InputFrame[], InputFrame[]] = [[], []];
  private replayLogs: [InputFrame[] | null, InputFrame[] | null] = [null, null];
  private replayIdx: [number, number] = [0, 0];
  private lastRec: [string, string] = ['', ''];
  private uid = 1;
  private pendingSend: { side: Side; at: number; slot?: number }[] = [];

  constructor(opts: BattleOptions) {
    this.rng = new Rng(opts.seed);
    this.names = opts.names ?? ['Player', 'Rival'];
    this.playerSide = opts.playerSide ?? null;
    this.humans = opts.humans ?? (this.playerSide === null ? [] : [this.playerSide]);
    this.difficulty = opts.difficulty ?? 'normal';
    if (opts.replays) this.replayLogs = [opts.replays[0], opts.replays[1]];
    if (opts.replay && this.playerSide !== null) this.replayLogs[this.playerSide] = opts.replay;
    this.eventsOn = opts.arenaEvents ?? true;
    this.nextEventAt = 32 + this.rng.range(0, 20);
    this.teams = [
      opts.teams[0].map((s, i) => this.makeFighter(s, 0, i)),
      opts.teams[1].map((s, i) => this.makeFighter(s, 1, i)),
    ];
    this.pendingSend.push({ side: 0, at: 0.35 }, { side: 1, at: 0.35 });
  }

  private get aiDifficulty(): Difficulty {
    return this.humans.length === 0 ? 'normal' : this.difficulty;
  }

  private get aiSkill(): AiSkill {
    return this.humans.length === 0 ? AI_VS_AI : AI_SKILL[this.difficulty];
  }

  /** The local player's input (play mode). */
  get input(): PlayerInput {
    return this.inputs[this.playerSide ?? 0];
  }
  /** The local player's recorded input log (play mode → server verification). */
  get inputLog(): InputFrame[] {
    return this.inputLogs[this.playerSide ?? 0];
  }
  /** The local player's switch cooldown (HUD). */
  get switchCd(): number {
    return this.switchCds[this.playerSide ?? 0];
  }

  /** Online lockstep: append frames to a side's replay log (ticks must be > the current tick and ascending). */
  feed(side: Side, frames: readonly InputFrame[]) {
    const log = (this.replayLogs[side] ??= []);
    for (const fr of frames) log.push(fr);
  }

  /**
   * 32-bit hash of the gameplay state (exact float bits), for lockstep desync checks. Two clients that have
   * stepped the same battle to the same tick must get the same value.
   */
  stateHash(): number {
    const buf = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    const mixU = (u: number) => {
      h ^= u >>> 0;
      h = Math.imul(h, 0x01000193);
    };
    const mixF = (x: number) => {
      buf.setFloat64(0, x);
      mixU(buf.getUint32(0));
      mixU(buf.getUint32(4));
    };
    mixU(this.tick);
    mixU(this.rng.state);
    for (const team of this.teams) {
      for (const f of team) {
        mixF(f.hp);
        mixF(f.x);
        mixF(f.y);
        mixF(f.cooldown);
        mixU(PHASE_CODE[f.phase]);
        mixU(f.action ? 1 + f.action.hitsLeft : 0);
      }
    }
    mixU((this.active[0]?.slot ?? 99) * 256 + (this.active[1]?.slot ?? 99));
    mixU(this.projs.length);
    mixU(this.over ? 1 + (this.winner ?? 2) : 0);
    return h >>> 0;
  }

  // ───────────────────────── setup ─────────────────────────

  private makeFighter(set: PokemonSet, side: Side, slot: number): Fighter {
    let species = getSpecies(set.species) ?? getSpecies('pikachu')!;
    // Megas start in their base forme and Mega Evolve mid-battle (like the series' finales).
    let megaTo: SpeciesInfo | null = null;
    let ability = set.ability;
    if (species.isMega) {
      const base = getSpecies(species.baseSpecies);
      if (base && !base.isMega) {
        megaTo = species;
        species = base;
        ability = base.abilities[0] ?? set.ability;
      }
    } else if (set.item) {
      // base forme holding its Mega Stone (SoulGold trainers) → Mega Evolves mid-battle
      const item = toId(set.item);
      for (const suf of ['mega', 'megax', 'megay', 'megaz']) {
        const m = getSpecies(species.id + suf) as (SpeciesInfo & { requiredItem?: string }) | undefined;
        if (m?.isMega && toId(m.requiredItem) === item) {
          megaTo = m;
          break;
        }
      }
    }
    const stats = calcStats(species, set.level, set.nature, set.evs, set.ivs);
    const maxHp = stats.hp * HP_MULT;
    const t = TRAINER_POS[side];
    const pp: Record<string, number> = {};
    for (const id of set.moves) {
      const m = getMove(id);
      if (m) pp[m.id] = movePP(m);
    }
    return {
      pp, dodgeT: 0, dodgeCd: 0, dodgeVx: 0, dodgeVy: 0,
      controlled: this.humans.includes(side),
      aimX: side === 0 ? 1 : -1, aimY: 0, seenThreats: new Set(),
      uid: this.uid++, side, slot, set, species,
      name: set.name || species.name,
      types: [...species.types],
      ability: toId(ability), abilityName: ability, megaTo,
      item: toId(set.item),
      stats, maxHp, hp: maxHp,
      boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0 },
      status: null, statusT: 0, toxicN: 0, seeded: false, flashFire: false,
      phase: 'pending', phaseT: 0,
      x: t.x, y: t.y, vx: 0, vy: 0, facing: side === 0 ? 2 : 6,
      anim: { key: 'Idle', start: 0, loop: true },
      action: null, cooldown: 0, moveCd: {},
      orbit: side === 0 ? PI : 0, orbitDir: 1, protectT: 0, hurtAt: -9, koAt: -9,
    };
  }

  remaining(side: Side) {
    return this.teams[side].filter((f) => f.hp > 0).length;
  }

  private emit(e: BattleEvent) {
    this.events.push(e);
  }
  private text(text: string, side?: Side) {
    this.emit({ t: 'text', text, side });
  }
  drain(): BattleEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ───────────────────────── main loop ─────────────────────────

  step(dt: number) {
    if (this.over) return;
    for (const s of this.humans) this.syncInput(s);
    this.tick++;
    this.time += dt;

    for (let i = this.pendingSend.length - 1; i >= 0; i--) {
      const p = this.pendingSend[i];
      if (this.time >= p.at) {
        this.pendingSend.splice(i, 1);
        this.sendOut(p.side, p.slot);
      }
    }
    this.switchCds[0] -= dt;
    this.switchCds[1] -= dt;
    for (const s of this.humans) {
      if (this.inputs[s].switchDir) {
        this.trySwitch(s, this.inputs[s].switchDir);
        this.inputs[s].switchDir = 0;
      }
    }

    for (const f of this.active) if (f) this.updateFighter(f, dt);
    this.separate();
    this.updateProjectiles(dt);
    if (this.eventsOn) this.updateArenaEvent();

    this.turnT += dt;
    if (this.turnT >= TURN) {
      this.turnT -= TURN;
      this.residual();
    }
  }

  /** Human switch: recall the active Pokémon and send the next living one in `dir` order. */
  trySwitch(side: Side, dir: number) {
    const cur = this.active[side];
    if (!cur || this.switchCds[side] > 0 || this.over) return;
    if (cur.phase !== 'idle' && cur.phase !== 'acting') return;
    const team = this.teams[side];
    const n = team.length;
    for (let k = 1; k < n; k++) {
      const cand: Fighter = team[(((cur.slot + dir * k) % n) + n) % n];
      if (cand.hp > 0 && cand !== cur) {
        cur.phase = 'gone';
        cur.action = null;
        this.emit({ t: 'recall', side, slot: cur.slot });
        this.text(`${cur.name}, come back!`, side);
        for (const p of this.projs) if (p.target === cur) p.hit = true;
        this.pendingSend.push({ side, at: this.time + 0.55, slot: cand.slot });
        this.switchCds[side] = 3;
        return;
      }
    }
  }

  /** Apply replayed input for this tick, or record live input changes, with quantised sticks. */
  private syncInput(side: Side) {
    const inp = this.inputs[side];
    const log = this.replayLogs[side];
    if (log) {
      while (this.replayIdx[side] < log.length && log[this.replayIdx[side]][0] <= this.tick) {
        const [, mx, my, mv, dg, sw] = log[this.replayIdx[side]++];
        inp.mx = mx;
        inp.my = my;
        inp.move = mv >= 0 ? mv : null;
        inp.dodge = dg === 1;
        inp.switchDir = sw;
      }
      return;
    }
    inp.mx = Math.round(Math.max(-1, Math.min(1, inp.mx)) * 100) / 100;
    inp.my = Math.round(Math.max(-1, Math.min(1, inp.my)) * 100) / 100;
    const mv = inp.move ?? -1;
    const dg = inp.dodge ? 1 : 0;
    const sw = Math.sign(inp.switchDir);
    const key = `${inp.mx},${inp.my}`;
    if (key !== this.lastRec[side] || mv >= 0 || dg || sw) {
      this.inputLogs[side].push([this.tick, inp.mx, inp.my, mv, dg, sw]);
      this.lastRec[side] = key;
    }
  }

  /** Arena-event scheduler + hazard resolution (all from the seeded RNG). */
  private updateArenaEvent() {
    const t = this.time;
    const ev = this.arenaEvent;
    if (!ev) {
      if (t >= this.nextEventAt && this.active[0] && this.active[1]) this.startArenaEvent();
    } else if (ev.phase === 'warn' && t >= ev.activeAt) {
      ev.phase = 'active';
      this.emit({ t: 'arena', kind: ev.kind, state: 'active', rafts: ev.rafts });
      this.nextHazardAt = t + 1;
    } else if (ev.phase === 'active' && t >= ev.endAt) {
      ev.phase = 'ending';
      this.emit({ t: 'arena', kind: ev.kind, state: 'ending', rafts: ev.rafts });
      this.text(EVENT_TEXT[ev.kind][1]);
    } else if (ev.phase === 'ending' && t >= ev.endAt + 2.2) {
      this.emit({ t: 'arena', kind: ev.kind, state: 'end', rafts: ev.rafts });
      this.arenaEvent = null;
      this.hazards = [];
      this.nextEventAt = t + 30 + this.rng.range(0, 22);
    }
    // telegraphed strikes during eruption / storm / meteor shower
    const cur = this.arenaEvent;
    if (cur?.phase === 'active' && (cur.kind === 'eruption' || cur.kind === 'storm' || cur.kind === 'meteor') && t >= this.nextHazardAt) {
      const kind = cur.kind === 'eruption' ? 'geyser' : cur.kind === 'storm' ? 'bolt' : 'meteor';
      const targets = this.active.filter((f): f is Fighter => !!f && f.hp > 0 && f.phase !== 'gone' && f.phase !== 'pending');
      const near = targets.length ? this.rng.pick(targets) : null;
      const x = near ? near.x + this.rng.range(-70, 70) : this.rng.range(FLOOR.x0 + 80, FLOOR.x1 - 80);
      const y = near ? near.y + this.rng.range(-50, 50) : this.rng.range(FLOOR.y0 + 80, FLOOR.y1 - 40);
      const h: Hazard = { id: this.uid++, kind, x, y, r: kind === 'meteor' ? 66 : 58, at: t + (kind === 'bolt' ? 1.0 : 1.25), done: false };
      this.hazards.push(h);
      this.emit({ t: 'hazard', kind, x, y, r: h.r, at: h.at });
      this.nextHazardAt = t + (kind === 'bolt' ? 1.3 : 1.6) + this.rng.range(0, 0.5);
    }
    for (const h of this.hazards) {
      if (h.done || t < h.at) continue;
      h.done = true;
      this.emit({ t: 'hazardHit', kind: h.kind, x: h.x, y: h.y, r: h.r });
      for (const f of this.active) {
        if (!f || f.hp <= 0 || f.phase === 'gone' || f.phase === 'pending' || f.phase === 'entering' || f.dodgeT > 0) continue;
        if (dhypot(f.x - h.x, (f.y - h.y) / 0.6) > h.r) continue;
        if (h.kind === 'geyser' && f.types.includes('Fire')) continue;
        if (h.kind === 'bolt' && (f.types.includes('Ground') || f.ability === 'lightningrod' || f.ability === 'voltabsorb')) continue;
        const frac = h.kind === 'meteor' ? (f.types.includes('Rock') || f.types.includes('Steel') ? 1 / 16 : 1 / 8) : h.kind === 'bolt' ? 1 / 9 : 1 / 10;
        this.damageRaw(f, f.maxHp * frac, HAZARD_NAME[h.kind]);
        if (f.hp > 0 && h.kind === 'geyser' && this.rng.chance(25)) this.tryStatus(f, 'brn');
        if (f.hp > 0 && h.kind === 'bolt' && this.rng.chance(25)) this.tryStatus(f, 'par');
      }
    }
    this.hazards = this.hazards.filter((h) => !h.done || t - h.at < 1);
  }

  private startArenaEvent() {
    const pool = ARENA_EVENT_KINDS.filter((k) => k !== this.lastEventKind);
    const kind = this.rng.pick(pool);
    this.lastEventKind = kind;
    const t = this.time;
    const rafts: Raft[] = [];
    if (kind === 'flood') {
      // floating platforms spread across the pool (never overlapping)
      const cx = (FLOOR.x0 + FLOOR.x1) / 2;
      const cy = (FLOOR.y0 + FLOOR.y1) / 2;
      const spots = [[0, 0], [-300, -110], [300, -110], [-300, 120], [300, 120], [0, -150], [0, 150]];
      for (const [ox, oy] of spots) rafts.push({ x: cx + ox + this.rng.range(-30, 30), y: cy + oy + this.rng.range(-15, 15), r: 52 + this.rng.range(0, 14) });
    }
    this.arenaEvent = { kind, phase: 'warn', startAt: t, activeAt: t + 2.6, endAt: t + 2.6 + 22 + this.rng.range(0, 8), rafts };
    this.emit({ t: 'arena', kind, state: 'warn', rafts });
    this.text(EVENT_TEXT[kind][0]);
  }

  private eventDamageMod(m: MoveInfo): number {
    const ev = this.arenaEvent;
    if (!ev || ev.phase !== 'active') return 1;
    if (m.type === EVENT_TYPE[ev.kind]) return 1.3;
    if (ev.kind === 'flood') return m.type === 'Fire' ? 0.6 : m.type === 'Electric' ? 1.2 : 1;
    if (ev.kind === 'eruption') return m.type === 'Water' ? 0.8 : m.type === 'Ice' ? 0.7 : 1;
    if (ev.kind === 'freeze') return m.type === 'Fire' ? 0.8 : 1;
    return 1;
  }

  private sendOut(side: Side, slot?: number) {
    const next = slot !== undefined && this.teams[side][slot].hp > 0 ? this.teams[side][slot] : this.teams[side].find((f) => f.hp > 0);
    if (!next) return;
    next.dodgeT = 0;
    next.action = null;
    const p = SEND_OUT_POS[side];
    next.x = p.x;
    next.y = p.y + this.rng.range(-60, 60);
    next.phase = 'entering';
    next.phaseT = 0;
    next.cooldown = this.rng.range(0.5, 1.0);
    next.boosts = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0 };
    next.facing = side === 0 ? 2 : 6;
    next.anim = { key: 'Idle', start: this.time, loop: true };
    this.active[side] = next;
    this.emit({ t: 'sendOut', side, slot: next.slot, x: next.x, y: next.y });
  }

  /** Mid-battle Mega Evolution: swap to the mega forme, keep HP %, trigger its ability. */
  megaEvolve(f: Fighter) {
    const to = f.megaTo;
    if (!to || f.hp <= 0 || (f.phase !== 'idle' && f.phase !== 'acting')) return;
    const from = f.species;
    const hpFrac = f.hp / f.maxHp;
    f.megaTo = null;
    f.species = to;
    f.types = [...to.types];
    f.stats = calcStats(to, f.set.level, f.set.nature, f.set.evs, f.set.ivs);
    f.maxHp = f.stats.hp * HP_MULT;
    f.hp = Math.max(1, Math.round(f.maxHp * hpFrac));
    const megaAbility = getSpecies(f.set.species)?.isMega ? f.set.ability || to.abilities[0] : to.abilities[0] ?? f.set.ability;
    f.ability = toId(megaAbility);
    f.abilityName = megaAbility;
    const suffix = to.forme.replace(/^Mega-?/i, '').trim();
    const baseName = f.set.name || from.name;
    f.name = `Mega ${baseName}${suffix ? ' ' + suffix : ''}`;
    f.action = null;
    f.phase = 'mega';
    f.phaseT = 0;
    this.emit({ t: 'mega', side: f.side, slot: f.slot, from: from.id, to: to.id });
    this.text(`${baseName} has Mega Evolved into ${f.name}!`, f.side);
  }

  private onEntered(f: Fighter) {
    const foe = this.opponentOnField(f);
    // grace: the opponent can't strike the instant a newcomer lands
    if (foe && !foe.controlled && foe.phase === 'idle') foe.cooldown = Math.max(foe.cooldown, 0.6);
    const w = WEATHER_ABIL[f.ability];
    if (w) {
      this.emit({ t: 'ability', side: f.side, ability: f.abilityName });
      this.setWeather(w);
    }
    if (f.ability === 'intimidate' && foe && foe.phase !== 'fainted') {
      this.emit({ t: 'ability', side: f.side, ability: 'Intimidate' });
      if (INTIM_BLOCK.has(foe.ability)) {
        this.emit({ t: 'ability', side: foe.side, ability: foe.abilityName, text: `${foe.name}'s Attack was not lowered!` });
      } else {
        this.applyBoost(foe, 'atk', -1);
        if (foe.ability === 'defiant') this.applyBoost(foe, 'atk', 2, 'Defiant');
        if (foe.ability === 'competitive') this.applyBoost(foe, 'spa', 2, 'Competitive');
      }
    }
    if (f.ability === 'pressure' || f.ability === 'arenatrap' || f.ability === 'moldbreaker' || f.ability === 'unnerve') {
      this.emit({ t: 'ability', side: f.side, ability: f.abilityName });
    }
    if (f.ability === 'download' && foe) {
      this.emit({ t: 'ability', side: f.side, ability: 'Download' });
      this.applyBoost(f, foe.stats.def < foe.stats.spd ? 'atk' : 'spa', 1);
    }
  }

  /** The opponent as an attack target. A Pokémon still coming out of its ball can't be targeted. */
  foe(f: Fighter): Fighter | null {
    const o = this.active[(1 - f.side) as Side];
    return o && o.hp > 0 && o.phase !== 'pending' && o.phase !== 'gone' && o.phase !== 'entering' ? o : null;
  }

  /** The opponent on the field, even mid send-out (for entry abilities like Intimidate). */
  private opponentOnField(f: Fighter): Fighter | null {
    const o = this.active[(1 - f.side) as Side];
    return o && o.hp > 0 && o.phase !== 'pending' && o.phase !== 'gone' ? o : null;
  }

  private setWeather(w: Exclude<WeatherId, null>) {
    if (this.weather === w) return;
    this.weather = w;
    this.weatherTurns = WEATHER_TURNS;
    this.emit({ t: 'weather', weather: w, text: WEATHER_TEXT[w] });
  }

  // ───────────────────────── fighter AI + movement ─────────────────────────

  speed(f: Fighter) {
    let s = f.stats.spe * stageMult(f.boosts.spe);
    if (f.status === 'par') s *= 0.5;
    if (f.item === 'choicescarf') s *= 1.5;
    if (f.ability === 'swiftswim' && this.weather === 'rain') s *= 2;
    if (f.ability === 'chlorophyll' && this.weather === 'sun') s *= 2;
    if (f.ability === 'sandrush' && this.weather === 'sand') s *= 2;
    if (f.ability === 'slushrush' && this.weather === 'snow') s *= 2;
    return s;
  }

  private moveSpeed(f: Fighter) {
    return (70 + Math.min(this.speed(f), 600) * 0.32) * this.terrainSpeed(f);
  }

  /** Flood: non-swimmers wade slowly unless on a raft; Water-types swim faster. */
  private terrainSpeed(f: Fighter): number {
    const ev = this.arenaEvent;
    if (!ev || ev.phase !== 'active' || ev.kind !== 'flood') return 1;
    if (f.types.includes('Water')) return 1.25;
    if (f.types.includes('Flying') || f.ability === 'levitate') return 1;
    return this.onRaft(f) ? 1 : 0.6;
  }

  onRaft(f: { x: number; y: number }): boolean {
    const ev = this.arenaEvent;
    if (!ev || ev.kind !== 'flood') return false;
    return ev.rafts.some((r) => dhypot(f.x - r.x, (f.y - r.y) / 0.7) < r.r);
  }

  private setAnim(f: Fighter, key: AnimKey, loop = true, dur?: number, hitAt?: number) {
    if (loop && f.anim.key === key && f.anim.loop) return;
    f.anim = { key, start: this.time, loop, dur, hitAt };
  }

  private updateFighter(f: Fighter, dt: number) {
    f.phaseT += dt;
    if (f.protectT > 0) f.protectT -= dt;
    for (const k in f.moveCd) f.moveCd[k] -= dt;

    switch (f.phase) {
      case 'pending':
      case 'gone':
        return;
      case 'entering':
        if (f.phaseT >= 0.7) {
          f.phase = 'idle';
          f.phaseT = 0;
          this.onEntered(f);
          // a trainer's last Pokémon goes all out
          if (f.megaTo && this.remaining(f.side) === 1) this.megaEvolve(f);
        }
        return;
      case 'mega':
        f.vx = f.vy = 0;
        this.setAnim(f, 'Charge');
        if (f.phaseT >= 1.6) {
          f.phase = 'idle';
          f.phaseT = 0;
          f.cooldown = 0.3;
          this.onEntered(f);
        }
        return;
      case 'fainted':
        if (f.phaseT >= 1.3) {
          f.phase = 'gone';
          this.emit({ t: 'recall', side: f.side, slot: f.slot });
          if (this.remaining(f.side) === 0) {
            this.over = true;
            this.winner = (1 - f.side) as Side;
            this.emit({ t: 'win', side: this.winner });
          } else {
            this.pendingSend.push({ side: f.side, at: this.time + 1.1 });
          }
        }
        return;
      case 'recharge':
        this.setAnim(f, 'Idle');
        if (f.phaseT >= 1.4) this.toIdle(f);
        return;
      case 'asleep':
      case 'frozen':
        f.vx = f.vy = 0;
        return;
    }

    f.dodgeCd -= dt;
    if (f.dodgeT > 0) {
      f.dodgeT -= dt;
      f.x += f.dodgeVx * dt;
      f.y += f.dodgeVy * dt;
      clampToFloor(f, BODY_R);
      return;
    }

    const foe = this.foe(f);
    if (f.controlled) {
      this.updatePlayer(f, foe, dt);
      return;
    }
    if (foe && this.aiDodge(f, foe)) return;
    if (f.phase === 'acting' && f.action) {
      this.updateAction(f, f.action, foe, dt);
      return;
    }

    // idle: reposition around the foe, count down to next action
    f.cooldown -= dt;
    if (!foe) {
      this.steer(f, f.x, f.y, dt, 0);
      return;
    }
    const pref = this.preferredDistance(f);
    f.orbit += f.orbitDir * dt * 0.55;
    if (this.rng.next() < dt * 0.25) f.orbitDir = (f.orbitDir * -1) as 1 | -1;
    const gx = foe.x + dcos(f.orbit) * pref;
    const gy = foe.y + dsin(f.orbit) * pref * 0.75;
    this.steer(f, gx, gy, dt, this.moveSpeed(f) * 0.75);
    if (dhypot(f.vx, f.vy) < 8) f.facing = dirFromVec(foe.x - f.x, foe.y - f.y);

    if (f.cooldown <= 0) this.chooseAction(f, foe);
  }

  // ───────────────────────── human control ─────────────────────────

  private updatePlayer(f: Fighter, foe: Fighter | null, dt: number) {
    const inp = this.inputs[f.side];
    if (inp.dodge) {
      inp.dodge = false;
      const len = dhypot(inp.mx, inp.my);
      if (f.phase === 'idle' || (f.phase === 'acting' && f.action && f.action.stage !== 'release')) {
        this.startDodge(f, len > 0.1 ? inp.mx / len : f.aimX, len > 0.1 ? inp.my / len : f.aimY, 2.0);
        if (f.dodgeT > 0) return;
      }
    }
    if (f.phase === 'acting' && f.action) {
      this.updateAction(f, f.action, foe, dt);
      return;
    }
    // walk to aim
    const len = dhypot(inp.mx, inp.my);
    if (len > 0.1) {
      f.aimX = inp.mx / len;
      f.aimY = inp.my / len;
      this.steer(f, f.x + f.aimX * 60, f.y + f.aimY * 60, dt, this.moveSpeed(f));
    } else {
      this.steer(f, f.x, f.y, dt, 0);
      f.facing = dirFromVec(f.aimX, f.aimY);
    }
    if (inp.move !== null) {
      const id = f.set.moves[inp.move];
      inp.move = null;
      const m = id ? getMove(id) : undefined;
      if (!m) return;
      if ((f.moveCd[m.id] ?? 0) > 0) return;
      if ((f.pp[m.id] ?? 0) <= 0) {
        this.text(`No PP left for ${m.name}!`, f.side);
        return;
      }
      if (f.status === 'par' && this.rng.chance(20)) {
        this.text(`${f.name} is paralyzed! It can't move!`, f.side);
        f.moveCd[m.id] = 0.8;
        return;
      }
      this.startAction(f, m);
    }
  }

  /** Aim assist: snap to the foe when it's roughly in front of the player. */
  private aimFor(f: Fighter, foe: Fighter | null): [number, number] {
    if (!foe) return [f.aimX, f.aimY];
    const dx = foe.x - f.x;
    const dy = foe.y - f.y;
    const d = dhypot(dx, dy) || 1;
    if (!f.controlled) {
      const err = this.aiSkill.aim * this.rng.range(-1, 1);
      const a = datan2(dy, dx) + err;
      return [dcos(a), dsin(a)];
    }
    const dot = (dx / d) * f.aimX + (dy / d) * f.aimY;
    return dot > dcos((40 * PI) / 180) ? [dx / d, dy / d] : [f.aimX, f.aimY];
  }

  private startDodge(f: Fighter, dx: number, dy: number, cd: number) {
    if (f.dodgeCd > 0 || f.phase === 'asleep' || f.phase === 'frozen' || f.phase === 'recharge') return;
    f.dodgeT = 0.28;
    f.dodgeCd = cd;
    f.dodgeVx = dx * 560;
    f.dodgeVy = dy * 560;
    if (f.phase === 'acting') {
      f.action = null;
      f.phase = 'idle';
      f.phaseT = 0;
    }
    f.facing = dirFromVec(dx, dy);
    this.setAnim(f, 'Hop', false, 0.28);
  }

  /** CPU reaction to incoming attacks. Returns true if it started a dodge. */
  private aiDodge(f: Fighter, foe: Fighter): boolean {
    if (f.dodgeCd > 0 || f.phase === 'acting' && f.action?.stage === 'release') return false;
    if (f.phase !== 'idle' && f.phase !== 'acting') return false;
    const chance = this.aiSkill.dodge;
    const consider = (id: number, fromX: number, fromY: number) => {
      if (f.seenThreats.has(id)) return false;
      f.seenThreats.add(id);
      if (f.seenThreats.size > 64) f.seenThreats.clear();
      if (!this.rng.chance(chance * 100)) return false;
      // dodge perpendicular to the threat
      const dx = f.x - fromX;
      const dy = f.y - fromY;
      const d = dhypot(dx, dy) || 1;
      const side = this.rng.chance(50) ? 1 : -1;
      let px = (-dy / d) * side;
      let py = (dx / d) * side;
      // don't dodge into a wall
      if (f.x + px * 150 < FLOOR.x0 + 30 || f.x + px * 150 > FLOOR.x1 - 30 || f.y + py * 150 < FLOOR.y0 + 30 || f.y + py * 150 > FLOOR.y1 - 30) {
        px = -px;
        py = -py;
      }
      this.startDodge(f, px, py, 2.6);
      return f.dodgeT > 0;
    };
    for (const p of this.projs) {
      if (p.owner === f || p.hit) continue;
      if (p.kind === 'projectile' && dhypot(p.x - f.x, p.y - f.y) < 170 && consider(p.id, p.x, p.y)) return true;
      if (p.kind === 'rain' && dhypot(p.x - f.x, p.y - f.y) < 80 && consider(p.id, p.x, p.y)) return true;
      if (p.kind === 'aoe' && p.radius < 120 && consider(p.id, p.x, p.y)) return true;
    }
    for (const h of this.hazards) {
      if (!h.done && h.at - this.time < 0.7 && dhypot(f.x - h.x, (f.y - h.y) / 0.6) < h.r + 14 && consider(h.id + 900000, h.x, h.y)) return true;
    }
    const a = foe.action;
    if (a && a.stage === 'windup' && a.t > a.windup * 0.4 && (a.move.fx === 'beam' || a.move.fx === 'melee')) {
      const key = -(foe.uid * 1000 + Math.floor(foe.anim.start * 10));
      if (consider(key, foe.x, foe.y)) return true;
    }
    return false;
  }

  private preferredDistance(f: Fighter) {
    let phys = 0;
    let total = 0;
    for (const id of f.set.moves) {
      const m = getMove(id);
      if (!m || m.category === 'Status') continue;
      total++;
      if (m.fx === 'melee') phys++;
    }
    return total && phys / total > 0.5 ? 140 : 250;
  }

  private steer(f: Fighter, gx: number, gy: number, dt: number, speed: number) {
    const dx = gx - f.x;
    const dy = gy - f.y;
    const d = dhypot(dx, dy);
    if (d < 10 || speed <= 0) {
      f.vx *= 0.8;
      f.vy *= 0.8;
    } else {
      const s = Math.min(speed, d * 3);
      const grip = this.arenaEvent?.kind === 'freeze' && this.arenaEvent.phase === 'active' && !f.types.includes('Ice') ? 1.6 : 8;
      f.vx += ((dx / d) * s - f.vx) * Math.min(1, dt * grip);
      f.vy += ((dy / d) * s - f.vy) * Math.min(1, dt * grip);
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    clampToFloor(f, BODY_R);
    const sp = dhypot(f.vx, f.vy);
    if (sp > 14) {
      f.facing = dirFromVec(f.vx, f.vy);
      this.setAnim(f, 'Walk');
    } else this.setAnim(f, 'Idle');
  }

  private separate() {
    const [a, b] = this.active;
    if (!a || !b || a.phase === 'gone' || b.phase === 'gone' || a.phase === 'pending' || b.phase === 'pending') return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = dhypot(dx, dy) || 1;
    const min = BODY_R * 2;
    if (d < min) {
      const push = (min - d) / 2;
      a.x -= (dx / d) * push;
      a.y -= (dy / d) * push;
      b.x += (dx / d) * push;
      b.y += (dy / d) * push;
      clampToFloor(a, BODY_R);
      clampToFloor(b, BODY_R);
    }
  }

  private toIdle(f: Fighter) {
    f.phase = 'idle';
    f.phaseT = 0;
    f.action = null;
    const base = 420 / (this.speed(f) + 160);
    f.cooldown = Math.min(2.4, Math.max(0.65, base)) * this.rng.range(0.85, 1.2) * (f.controlled ? 1 : this.aiSkill.think);
    this.setAnim(f, 'Idle');
  }

  /** Expected-value move picker with some noise so trainers mix it up. */
  private chooseAction(f: Fighter, foe: Fighter) {
    if (f.status === 'par' && this.rng.chance(25)) {
      this.text(`${f.name} is paralyzed! It can't move!`, f.side);
      f.cooldown = 1.0;
      this.setAnim(f, 'Hurt', false);
      return;
    }
    let best: MoveInfo | null = null;
    let bestScore = -1;
    let anyPP = false;
    for (const id of f.set.moves) {
      const m = getMove(id);
      if (!m) continue;
      if ((f.pp[m.id] ?? 0) > 0 && m.category !== 'Status') anyPP = true;
      if ((f.moveCd[m.id] ?? 0) > 0 || (f.pp[m.id] ?? 0) <= 0) continue;
      if (!anyPP && m.category !== 'Status') continue;
      let s = this.scoreMove(f, foe, m);
      s *= this.rng.range(0.7, 1.3);
      if (s > bestScore) {
        bestScore = s;
        best = m;
      }
    }
    const damagingLeft = f.set.moves.some((id) => {
      const m = getMove(id);
      return m && m.category !== 'Status' && (f.pp[m.id] ?? 0) > 0;
    });
    if (!damagingLeft && (!best || bestScore < 60)) best = getMove('struggle') ?? getMove('tackle')!;
    else if (!best) {
      f.cooldown = 0.25; // everything on cooldown: keep circling
      return;
    }
    if (bestScore <= 0.01 && damagingLeft) {
      f.cooldown = 0.4;
      return;
    }
    this.startAction(f, best);
  }

  private scoreMove(f: Fighter, foe: Fighter, m: MoveInfo): number {
    if (m.category !== 'Status') {
      const eff = this.effectiveness(m, f, foe);
      if (eff === 0) return 0;
      let bp = m.basePower || 60;
      if (m.multihit) bp *= (m.multihit[0] + m.multihit[1]) / 2;
      const atk = m.category === 'Physical' ? this.stat(f, 'atk') : this.stat(f, 'spa');
      const def = m.category === 'Physical' ? this.stat(foe, 'def') : this.stat(foe, 'spd');
      let s = bp * eff * (atk / Math.max(1, def));
      if (f.types.includes(m.type)) s *= f.ability === 'adaptability' ? 2 : 1.5;
      if (m.accuracy !== true) s *= m.accuracy / 100;
      if (m.charge && !(this.weather === 'sun' && (m.id === 'solarbeam' || m.id === 'solarblade'))) s *= 0.6;
      if (m.recharge) s *= 0.75;
      if (SELF_KO.has(m.id)) s *= f.hp < f.maxHp * 0.25 ? 1.5 : 0.1;
      if (m.recoil && f.hp < f.maxHp * 0.3) s *= 0.7;
      // finishing blow: prefer priority when the foe is low
      if (m.priority > 0 && foe.hp < foe.maxHp * 0.2) s *= 1.8;
      return s;
    }
    // status moves
    const hpPct = f.hp / f.maxHp;
    if (m.heal) return hpPct < 0.45 ? 140 : hpPct < 0.7 ? 40 : 0;
    if (m.id === 'rest') return hpPct < 0.35 && !f.status ? 130 : 0;
    if (m.weather) return this.weather === m.weather ? 0 : 75;
    if (PROTECT.has(m.id)) return (f.moveCd[m.id] ?? 0) > 0 ? 0 : 18;
    if (m.status) {
      if (foe.status) return 0;
      if (!this.canStatus(foe, m.status, m)) return 0;
      return m.status === 'slp' ? 110 : 80;
    }
    if (m.id === 'leechseed') return foe.seeded || foe.types.includes('Grass') ? 0 : 60;
    if (m.selfBoosts || (m.boosts && (m.target === 'self' || m.target === 'adjacentAllyOrSelf'))) {
      const b = m.selfBoosts ?? m.boosts!;
      const cur = Object.entries(b).reduce((a, [k, v]) => a + (v! > 0 ? f.boosts[k as BoostId] : 0), 0);
      if (cur >= 4 || hpPct < 0.5) return 5;
      return 85 - cur * 18;
    }
    if (m.boosts) return 25; // stat drops on foe
    return 8;
  }

  private startAction(f: Fighter, m: MoveInfo) {
    const fx = m.fx;
    let windup = fx === 'melee' ? 0.3 : fx === 'beam' ? 0.6 : fx === 'aoe' ? 0.45 : fx === 'rain' ? 0.4 : fx === 'projectile' ? 0.32 : 0.5;
    if (m.priority > 0) windup *= 0.5;
    const recover = fx === 'melee' ? 0.32 : 0.36;
    let hits = 1;
    if (m.multihit) hits = f.ability === 'skilllink' ? m.multihit[1] : this.rollMultihit(m.multihit);
    const needsCharge = m.charge && !((m.id === 'solarbeam' || m.id === 'solarblade') && this.weather === 'sun') && !(m.id === 'electroshot' && this.weather === 'rain');
    // humans don't auto-walk into melee range: they lunge where they aim
    const stage = needsCharge ? 'charge' : fx === 'melee' && !f.controlled ? 'approach' : 'windup';
    f.action = { move: m, stage, t: 0, windup, recover, hitsLeft: hits, hitTimer: 0, ax: f.aimX, ay: f.aimY, tx: f.x, ty: f.y };
    f.phase = 'acting';
    f.phaseT = 0;
    f.moveCd[m.id] = moveCooldown(m);
    // PP only matters when a human is playing (the broadcast-style watch mode never runs dry)
    if (this.humans.length > 0 && f.pp[m.id] !== undefined) f.pp[m.id] = Math.max(0, f.pp[m.id] - (this.foe(f)?.ability === 'pressure' ? 2 : 1));
    this.emit({ t: 'moveUse', side: f.side, move: m.name, target: (1 - f.side) as Side });
    if (needsCharge) {
      this.setAnim(f, 'Charge');
      const txt: Record<string, string> = { solarbeam: 'absorbed light!', solarblade: 'absorbed light!', skyattack: 'became cloaked in a harsh light!', meteorbeam: 'is overflowing with space power!' };
      this.text(`${f.name} ${txt[m.id] ?? 'is charging up!'}`, f.side);
      if (m.id === 'meteorbeam') this.applyBoost(f, 'spa', 1);
    } else if (stage === 'windup') this.beginWindup(f, f.action);
  }

  private rollMultihit([a, b]: [number, number]) {
    if (a === b) return a;
    if (a === 2 && b === 5) {
      const r = this.rng.next();
      return r < 0.35 ? 2 : r < 0.7 ? 3 : r < 0.85 ? 4 : 5;
    }
    return this.rng.int(a, b);
  }

  private beginWindup(f: Fighter, a: Action) {
    a.stage = 'windup';
    a.t = 0;
    const m = a.move;
    const key: AnimKey = m.fx === 'melee' ? 'Attack' : m.fx === 'self' || m.fx === 'field' ? 'Charge' : 'Shoot';
    this.setAnim(f, key, false, a.windup + a.recover, a.windup);
    const foe = this.foe(f);
    // lock the aim now: this is the telegraph the opponent can react to
    const [ax, ay] = this.aimFor(f, foe);
    a.ax = ax;
    a.ay = ay;
    if (foe) {
      const lead = f.controlled ? 0 : this.aiDifficulty === 'hard' ? 0.35 : this.aiDifficulty === 'normal' ? 0.15 : 0;
      if (f.controlled) {
        // rain lands where you aim, up to 320 away (snaps onto the foe when aim-assisted)
        const d = Math.min(320, dhypot(foe.x - f.x, foe.y - f.y));
        a.tx = f.x + ax * d;
        a.ty = f.y + ay * d;
      } else {
        a.tx = foe.x + foe.vx * lead;
        a.ty = foe.y + foe.vy * lead;
      }
    } else {
      a.tx = f.x + ax * 200;
      a.ty = f.y + ay * 200;
    }
    f.facing = dirFromVec(ax, ay);
    f.aimX = ax;
    f.aimY = ay;
  }

  private updateAction(f: Fighter, a: Action, foe: Fighter | null, dt: number) {
    a.t += dt;
    const m = a.move;
    const needsFoe = m.category !== 'Status' || (m.target !== 'self' && m.fx !== 'self' && !m.weather);
    if (needsFoe && !foe && !f.controlled) {
      this.toIdle(f);
      return;
    }
    switch (a.stage) {
      case 'charge':
        f.vx = f.vy = 0;
        if (a.t >= 1.3) {
          a.stage = m.fx === 'melee' && !f.controlled ? 'approach' : 'windup';
          a.t = 0;
          if (a.stage === 'windup') this.beginWindup(f, a);
        }
        return;
      case 'approach': {
        if (!foe) return this.toIdle(f);
        const reach = BODY_R * 2 + 18;
        const d = dhypot(foe.x - f.x, foe.y - f.y);
        if (d <= reach + 30 || a.t > 2.6) {
          this.beginWindup(f, a);
          return;
        }
        this.steer(f, foe.x, foe.y, dt, this.moveSpeed(f) * 1.6);
        return;
      }
      case 'windup':
        if (m.fx === 'melee') {
          // lunge along the locked aim
          const close = foe && dhypot(foe.x - f.x, foe.y - f.y) < BODY_R * 2 + 4;
          if (!close) {
            f.x += a.ax * 300 * dt;
            f.y += a.ay * 300 * dt;
            clampToFloor(f, BODY_R);
          }
        } else {
          f.vx *= 0.85;
          f.vy *= 0.85;
        }
        if (a.t >= a.windup) {
          a.stage = 'release';
          a.t = 0;
          a.hitTimer = 0;
          this.release(f, a, foe);
        }
        return;
      case 'release':
        a.hitTimer += dt;
        if (a.hitsLeft > 0 && a.hitTimer >= 0.13) {
          a.hitTimer = 0;
          this.release(f, a, foe);
        }
        if (a.hitsLeft <= 0) {
          a.stage = 'recover';
          a.t = 0;
        }
        return;
      case 'recover':
        f.vx *= 0.8;
        f.vy *= 0.8;
        if (a.t >= a.recover) {
          if (m.recharge && f.hp > 0) {
            f.phase = 'recharge';
            f.phaseT = 0;
            f.action = null;
            this.text(`${f.name} must recharge!`, f.side);
          } else if (f.hp > 0) this.toIdle(f);
        }
        return;
    }
  }

  /** Fire one hit/projectile of the current action. Every kind can be dodged. */
  private release(f: Fighter, a: Action, foe: Fighter | null) {
    a.hitsLeft--;
    const m = a.move;
    if (m.category === 'Status' || m.fx === 'self' || m.fx === 'field') {
      this.applyStatusMove(f, foe, m);
      a.hitsLeft = 0;
      return;
    }
    const target = foe ?? this.active[(1 - f.side) as Side] ?? f;
    const p: Projectile = {
      id: this.uid++, kind: 'projectile', move: m, owner: f, target,
      x: f.x, y: f.y - 14, ox: f.x, oy: f.y - 14, vx: 0, vy: 0, t: 0, life: 1.8, hit: false, radius: 0, delay: 0,
    };
    switch (m.fx) {
      case 'melee': {
        const reach = BODY_R * 2 + 26;
        if (foe && dhypot(foe.x - f.x, foe.y - f.y) <= reach) this.resolveHit(f, foe, m, foe.x, foe.y);
        else if (a.hitsLeft <= 0 || !foe) {
          this.emit({ t: 'miss', side: f.side, move: m.name });
          a.hitsLeft = 0;
        }
        return;
      }
      case 'beam': {
        p.kind = 'beam';
        p.life = 0.5;
        // BEAM CLASH: the foe is about to fire its own beam back → the two meet head-on.
        // The stronger beam pushes through at half power; an even clash cancels both.
        const ra = foe?.action;
        if (foe && ra && ra.move.fx === 'beam' && ra.stage === 'windup' && ra.t >= ra.windup * 0.5) {
          const power = (mv: MoveInfo, att: Fighter, def: Fighter) =>
            (mv.basePower || 60) * (att.types.includes(mv.type) ? 1.5 : 1) * this.effectiveness(mv, att, def) *
            (mv.category === 'Physical' ? this.stat(att, 'atk') : this.stat(att, 'spa'));
          const mine = power(m, f, foe);
          const theirs = power(ra.move, foe, f);
          const winner: Side | null = Math.abs(mine - theirs) < 0.12 * Math.max(mine, theirs) ? null : mine > theirs ? f.side : foe.side;
          const mx = (f.x + foe.x) / 2;
          const my = (f.y + foe.y) / 2 - 14;
          const rival: Projectile = {
            id: this.uid++, kind: 'beam', move: ra.move, owner: foe, target: f,
            x: mx, y: my, ox: foe.x, oy: foe.y - 14, vx: 0, vy: 0, t: 0, life: 0.6, hit: true, radius: 0, delay: 0,
          };
          p.x = mx;
          p.y = my;
          p.life = 0.6;
          p.hit = true;
          if (winner === f.side) {
            p.x = foe.x;
            p.y = foe.y - 14;
          } else if (winner === foe.side) {
            rival.x = f.x;
            rival.y = f.y - 14;
          }
          this.projs.push(p, rival);
          this.emit({ t: 'clash', x: mx, y: my, moves: [m.name, ra.move.name], types: [m.type, ra.move.type], winner });
          this.text('The beams clashed!');
          this.emit({ t: 'moveUse', side: foe.side, move: ra.move.name, target: f.side });
          this.toIdle(foe);
          if (winner === f.side) this.resolveHit(f, foe, m, foe.x, foe.y, 0.5);
          else if (winner === foe.side) this.resolveHit(foe, f, ra.move, f.x, f.y, 0.5);
          a.hitsLeft = 0;
          return;
        }
        // beam travels along the locked aim until it leaves the arena
        let len = 1400;
        if (foe) {
          const rx = foe.x - f.x;
          const ry = foe.y - f.y;
          const along = rx * a.ax + ry * a.ay;
          const perp = Math.abs(rx * a.ay - ry * a.ax);
          if (along > 0 && perp < BODY_R + 16) {
            len = along;
            this.resolveHit(f, foe, m, foe.x, foe.y);
          } else this.emit({ t: 'miss', side: f.side, move: m.name });
        }
        p.x = f.x + a.ax * len;
        p.y = f.y - 14 + a.ay * len;
        p.hit = true;
        this.projs.push(p);
        a.hitsLeft = 0;
        return;
      }
      case 'aoe':
        p.kind = 'aoe';
        p.x = f.x;
        p.y = f.y;
        p.life = 0.7;
        this.projs.push(p);
        a.hitsLeft = 0;
        return;
      case 'rain':
        p.kind = 'rain';
        p.x = a.tx;
        p.y = a.ty;
        p.delay = 0.55;
        p.life = 1.0;
        this.projs.push(p);
        a.hitsLeft = 0;
        return;
      default: {
        const sp = 540;
        p.vx = a.ax * sp;
        p.vy = a.ay * sp;
        p.x = f.x + a.ax * 22;
        p.y = f.y - 14 + a.ay * 22;
        this.projs.push(p);
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (const p of this.projs) {
      p.t += dt;
      // whoever is on the field for the other side right now
      const tgt = this.active[(1 - p.owner.side) as Side];
      const alive = !!tgt && tgt.hp > 0 && tgt.phase !== 'gone' && tgt.phase !== 'pending' && tgt.phase !== 'entering';
      if (tgt) p.target = tgt;
      switch (p.kind) {
        case 'projectile': {
          if (p.hit) break;
          if (alive) {
            const dx = tgt!.x - p.x;
            const dy = tgt!.y - 14 - p.y;
            const d = dhypot(dx, dy) || 1;
            // slight homing for the first moment only: shots are dodgeable
            if (p.t < 0.25 && !p.owner.controlled) {
              const sp = dhypot(p.vx, p.vy);
              p.vx += ((dx / d) * sp - p.vx) * Math.min(1, dt * 2);
              p.vy += ((dy / d) * sp - p.vy) * Math.min(1, dt * 2);
            }
            if (d < BODY_R + 8 && tgt!.dodgeT <= 0) {
              p.hit = true;
              p.life = p.t + 0.25;
              this.resolveHit(p.owner, tgt!, p.move, p.x, p.y);
            }
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < FLOOR.x0 - 40 || p.x > FLOOR.x1 + 40 || p.y < FLOOR.y0 - 80 || p.y > FLOOR.y1 + 40) {
            p.hit = true;
            p.life = p.t + 0.2;
          }
          break;
        }
        case 'aoe':
          p.radius = Math.min(260, p.t * 600);
          if (!p.hit && alive) {
            const d = dhypot(tgt!.x - p.x, (tgt!.y - p.y) / 0.6);
            if (d <= p.radius) {
              p.hit = true;
              if (tgt!.dodgeT > 0) this.emit({ t: 'miss', side: p.owner.side, move: p.move.name });
              else this.resolveHit(p.owner, tgt!, p.move, tgt!.x, tgt!.y);
            }
          }
          if (!p.hit && p.radius >= 260) {
            p.hit = true;
            this.emit({ t: 'miss', side: p.owner.side, move: p.move.name });
          }
          break;
        case 'rain':
          if (!p.hit && p.t >= p.delay) {
            p.hit = true;
            if (alive && dhypot(tgt!.x - p.x, tgt!.y - p.y) < 66 && tgt!.dodgeT <= 0) this.resolveHit(p.owner, tgt!, p.move, tgt!.x, tgt!.y);
            else this.emit({ t: 'miss', side: p.owner.side, move: p.move.name });
          }
          break;
      }
    }
    this.projs = this.projs.filter((p) => p.t < p.life);
  }

  // ───────────────────────── damage ─────────────────────────

  stat(f: Fighter, s: 'atk' | 'def' | 'spa' | 'spd', crit = false, attacker = true): number {
    let stage = f.boosts[s];
    if (crit) stage = attacker ? Math.max(0, stage) : Math.min(0, stage);
    let v = f.stats[s] * stageMult(stage);
    if (s === 'atk' && (f.ability === 'hugepower' || f.ability === 'purepower')) v *= 2;
    if (s === 'atk' && f.ability === 'guts' && f.status) v *= 1.5;
    if (s === 'atk' && f.ability === 'hustle') v *= 1.5;
    if (s === 'atk' && f.item === 'choiceband') v *= 1.5;
    if (s === 'spa' && f.item === 'choicespecs') v *= 1.5;
    if (s === 'spa' && f.ability === 'solarpower' && this.weather === 'sun') v *= 1.5;
    if (s === 'spd' && f.item === 'assaultvest') v *= 1.5;
    if (s === 'spd' && this.weather === 'sand' && f.types.includes('Rock')) v *= 1.5;
    if (s === 'def' && this.weather === 'snow' && f.types.includes('Ice')) v *= 1.5;
    if (s === 'def' && f.ability === 'furcoat') v *= 2;
    if ((s === 'def' || s === 'spd') && f.item === 'eviolite') v *= 1.5;
    return v;
  }

  effectiveness(m: MoveInfo, att: Fighter, def: Fighter): number {
    let eff = typeEffectiveness(m.type, def.types);
    if (m.type === 'Ground' && (def.ability === 'levitate' || def.item === 'airballoon') && m.id !== 'thousandarrows') eff = 0;
    if ((att.ability === 'scrappy' || att.ability === 'mindseye') && def.types.includes('Ghost') && (m.type === 'Normal' || m.type === 'Fighting')) {
      eff = typeEffectiveness(m.type, def.types.filter((t) => t !== 'Ghost') as TypeName[]);
    }
    if (m.id === 'freezedry' && def.types.includes('Water')) eff *= 4;
    return eff;
  }

  private absorbs(def: Fighter, m: MoveInfo): boolean {
    const a = def.ability;
    if (m.type === 'Water' && (a === 'waterabsorb' || a === 'stormdrain' || a === 'dryskin')) return true;
    if (m.type === 'Electric' && (a === 'voltabsorb' || a === 'lightningrod' || a === 'motordrive')) return true;
    if (m.type === 'Grass' && a === 'sapsipper') return true;
    if (m.type === 'Fire' && (a === 'flashfire' || a === 'wellbakedbody')) return true;
    if (m.type === 'Ground' && a === 'eartheater') return true;
    return false;
  }

  private resolveHit(att: Fighter, def: Fighter, m: MoveInfo, x: number, y: number, spread = 1) {
    // invulnerable while being sent out (and while not on the field)
    if (def.hp <= 0 || def.phase === 'gone' || def.phase === 'pending' || def.phase === 'entering') return;
    if (def.protectT > 0) {
      this.text(`${def.name} protected itself!`, def.side);
      return;
    }
    if (def.dodgeT > 0) {
      this.emit({ t: 'miss', side: att.side, move: m.name });
      return;
    }
    // accuracy
    if (m.accuracy !== true && att.ability !== 'noguard' && def.ability !== 'noguard') {
      let acc = m.accuracy * accMult(att.boosts.accuracy - def.boosts.evasion);
      if (att.ability === 'compoundeyes') acc *= 1.3;
      if (att.ability === 'hustle' && m.category === 'Physical') acc *= 0.8;
      if ((m.id === 'thunder' || m.id === 'hurricane') && this.weather === 'rain') acc = 100;
      if (m.id === 'blizzard' && this.weather === 'snow') acc = 100;
      if (!this.rng.chance(acc)) {
        this.emit({ t: 'miss', side: att.side, move: m.name });
        return;
      }
    }
    if (this.absorbs(def, m)) {
      this.emit({ t: 'ability', side: def.side, ability: def.abilityName });
      const a = def.ability;
      if (a === 'flashfire' || a === 'wellbakedbody') {
        def.flashFire = a === 'flashfire';
        if (a === 'wellbakedbody') this.applyBoost(def, 'def', 2);
      } else if (a === 'lightningrod' || a === 'stormdrain') this.applyBoost(def, 'spa', 1);
      else if (a === 'motordrive') this.applyBoost(def, 'spe', 1);
      else if (a === 'sapsipper') this.applyBoost(def, 'atk', 1);
      else this.heal(def, def.maxHp / 4);
      return;
    }
    const eff = this.effectiveness(m, att, def);
    if (eff === 0) {
      this.emit({ t: 'hit', side: def.side, move: m.name, damage: 0, eff: 0, crit: false, x, y });
      this.text(`It doesn't affect ${def.name}...`, def.side);
      return;
    }
    const critStage = m.critRatio + (att.ability === 'superluck' ? 1 : 0) + (att.item === 'scopelens' || att.item === 'razorclaw' ? 1 : 0);
    const critChance = critStage >= 4 ? 100 : [0, 4.17, 12.5, 50][Math.max(0, critStage)] ?? 100;
    const crit = def.ability !== 'battlearmor' && def.ability !== 'shellarmor' && this.rng.chance(critChance);
    let dmg = this.calcDamage(att, def, m, eff, crit) * spread;

    // Sturdy / Focus Sash
    let survived = '';
    if (dmg >= def.hp && def.hp === def.maxHp) {
      if (def.ability === 'sturdy') survived = 'Sturdy';
      else if (def.item === 'focussash') survived = 'Focus Sash';
      if (survived) dmg = def.hp - 1;
    }
    dmg = Math.max(1, Math.round(dmg));
    dmg = Math.min(dmg, def.hp);
    def.hp -= dmg;
    def.hurtAt = this.time;
    this.dealt.set(att.uid, (this.dealt.get(att.uid) ?? 0) + dmg);
    this.emit({ t: 'hit', side: def.side, move: m.name, damage: dmg, eff, crit, x, y });
    if (crit) this.text('A critical hit!', def.side);
    if (eff > 1) this.text("It's super effective!", def.side);
    else if (eff < 1) this.text("It's not very effective...", def.side);
    if (survived) {
      if (survived === 'Sturdy') this.emit({ t: 'ability', side: def.side, ability: 'Sturdy', text: `${def.name} endured the hit!` });
      else this.text(`${def.name} hung on using its Focus Sash!`, def.side);
      if (survived === 'Focus Sash') def.item = '';
    }
    if (def.status === 'frz' && m.type === 'Fire') this.cureStatus(def, `${def.name} thawed out!`);

    // drain / recoil
    if (m.drain) this.heal(att, (dmg * m.drain[0]) / m.drain[1]);
    if (m.recoil && att.ability !== 'rockhead' && att.ability !== 'magicguard') this.damageRaw(att, (dmg * m.recoil[0]) / m.recoil[1], 'recoil');
    if (att.item === 'lifeorb' && att.ability !== 'magicguard') this.damageRaw(att, att.maxHp / 10, 'Life Orb');
    if (m.contact) {
      if (def.ability === 'roughskin' || def.ability === 'ironbarbs') {
        this.emit({ t: 'ability', side: def.side, ability: def.abilityName });
        this.damageRaw(att, att.maxHp / 8, def.abilityName);
      }
      if (def.item === 'rockyhelmet') this.damageRaw(att, att.maxHp / 6, 'Rocky Helmet');
      if (def.ability === 'static' && this.rng.chance(30)) this.tryStatus(att, 'par', def.abilityName);
      if (def.ability === 'flamebody' && this.rng.chance(30)) this.tryStatus(att, 'brn', def.abilityName);
      if (def.ability === 'poisonpoint' && this.rng.chance(30)) this.tryStatus(att, 'psn', def.abilityName);
    }

    // secondaries (Sheer Force removes them)
    if (m.secondary && att.ability !== 'sheerforce' && def.hp > 0) {
      const chance = m.secondary.chance * (att.ability === 'serenegrace' ? 2 : 1);
      if (this.rng.chance(chance) && def.ability !== 'shielddust') {
        if (m.secondary.status) this.tryStatus(def, m.secondary.status);
        if (m.secondary.boosts) for (const [k, v] of Object.entries(m.secondary.boosts)) this.applyBoost(def, k as BoostId, v!);
        if (m.secondary.volatile === 'flinch') this.flinch(def);
      }
      if (m.secondary.selfBoosts && this.rng.chance(chance)) for (const [k, v] of Object.entries(m.secondary.selfBoosts)) this.applyBoost(att, k as BoostId, v!);
    }
    if (m.selfBoosts && att.hp > 0) for (const [k, v] of Object.entries(m.selfBoosts)) this.applyBoost(att, k as BoostId, v!);
    if (m.id === 'knockoff' && def.item && def.hp > 0) {
      this.text(`${att.name} knocked off ${def.name}'s item!`, def.side);
      def.item = '';
    }
    if (SELF_KO.has(m.id)) this.damageRaw(att, att.hp, '');

    if (def.hp > 0 && def.megaTo && def.hp <= def.maxHp * 0.6) this.megaEvolve(def);
    if (def.hp <= 0) this.faint(def, att);
    else if (dmg > 0 && def.phase === 'idle') this.setAnim(def, 'Hurt', false, 0.35);
    if (att.hp <= 0 && att.phase !== 'fainted') this.faint(att, def);
  }

  calcDamage(att: Fighter, def: Fighter, m: MoveInfo, eff: number, crit: boolean): number {
    const physical = m.category === 'Physical';
    let bp = m.basePower;
    if (m.id === 'knockoff' && def.item) bp *= 1.5;
    if (m.id === 'facade' && att.status) bp *= 2;
    if (m.id === 'hex' && def.status) bp *= 2;
    if (m.id === 'acrobatics' && !att.item) bp *= 2;
    if (m.id === 'eruption' || m.id === 'waterspout' || m.id === 'dragonenergy') bp = Math.max(1, Math.floor((150 * att.hp) / att.maxHp));
    if (att.ability === 'technician' && bp <= 60) bp *= 1.5;
    if (att.ability === 'toughclaws' && m.contact) bp *= 1.3;
    if (att.ability === 'sheerforce' && m.secondary) bp *= 1.3;
    if (att.ability === 'reckless' && m.recoil) bp *= 1.2;
    if (PINCH[att.ability] === m.type && att.hp <= att.maxHp / 3) bp *= 1.5;
    if (att.flashFire && m.type === 'Fire') bp *= 1.5;
    if ((m.id === 'solarbeam' || m.id === 'solarblade') && this.weather && this.weather !== 'sun') bp /= 2;

    const A = physical ? this.stat(att, m.id === 'bodypress' ? 'def' : 'atk', crit, true) : this.stat(att, 'spa', crit, true);
    const useDef = physical || m.id === 'psyshock' || m.id === 'psystrike' || m.id === 'secretsword';
    const D = useDef ? this.stat(def, 'def', crit, false) : this.stat(def, 'spd', crit, false);
    const L = att.set.level;
    let dmg = Math.floor(Math.floor((Math.floor((2 * L) / 5 + 2) * bp * A) / Math.max(1, D)) / 50) + 2;

    if (this.weather === 'sun') dmg *= m.type === 'Fire' ? 1.5 : m.type === 'Water' && m.id !== 'hydrosteam' ? 0.5 : 1;
    if (this.weather === 'rain') dmg *= m.type === 'Water' ? 1.5 : m.type === 'Fire' ? 0.5 : 1;
    if (crit) dmg *= att.ability === 'sniper' ? 2.25 : 1.5;
    dmg *= this.rng.range(0.85, 1);
    if (att.types.includes(m.type)) dmg *= att.ability === 'adaptability' ? 2 : 1.5;
    dmg *= eff;
    if (physical && att.status === 'brn' && att.ability !== 'guts' && m.id !== 'facade') dmg *= 0.5;
    if (eff > 1 && (def.ability === 'filter' || def.ability === 'solidrock' || def.ability === 'prismarmor')) dmg *= 0.75;
    if (eff < 1 && att.ability === 'tintedlens') dmg *= 2;
    if ((def.ability === 'multiscale' || def.ability === 'shadowshield') && def.hp === def.maxHp) dmg *= 0.5;
    if (def.ability === 'thickfat' && (m.type === 'Fire' || m.type === 'Ice')) dmg *= 0.5;
    if (def.ability === 'heatproof' && m.type === 'Fire') dmg *= 0.5;
    if (def.ability === 'fluffy' && m.contact) dmg *= 0.5;
    if (def.ability === 'icescales' && !physical) dmg *= 0.5;
    if (att.item === 'lifeorb') dmg *= 1.3;
    if (att.item === 'expertbelt' && eff > 1) dmg *= 1.2;
    dmg *= this.eventDamageMod(m);
    return dmg * HP_MULT * DMG_SCALE;
  }

  // ───────────────────────── effects ─────────────────────────

  private heal(f: Fighter, amount: number) {
    if (f.hp <= 0) return;
    const a = Math.min(Math.round(amount), f.maxHp - f.hp);
    if (a <= 0) return;
    f.hp += a;
    this.emit({ t: 'heal', side: f.side, amount: a });
  }

  private damageRaw(f: Fighter, amount: number, reason: string) {
    if (f.hp <= 0) return;
    const a = Math.min(f.hp, Math.max(1, Math.round(amount)));
    f.hp -= a;
    f.hurtAt = this.time;
    this.emit({ t: 'hit', side: f.side, move: reason, damage: a, eff: 1, crit: false, x: f.x, y: f.y });
    if (f.hp <= 0) this.faint(f, this.foe(f));
  }

  private faint(f: Fighter, by: Fighter | null) {
    if (f.phase === 'fainted' || f.phase === 'gone') return;
    f.hp = 0;
    f.phase = 'fainted';
    f.phaseT = 0;
    f.action = null;
    f.koAt = this.time;
    f.vx = f.vy = 0;
    this.setAnim(f, 'Faint', false, 1.1);
    this.emit({ t: 'faint', side: f.side, slot: f.slot });
    if (by && by !== f) this.kos.set(by.uid, (this.kos.get(by.uid) ?? 0) + 1);
    // cancel projectiles aimed at it
    for (const p of this.projs) if (p.target === f && p.kind !== 'beam') p.hit = true;
    if (by && by.hp > 0 && (by.ability === 'moxie' || by.ability === 'chillingneigh')) {
      this.emit({ t: 'ability', side: by.side, ability: by.abilityName });
      this.applyBoost(by, 'atk', 1);
    }
    if (by && by.hp > 0 && (by.ability === 'beastboost' || by.ability === 'grimneigh' || by.ability === 'asoneglastrier' || by.ability === 'asonespectrier')) {
      const best = (['atk', 'def', 'spa', 'spd', 'spe'] as const).reduce((a, b) => (by.stats[b] > by.stats[a] ? b : a));
      this.emit({ t: 'ability', side: by.side, ability: by.abilityName });
      this.applyBoost(by, best, 1);
    }
  }

  private flinch(f: Fighter) {
    if (f.ability === 'innerfocus') return;
    if (f.phase === 'acting' && f.action && (f.action.stage === 'windup' || f.action.stage === 'approach' || f.action.stage === 'charge')) {
      this.text(`${f.name} flinched and couldn't move!`, f.side);
      this.toIdle(f);
      this.setAnim(f, 'Hurt', false, 0.4);
      if (f.ability === 'steadfast') this.applyBoost(f, 'spe', 1, 'Steadfast');
    }
  }

  applyBoost(f: Fighter, stat: BoostId, amount: number, ability?: string) {
    if (f.hp <= 0) return;
    if (amount < 0 && (f.ability === 'clearbody' || f.ability === 'whitesmoke' || f.ability === 'fullmetalbody') && !ability) {
      this.emit({ t: 'ability', side: f.side, ability: f.abilityName, text: `${f.name}'s stats were not lowered!` });
      return;
    }
    if (f.ability === 'contrary') amount = -amount;
    if (f.ability === 'simple') amount *= 2;
    const before = f.boosts[stat];
    f.boosts[stat] = Math.max(-6, Math.min(6, before + amount));
    const d = f.boosts[stat] - before;
    if (ability) this.emit({ t: 'ability', side: f.side, ability });
    if (d === 0) {
      this.text(`${f.name}'s ${BOOST_NAMES[stat]} won't go any ${amount > 0 ? 'higher' : 'lower'}!`, f.side);
      return;
    }
    this.emit({ t: 'boost', side: f.side, stat, amount: d });
    const word = Math.abs(d) >= 3 ? ' drastically' : Math.abs(d) === 2 ? ' sharply' : '';
    this.text(`${f.name}'s ${BOOST_NAMES[stat]}${d > 0 ? word + ' rose' : ' ' + (word ? word.trim() + ' ' : '') + 'fell'}!`, f.side);
    if (d < 0 && amount < 0 && f.ability === 'defiant' && !ability) this.applyBoost(f, 'atk', 2, 'Defiant');
  }

  private canStatus(f: Fighter, s: StatusId, m?: MoveInfo): boolean {
    if (f.status || f.hp <= 0) return false;
    if (f.ability === 'comatose' || f.ability === 'purifyingsalt') return false;
    if (s === 'brn' && (f.types.includes('Fire') || f.ability === 'waterveil' || f.ability === 'waterbubble')) return false;
    if (s === 'par' && (f.types.includes('Electric') || f.ability === 'limber')) return false;
    if (s === 'par' && m?.id === 'thunderwave' && f.types.includes('Ground')) return false;
    if ((s === 'psn' || s === 'tox') && (f.types.includes('Poison') || f.types.includes('Steel') || f.ability === 'immunity')) return false;
    if (s === 'frz' && (f.types.includes('Ice') || this.weather === 'sun')) return false;
    if (s === 'slp' && (f.ability === 'insomnia' || f.ability === 'vitalspirit' || f.ability === 'sweetveil')) return false;
    if (m && /powder|spore/.test(m.id) && (f.types.includes('Grass') || f.ability === 'overcoat' || f.item === 'safetygoggles')) return false;
    return true;
  }

  private tryStatus(f: Fighter, s: StatusId, source?: string, m?: MoveInfo) {
    if (!this.canStatus(f, s, m)) return false;
    if (source) this.emit({ t: 'ability', side: (1 - f.side) as Side, ability: source });
    f.status = s;
    f.toxicN = 0;
    this.emit({ t: 'status', side: f.side, status: s });
    const txt: Record<StatusId, string> = {
      brn: 'was burned!', par: 'is paralyzed! It may be unable to move!', psn: 'was poisoned!', tox: 'was badly poisoned!', slp: 'fell asleep!', frz: 'was frozen solid!',
    };
    this.text(`${f.name} ${txt[s]}`, f.side);
    if (s === 'slp') {
      f.phase = 'asleep';
      f.phaseT = 0;
      f.statusT = this.rng.range(3.5, 7.5);
      f.action = null;
      this.setAnim(f, 'Idle');
    } else if (s === 'frz') {
      f.phase = 'frozen';
      f.phaseT = 0;
      f.action = null;
    }
    if (f.ability === 'synchronize' && (s === 'brn' || s === 'par' || s === 'psn' || s === 'tox')) {
      const foe = this.foe(f);
      if (foe) this.tryStatus(foe, s, 'Synchronize');
    }
    return true;
  }

  private cureStatus(f: Fighter, text: string) {
    f.status = null;
    this.emit({ t: 'status', side: f.side, status: null });
    this.text(text, f.side);
    if (f.phase === 'asleep' || f.phase === 'frozen') this.toIdle(f);
  }

  private applyStatusMove(f: Fighter, foe: Fighter | null, m: MoveInfo) {
    if (m.weather) {
      this.setWeather(m.weather);
      return;
    }
    if (PROTECT.has(m.id)) {
      f.protectT = 1.1;
      this.text(`${f.name} protected itself!`, f.side);
      return;
    }
    if (m.heal) {
      let frac = m.heal[0] / m.heal[1];
      if ((m.id === 'synthesis' || m.id === 'moonlight' || m.id === 'morningsun') && this.weather) frac = this.weather === 'sun' ? 2 / 3 : 1 / 4;
      if (m.id === 'shoreup' && this.weather === 'sand') frac = 2 / 3;
      if (f.hp >= f.maxHp) this.text(`${f.name}'s HP is full!`, f.side);
      else this.heal(f, f.maxHp * frac);
      return;
    }
    if (m.id === 'rest') {
      this.heal(f, f.maxHp);
      f.status = null;
      this.tryStatus(f, 'slp');
      f.statusT = 6;
      return;
    }
    if (m.id === 'leechseed' && foe) {
      if (foe.types.includes('Grass')) this.text(`It doesn't affect ${foe.name}...`, foe.side);
      else {
        foe.seeded = true;
        this.text(`${foe.name} was seeded!`, foe.side);
      }
      return;
    }
    if (m.id === 'bellydrum') {
      if (f.hp > f.maxHp / 2) {
        this.damageRaw(f, f.maxHp / 2, 'Belly Drum');
        this.applyBoost(f, 'atk', 12);
      }
      return;
    }
    if (m.status && foe) {
      if (m.accuracy !== true && !this.rng.chance(m.accuracy)) {
        this.emit({ t: 'miss', side: f.side, move: m.name });
        return;
      }
      if (!this.tryStatus(foe, m.status, undefined, m)) this.text('But it failed!', f.side);
      return;
    }
    const selfTarget = m.target === 'self' || m.target === 'adjacentAllyOrSelf' || m.target === 'allySide' || m.target === 'allies';
    if (m.boosts) {
      const who = selfTarget ? f : foe;
      if (who) for (const [k, v] of Object.entries(m.boosts)) this.applyBoost(who, k as BoostId, v!);
    }
    if (m.selfBoosts) for (const [k, v] of Object.entries(m.selfBoosts)) this.applyBoost(f, k as BoostId, v!);
    if (!m.boosts && !m.selfBoosts) this.text(`${f.name} used ${m.name}!`, f.side);
  }

  /** End-of-"turn" effects: weather, status damage, leftovers, speed boost, sleep/freeze ticks. */
  private residual() {
    if (this.humans.length > 0) {
      // PP trickles back so long fights never stall
      for (const f of this.teams.flat()) {
        if (f.hp <= 0) continue;
        for (const id of f.set.moves) {
          const m = getMove(id);
          if (m && (f.pp[m.id] ?? 0) < movePP(m) && this.rng.chance(35)) f.pp[m.id]++;
        }
      }
    }
    if (this.weather) {
      this.weatherTurns--;
      if (this.weatherTurns <= 0) {
        const end: Record<string, string> = { sun: 'The harsh sunlight faded.', rain: 'The rain stopped.', sand: 'The sandstorm subsided.', snow: 'The snow stopped.' };
        this.text(end[this.weather]);
        this.weather = null;
        this.emit({ t: 'weather', weather: null, text: '' });
      }
    }
    for (const f of this.active) {
      if (!f || f.hp <= 0 || f.phase === 'pending' || f.phase === 'gone' || f.phase === 'entering') continue;
      const guard = f.ability === 'magicguard';
      if (this.weather === 'sand' && !guard && !f.types.some((t) => t === 'Rock' || t === 'Ground' || t === 'Steel') && !['sandveil', 'sandrush', 'sandforce', 'overcoat'].includes(f.ability) && f.item !== 'safetygoggles') {
        this.damageRaw(f, f.maxHp / 16, 'sandstorm');
      }
      if (f.hp <= 0) continue;
      if (f.status === 'brn' && !guard) this.damageRaw(f, f.maxHp / 16, 'burn');
      if (f.status === 'psn' && !guard) f.ability === 'poisonheal' ? this.heal(f, f.maxHp / 8) : this.damageRaw(f, f.maxHp / 8, 'poison');
      if (f.status === 'tox' && !guard) {
        f.toxicN++;
        f.ability === 'poisonheal' ? this.heal(f, f.maxHp / 8) : this.damageRaw(f, (f.maxHp * Math.min(15, f.toxicN)) / 16, 'poison');
      }
      if (f.hp <= 0) continue;
      if (f.seeded && !guard) {
        const foe = this.foe(f);
        const amt = f.maxHp / 8;
        this.damageRaw(f, amt, 'Leech Seed');
        if (foe) this.heal(foe, amt);
      }
      if (f.hp <= 0) continue;
      if (f.item === 'leftovers') this.heal(f, f.maxHp / 16);
      if (f.item === 'blacksludge') f.types.includes('Poison') ? this.heal(f, f.maxHp / 16) : this.damageRaw(f, f.maxHp / 8, 'Black Sludge');
      if (f.ability === 'speedboost' && f.boosts.spe < 6) this.applyBoost(f, 'spe', 1, 'Speed Boost');
      if (f.ability === 'raindish' && this.weather === 'rain') this.heal(f, f.maxHp / 16);
      if (this.arenaEvent?.kind === 'overgrowth' && this.arenaEvent.phase === 'active' && !f.types.includes('Flying') && f.ability !== 'levitate') this.heal(f, f.maxHp / 16);
      if (f.ability === 'icebody' && this.weather === 'snow') this.heal(f, f.maxHp / 16);
      if (f.phase === 'asleep') {
        f.statusT -= TURN;
        if (f.statusT <= 0) this.cureStatus(f, `${f.name} woke up!`);
      } else if (f.phase === 'frozen' && this.rng.chance(20)) this.cureStatus(f, `${f.name} thawed out!`);
    }
  }

  // ───────────────────────── helpers for presentation ─────────────────────────

  /** Trainer position for a side (renderer + recall beams). */
  trainerPos(side: Side) {
    return TRAINER_POS[side];
  }
}
