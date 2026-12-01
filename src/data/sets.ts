// Random sets & teams, powered by Pokémon Showdown's gen 9 Random Battle generator (@pkmn/randoms).
//
// NOTE (bundle weight): @pkmn/randoms pulls in @pkmn/sim (~7 MB minified / ~1.2 MB gzip on its own).
// Everything that touches it lives in this file so the rest of the game can stay on the lighter
// @pkmn/dex. Consider `import('./data/sets.ts')` lazily from UI code if first-load size matters.

import { hasSpriteFor } from './sprite-filter.ts';
import { TeamGenerators } from '@pkmn/randoms';
import type { PokemonSet, Stats } from '../types.ts';
import { DEX, getMove, getSpecies, toID, type MoveInfoEx, type SpeciesInfoEx } from './dex.ts';
import sgLearnsetsJson from './soulgold/learnsets.json' with { type: 'json' };

// ───────────────────────── SoulGold learnsets ─────────────────────────

const SG_LEARNSETS = sgLearnsetsJson as unknown as {
  /** SoulGold move number -> Showdown (or sg-) move id */
  moves: (string | null)[];
  species: Record<string, { all: number[]; lvl: number[] }>;
};
const sgPoolCache = new Map<string, string[] | null>();

/** The SoulGold learnset (level-up + TM/HM + tutor + egg) for a species, or null if SoulGold doesn't document it. */
export function soulGoldLearnset(speciesId: string): string[] | null {
  const sp = getSpecies(speciesId);
  if (!sp) return null;
  if (sgPoolCache.has(sp.id)) return sgPoolCache.get(sp.id)!;
  const entry = SG_LEARNSETS.species[sp.id] ?? (sp.battleOnlyBase ? SG_LEARNSETS.species[sp.battleOnlyBase] : undefined);
  const pool = entry ? entry.all.map((n) => SG_LEARNSETS.moves[n]).filter((m): m is string => !!m) : null;
  sgPoolCache.set(sp.id, pool);
  return pool;
}

/** SoulGold level-up moves as [level, moveId] pairs (for the Pokédex), or null. */
export function soulGoldLevelUp(speciesId: string): [number, string][] | null {
  const sp = getSpecies(speciesId);
  const entry = sp && (SG_LEARNSETS.species[sp.id] ?? (sp.battleOnlyBase ? SG_LEARNSETS.species[sp.battleOnlyBase] : undefined));
  if (!entry) return null;
  const out: [number, string][] = [];
  for (let i = 0; i + 1 < entry.lvl.length; i += 2) {
    const id = SG_LEARNSETS.moves[entry.lvl[i + 1]];
    if (id) out.push([entry.lvl[i], id]);
  }
  return out;
}

/** PokemonSet plus the extra info random battles give us. */
export interface RandomPokemonSet extends PokemonSet {
  teraType?: string;
  /** Showdown random-battle role ("Fast Attacker", ...) or "Fallback" for heuristic sets */
  role?: string;
}

// ───────────────────────── Generator plumbing ─────────────────────────

/** Shape of the gen 9 RandomTeams instance we rely on (randomSet etc. aren't on the public interface). */
interface ShowdownRandomSet {
  name: string;
  species: string;
  speciesId?: string;
  moves: string[];
  ability: string;
  item: string;
  level: number;
  shiny: boolean;
  nature?: string;
  teraType?: string;
  role?: string;
}
interface Gen9Generator {
  prng: { random(m?: number, n?: number): number };
  setSeed(seed: any): void;
  getTeam(): ShowdownRandomSet[];
  randomSet(species: string, teamDetails?: object, isLead?: boolean, isDoubles?: boolean): ShowdownRandomSet;
  randomSets: Record<string, { level: number; sets: { role: string; movepool: string[]; abilities: string[] }[] }>;
  dex: { species: { getMovePool(id: string, isNatDex?: boolean): Set<string> } };
}

/** Number -> Showdown gen5 PRNG seed string ("gen5," + 16 hex digits). */
function seedString(seed: number): string {
  const s = Math.floor(seed) | 0;
  const a = (s >>> 0).toString(16).padStart(8, '0');
  const b = (Math.imul(s ^ 0x9e3779b9, 0x85ebca6b) >>> 0).toString(16).padStart(8, '0');
  return `gen5,${a}${b}`;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}

