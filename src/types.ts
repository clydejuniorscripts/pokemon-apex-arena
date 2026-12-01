// Shared contracts between the sprite pipeline, data layer, simulation, renderer and UI.
// Keep this file dependency-free so every layer (and headless tools) can import it.

// ───────────────────────── Sprites (built by tools/build-sprites.mjs) ─────────────────────────

/** PMD sheet row order. Single-row sheets only contain Down. */
export const DIRS = ['Down', 'DownRight', 'Right', 'UpRight', 'Up', 'UpLeft', 'Left', 'DownLeft'] as const;
export type Dir8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Logical animations the engine asks for. The build script resolves each to a real sheet via fallbacks. */
export type AnimKey = 'Idle' | 'Walk' | 'Attack' | 'Shoot' | 'Charge' | 'Hurt' | 'Faint' | 'Hop';

export interface AnimSheet {
  /** Path relative to /sprites/, e.g. "0006/Attack.png" */
  file: string;
  /** Frame size in px */
  fw: number;
  fh: number;
  /** Frames per row */
  frames: number;
  /** 8 or 1 */
  rows: number;
  /** Per-frame duration in game ticks (1 tick = 1/60 s) */
  durations: number[];
  /** Frame index (0-based) where the hit lands / projectile releases, if the XML gives one */
  hit?: number;
  rush?: number;
  ret?: number;
}

export interface SpriteEntry {
  /** Showdown species id, e.g. "charizardmegax" */
  id: string;
  name: string;
  dex: number;
  /** SpriteCollab folder, e.g. "0006/0001" */
  folder: string;
  anims: Record<AnimKey, AnimSheet>;
  /** Path relative to /sprites/, e.g. "0006/portrait.png" (40x40). May be missing. */
  portrait?: string;
  /** From AnimData.xml ShadowSize (0 small, 1 medium, 2 large) */
  shadowSize: number;
  /** Approx. visible body height in px of the Idle frame (for HP chips, FX placement) */
  bodyH: number;
  credits?: string[];
}

export interface SpriteManifest {
  version: 1;
  generated: string;
  species: Record<string, SpriteEntry>;
}

// ───────────────────────── Game data (src/data, from @pkmn/*) ─────────────────────────

export type TypeName =
  | 'Normal' | 'Fire' | 'Water' | 'Electric' | 'Grass' | 'Ice' | 'Fighting' | 'Poison' | 'Ground'
  | 'Flying' | 'Psychic' | 'Bug' | 'Rock' | 'Ghost' | 'Dragon' | 'Dark' | 'Steel' | 'Fairy' | 'Stellar' | '???';

export type StatId = 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type BoostId = 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'accuracy' | 'evasion';
export type Stats = Record<StatId, number>;
export type Boosts = Partial<Record<BoostId, number>>;
export type StatusId = 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
export type WeatherId = 'sun' | 'rain' | 'sand' | 'snow' | null;

export interface SpeciesInfo {
  id: string;
  name: string;
  num: number;
  types: TypeName[];
  baseStats: Stats;
  abilities: string[];
  /** e.g. "Mega", "Mega-X", "Alola", "" for base */
  forme: string;
  baseSpecies: string;
  isMega: boolean;
  /** Showdown random-battle level, if it has random sets */
  randomLevel?: number;
  /** Showdown tier string, e.g. "OU" */
  tier?: string;
}

/** How a move looks/behaves in the real-time arena. */
export type MoveFx =
  | 'melee'      // dash to target, contact hit (Tackle, Close Combat, Outrage)
  | 'projectile' // travels as a ball (Flamethrower-ish shots, Shadow Ball, Sludge Bomb)
  | 'beam'       // instant line (Hyper Beam, Solar Beam, Ice Beam, Thunderbolt-as-bolt)
  | 'aoe'        // ring/quake around user (Earthquake, Surf, Discharge)
  | 'rain'       // strikes from above on target (Rock Slide, Thunder, Blizzard, Meteor)
  | 'self'       // buffs/heals (Swords Dance, Recover, Calm Mind)
  | 'field';     // weather / hazards / status-only on target

