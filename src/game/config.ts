// Contract between the menus (src/ui/menu*) and the battle screen (src/game/*).
import type { PokemonSet, TrainerDef } from '../types';
import type { Era } from '../data/era';
import type { JourneyRef } from '../data/journey/types';

export type GameMode = 'watch' | 'play' | 'online';
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface BattleConfig {
  mode: GameMode;
  /** [left/player, right/opponent] */
  trainers: [TrainerDef, TrainerDef];
  /** ArenaTheme id from src/render/arena.ts ARENAS */
  arena: string;
  seed: number;
  difficulty: Difficulty;
  /** Initial sim speed multiplier (watch mode) */
  speed: 1 | 2 | 4;
  /** Old (Gen 1-4) or new (Gen 5-9) generation side of the site; picks spectators etc. */
  era?: Era;
  /** set when this battle is a Johto Journey fight (player is side 0) */
  journey?: JourneyRef;
  /** Studio (owner only): record the whole battle to a video file at this exact resolution */
  record?: RecordOptions;
  /** mode 'online': the room connection + the server's match start (seed, teams, sides). trainers/arena/seed above must
   *  match `online.start` — build them with netplay's `onlineConfig()`. */
  online?: OnlineMatch;
}

export interface RecordOptions {
  /** output size in pixels: 1920×1080 (YouTube) or 1080×1920 (Shorts / TikTok / Reels) */
  width: number;
  height: number;
  /** include battle music in the recording (SFX are always included) */
  music: boolean;
}

export interface OnlineMatch {
  link: import('../net/rt-types').RoomLink;
  start: import('../net/rt-types').MatchStart;
  /** reconnect / spectator: input history to fast-forward through before going live */
  catchup?: { logs: [import('../sim/battle').InputFrame[], import('../sim/battle').InputFrame[]]; upto: [number, number] };
}

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  screenShake: boolean;
  damageNumbers: boolean;
  showNameTags: boolean;
}

export interface SavedTeam {
  id: string;
  name: string;
  team: PokemonSet[];
}

export interface MenuCallbacks {
  start(cfg: BattleConfig): void;
}

/** Online battles end with the server's verdict instead of a local result (see rt-types MatchEnd). */
export type OnlineEnd = import('../net/rt-types').MatchEnd;

/** Outcome of a finished battle, reported back to the menus (journey progress, stats). */
export interface BattleResult {
  cfg: BattleConfig;
  winner: 0 | 1;
  /** seconds of battle time */
  time: number;
  /** Pokémon left on the winning side */
  remaining: number;
  /** recorded human inputs (play mode) — with cfg.seed + teams the server can replay and verify the win */
  log: import('../sim/battle').InputFrame[];
  /** sim steps the battle took */
  ticks: number;
}
