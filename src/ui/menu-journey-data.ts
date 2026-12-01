// Johto Journey data glue: lazy loading, unlock rules, level cap, trainer → TrainerDef.

import type { PokemonSet, TrainerDef } from '../types';
import type { BossKind, JourneyData, JourneyMon, JourneyProgress, JourneyStage, JourneyTrainer } from '../data/journey/types';
import { getMove, getSpecies } from '../data/dex';
import { getAvatar } from './store';

// import.meta.glob instead of import('./soulgold-journey.json'): resolves to {} (no build error)
// while the extractor has not written the file yet, and picks it up once it exists.
const files = import.meta.glob<{ default: JourneyData }>('../data/journey/*.json');

let cache: Promise<JourneyData | null> | null = null;

/** The journey data, or null while it is still being prepared. Retries until it appears. */
export function loadJourney(): Promise<JourneyData | null> {
  // Dev/preview hook (menu-dev): window.__PBG_JOURNEY__ = <JourneyData> overrides the file.
  const injected = import.meta.env.DEV ? (globalThis as { __PBG_JOURNEY__?: JourneyData }).__PBG_JOURNEY__ : undefined;
  if (injected) return Promise.resolve(normalize(injected));
  if (!cache) {
    const key = Object.keys(files).find((k) => /soulgold-journey\.json$/.test(k)) ?? Object.keys(files)[0];
    cache = key
      ? files[key]()
          .then((m) => normalize(m.default))
          .catch((err) => {
            console.warn('[journey] could not load data', err);
            return null;
          })
      : Promise.resolve(null);
    void cache.then((d) => {
      if (!d) cache = null; // try again next time
    });
  }
  return cache;
}

function normalize(d: JourneyData | undefined): JourneyData | null {
  if (!d || !Array.isArray(d.stages) || !d.stages.length) return null;
  const stages = d.stages
    .filter((s) => s && Array.isArray(s.trainers))
    .map((s) => ({ ...s, trainers: s.trainers.filter((t) => t && t.key && Array.isArray(t.party)) }))
    .sort((a, b) => a.order - b.order);
  return { ...d, stages };
}

// ───────────────────────── badges ─────────────────────────

export interface BadgeInfo {
  name: string;
  region: 'Johto' | 'Kanto';
  color: string;
  leader: string;
}

/** The 16 badges in story order (Johto then Kanto), with gem colours for the badge case. */
export const BADGES: BadgeInfo[] = [
  { name: 'Zephyr Badge', region: 'Johto', color: '#9fb8d8', leader: 'Falkner' },
  { name: 'Hive Badge', region: 'Johto', color: '#d84a3a', leader: 'Bugsy' },
  { name: 'Plain Badge', region: 'Johto', color: '#f2c94c', leader: 'Whitney' },
  { name: 'Fog Badge', region: 'Johto', color: '#8f6bd8', leader: 'Morty' },
  { name: 'Storm Badge', region: 'Johto', color: '#e08a3c', leader: 'Chuck' },
  { name: 'Mineral Badge', region: 'Johto', color: '#b9c2cc', leader: 'Jasmine' },
  { name: 'Glacier Badge', region: 'Johto', color: '#7fd3f0', leader: 'Pryce' },
  { name: 'Rising Badge', region: 'Johto', color: '#4a6fd8', leader: 'Clair' },
  { name: 'Boulder Badge', region: 'Kanto', color: '#a8a8a8', leader: 'Brock' },
  { name: 'Cascade Badge', region: 'Kanto', color: '#4aa8e8', leader: 'Misty' },
  { name: 'Thunder Badge', region: 'Kanto', color: '#f2a93c', leader: 'Lt. Surge' },
  { name: 'Rainbow Badge', region: 'Kanto', color: '#6cc46c', leader: 'Erika' },
  { name: 'Soul Badge', region: 'Kanto', color: '#e86aa8', leader: 'Janine' },
  { name: 'Marsh Badge', region: 'Kanto', color: '#e8c84a', leader: 'Sabrina' },
  { name: 'Volcano Badge', region: 'Kanto', color: '#e8573a', leader: 'Blaine' },
  { name: 'Earth Badge', region: 'Kanto', color: '#5fbf7a', leader: 'Blue' },
];

