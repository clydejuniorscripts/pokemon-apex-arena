// localStorage persistence for menus + battle settings.
// Every storage access is wrapped: private mode / disabled storage / quota errors fall back to memory.

import type { Difficulty, SavedTeam, Settings } from '../game/config';
import type { PokemonSet } from '../types';
import type { Era } from '../data/era';
import type { JourneyProgress } from '../data/journey/types';
import type { AuthProvider, OwnProfile, SubmitResultReq } from '../net/types';
import { isAvatar } from '../data/avatars';

const PREFIX = 'pbg:';
const memory = new Map<string, string>();

function rawGet(key: string): string | null {
  try {
    const v = window.localStorage.getItem(PREFIX + key);
    if (v !== null) return v;
  } catch {
    /* storage unavailable */
  }
  return memory.has(key) ? memory.get(key)! : null;
}

function rawSet(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, value);
  } catch {
    /* storage unavailable or full — memory copy still works for this session */
  }
}

function readJSON<T>(key: string, fallback: T): T {
  const s = rawGet(key);
  if (s === null) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    rawSet(key, JSON.stringify(value));
  } catch {
    /* unserialisable */
  }
}

// ───────────────────────── validation helpers ─────────────────────────

function isSet(x: unknown): x is PokemonSet {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.species === 'string' && Array.isArray(o.moves) && typeof o.level === 'number';
}

function cleanTeam(x: unknown): PokemonSet[] {
  return Array.isArray(x) ? x.filter(isSet).slice(0, 6) : [];
}

// ───────────────────────── settings ─────────────────────────

/** OS-level "reduce motion": screen shake starts off for these players until they turn it on themselves. */
function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  musicVolume: 0.6,
  sfxVolume: 0.8,
  screenShake: !prefersReducedMotion(),
  damageNumbers: true,
  showNameTags: true,
});

const settingsListeners = new Set<(s: Settings) => void>();

/** Complete settings object (persisted values merged over defaults). */
export function getSettings(): Settings {
  const stored = readJSON<Partial<Settings>>('settings', {});
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (stored && typeof stored === 'object') {
    if (typeof stored.musicVolume === 'number') out.musicVolume = clamp01(stored.musicVolume);
    if (typeof stored.sfxVolume === 'number') out.sfxVolume = clamp01(stored.sfxVolume);
    if (typeof stored.screenShake === 'boolean') out.screenShake = stored.screenShake;
    if (typeof stored.damageNumbers === 'boolean') out.damageNumbers = stored.damageNumbers;
    if (typeof stored.showNameTags === 'boolean') out.showNameTags = stored.showNameTags;
  }
  return out;
}

/** Merge + persist; notifies onSettingsChange listeners. Returns the new full settings. */
export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  writeJSON('settings', next);
  for (const fn of settingsListeners) {
    try {
      fn(next);
    } catch {
      /* listener error must not break saving */
    }
  }
  return next;
}

