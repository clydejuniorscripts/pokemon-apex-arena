// Lets the (lazy, heavy) set generator skip species without importing the sprite manifest:
// species with no PMD sprite, and species outside the selected era (old Gen 1-4 / new Gen 5-9).
import { getSpecies } from './dex.ts';
import { type Era, speciesEra } from './era.ts';

let spriteAllow: (speciesId: string) => boolean = () => true;
let era: Era | null = null;

export function hasSpriteFor(id: string): boolean {
  if (!spriteAllow(id)) return false;
  if (!era) return true;
  const sp = getSpecies(id);
  return !!sp && speciesEra(sp) === era;
}

export function setSpriteFilter(fn: (speciesId: string) => boolean) {
  spriteAllow = fn;
}

/** null = all generations. */
export function setEraFilter(e: Era | null) {
  era = e;
}
