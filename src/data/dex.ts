// Game-data layer: species, moves, type chart, stats, abilities.
// Wraps @pkmn/dex (gen 9) and maps Showdown's data into the shared contracts in ../types.ts.
// Browser-safe: no fs/path. Random-battle levels come from a static table (random-levels.ts)
// so this module does not drag @pkmn/sim / @pkmn/randoms into the bundle.
// SoulGold layer: wherever the SoulGold docs (soulgold.ts) document a species / move / ability, their numbers
// override Showdown's (base stats, types, abilities; move power / accuracy / PP / priority / type / category).

import { Dex, toID as pkmnToID } from '@pkmn/dex';
import type {
  Boosts,
  MoveFx,
  MoveInfo,
  SpeciesInfo,
  StatId,
  Stats,
  StatusId,
  TypeName,
  WeatherId,
} from '../types.ts';
import { RANDOM_LEVELS } from './random-levels.ts';
import { SG_ABILITIES, SG_ITEMS, SG_MOVES, SG_SPECIES, sgCustomKey, type SgKind } from './soulgold.ts';

export { SOULGOLD_URL, SOULGOLD_SITE, type SgKind } from './soulgold.ts';

/** Where a record's numbers come from: SoulGold docs override, or the @pkmn/Showdown fallback. */
export type DataSource = 'soulgold' | 'showdown';

/** Gen 9 dex used for everything in this module. */
export const DEX = Dex.forGen(9);

/** Showdown toID semantics: lowercase, strip everything that isn't [a-z0-9]. */
export function toID(text: unknown): string {
  return pkmnToID(text);
}

// ───────────────────────── Types / colours ─────────────────────────

/** Modern (Scarlet/Violet-era) saturated type palette. */
export const TYPE_COLORS: Record<TypeName, string> = {
  Normal: '#9FA19F',
  Fire: '#E62829',
  Water: '#2980EF',
  Electric: '#FAC000',
  Grass: '#3FA129',
  Ice: '#3DCEF3',
  Fighting: '#FF8000',
  Poison: '#9141CB',
  Ground: '#915121',
  Flying: '#81B9EF',
  Psychic: '#EF4179',
  Bug: '#91A119',
  Rock: '#AFA981',
  Ghost: '#704170',
  Dragon: '#5060E1',
  Dark: '#624D4E',
  Steel: '#60A1B8',
  Fairy: '#EF70EF',
  Stellar: '#40B5A5',
  '???': '#68A090',
};

/** The 18 real battle types (no Stellar / ???). */
export const BATTLE_TYPES: TypeName[] = [
  'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
  'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy',
];

const TYPE_SET = new Set<string>(BATTLE_TYPES);

/**
 * Damage multiplier of an attacking type against a defender's type list (gen 9 chart).
 * Returns the product: 0, 0.25, 0.5, 1, 2 or 4. Stellar / ??? are treated as neutral.
 */
export function typeEffectiveness(moveType: TypeName, defender: TypeName[]): number {
  if (!TYPE_SET.has(moveType)) return 1;
  let mult = 1;
  for (const def of defender) {
    if (!TYPE_SET.has(def)) continue;
    const t = DEX.types.get(def);
    // damageTaken codes: 0 neutral, 1 weak (x2), 2 resist (x0.5), 3 immune (x0)
    const code = (t.damageTaken as Record<string, number>)[moveType] ?? 0;
    if (code === 1) mult *= 2;
    else if (code === 2) mult *= 0.5;
    else if (code === 3) return 0;
  }
  return mult;
}

// ───────────────────────── Species ─────────────────────────

/** Extra fields exposed beyond the shared SpeciesInfo contract. */
export interface SpeciesInfoEx extends SpeciesInfo {
  /** Not fully evolved */
  nfe: boolean;
  /** Mega stone / required item for battle-only formes (e.g. "Mewtwonite Y") */
  requiredItem?: string;
  /** For megas & other battle-only formes: the out-of-battle forme's id ("mewtwo") */
  battleOnlyBase?: string;
  weightkg: number;
  bst: number;
  /** Showdown nonstandard tag (null for current-gen legal, "Past", "Future" = Legends Z-A megas) */
  isNonstandard: string | null;
  /** 'soulgold' when the SoulGold docs override this species' stats / types / abilities */
  source: DataSource;
  /** SoulGold hidden abilities (subset of abilities) */
  hiddenAbilities?: string[];
  /** SoulGold innate abilities (always-on in the hack; informational - not implemented by the sim) */
  innates?: string[];
  /** SoulGold evolutions (target species id, method, param) */
  evolutions?: { to: string; method: string; param?: string }[];
  /** SoulGold's name for this mega's stone (e.g. "Grasstite"); requiredItem keeps Showdown's stone */
  sgStone?: string;
}