export function badgeInfo(name: string): BadgeInfo | undefined {
  const n = name.toLowerCase();
  return BADGES.find((b) => b.name.toLowerCase() === n || n.startsWith(b.name.split(' ')[0].toLowerCase()));
}

// ───────────────────────── progress rules ─────────────────────────

export const BOSS_LABEL: Record<BossKind, string> = {
  gym: 'Gym Leader',
  elite: 'Elite Four',
  champion: 'Champion',
  rival: 'Rival',
  admin: 'Rocket Admin',
  legend: 'Legend',
  postgame: 'Post-game',
};

export const BOSS_COLOR: Record<BossKind, string> = {
  gym: '#2a75bb',
  elite: '#6b3fa0',
  champion: '#e0a800',
  rival: '#ee1515',
  admin: '#3a3a4a',
  legend: '#1d2c5e',
  postgame: '#b3000c',
};

export function isBeaten(p: JourneyProgress, t: JourneyTrainer): boolean {
  return p.beaten.includes(t.key);
}

/** Badge-scaled gym variants in a stage ("Jasmine (4 badges)" / "(5 badges)" / "(6 badges)"), by badge. */
function badgeGroups(s: JourneyStage): Map<string, JourneyTrainer[]> {
  const m = new Map<string, JourneyTrainer[]>();
  for (const t of s.trainers) {
    if (!t.badge) continue;
    const list = m.get(t.badge) ?? [];
    list.push(t);
    m.set(t.badge, list);
  }
  return m;
}

/**
 * The variant of a badge fight the player faces now: the one already beaten, else the highest
 * `requiresBadges` tier not above the current badge count. undefined = not reachable yet.
 */
export function currentVariant(group: JourneyTrainer[], p: JourneyProgress): JourneyTrainer | undefined {
  const won = group.find((t) => isBeaten(p, t));
  if (won) return won;
  const n = p.badges.length;
  return group
    .filter((t) => (t.requiresBadges ?? 0) <= n)
    .sort((a, b) => (b.requiresBadges ?? 0) - (a.requiresBadges ?? 0))[0];
}

function lowestVariant(group: JourneyTrainer[]): JourneyTrainer {
  return [...group].sort((a, b) => (a.requiresBadges ?? 0) - (b.requiresBadges ?? 0))[0];
}

/** The rival takes the starter that beats yours (HGSS rule). */
const RIVAL_STARTER: Record<string, string> = { chikorita: 'cyndaquil', cyndaquil: 'totodile', totodile: 'chikorita' };
const STARTER_VARIANT = /\((chikorita|cyndaquil|totodile)\)\s*$/i;
const FEMALE_AVATARS = new Set(['lyra', 'may', 'dawn', 'hilda', 'rosa', 'serena', 'selene', 'gloria']);

/**
 * Trainers listed for a stage, with documented alternatives collapsed to the one this player meets:
 * badge-scaled gym variants → the tier that applies now; "Silver (Totodile)"-style variants → the
 * rival holding the starter that beats yours; Crystal/Gold pairs → the friend of the other gender.
 */
export function visibleTrainers(s: JourneyStage, p: JourneyProgress): JourneyTrainer[] {
  const shown = new Set<JourneyTrainer>();
  for (const g of badgeGroups(s).values()) shown.add(g.length > 1 ? currentVariant(g, p) ?? lowestVariant(g) : g[0]);
  const rivalPick = p.starter ? RIVAL_STARTER[p.starter] : undefined;
  const variants = s.trainers.filter((t) => STARTER_VARIANT.test(t.name));
  const keepVariant = variants.find((t) => STARTER_VARIANT.exec(t.name)![1].toLowerCase() === rivalPick) ?? variants[0];
  const hasPair = s.trainers.some((t) => /^crystal\b/i.test(t.name)) && s.trainers.some((t) => /^gold\b/i.test(t.name));
  const friend = FEMALE_AVATARS.has(getAvatar()) ? /^gold\b/i : /^crystal\b/i;
  return s.trainers.filter((t) => {
    if (t.badge && !shown.has(t)) return false;
    if (STARTER_VARIANT.test(t.name) && t !== keepVariant) return false;
    if (hasPair && /^(crystal|gold)\b/i.test(t.name) && !friend.test(t.name)) return false;
    return true;
  });
}