let generator: Gen9Generator | null = null;
/** Lazily-built shared generator; does NOT touch its PRNG (use for .dex / .randomSets lookups). */
function ensureGen(): Gen9Generator {
  generator ??= TeamGenerators.getTeamGenerator('gen9randombattle', seedString(0) as any) as unknown as Gen9Generator;
  return generator;
}
/** Shared generator reseeded for a deterministic draw. */
function gen(seed: number): Gen9Generator {
  const g = ensureGen();
  g.setSeed(seedString(seed));
  return g;
}

/** Small deterministic PRNG for the heuristic fallback. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Species ids that have a gen 9 random-battle entry. */
export function hasRandomSet(speciesId: string): boolean {
  return toID(speciesId) in ensureGen().randomSets;
}

// ───────────────────────── Set conversion ─────────────────────────

function validMoves(moves: string[]): string[] {
  const out: string[] = [];
  for (const m of moves) {
    const mv = getMove(m);
    if (mv && !out.includes(mv.id)) out.push(mv.id);
    if (out.length === 4) break;
  }
  return out;
}

/**
 * SoulGold legality for a Showdown random set: drop moves the species can't learn in SoulGold (topping up from the
 * heuristic set) and swap an ability SoulGold doesn't give the species for its first SoulGold ability.
 */
function soulGoldAdjust(set: RandomPokemonSet, sp: SpeciesInfoEx, seed: number): RandomPokemonSet {
  if (sp.source !== 'soulgold') return set;
  const pool = soulGoldLearnset(sp.id);
  if (pool) {
    const legal = new Set(pool);
    const kept = set.moves.filter((m) => legal.has(m));
    if (kept.length < set.moves.length || kept.length < 4) {
      for (const m of heuristicSet(sp, seed).moves) {
        if (kept.length >= 4) break;
        if (!kept.includes(m)) kept.push(m);
      }
    }
    if (kept.length) set.moves = kept;
  }
  if (!sp.abilities.includes(set.ability)) {
    set.ability = sp.abilities.find((a) => DEX.abilities.get(a).exists) ?? sp.abilities[0] ?? set.ability;
  }
  return set;
}

function fromShowdown(set: ShowdownRandomSet, species: SpeciesInfoEx): RandomPokemonSet {
  const out: RandomPokemonSet = {
    species: species.id,
    name: species.name,
    level: set.level,
    ability: set.ability,
    moves: validMoves(set.moves),
    shiny: !!set.shiny,
  };
  if (set.item) out.item = set.item;
  if (set.nature) out.nature = set.nature;
  if (set.teraType) out.teraType = set.teraType;
  if (set.role) out.role = set.role;
  return out;
}

// ───────────────────────── Heuristic fallback ─────────────────────────

const BANNED_FALLBACK = new Set([
  'focuspunch', 'lastresort', 'dreameater', 'belch', 'synchronoise', 'steelroller', 'skydrop',
  'futuresight', 'doomdesire', 'explosion', 'selfdestruct', 'mistyexplosion', 'finalgambit',
  'memento', 'mindblown', 'chloroblast', 'shelltrap', 'beakblast', 'snore', 'spitup', 'fling',
  'naturalgift', 'present', 'burnup', 'doubleshock', 'hyperspacefury', 'struggle', 'uproar',
  'thrash', 'petaldance', 'rollout', 'iceball', 'round', 'echoedvoice', 'furycutter',
  'firstimpression', 'fakeout', 'suckerpunch', 'upperhand', 'poltergeist', 'solarblade', 'meteorbeam',
]);
const SETUP_MOVES = ['swordsdance', 'dragondance', 'nastyplot', 'calmmind', 'bulkup', 'quiverdance', 'shellsmash', 'shiftgear', 'coil', 'victorydance'];
const RECOVERY_MOVES = ['recover', 'roost', 'slackoff', 'softboiled', 'moonlight', 'synthesis', 'morningsun', 'milkdrink', 'shoreup'];

