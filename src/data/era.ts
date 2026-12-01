// Old generation (Gen 1-4: Kanto, Johto, Hoenn, Sinnoh) vs new generation (Gen 5-9: Unova → Paldea).
// Shared by menus (filters), set generation (random teams), the battle screen (spectators) and the arenas.

import type { SpeciesInfo, TrainerDef } from '../types';

export type Era = 'old' | 'new';

export const ERAS: { id: Era; label: string; short: string; regions: string[]; blurb: string }[] = [
  { id: 'old', label: 'Old Generation', short: 'Gen 1–4', regions: ['Kanto', 'Johto', 'Hoenn', 'Sinnoh'], blurb: 'Red & Blue to Diamond & Pearl. The classics.' },
  { id: 'new', label: 'New Generation', short: 'Gen 5–9', regions: ['Unova', 'Kalos', 'Alola', 'Galar', 'Paldea'], blurb: 'Black & White to Scarlet & Violet.' },
];

/** Forms introduced in Gen 5+ even when the base species is older (Alolan Raichu, Mega Charizard…). */
const NEW_FORM = /(^|-)(alola|galar|hisui|paldea|mega|primal|gmax|totem|ash|bond|crowned|eternamax|bloodmoon|starter|world|original|partner|cosplay|rock-?star|belle|pop-?star|phd|libre)($|-)/i;

export function speciesEra(sp: Pick<SpeciesInfo, 'num' | 'forme'>): Era {
  if (sp.num > 493) return 'new';
  return sp.forme && NEW_FORM.test(sp.forme) ? 'new' : 'old';
}

const OLD_REGIONS = new Set(['kanto', 'johto', 'hoenn', 'sinnoh']);

/** Trainers without a region (custom/random) count for both eras. */
export function trainerEra(t: Pick<TrainerDef, 'region'>): Era | 'both' {
  if (!t.region) return 'both';
  return OLD_REGIONS.has(t.region.toLowerCase()) ? 'old' : 'new';
}

export function trainerInEra(t: Pick<TrainerDef, 'region'>, era: Era): boolean {
  const e = trainerEra(t);
  return e === 'both' || e === era;
}

/** Arena ids per era — keep in sync with docs/arenas.md. */
export const NEW_ARENAS = new Set([
  'ns-castle', 'unova-league', 'nimbasa-gym', 'prism-tower', 'mount-lanakila', 'battle-tree', 'wild-area', 'wyndon-stadium', 'mesagoza-academy', 'area-zero',
  'skyarrow-bridge', 'kalos-flower-route', 'alola-beach', 'lumiose-plaza',
]);

export function arenaEra(arenaId: string): Era {
  return NEW_ARENAS.has(arenaId) ? 'new' : 'old';
}
