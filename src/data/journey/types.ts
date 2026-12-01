// Johto Journey (story mode) data contract. Data comes from the SoulGold romhack documentation
// (https://eemeliri.github.io/soulgold/trainers/), kept as documented (mixed generations allowed).

import type { Stats } from '../../types';

export interface JourneyMon {
  /** Showdown species id, e.g. "geodudealola" */
  species: string;
  level: number;
  ability?: string;
  item?: string;
  nature?: string;
  /** Showdown move ids (empty slots / "None" dropped) */
  moves: string[];
  evs?: Partial<Stats>;
  ivs?: Partial<Stats>;
}

export type BossKind = 'gym' | 'elite' | 'champion' | 'rival' | 'admin' | 'legend' | 'postgame';

export interface JourneyTrainer {
  /** unique within the journey, e.g. "violet-gym/falkner-1" */
  key: string;
  /** display name as documented, e.g. "Falkner", "Grunt 21", "Elder Li" */
  name: string;
  /** trainer class if known, e.g. "Bird Keeper", "Youngster" */
  cls?: string;
  /** Showdown trainer sprite URL for the VS card */
  art: string;
  /** overworld sheet key (public/overworlds/<key>.png) for the arena sprite, if one fits */
  overworld?: string;
  party: JourneyMon[];
  /** "(Hard)" variant of the same fight, when documented */
  hard?: JourneyMon[];
  boss?: BossKind;
  /** badge awarded for beating this trainer (gym leaders), e.g. "Zephyr Badge" */
  badge?: string;
  /** rematch / post-game variant (e.g. "Elder Li (8 Badges)") — only unlocked after `requiresBadges` */
  requiresBadges?: number;
}

export interface JourneyStage {
  /** e.g. "violet-gym", "route-30" */
  id: string;
  /** location name as documented, e.g. "Violet City Gym" */
  name: string;
  region: 'Johto' | 'Kanto';
  /** arena id to fight in (src/render/arena.ts ARENAS / docs/arenas.md) */
  arena: string;
  /** stage order along the story path (0-based) */
  order: number;
  trainers: JourneyTrainer[];
}

export interface JourneyData {
  source: string;
  generated: string;
  stages: JourneyStage[];
}

/** Saved player progress (ui/store.ts persists it). */
export interface JourneyProgress {
  difficulty: 'normal' | 'hard';
  /** trainer keys beaten */
  beaten: string[];
  badges: string[];
  /** chosen starter species id */
  starter?: string;
  /** play (you control) or auto (watch your team) */
  battleMode: 'play' | 'watch';
}

/** What the battle screen reports back for a journey fight. */
export interface JourneyRef {
  stage: string;
  trainer: string;
  difficulty: 'normal' | 'hard';
}