const EXCLUDED_NONSTANDARD = new Set(['CAP', 'LGPE', 'Custom', 'Pokestar']);

type DexSpecies = ReturnType<typeof DEX.species.get>;

function isRealSpecies(s: DexSpecies): boolean {
  if (!s.exists) return false;
  if (s.num < 1 || s.num > 1025) return false;
  if (s.isNonstandard && EXCLUDED_NONSTANDARD.has(s.isNonstandard)) return false;
  return true;
}

/** Listed by allSpecies(): additionally drops Gigantamax / Totem formes (not separate battlers here). */
function isListedSpecies(s: DexSpecies): boolean {
  if (!isRealSpecies(s)) return false;
  if (/Gmax|Totem/.test(s.forme)) return false;
  return true;
}

const speciesCache = new Map<string, SpeciesInfoEx | null>();

function toSpeciesInfo(s: DexSpecies): SpeciesInfoEx {
  const abilities = Object.values(s.abilities).filter((a): a is string => !!a);
  const battleOnly = Array.isArray(s.battleOnly) ? s.battleOnly[0] : s.battleOnly;
  const battleOnlyBase = battleOnly ? toID(battleOnly) : undefined;
  let randomLevel: number | undefined = RANDOM_LEVELS[s.id];
  if (randomLevel === undefined && battleOnlyBase) randomLevel = RANDOM_LEVELS[battleOnlyBase];
  const info: SpeciesInfoEx = {
    id: s.id,
    name: s.name,
    num: s.num,
    types: [...s.types] as TypeName[],
    baseStats: { ...s.baseStats } as Stats,
    abilities,
    forme: s.forme || '',
    baseSpecies: s.baseSpecies,
    isMega: !!s.isMega,
    randomLevel,
    tier: s.tier,
    nfe: !!s.nfe,
    requiredItem: s.requiredItem || s.requiredItems?.[0],
    battleOnlyBase,
    weightkg: s.weightkg,
    bst: s.bst,
    isNonstandard: s.isNonstandard ?? null,
    source: 'showdown',
  };
  const sg = SG_SPECIES[s.id];
  if (sg) {
    const [hp, atk, def, spa, spd, spe] = sg.bs;
    info.baseStats = { hp, atk, def, spa, spd, spe };
    info.bst = hp + atk + def + spa + spd + spe;
    const types = sg.types.filter((t) => TYPE_SET.has(t)) as TypeName[];
    if (types.length) info.types = types;
    if (sg.ab.length) info.abilities = [...sg.ab];
    if (sg.ha) info.hiddenAbilities = [...sg.ha];
    if (sg.inn) info.innates = [...sg.inn];
    if (sg.evo) info.evolutions = sg.evo.map((e) => ({ to: e.to, method: e.m, ...(e.p ? { param: e.p } : {}) }));
    if (sg.stone) info.sgStone = sg.stone;
    info.source = 'soulgold';
  }
  return info;
}

/** Look up a species by id or name (Showdown toID semantics, aliases resolved). */
export function getSpecies(id: string): SpeciesInfoEx | undefined {
  const key = toID(id);
  if (!key) return undefined;
  if (speciesCache.has(key)) return speciesCache.get(key) ?? undefined;
  const s = DEX.species.get(key);
  const info = isRealSpecies(s) ? toSpeciesInfo(s) : null;
  speciesCache.set(key, info);
  if (info && info.id !== key) speciesCache.set(info.id, info);
  return info ?? undefined;
}

let allSpeciesCache: SpeciesInfoEx[] | null = null;

/** Every real species/forme (dex 1..1025) incl. megas, primals and regional forms; no CAP/LGPE/Gmax/Totem. */
export function allSpecies(): SpeciesInfoEx[] {
  if (!allSpeciesCache) {
    allSpeciesCache = DEX.species
      .all()
      .filter(isListedSpecies)
      .map((s) => getSpecies(s.id)!)
      .sort((a, b) => a.num - b.num || a.id.localeCompare(b.id));
  }
  return allSpeciesCache;
}