export interface MoveInfo {
  id: string;
  name: string;
  type: TypeName;
  category: 'Physical' | 'Special' | 'Status';
  basePower: number;
  /** true = never misses */
  accuracy: number | true;
  priority: number;
  /** Showdown target string */
  target: string;
  contact: boolean;
  multihit?: [number, number];
  /** [num, den] of damage dealt */
  drain?: [number, number];
  recoil?: [number, number];
  /** [num, den] of max HP healed (Recover etc.) */
  heal?: [number, number];
  critRatio: number;
  /** Primary status inflicted (Will-O-Wisp, Thunder Wave, Toxic) */
  status?: StatusId;
  /** Boosts applied to target by a status move (Growl) */
  boosts?: Boosts;
  /** Boosts to user (Swords Dance, Close Combat drops) */
  selfBoosts?: Boosts;
  /** Secondary effect: chance% + status/boosts/flinch */
  secondary?: { chance: number; status?: StatusId; boosts?: Boosts; selfBoosts?: Boosts; volatile?: string };
  weather?: Exclude<WeatherId, null>;
  /** Needs a charge turn (Solar Beam without sun, Sky Attack) */
  charge: boolean;
  /** Must recharge after (Hyper Beam) */
  recharge: boolean;
  fx: MoveFx;
  /** Main FX colour (css) – usually from type */
  color: string;
}

export interface PokemonSet {
  species: string;   // showdown id
  name?: string;     // nickname / display name
  level: number;
  ability: string;   // display name e.g. "Intimidate"
  item?: string;
  nature?: string;
  moves: string[];   // move ids
  shiny?: boolean;
  /** exact spreads (e.g. SoulGold trainer data); default 84 EVs / 31 IVs everywhere */
  evs?: Partial<Stats>;
  ivs?: Partial<Stats>;
}

export interface TrainerDef {
  id: string;
  name: string;
  /** URL or path to the large VS-card / HUD art */
  art: string;
  /** Card background colour on the VS screen */
  color: string;
  team: PokemonSet[];
  /** e.g. "Pewter City Gym Leader", "Kanto Champion" */
  title?: string;
  /** Arena id (src/render/arena.ts ARENAS) this trainer is fought at by default */
  home?: string;
  /** Overworld sheet key (public/overworlds/<key>.png) for the in-arena trainer sprite */
  overworld?: string;
  /** Region / generation tag for grouping in menus, e.g. "Kanto" */
  region?: string;
}

// ───────────────────────── Simulation output (src/sim) ─────────────────────────

export type Side = 0 | 1;

/** Events the headless sim emits; renderer + HUD consume them. Positions are arena units (see ARENA). */
export type BattleEvent =
  | { t: 'sendOut'; side: Side; slot: number; x: number; y: number }
  | { t: 'recall'; side: Side; slot: number }
  | { t: 'moveUse'; side: Side; move: string; target: Side }
  | { t: 'hit'; side: Side; move: string; damage: number; eff: number; crit: boolean; x: number; y: number }
  | { t: 'miss'; side: Side; move: string }
  | { t: 'heal'; side: Side; amount: number }
  | { t: 'boost'; side: Side; stat: BoostId; amount: number }
  | { t: 'status'; side: Side; status: StatusId | null }
  | { t: 'ability'; side: Side; ability: string; text?: string }
  | { t: 'weather'; weather: WeatherId; text: string }
  | { t: 'faint'; side: Side; slot: number }
  | { t: 'text'; text: string; side?: Side }
  | { t: 'mega'; side: Side; slot: number; from: string; to: string }
  /** two beams met head-on; `winner` pushed through (or null = both cancelled) */
  | { t: 'clash'; x: number; y: number; moves: [string, string]; types: [string, string]; winner: Side | null }
  /** arena event lifecycle: warn (transition starts) → active → ending (transition back) → end */
  | { t: 'arena'; kind: 'flood' | 'eruption' | 'freeze' | 'storm' | 'meteor' | 'overgrowth'; state: 'warn' | 'active' | 'ending' | 'end'; rafts: { x: number; y: number; r: number }[] }
  /** a telegraphed strike appears on the floor (lands at sim time `at`) */
  | { t: 'hazard'; kind: 'geyser' | 'bolt' | 'meteor'; x: number; y: number; r: number; at: number }
  /** the strike lands */
  | { t: 'hazardHit'; kind: 'geyser' | 'bolt' | 'meteor'; x: number; y: number; r: number }
  | { t: 'win'; side: Side };