/** Subscribe to settings changes (e.g. the battle screen adjusting volume live). Returns unsubscribe. */
export function onSettingsChange(fn: (s: Settings) => void): () => void {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

// ───────────────────────── player profile ─────────────────────────

export const DEFAULT_TRAINER_NAME = 'Trainer';

/**
 * The player always appears in battles, the VS card and Journey as "Trainer" (owner's request —
 * no personal names in the game). Leaderboard profile names are separate and only shown on the boards.
 * Any name saved by older builds is cleared on load.
 */
export function getTrainerName(): string {
  return DEFAULT_TRAINER_NAME;
}

export function setTrainerName(_name: string): void {
  rawSet('trainerName', null);
}

// one-time cleanup of names saved by earlier builds
if (rawGet('trainerName')) rawSet('trainerName', null);

/** Avatar sprite id (Showdown trainer sprite name, e.g. "ethan"). Anything outside AVATARS (older builds) → "ethan",
 * because the API only accepts the AVATARS ids. */
export function getAvatar(): string {
  const id = rawGet('avatar');
  return isAvatar(id) ? id : 'ethan';
}

export function setAvatar(id: string): void {
  rawSet('avatar', id);
}

// ───────────────────────── teams ─────────────────────────

/** The player's active team (0-6 sets). */
export function getActiveTeam(): PokemonSet[] {
  return cleanTeam(readJSON<unknown>('activeTeam', []));
}

export function setActiveTeam(team: PokemonSet[]): void {
  writeJSON('activeTeam', cleanTeam(team));
}

export function getSavedTeams(): SavedTeam[] {
  const list = readJSON<unknown>('savedTeams', []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((t): t is SavedTeam => !!t && typeof t === 'object' && typeof (t as SavedTeam).id === 'string')
    .map((t) => ({ id: t.id, name: String(t.name || 'Untitled team'), team: cleanTeam(t.team) }));
}

/** Insert or update (by id, else by exact name) a named team. Returns the stored record. */
export function saveTeam(name: string, team: PokemonSet[], id?: string): SavedTeam {
  const list = getSavedTeams();
  const clean = name.trim().slice(0, 32) || 'Untitled team';
  let idx = id ? list.findIndex((t) => t.id === id) : -1;
  if (idx < 0) idx = list.findIndex((t) => t.name.toLowerCase() === clean.toLowerCase());
  const rec: SavedTeam = {
    id: idx >= 0 ? list[idx].id : `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    team: cleanTeam(team),
  };
  if (idx >= 0) list[idx] = rec;
  else list.push(rec);
  writeJSON('savedTeams', list);
  return rec;
}

export function deleteSavedTeam(id: string): void {
  writeJSON(
    'savedTeams',
    getSavedTeams().filter((t) => t.id !== id),
  );
}

// ───────────────────────── era (old Gen 1-4 / new Gen 5-9 side of the site) ─────────────────────────

/** The side the visitor picked, or null on a first visit (show the era picker). */
export function getEra(): Era | null {
  const e = rawGet('era');
  return e === 'old' || e === 'new' ? e : null;
}

export function setEra(era: Era): void {
  rawSet('era', era);
  applyEraToDocument(era);
}

/**
 * Puts the era palette on <html data-era="…"> so theme.css re-skins the whole site (menus + HUD).
 * null removes it (neutral default palette).
 */
export function applyEraToDocument(era: Era | null): void {
  try {
    const root = document.documentElement;
    if (era) root.dataset.era = era;
    else delete root.dataset.era;
  } catch {
    /* no DOM (headless tools) */
  }
}

// Apply the saved side synchronously when this module is first evaluated (it is statically imported
// by the battle screen, so this runs before the app's first paint) — no flash of the wrong palette.
applyEraToDocument(getEra());

// ───────────────────────── last used setups (stored per era) ─────────────────────────

const eraKey = (base: string, era: Era) => (era === 'old' ? base : `${base}:${era}`);

/** Trainer choice ids: a TRAINERS id, or the special values "random" / "myteam". */
export interface WatchMatchup {
  left: string;
  right: string;
  arena: string;
  speed: 1 | 2 | 4;
}

/** Series defaults: Oak vs Giovanni in Cerulean Cave / N vs Leon in Wyndon Stadium. */
export function defaultMatchup(era: Era = 'old'): WatchMatchup {
  return era === 'new'
    ? { left: 'n', right: 'leon', arena: 'wyndon-stadium', speed: 1 }
    : { left: 'oak', right: 'giovanni', arena: 'cerulean-cave', speed: 1 };
}

/** @deprecated use defaultMatchup(era) */
export const DEFAULT_MATCHUP: Readonly<WatchMatchup> = Object.freeze(defaultMatchup('old'));

export function getLastMatchup(era: Era = 'old'): WatchMatchup {
  const d = defaultMatchup(era);
  const m = readJSON<Partial<WatchMatchup>>(eraKey('watchMatchup', era), {});
  return {
    left: typeof m.left === 'string' ? m.left : d.left,
    right: typeof m.right === 'string' ? m.right : d.right,
    arena: typeof m.arena === 'string' ? m.arena : d.arena,
    speed: m.speed === 2 || m.speed === 4 ? m.speed : 1,
  };
}

export function setLastMatchup(m: WatchMatchup, era: Era = 'old'): void {
  writeJSON(eraKey('watchMatchup', era), m);
}

export interface PlaySetup {
  /** TRAINERS id or "random" */
  opponent: string;
  difficulty: Difficulty;
  arena: string;
}

export function getPlaySetup(era: Era = 'old'): PlaySetup {
  const p = readJSON<Partial<PlaySetup>>(eraKey('playSetup', era), {});
  return {
    opponent: typeof p.opponent === 'string' ? p.opponent : 'random',
    difficulty: p.difficulty === 'easy' || p.difficulty === 'hard' ? p.difficulty : 'normal',
    arena: typeof p.arena === 'string' ? p.arena : era === 'new' ? 'wyndon-stadium' : 'indigo-plateau',
  };
}

export function setPlaySetup(p: PlaySetup, era: Era = 'old'): void {
  writeJSON(eraKey('playSetup', era), p);
}

// ───────────────────────── Johto Journey (story mode) ─────────────────────────

/** Saved journey progress, or null before the player has started one. */
export function getJourney(): JourneyProgress | null {
  const j = readJSON<Partial<JourneyProgress> | null>('journey', null);
  if (!j || typeof j !== 'object') return null;
  return {
    difficulty: j.difficulty === 'hard' ? 'hard' : 'normal',
    beaten: Array.isArray(j.beaten) ? j.beaten.filter((x): x is string => typeof x === 'string') : [],
    badges: Array.isArray(j.badges) ? j.badges.filter((x): x is string => typeof x === 'string') : [],
    starter: typeof j.starter === 'string' ? j.starter : undefined,
    battleMode: j.battleMode === 'watch' ? 'watch' : 'play',
  };
}

export function setJourney(p: JourneyProgress): void {
  writeJSON('journey', p);
}

/** Wipes journey progress and the journey team. */
export function resetJourney(): void {
  rawSet('journey', null);
  rawSet('journeyTeam', null);
}

/** The player's Journey team (separate from the Team Builder's active team; mixed generations allowed). */
export function getJourneyTeam(): PokemonSet[] {
  return cleanTeam(readJSON<unknown>('journeyTeam', []));
}

export function setJourneyTeam(team: PokemonSet[]): void {
  writeJSON('journeyTeam', cleanTeam(team));
}

// ───────────────────────── online profile ─────────────────────────

/** The profile as kept on this device: token, recovery code (guests) and linked sign-in providers. */
export type StoredProfile = OwnProfile & { providers?: AuthProvider[] };

const profileListeners = new Set<(p: StoredProfile | null) => void>();

/** This device's online profile (token + recovery code included), or null. */
export function getProfile(): StoredProfile | null {
  const p = readJSON<Partial<StoredProfile> | null>('profile', null);
  if (!p || typeof p.id !== 'string' || typeof p.token !== 'string' || typeof p.name !== 'string') return null;
  return {
    id: p.id,
    name: p.name,
    avatar: typeof p.avatar === 'string' ? p.avatar : 'ethan',
    createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
    token: p.token,
    recoveryCode: typeof p.recoveryCode === 'string' ? p.recoveryCode : '',
    providers: Array.isArray(p.providers) ? p.providers : undefined,
    socials: Array.isArray(p.socials) ? p.socials.filter((x) => x && typeof x.platform === 'string' && typeof x.handle === 'string') : undefined,
    xp: typeof p.xp === 'number' && p.xp >= 0 ? p.xp : undefined,
  };
}

export function setProfile(p: StoredProfile): void {
  writeJSON('profile', p);
  for (const fn of profileListeners) fn(p);
}

/** Forget the profile on this device (it can be restored with the recovery code). */
export function clearProfile(): void {
  rawSet('profile', null);
  for (const fn of profileListeners) fn(null);
}

export function onProfileChange(fn: (p: StoredProfile | null) => void): () => void {
  profileListeners.add(fn);
  return () => profileListeners.delete(fn);
}

/** Result submissions waiting for a profile / a reachable API (max 20, managed by net/client.ts). */
export function getResultQueue(): SubmitResultReq[] {
  const q = readJSON<unknown>('resultQueue', []);
  return Array.isArray(q) ? (q.filter((x) => x && typeof x === 'object') as SubmitResultReq[]) : [];
}

export function setResultQueue(q: SubmitResultReq[]): void {
  if (q.length) writeJSON('resultQueue', q);
  else rawSet('resultQueue', null);
}

/**
 * Owner-only Studio (the old Watch mode: AI vs AI battles recorded to video). Not linked anywhere players can see;
 * unlocked on a device by opening the site with ?studio (and turned off again with ?studio=0).
 */
export function isStudio(): boolean {
  return rawGet('studio') === '1';
}
export function setStudio(on: boolean): void {
  rawSet('studio', on ? '1' : null);
}

export type RecordFormat = 'off' | 'landscape' | 'portrait';
export interface RecordPrefs {
  format: RecordFormat;
  music: boolean;
}
export function getRecordPrefs(): RecordPrefs {
  try {
    const v = JSON.parse(rawGet('studioRecord') ?? 'null') as Partial<RecordPrefs> | null;
    const format: RecordFormat = v?.format === 'landscape' || v?.format === 'portrait' ? v.format : 'off';
    return { format, music: v?.music !== false };
  } catch {
    return { format: 'off', music: true };
  }
}
export function setRecordPrefs(p: RecordPrefs): void {
  rawSet('studioRecord', JSON.stringify(p));
}

/** One-time flags (e.g. "profile prompt shown"). */
export function getFlag(name: string): boolean {
  return rawGet(`flag:${name}`) === '1';
}

export function setFlag(name: string): void {
  rawSet(`flag:${name}`, '1');
}
