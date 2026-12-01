// Player progression — shared by the client (badges, bars, toasts), the Pages API (/api/results) and the realtime
// MatchRoom (online results). Pure functions only: level and tier are always DERIVED (from profiles.xp and
// pvp_ratings), never stored. Everything here is cosmetic: nothing unlocks gameplay power, and XP only comes from
// results the server verified (CPU/Journey replays that agree, online matches both clients agreed on).

// ───────────────────────── Trainer Level (XP) ─────────────────────────

export const MAX_LEVEL = 100;

/** XP needed to go from `level` to `level + 1`: 100, 120, 140, … (Level 10 ≈ 30 battles, Level 50 ≈ 550). */
export function xpToNext(level: number): number {
  return 100 + 20 * (Math.max(1, level) - 1);
}

/** Total XP at which `level` is reached (level 1 = 0). */
export function xpForLevel(level: number): number {
  const l = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level))) - 1;
  return 100 * l + 10 * l * (l - 1);
}

export interface LevelInfo {
  level: number;
  /** XP earned inside the current level */
  into: number;
  /** XP the current level needs in total (0 at MAX_LEVEL) */
  need: number;
  /** 0..1 progress to the next level (1 at MAX_LEVEL) */
  frac: number;
}

export function levelInfo(xp: number | undefined | null): LevelInfo {
  const total = Math.max(0, Math.floor(xp ?? 0));
  let level = 1;
  while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level++;
  if (level >= MAX_LEVEL) return { level: MAX_LEVEL, into: total - xpForLevel(MAX_LEVEL), need: 0, frac: 1 };
  const into = total - xpForLevel(level);
  const need = xpToNext(level);
  return { level, into, need, frac: into / need };
}

/** CPU / Journey battles (POST /api/results). Only verified replays earn anything. */
export const CPU_XP = {
  win: { easy: 30, normal: 45, hard: 60 } as Record<'easy' | 'normal' | 'hard', number>,
  /** verified loss: a little for showing up */
  loss: 10,
  /** verified but unranked wins (random / unknown opponent, illegal team) earn this share of a win */
  unrankedShare: 0.5,
} as const;

export function cpuXp(verified: boolean, ranked: boolean, won: boolean, difficulty: 'easy' | 'normal' | 'hard'): number {
  if (!verified) return 0;
  if (!won) return CPU_XP.loss;
  const base = CPU_XP.win[difficulty] ?? CPU_XP.win.normal;
  return ranked ? base : Math.round(base * CPU_XP.unrankedShare);
}

/** Online PvP (MatchRoom). */
export const PVP_XP = {
  ranked: { win: 80, loss: 25 },
  unrated: { win: 50, loss: 15 },
  /** matches shorter than this (60 ticks = 1 s) earn no XP — stops instant-forfeit farming between two accounts */
  minTicks: 30 * 60,
} as const;

/**
 * XP per side for a recorded online match. Forfeits and disconnects pay the winner only; nobody earns XP for a
 * match that ended before PVP_XP.minTicks.
 */
export function pvpXp(rated: boolean, winner: 0 | 1, reason: string, ticks: number, minTicks: number = PVP_XP.minTicks): [number, number] {
  if (ticks < minTicks) return [0, 0];
  const t = rated ? PVP_XP.ranked : PVP_XP.unrated;
  const loserXp = reason === 'ko' ? t.loss : 0;
  return winner === 0 ? [t.win, loserXp] : [loserXp, t.win];
}

// ───────────────────────── ranked tiers (Elo per era) ─────────────────────────

export type TierId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master';

export interface Tier {
  id: TierId;
  label: string;
  /** lowest rating in this tier */
  min: number;
}

/** Everyone starts at 1000 (Silver); K = 32 moves about ±16 per even game. */
export const TIERS: readonly Tier[] = [
  { id: 'bronze', label: 'Bronze', min: 0 },
  { id: 'silver', label: 'Silver', min: 950 },
  { id: 'gold', label: 'Gold', min: 1100 },
  { id: 'platinum', label: 'Platinum', min: 1250 },
  { id: 'diamond', label: 'Diamond', min: 1400 },
  { id: 'master', label: 'Master', min: 1600 },
];

/** Ranked games before a tier is shown (the rating still moves normally during placement). */
export const PLACEMENT_GAMES = 5;

export function tierFor(rating: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (rating >= x.min) t = x;
  return t;
}

export interface Standing {
  /** null while in placement */
  tier: Tier | null;
  /** ranked games played in this era */
  games: number;
  /** placement games left (0 once placed) */
  placementLeft: number;
}

export function standing(rating: number, games: number): Standing {
  const left = Math.max(0, PLACEMENT_GAMES - Math.max(0, games));
  return { tier: left > 0 ? null : tierFor(rating), games, placementLeft: left };
}

/** Next tier up and the rating gap to it (null at Master). */
export function nextTier(rating: number): { tier: Tier; gap: number } | null {
  const cur = tierFor(rating);
  const i = TIERS.indexOf(cur);
  const next = TIERS[i + 1];
  return next ? { tier: next, gap: next.min - rating } : null;
}
