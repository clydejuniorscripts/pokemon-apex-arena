// Player avatars: the only trainer sprites a player profile may use. Shared by menus and online battles.
import type { Era } from './era';

export const SHOWDOWN_TRAINER = (name: string) => `https://play.pokemonshowdown.com/sprites/trainers/${name}.png`;

/** Player avatars — every URL verified (HTTP 200) against play.pokemonshowdown.com. */
export const AVATARS: { id: string; name: string; era: Era }[] = [
  { id: 'red', name: 'Red', era: 'old' },
  { id: 'ethan', name: 'Ethan', era: 'old' },
  { id: 'lyra', name: 'Lyra', era: 'old' },
  { id: 'brendan', name: 'Brendan', era: 'old' },
  { id: 'may', name: 'May', era: 'old' },
  { id: 'lucas', name: 'Lucas', era: 'old' },
  { id: 'dawn', name: 'Dawn', era: 'old' },
  { id: 'hilbert', name: 'Hilbert', era: 'new' },
  { id: 'hilda', name: 'Hilda', era: 'new' },
  { id: 'nate', name: 'Nate', era: 'new' },
  { id: 'rosa', name: 'Rosa', era: 'new' },
  { id: 'calem', name: 'Calem', era: 'new' },
  { id: 'serena', name: 'Serena', era: 'new' },
  { id: 'elio', name: 'Elio', era: 'new' },
  { id: 'selene', name: 'Selene', era: 'new' },
  { id: 'victor', name: 'Victor', era: 'new' },
  { id: 'gloria', name: 'Gloria', era: 'new' },
];

export function avatarUrl(id: string): string {
  return SHOWDOWN_TRAINER(AVATARS.some((a) => a.id === id) ? id : 'ethan');
}

export function isAvatar(id: unknown): id is string {
  return typeof id === 'string' && AVATARS.some((a) => a.id === id);
}