function fallbackLevel(sp: SpeciesInfoEx): number {
  if (sp.randomLevel) return sp.randomLevel;
  return Math.max(65, Math.min(100, Math.round(95 - (sp.bst - 400) / 10)));
}

function movePoolFor(sp: SpeciesInfoEx): string[] {
  const sgPool = soulGoldLearnset(sp.id);
  if (sgPool) return sgPool;
  const dex = ensureGen().dex;
  let pool = [...dex.species.getMovePool(sp.id, true)];
  if (!pool.length && sp.battleOnlyBase) pool = [...dex.species.getMovePool(sp.battleOnlyBase, true)];
  if (!pool.length) pool = [...dex.species.getMovePool(toID(sp.baseSpecies), true)];
  return pool;
}

function heuristicSet(sp: SpeciesInfoEx, seed: number): RandomPokemonSet {
  const rnd = mulberry32(seed ^ 0x5bd1e995);
  const pool = movePoolFor(sp)
    .map((id) => getMove(id))
    .filter((m): m is MoveInfoEx => !!m && (m.isNonstandard === null || m.isNonstandard === 'Past'));
  const legal = pool.filter((m) => m.isNonstandard === null);
  const usable = legal.length >= 4 ? legal : pool;

  const { atk, spa } = sp.baseStats as Stats;
  const physicalBias = atk / Math.max(atk, spa);
  const specialBias = spa / Math.max(atk, spa);
  const scoreOf = (m: MoveInfoEx): number => {
    const hits = m.multihit ? (m.multihit[0] + m.multihit[1]) / 2 : 1;
    const acc = m.accuracy === true ? 1 : m.accuracy / 100;
    const stab = sp.types.includes(m.type) ? 1.5 : 1;
    const cat = m.category === 'Physical' ? physicalBias : specialBias;
    const recoil = m.recoil ? 0.9 : 1;
    const prio = m.priority > 0 ? 0.85 : 1;
    const drawback = m.selfBoosts && Object.values(m.selfBoosts).some((v) => (v ?? 0) < 0) ? 0.95 : 1;
    return m.basePower * hits * acc * stab * cat * recoil * prio * drawback * (0.85 + rnd() * 0.3);
  };
  const attacks = usable
    .filter(
      (m) =>
        m.category !== 'Status' && m.basePower >= 40 && !m.charge && !m.recharge && !m.ohko &&
        !BANNED_FALLBACK.has(m.id),
    )
    .map((m) => ({ m, score: scoreOf(m) }))
    .sort((a, b) => b.score - a.score);

  const chosen: MoveInfoEx[] = [];
  const usedTypes = new Set<string>();
  // 1) best STAB per type, 2) best coverage of new types.
  for (const t of sp.types) {
    const best = attacks.find((a) => a.m.type === t);
    if (best && chosen.length < 4) {
      chosen.push(best.m);
      usedTypes.add(t);
    }
  }
  for (const a of attacks) {
    if (chosen.length >= 3) break;
    if (usedTypes.has(a.m.type)) continue;
    chosen.push(a.m);
    usedTypes.add(a.m.type);
  }
  // 4th slot: sometimes setup or recovery, otherwise another attack.
  if (chosen.length < 4) {
    const ids = new Set(usable.map((m) => m.id));
    const setup = SETUP_MOVES.find((id) => ids.has(id));
    const recovery = RECOVERY_MOVES.find((id) => ids.has(id));
    const roll = rnd();
    if (setup && roll < 0.4) chosen.push(getMove(setup)!);
    else if (recovery && roll < 0.65) chosen.push(getMove(recovery)!);
  }
  for (const a of attacks) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(a.m) && !usedTypes.has(a.m.type)) {
      chosen.push(a.m);
      usedTypes.add(a.m.type);
    }
  }
  for (const a of attacks) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(a.m)) chosen.push(a.m);
  }
  // Pathological pools (Magikarp, Ditto, Smeargle...): take whatever exists.
  for (const m of usable) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(m)) chosen.push(m);
  }
  if (!chosen.length) chosen.push(getMove('struggle')!);

  const abilities = sp.abilities.length ? sp.abilities : ['No Ability'];
  const ability = sp.isMega || sp.battleOnlyBase ? abilities[0] : abilities[Math.floor(rnd() * abilities.length)];
  let item: string;
  if (sp.requiredItem) item = sp.requiredItem;
  else if (sp.nfe) item = 'Eviolite';
  else {
    const bulk = sp.baseStats.hp + sp.baseStats.def + sp.baseStats.spd;
    const offense = Math.max(atk, spa) + sp.baseStats.spe;
    item = offense > bulk * 0.8 ? 'Life Orb' : 'Leftovers';
  }

  return {
    species: sp.id,
    name: sp.name,
    level: fallbackLevel(sp),
    ability,
    item,
    moves: validMoves(chosen.map((m) => m.id)),
    shiny: false,
    role: 'Fallback',
  };
}