// ───────────────────────── Stats ─────────────────────────

const STAT_IDS: StatId[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

/**
 * Standard stat formula, random-battle style: 31 IVs and 84 EVs in every stat.
 * `nature` is a nature name/id (e.g. "Adamant"); unknown / neutral natures apply no modifier.
 */
export function calcStats(species: SpeciesInfo, level: number, nature?: string, evs?: Partial<Stats>, ivs?: Partial<Stats>): Stats {
  const nat = nature ? DEX.natures.get(nature) : undefined;
  const out = {} as Stats;
  for (const stat of STAT_IDS) {
    const base = species.baseStats[stat];
    const iv = ivs?.[stat] ?? 31;
    const ev = evs?.[stat] ?? 84;
    const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
    if (stat === 'hp') {
      out.hp = species.id === 'shedinja' ? 1 : core + level + 10;
    } else {
      let v = core + 5;
      if (nat?.exists) {
        if (nat.plus === stat && nat.minus !== stat) v = Math.floor(v * 1.1);
        else if (nat.minus === stat && nat.plus !== stat) v = Math.floor(v * 0.9);
      }
      out[stat] = v;
    }
  }
  return out;
}

// ───────────────────────── Abilities ─────────────────────────

/** Short human description of an ability (empty string if unknown). */
export function getAbilityDesc(name: string): string {
  const a = DEX.abilities.get(name);
  if (a.exists) return a.shortDesc || a.desc || '';
  if (sgCustomKey(SG_ABILITIES, name)) return 'SoulGold-exclusive ability (no battle effect here yet) - see the SoulGold docs.';
  return '';
}

/** Display name of an ability id / name, including SoulGold-exclusive ones. */
export function getAbilityName(name: string): string {
  const a = DEX.abilities.get(name);
  if (a.exists) return a.name;
  const custom = sgCustomKey(SG_ABILITIES, name);
  return custom ? SG_ABILITIES[custom].name : name;
}

/** Whether a record is overridden by the SoulGold docs ('soulgold') or comes from Showdown. */
export function dataSource(id: string, kind: SgKind = 'pokemon'): DataSource {
  const plain = toID(id);
  switch (kind) {
    case 'pokemon':
      return SG_SPECIES[plain] ? 'soulgold' : 'showdown';
    case 'move':
      return SG_MOVES[plain] || sgCustomKey(SG_MOVES, id) ? 'soulgold' : 'showdown';
    case 'ability':
      return SG_ABILITIES[plain] || sgCustomKey(SG_ABILITIES, id) ? 'soulgold' : 'showdown';
    case 'item':
      return SG_ITEMS[plain] || sgCustomKey(SG_ITEMS, id) ? 'soulgold' : 'showdown';
    case 'machine':
      return 'soulgold';
  }
}

// ───────────────────────── Moves ─────────────────────────

/** Extra fields exposed beyond the shared MoveInfo contract. */
export interface MoveInfoEx extends MoveInfo {
  /** 'soulgold' when the SoulGold docs override (or define) this move */
  source: DataSource;
  shortDesc: string;
  pp: number;
  /** Primary volatile applied by the move itself (confusion, substitute, protect, leechseed...) */
  volatileStatus?: string;
  /** U-turn / Volt Switch style pivot */
  selfSwitch: boolean;
  /** One-hit KO move (Fissure, Sheer Cold...) */
  ohko: boolean;
  /** basePower is 0 but damage is computed (Low Kick, Seismic Toss, Gyro Ball...) */
  variablePower: boolean;
  /** Side condition / hazard set by the move (stealthrock, spikes, reflect...) */
  sideCondition?: string;
  /** Terrain / pseudo-weather set by the move (electricterrain, trickroom...) */
  terrain?: string;
  isNonstandard: string | null;
}

const SELF_TARGETS = new Set(['self', 'adjacentAlly', 'adjacentAllyOrSelf', 'allies', 'allySide', 'allyTeam']);
const SPREAD_TARGETS = new Set(['allAdjacentFoes', 'allAdjacent']);

/** Things that fall from above onto the target. (Contact moves are always melee, checked first.) */
const RAIN_MOVES = new Set([
  'rockslide', 'stoneedge', 'thunder', 'blizzard', 'hurricane', 'dracometeor', 'iciclecrash',
  'thousandarrows', 'futuresight', 'doomdesire', 'judgment', 'mountaingale', 'makeitrain',
  'gravapple', 'glaciallance', 'wildboltstorm', 'meteorassault', 'diamondstorm', 'bleakwindstorm',
  'sandsearstorm', 'springtidestorm', 'seedflare', 'astralbarrage', 'fierywrath', 'skyattack',
  'rockwrecker', 'ragingfury', 'earthpower',
]);

/** Instant lines. Anything with "beam" or "cannon" in the id is also a beam. */
const BEAM_MOVES = new Set([
  'thunderbolt', 'psychic', 'dragonpulse', 'hydropump', 'prismaticlaser', 'photongeyser',
  'eternabeam', 'dragonenergy', 'electroshot', 'bloodmoon', 'terastarstorm', 'lusterpurge',
  'triattack', 'roaroftime', 'lightofruin', 'freezingglare', 'snipeshot', 'technoblast',
  'mindblown', 'zapcannon', 'mirrorshot', 'psystrike', 'psyshock', 'hydrosteam', 'aeroblast',
  'hyperspacehole',
]);

/** Ring / quake around the user even when Showdown targets a single foe. */
const AOE_MOVES = new Set([
  'earthquake', 'surf', 'discharge', 'bulldoze', 'magnitude', 'explosion', 'selfdestruct',
  'mistyexplosion', 'fissure', 'sheercold', 'boomburst', 'lavaplume', 'eruption', 'waterspout',
  'heatwave', 'hypervoice', 'sludgewave', 'parabolicharge', 'petalblizzard', 'muddywater',
  'searingshot', 'originpulse', 'precipiceblades', 'thousandwaves', 'overdrive', 'expandingforce',
  'mortalspin', 'dazzlinggleam', 'icywind', 'snarl', 'clangingscales',
]);

function classifyFx(m: DexMove): MoveFx {
  const id = m.id as string;
  if (m.category === 'Status') {
    if (SELF_TARGETS.has(m.target)) return 'self';
    return 'field';
  }
  if (m.flags.contact) return 'melee';
  if (RAIN_MOVES.has(id)) return 'rain';
  if (BEAM_MOVES.has(id) || /beam|cannon/.test(id)) return 'beam';
  if (AOE_MOVES.has(id) || SPREAD_TARGETS.has(m.target) || m.target === 'all') return 'aoe';
  return 'projectile';
}

type DexMove = ReturnType<typeof DEX.moves.get>;

const WEATHER_MAP: Record<string, Exclude<WeatherId, null>> = {
  sunnyday: 'sun',
  desolateland: 'sun',
  raindance: 'rain',
  primordialsea: 'rain',
  sandstorm: 'sand',
  snowscape: 'snow',
  hail: 'snow',
  snow: 'snow',
};

const STATUS_IDS = new Set<StatusId>(['brn', 'par', 'psn', 'tox', 'slp', 'frz']);

function asStatus(s: unknown): StatusId | undefined {
  return typeof s === 'string' && STATUS_IDS.has(s as StatusId) ? (s as StatusId) : undefined;
}

function cleanBoosts(b: unknown): Boosts | undefined {
  if (!b || typeof b !== 'object') return undefined;
  const out: Boosts = {};
  let any = false;
  for (const [k, v] of Object.entries(b as Record<string, number>)) {
    if (typeof v !== 'number' || !v) continue;
    if (k === 'atk' || k === 'def' || k === 'spa' || k === 'spd' || k === 'spe' || k === 'accuracy' || k === 'evasion') {
      out[k] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

function mergeBoosts(a?: Boosts, b?: Boosts): Boosts | undefined {
  if (!a) return b;
  if (!b) return a;
  const out: Boosts = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof Boosts, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** Healing moves whose heal lives in Showdown callbacks rather than a `heal` field. */
const CALLBACK_HEALS: Record<string, [number, number]> = {
  synthesis: [1, 2],
  moonlight: [1, 2],
  morningsun: [1, 2],
  shoreup: [1, 2],
  rest: [1, 1],
  wish: [1, 2],
  strengthsap: [1, 3],
  lunarblessing: [1, 4],
  junglehealing: [1, 4],
  lifedew: [1, 4],
};

const moveCache = new Map<string, MoveInfoEx | null>();

function toMoveInfo(m: DexMove): MoveInfoEx {
  const id = m.id as string;
  const target = m.target as string;
  const isSelfTarget = SELF_TARGETS.has(target);

  // Secondary: Showdown has `secondary` plus `secondaries[]` (Fire Fang has burn + flinch).
  let secondary: MoveInfo['secondary'];
  const secs = (m.secondaries ?? (m.secondary ? [m.secondary] : [])) as any[];
  for (const sec of secs) {
    if (!sec) continue;
    const s: NonNullable<MoveInfo['secondary']> = secondary ?? { chance: sec.chance ?? 100 };
    s.chance = Math.max(s.chance, sec.chance ?? 100);
    s.status ??= asStatus(sec.status);
    s.boosts = mergeBoosts(s.boosts, cleanBoosts(sec.boosts));
    s.selfBoosts = mergeBoosts(s.selfBoosts, cleanBoosts(sec.self?.boosts));
    s.volatile ??= sec.volatileStatus;
    secondary = s;
  }
  if (secondary) {
    for (const k of ['status', 'boosts', 'selfBoosts', 'volatile'] as const) {
      if (secondary[k] === undefined) delete secondary[k];
    }
    // Tri Attack style secondaries with no structured effect: keep as status-less chance only.
  }

  // Boosts: status moves targeting self (Swords Dance) -> selfBoosts; on foes (Growl) -> boosts.
  const rawBoosts = cleanBoosts(m.boosts);
  let boosts: Boosts | undefined;
  let selfBoosts = mergeBoosts(cleanBoosts((m.self as any)?.boosts), cleanBoosts((m as any).selfBoost?.boosts));
  if (isSelfTarget) selfBoosts = mergeBoosts(rawBoosts, selfBoosts);
  else boosts = rawBoosts;

  const weatherKey = toID((m as any).weather ?? '');
  const weather = weatherKey ? WEATHER_MAP[weatherKey] : undefined;

  const mh = m.multihit as number | number[] | undefined;
  const multihit: [number, number] | undefined =
    mh === undefined ? undefined : Array.isArray(mh) ? [mh[0], mh[mh.length - 1]] : [mh, mh];

  const heal = (m.heal as [number, number] | undefined) ?? CALLBACK_HEALS[id];
  const type = (m.type as TypeName) ?? '???';

  const info: MoveInfoEx = {
    id,
    name: m.name,
    type,
    category: m.category,
    basePower: m.basePower,
    accuracy: m.accuracy,
    priority: m.priority,
    target,
    contact: !!m.flags.contact,
    critRatio: m.critRatio ?? 1,
    charge: !!m.flags.charge,
    recharge: !!m.flags.recharge || (m.self as any)?.volatileStatus === 'mustrecharge',
    fx: classifyFx(m),
    color: TYPE_COLORS[type] ?? TYPE_COLORS['???'],
    shortDesc: m.shortDesc || m.desc || '',
    pp: m.pp,
    selfSwitch: !!m.selfSwitch,
    ohko: !!(m as any).ohko,
    variablePower: m.category !== 'Status' && !m.basePower,
    isNonstandard: m.isNonstandard ?? null,
    source: 'showdown',
  };
  if (multihit) info.multihit = multihit;
  if (m.drain) info.drain = m.drain as [number, number];
  if (m.recoil) info.recoil = m.recoil as [number, number];
  if (heal) info.heal = heal;
  const status = asStatus(m.status);
  if (status) info.status = status;
  if (boosts) info.boosts = boosts;
  if (selfBoosts) info.selfBoosts = selfBoosts;
  if (secondary) info.secondary = secondary;
  if (weather) info.weather = weather;
  if (m.volatileStatus) info.volatileStatus = m.volatileStatus;
  const side = (m as any).sideCondition as string | undefined;
  if (side) info.sideCondition = toID(side);
  const terrain = ((m as any).terrain ?? (m as any).pseudoWeather) as string | undefined;
  if (terrain) info.terrain = toID(terrain);
  applySoulGoldMove(info, m);
  return info;
}

/** Overlay SoulGold's power / accuracy / PP / priority / type / category on a Showdown move. */
function applySoulGoldMove(info: MoveInfoEx, m: DexMove): void {
  const sg = SG_MOVES[info.id];
  if (!sg) return;
  info.source = 'soulgold';
  if (sg.bp !== undefined) {
    info.basePower = sg.bp;
    // SoulGold turns the OHKO moves (Guillotine, Fissure, Horn Drill, Sheer Cold) into 150 BP / 90% attacks.
    if (sg.bp > 1) info.ohko = false;
  }
  if (sg.acc !== undefined) info.accuracy = sg.acc;
  if (sg.pp !== undefined) info.pp = sg.pp;
  if (sg.pri !== undefined) info.priority = sg.pri;
  if (sg.type && TYPE_SET.has(sg.type)) {
    info.type = sg.type as TypeName;
    info.color = TYPE_COLORS[info.type];
  }
  if (sg.cat && sg.cat !== info.category) {
    info.category = sg.cat;
    info.fx = classifyFx({ ...m, category: sg.cat } as DexMove);
  }
  info.variablePower = info.category !== 'Status' && !info.basePower;
}

/** A SoulGold-exclusive move ("sg-" id) built from its documented numbers. */
function customMoveInfo(key: string): MoveInfoEx {
  const sg = SG_MOVES[key];
  const type = (sg.type && TYPE_SET.has(sg.type) ? sg.type : '???') as TypeName;
  const category = sg.cat ?? 'Special';
  return {
    id: key,
    name: sg.name ?? key,
    type,
    category,
    basePower: sg.bp ?? 0,
    accuracy: sg.acc ?? 100,
    priority: sg.pri ?? 0,
    target: category === 'Status' ? 'self' : 'normal',
    contact: false,
    critRatio: 1,
    charge: false,
    recharge: false,
    fx: category === 'Status' ? 'self' : 'projectile',
    color: TYPE_COLORS[type],
    shortDesc: 'SoulGold-exclusive move - see the SoulGold docs.',
    pp: sg.pp ?? 10,
    selfSwitch: false,
    ohko: false,
    variablePower: category !== 'Status' && !sg.bp,
    isNonstandard: null,
    source: 'soulgold',
  };
}

/** Look up a move by id or name. Returns undefined for unknown moves / Max & Z moves' nonexistent ids. */
export function getMove(id: string): MoveInfoEx | undefined {
  const custom = sgCustomKey(SG_MOVES, id);
  if (custom) {
    if (!moveCache.has(custom)) moveCache.set(custom, customMoveInfo(custom));
    return moveCache.get(custom) ?? undefined;
  }
  const key = toID(id);
  if (!key) return undefined;
  if (moveCache.has(key)) return moveCache.get(key) ?? undefined;
  const m = DEX.moves.get(key);
  const info = m.exists && m.isNonstandard !== 'CAP' && m.isNonstandard !== 'Custom' ? toMoveInfo(m) : null;
  moveCache.set(key, info);
  // Alias only when free: typed Hidden Power ids resolve to id "hiddenpower" and must not replace the Normal one.
  if (info && info.id !== key && !moveCache.has(info.id)) moveCache.set(info.id, info);
  return info ?? undefined;
}

let allMovesCache: MoveInfoEx[] | null = null;

/** Every real move (incl. past-gen moves; excludes CAP/Custom). */
export function allMoves(): MoveInfoEx[] {
  if (!allMovesCache) {
    allMovesCache = DEX.moves
      .all()
      .filter((m) => m.exists && m.isNonstandard !== 'CAP' && m.isNonstandard !== 'Custom')
      .map((m) => getMove(m.id)!)
      .filter((m, i, arr) => !!m && arr.findIndex((o) => o?.id === m.id) === i);
    for (const [key, sg] of Object.entries(SG_MOVES)) if (sg.custom) allMovesCache.push(getMove(key)!);
  }
  return allMovesCache;
}

/** Display name of an item (or the input if unknown). */
export function getItemName(id: string): string {
  const it = DEX.items.get(id);
  if (it.exists) return it.name;
  const custom = sgCustomKey(SG_ITEMS, id);
  return custom ? SG_ITEMS[custom].name : id;
}

/** Short item description. */
export function getItemDesc(name: string): string {
  const it = DEX.items.get(name);
  if (it.exists) return it.shortDesc || it.desc || '';
  const custom = sgCustomKey(SG_ITEMS, name);
  if (custom) return SG_ITEMS[custom].mega ? 'SoulGold mega stone - see the SoulGold docs.' : 'SoulGold item - see the SoulGold docs.';
  return '';
}