/** Can this trainer be fought right now? */
export function trainerAvailable(p: JourneyProgress, t: JourneyTrainer, s?: JourneyStage): boolean {
  if (t.badge && s) {
    const g = badgeGroups(s).get(t.badge) ?? [t];
    if (g.length > 1) return currentVariant(g, p) === t;
  }
  return (t.requiresBadges ?? 0) <= p.badges.length;
}

/** What blocks the route after a stage: its badges (earned via any variant) and its non-rematch bosses. */
export interface Gate {
  label: string;
  done: boolean;
}

export function stageGates(s: JourneyStage, p: JourneyProgress): Gate[] {
  const gates: Gate[] = [];
  for (const [badge, g] of badgeGroups(s)) {
    if (!g.some((t) => t.boss)) continue;
    const who = (currentVariant(g, p) ?? lowestVariant(g)).name.replace(/\s*\(.*\)\s*$/, '');
    gates.push({ label: who, done: p.badges.includes(badge) || g.some((t) => isBeaten(p, t)) });
  }
  for (const t of visibleTrainers(s, p)) {
    if (!t.boss || t.badge || t.requiresBadges) continue;
    gates.push({ label: t.name.replace(STARTER_VARIANT, '').trim(), done: isBeaten(p, t) });
  }
  return gates;
}

/** Bosses that gate the next stage (kept for callers that want trainer objects). */
export function gatingBosses(s: JourneyStage): JourneyTrainer[] {
  return s.trainers.filter((t) => t.boss && (!t.requiresBadges || t.badge));
}

/** A stage unlocks once every gate in all earlier stages is cleared. */
export function stageUnlocked(d: JourneyData, p: JourneyProgress, stage: JourneyStage): boolean {
  return firstBlocker(d, p, stage) === null;
}

/** Name of the first uncleared gate before `stage`, or null when the stage is open. */
export function firstBlocker(d: JourneyData, p: JourneyProgress, stage: JourneyStage): string | null {
  for (const s of d.stages) {
    if (s.order >= stage.order) break;
    const g = stageGates(s, p).find((x) => !x.done);
    if (g) return g.label;
  }
  return null;
}

export function stageStats(p: JourneyProgress, s: JourneyStage): { total: number; beaten: number; cleared: boolean; gated: boolean } {
  const avail = visibleTrainers(s, p).filter((t) => trainerAvailable(p, t, s) || isBeaten(p, t));
  const beaten = avail.filter((t) => isBeaten(p, t)).length;
  const gates = stageGates(s, p);
  return { total: avail.length, beaten, cleared: gates.every((g) => g.done), gated: gates.length > 0 };
}

export function partyFor(t: JourneyTrainer, difficulty: JourneyProgress['difficulty']): JourneyMon[] {
  return difficulty === 'hard' ? t.hard ?? t.party : t.party;
}

/** Next gym fight still to win, in story order (falls back to the Elite Four / Champion). */
export function nextGymBoss(d: JourneyData, p: JourneyProgress): { stage: JourneyStage; trainer: JourneyTrainer } | null {
  let fallback: { stage: JourneyStage; trainer: JourneyTrainer } | null = null;
  for (const s of d.stages) {
    for (const [badge, g] of badgeGroups(s)) {
      if (p.badges.includes(badge) || g.some((t) => isBeaten(p, t))) continue;
      if (!g.some((t) => t.boss === 'gym')) continue;
      return { stage: s, trainer: currentVariant(g, p) ?? lowestVariant(g) };
    }
    if (!fallback) {
      const t = s.trainers.find((x) => (x.boss === 'elite' || x.boss === 'champion') && !x.requiresBadges && !isBeaten(p, x));
      if (t) fallback = { stage: s, trainer: t };
    }
  }
  return fallback;
}

/** SoulGold-style level cap: the highest level in the next unbeaten gym leader's party. */
export function levelCap(d: JourneyData, p: JourneyProgress): number {
  const next = nextGymBoss(d, p);
  if (!next) return 100;
  const party = partyFor(next.trainer, p.difficulty);
  return Math.max(5, ...party.map((m) => m.level || 5));
}

// ───────────────────────── conversion ─────────────────────────

type SetsModule = typeof import('../data/sets');