// ───────────────────────── Public API ─────────────────────────

/**
 * A random-battle set for a species, deterministic for a given seed.
 * - Species with a gen 9 random-battle entry: Showdown's own generator.
 * - Megas / primals / other battle-only formes: base species' random set, with the forme's ability and
 *   its required item (mega stone / orb).
 * - Anything else (NFEs, past-gen formes without sets): heuristic set from the species' movepool
 *   (best STAB per type + coverage, maybe a setup/recovery move).
 */
export function randomSet(speciesId: string, seed: number = randomSeed()): RandomPokemonSet {
  const sp = getSpecies(speciesId);
  if (!sp) throw new Error(`randomSet: unknown species "${speciesId}"`);
  const g = gen(seed);

  if (sp.id in g.randomSets) {
    const set = soulGoldAdjust(fromShowdown(g.randomSet(sp.id), sp), sp, seed);
    if (set.moves.length) return set;
  }

  const base = sp.battleOnlyBase;
  if (base && base in g.randomSets) {
    const baseSp = getSpecies(base)!;
    const set = fromShowdown(g.randomSet(base), baseSp);
    set.species = sp.id;
    set.name = sp.name;
    set.ability = sp.abilities[0] ?? set.ability;
    if (sp.requiredItem) set.item = sp.requiredItem;
    soulGoldAdjust(set, sp, seed);
    if (set.moves.length) return set;
  }

  return heuristicSet(sp, seed);
}

/**
 * A full random team: `size` distinct (by base species) fully-evolved Pokémon with gen 9 random-battle
 * sets. Deterministic for a given seed.
 */
export function randomTeam(seed: number, size = 6): RandomPokemonSet[] {
  const g = gen(seed);
  const team: RandomPokemonSet[] = [];
  const bases = new Set<string>();
  const tryAdd = (set: ShowdownRandomSet) => {
    if (team.length >= size) return;
    const sp = getSpecies(set.speciesId ?? set.species);
    if (!sp || sp.nfe || !hasSpriteFor(sp.id)) return;
    const baseKey = toID(sp.baseSpecies);
    if (bases.has(baseKey)) return;
    const out = soulGoldAdjust(fromShowdown(set, sp), sp, seed + team.length);
    if (!out.moves.length) return;
    bases.add(baseKey);
    team.push(out);
  };

  for (const set of g.getTeam()) tryAdd(set);

  if (team.length < size) {
    const pool = Object.keys(g.randomSets).filter((id) => {
      const sp = getSpecies(id);
      return sp && !sp.nfe && hasSpriteFor(sp.id);
    });
    for (let guard = 0; team.length < size && guard < 500 && pool.length; guard++) {
      const idx = g.prng.random(pool.length);
      const id = pool[idx];
      pool.splice(idx, 1);
      const sp = getSpecies(id)!;
      if (bases.has(toID(sp.baseSpecies))) continue;
      tryAdd(g.randomSet(id));
    }
  }
  return team;
}

/**
 * Whether a species can learn a move. Uses the SoulGold learnset when SoulGold documents the species
 * (megas fall back to their base forme's), otherwise Showdown's NatDex movepool (incl. past-gen / transfer moves).
 */
export function canLearn(speciesId: string, moveId: string): boolean {
  const sp = getSpecies(speciesId);
  const mv = getMove(moveId);
  if (!sp || !mv) return false;
  return movePoolFor(sp).includes(mv.id);
}