/** Effect fingerprint of a status move, so two moves that do the same thing are not both picked. */
function statusSig(id: string): string {
  const m = getMove(id);
  if (!m) return id;
  return JSON.stringify([m.status, m.boosts, m.selfBoosts, m.heal, m.weather, m.volatileStatus, m.sideCondition, m.terrain, m.target]);
}

/** Attacks that rarely deal damage for an AI trainer (need a berry, a stored stockpile, sleep…). */
const DUD_ATTACKS = new Set(['naturalgift', 'fling', 'spitup', 'lastresort', 'snore', 'dreameater', 'focuspunch', 'belch', 'synchronoise']);

function isDamaging(id: string): boolean {
  const m = getMove(id);
  return !!m && m.category !== 'Status' && !DUD_ATTACKS.has(m.id) && (m.basePower > 0 || m.variablePower || m.ohko);
}

/**
 * Moves for a trainer mon documented without a moveset, generated the way the games do: the last
 * four level-up moves at or below its level (SoulGold learnsets), skipping status moves that
 * duplicate an effect already picked and keeping at least two damaging moves when possible.
 * Falls back to a random-battle set when there is no SoulGold learnset.
 */
export function generatedMoves(species: string, level: number, sets: SetsModule): string[] {
  const learnset = sets.soulGoldLevelUp(species);
  if (learnset && learnset.length) {
    // learn order up to the level; re-learning moves to the end like the games' move "slot" queue
    const seq: string[] = [];
    for (const [lvl, id] of learnset) {
      if (lvl > level || !getMove(id)) continue;
      const i = seq.indexOf(id);
      if (i >= 0) seq.splice(i, 1);
      seq.push(id);
    }
    const newestFirst = [...seq].reverse();
    const pick: string[] = [];
    const sigs = new Set<string>();
    for (const id of newestFirst) {
      if (!isDamaging(id)) {
        const sig = statusSig(id);
        if (sigs.has(sig)) continue;
        sigs.add(sig);
      }
      pick.push(id);
      if (pick.length === 4) break;
    }
    const spare = newestFirst.filter((id) => !pick.includes(id) && isDamaging(id));
    let dmg = pick.filter(isDamaging).length;
    while (dmg < 2 && spare.length) {
      const idx = pick.map(isDamaging).lastIndexOf(false); // oldest status move
      if (idx >= 0) pick[idx] = spare.shift()!;
      else if (pick.length < 4) pick.push(spare.shift()!);
      else break;
      dmg++;
    }
    if (pick.length) return pick.reverse();
  }
  try {
    return sets.randomSet(species).moves.slice(0, 4);
  } catch {
    return [];
  }
}

export function monToSet(m: JourneyMon, sets?: SetsModule): PokemonSet {
  const sp = getSpecies(m.species);
  const species = sp?.id ?? m.species;
  let moves = m.moves.filter((id) => !!id).slice(0, 4);
  if (!moves.length && sets) moves = generatedMoves(species, m.level, sets);
  const set: PokemonSet = {
    species,
    level: m.level,
    ability: m.ability || sp?.abilities[0] || '',
    moves,
  };
  if (m.item) set.item = m.item;
  if (m.nature) set.nature = m.nature;
  if (m.evs) set.evs = { ...m.evs };
  if (m.ivs) set.ivs = { ...m.ivs };
  return set;
}

/** Pass `sets` (the lazily loaded data/sets module) so empty documented movesets get generated moves. */
export function journeyTrainerDef(t: JourneyTrainer, difficulty: JourneyProgress['difficulty'], sets?: SetsModule): TrainerDef {
  return {
    id: t.key,
    name: t.name,
    art: t.art,
    color: t.boss ? BOSS_COLOR[t.boss] : '#8a8aa0',
    team: partyFor(t, difficulty).map((m) => monToSet(m, sets)),
    title: t.cls,
    overworld: t.overworld,
    region: 'Johto',
  };
}

export function findTrainer(d: JourneyData, stageId: string, key: string): { stage: JourneyStage; trainer: JourneyTrainer } | null {
  const stage = d.stages.find((s) => s.id === stageId) ?? d.stages.find((s) => s.trainers.some((t) => t.key === key));
  const trainer = stage?.trainers.find((t) => t.key === key);
  return stage && trainer ? { stage, trainer } : null;
}

export const STARTERS = ['chikorita', 'cyndaquil', 'totodile'] as const;
