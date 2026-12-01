// Shared DOM helpers, small components and data glue for the menu screens.

import { CREATOR, CUP_SVG } from '../data/creator';
import type { PokemonSet, TrainerDef, TypeName } from '../types';
import type { BattleConfig } from '../game/config';
import { getSpecies } from '../data/dex';
import { TRAINERS, trainersByRegion } from '../data/trainers';
import { trainerInEra, type Era } from '../data/era';
import { setEraFilter } from '../data/sprite-filter';
import { getActiveTeam, getAvatar, getEra, getTrainerName } from './store';

// ───────────────────────── era ─────────────────────────

let era: Era = getEra() ?? 'old';
setEraFilter(era);

/** The active side of the site (old Gen 1-4 / new Gen 5-9). */
export function currentEra(): Era {
  return era;
}

/** Switch side: also scopes the random-team generator to that era. (Persisting is the caller's job.) */
export function applyEra(e: Era): void {
  era = e;
  setEraFilter(e);
}

/** Preset trainers available on a side, grouped by region (REGIONS order). */
export function trainerGroups(e: Era = era): { region: string; trainers: TrainerDef[] }[] {
  return trainersByRegion()
    .map((g) => ({ region: g.region, trainers: g.trainers.filter((t) => trainerInEra(t, e)) }))
    .filter((g) => g.trainers.length);
}

export function eraTrainers(e: Era = era): TrainerDef[] {
  return TRAINERS.filter((t) => trainerInEra(t, e));
}

/** randomTeam over every generation (Johto Journey). Restores the era filter afterwards. */
export async function randomTeamAnyEra(seed: number, size = 6): Promise<PokemonSet[]> {
  const sets = await loadSets();
  setEraFilter(null);
  try {
    return sets.randomTeam(seed, size);
  } finally {
    setEraFilter(era);
  }
}

/** randomTeam restricted to the active era's species. */
export async function randomTeamInEra(seed: number, size = 6): Promise<PokemonSet[]> {
  const sets = await loadSets();
  setEraFilter(era);
  return sets.randomTeam(seed, size);
}

// ───────────────────────── DOM ─────────────────────────

export type Child = Node | string | number | null | undefined | false | Child[];
type Handler = (ev: any) => void;
export type Props = Record<string, string | number | boolean | null | undefined | Handler>;

const PROP_KEYS = new Set(['value', 'checked', 'disabled', 'hidden', 'tabIndex', 'selected', 'min', 'max', 'step']);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) {
        if (PROP_KEYS.has(k) && v === false) (el as any)[k] = false;
        continue;
      }
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (k === 'style') {
        el.setAttribute('style', String(v));
      } else if (PROP_KEYS.has(k)) {
        (el as any)[k] = v;
      } else {
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Inline SVG from a trusted literal string (icons only). */
export function svg(markup: string, cls = 'icon'): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const s = t.content.firstElementChild as SVGElement;
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  return s;
}

export const ICONS = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.53.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="16" cy="16" r="1.2" fill="currentColor"/><circle cx="16" cy="8" r="1.2" fill="currentColor"/><circle cx="8" cy="16" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
  swords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 6.5 14 2h3v3l-4.5 4.5"/><path d="m5 14 4 4M7 17l-3 3M3 19l2 2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  rotate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.36-6.36L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.36 6.36L3 16"/><path d="M3 21v-5h5"/></svg>',
};

/** Pokéball logo mark. */
export function logoMark(): SVGElement {
  return svg(
    '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14.5" fill="#f2f4fb" stroke="#0e1222" stroke-width="2"/><path d="M1.5 16a14.5 14.5 0 0 1 29 0z" fill="#e5483d"/><path d="M1.5 16h29" stroke="#0e1222" stroke-width="2.6"/><circle cx="16" cy="16" r="5" fill="#f2f4fb" stroke="#0e1222" stroke-width="2.4"/><circle cx="16" cy="16" r="2" fill="#f2d675"/></svg>',
    'logo-mark',
  );
}

// ───────────────────────── chips ─────────────────────────

export function typeChip(t: TypeName | string, small = false): HTMLElement {
  return h('span', { class: `type-chip${small ? ' sm' : ''}`, 'data-type': t }, t);
}

export function typeChips(types: readonly string[], small = false): HTMLElement {
  return h('span', { class: 'type-row' }, types.map((t) => typeChip(t, small)));
}

export function speciesName(id: string): string {
  return getSpecies(id)?.name ?? id;
}

export function speciesTypes(id: string): TypeName[] {
  return getSpecies(id)?.types ?? [];
}

// ───────────────────────── segmented control ─────────────────────────

export interface SegOption<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

export function segmented<T extends string | number>(
  label: string,
  options: SegOption<T>[],
  value: T,
  onChange: (v: T) => void,
  extraClass = '',
): HTMLElement {
  const group = h('div', { class: `seg ${extraClass}`, role: 'radiogroup', 'aria-label': label });
  const buttons = options.map((o) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg-btn',
        role: 'radio',
        'aria-checked': String(o.value === value),
        title: o.hint ?? null,
        onclick: () => {
          for (const b of buttons) b.setAttribute('aria-checked', String(b === btnFor(o.value)));
          onChange(o.value);
        },
      },
      o.label,
    ),
  );
  const btnFor = (v: T) => buttons[options.findIndex((o) => o.value === v)];
  append(group, buttons);
  return group;
}

// ───────────────────────── toast ─────────────────────────

let toastHost: HTMLElement | null = null;

export function setToastHost(el: HTMLElement): void {
  toastHost = el;
}

export function toast(msg: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
  if (!toastHost) return;
  const t = h('div', { class: `toast toast-${kind}`, role: 'status' }, msg);
  toastHost.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, 2400);
}

// ───────────────────────── modal ─────────────────────────

export interface ModalHandle {
  el: HTMLElement;
  close(): void;
}

let modalHost: HTMLElement | null = null;
const openModals: ModalHandle[] = [];

export function setModalHost(el: HTMLElement): void {
  modalHost = el;
}

export function topModal(): ModalHandle | undefined {
  return openModals[openModals.length - 1];
}

/** Focusable descendants of `root` in Tab order (visible, enabled, not tabindex=-1). */
export function focusables(root: ParentNode): HTMLElement[] {
  const sel = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter((el) => el.tabIndex >= 0 && !el.closest('[hidden]') && el.getClientRects().length > 0);
}

/** Keeps Tab / Shift+Tab cycling inside `root` (call from a keydown listener). Returns true when it moved focus. */
export function trapTab(root: HTMLElement, e: KeyboardEvent): boolean {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return false;
  const items = focusables(root);
  if (!items.length) {
    e.preventDefault();
    return true;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const cur = document.activeElement as HTMLElement | null;
  const inside = !!cur && root.contains(cur);
  if (e.shiftKey && (!inside || cur === first)) {
    e.preventDefault();
    last.focus();
    return true;
  }
  if (!e.shiftKey && (!inside || cur === last)) {
    e.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

/** Opens a dialog. Esc / backdrop click / close button call `close`. Focus is restored afterwards. */
export function openModal(title: string, body: Child, opts: { wide?: boolean; onClose?: () => void; cls?: string } = {}): ModalHandle {
  const prevFocus = document.activeElement as HTMLElement | null;
  const closeBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-icon modal-x', 'aria-label': 'Close' }, svg(ICONS.x));
  const panel = h(
    'div',
    { class: `modal-panel card ${opts.wide ? 'wide' : ''} ${opts.cls ?? ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('header', { class: 'modal-head' }, h('h2', { class: 'modal-title' }, title), closeBtn),
    h('div', { class: 'modal-body' }, body),
  );
  const back = h('div', { class: 'modal-back' }, panel);
  let closed = false;
  const handle: ModalHandle = {
    el: panel,
    close() {
      if (closed) return;
      closed = true;
      const i = openModals.indexOf(handle);
      if (i >= 0) openModals.splice(i, 1);
      back.classList.remove('in');
      setTimeout(() => back.remove(), 180);
      opts.onClose?.();
      if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    },
  };
  closeBtn.addEventListener('click', () => handle.close());
  back.addEventListener('mousedown', (e) => {
    if (e.target === back) handle.close();
  });
  // focus stays inside the dialog while it is open (only the top-most one traps)
  back.addEventListener('keydown', (e) => {
    if (topModal() === handle) trapTab(panel, e);
  });
  (modalHost ?? document.body).appendChild(back);
  openModals.push(handle);
  requestAnimationFrame(() => {
    back.classList.add('in');
    const first = panel.querySelector<HTMLElement>('input, button:not(.modal-x), [tabindex="0"]') ?? closeBtn;
    first.focus({ preventScroll: true });
  });
  return handle;
}

export function closeAllModals(): void {
  for (const m of [...openModals].reverse()) m.close();
}

// ───────────────────────── data glue ─────────────────────────

type SetsModule = typeof import('../data/sets');
let setsPromise: Promise<SetsModule> | null = null;

/** Lazily imports the (heavy) random-set generator. Cached. */
export function loadSets(): Promise<SetsModule> {
  if (!setsPromise) setsPromise = import('../data/sets');
  return setsPromise;
}

export function newSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
}

export { AVATARS, SHOWDOWN_TRAINER, avatarUrl } from '../data/avatars';
import { SHOWDOWN_TRAINER, avatarUrl } from '../data/avatars';

/** Trainer preset by id, tolerant of id/name drift in src/data/trainers.ts. */
export function findTrainer(id: string): TrainerDef | undefined {
  return (
    TRAINERS.find((t) => t.id === id) ??
    TRAINERS.find((t) => t.name.toLowerCase().includes(id.toLowerCase()))
  );
}

/** Preset trainers on the active side. */
export function presetTrainers(): TrainerDef[] {
  return eraTrainers();
}

/** Random challengers: name + a Showdown trainer-class sprite (all verified HTTP 200). */
const RANDOM_CHALLENGERS: { name: string; art: string }[] = [
  { name: 'Ace Trainer Rin', art: 'acetrainerf' },
  { name: 'Ace Trainer Dex', art: 'acetrainer' },
  { name: 'Veteran Hal', art: 'veteran' },
  { name: 'Veteran Ines', art: 'veteranf' },
  { name: 'Ranger Sol', art: 'pokemonranger' },
  { name: 'Ranger Mika', art: 'pokemonrangerf' },
  { name: 'Black Belt Jun', art: 'blackbelt' },
  { name: 'Battle Girl Nori', art: 'battlegirl' },
  { name: 'Hiker Bram', art: 'hiker' },
  { name: 'Psychic Avo', art: 'psychic' },
  { name: 'Psychic Lumi', art: 'psychicf' },
  { name: 'Dragon Tamer Kas', art: 'dragontamer' },
  { name: 'Scientist Pell', art: 'scientist' },
];
const RANDOM_COLORS = ['#7c5cff', '#2bb3a3', '#d9822b', '#5aa9e6', '#c4458c', '#6e9b3a'];

/** A random challenger with a random-battle team. Deterministic in `seed`. */
export async function randomTrainer(seed: number, size = 6): Promise<TrainerDef> {
  const team = await randomTeamInEra(seed, size);
  const c = RANDOM_CHALLENGERS[seed % RANDOM_CHALLENGERS.length];
  return {
    id: `random-${seed}`,
    name: c.name,
    art: SHOWDOWN_TRAINER(c.art),
    color: RANDOM_COLORS[(seed >>> 3) % RANDOM_COLORS.length],
    team,
  };
}

/** The player as a TrainerDef. Empty active team → a random team (seeded). */
export async function playerTrainer(seed: number): Promise<TrainerDef> {
  let team: PokemonSet[] = getActiveTeam();
  if (!team.length) team = await randomTeamInEra(seed, 6);
  return {
    id: 'player',
    name: getTrainerName(),
    art: avatarUrl(getAvatar()),
    color: '#3b82f6',
    team: team.slice(0, 6),
  };
}

export function cloneTrainer(t: TrainerDef): TrainerDef {
  return { ...t, team: t.team.map((s) => ({ ...s, moves: [...s.moves] })) };
}

/** Seed for a battle: a uint32. (`Date.now() & 0xffffffff >>> 0` can go negative; this cannot.) */
export function battleSeed(): number {
  return Date.now() >>> 0;
}

export type StartFn = (cfg: BattleConfig) => void;

// ───────────────────────── views ─────────────────────────

export type ViewId = 'landing' | 'home' | 'play' | 'watch' | 'teams' | 'dex' | 'journey' | 'ranks' | 'online' | 'player';

export interface MenuCtx {
  go(id: ViewId): void;
  start(cfg: BattleConfig): void;
  openSettings(): void;
  /** Open the landing page at its "Choose your side" section. */
  chooseEra(): void;
  /** Switch side directly (with the wipe), then show `next` (default: the current screen). */
  setEra(era: Era, next?: ViewId): void;
}

export interface View {
  el: HTMLElement;
  /** Controls hint shown in the footer while this view is active. */
  hint: [string, string][];
  destroy?(): void;
  /** Called after the view is attached. */
  mounted?(): void;
  /** Esc pressed with no dialog open; return true if the view handled it (e.g. back to a sub-screen). */
  onEscape?(): boolean;
}

/** Generation by national dex number. */
export const GENS: { gen: number; label: string; lo: number; hi: number }[] = [
  { gen: 1, label: 'Gen I · Kanto', lo: 1, hi: 151 },
  { gen: 2, label: 'Gen II · Johto', lo: 152, hi: 251 },
  { gen: 3, label: 'Gen III · Hoenn', lo: 252, hi: 386 },
  { gen: 4, label: 'Gen IV · Sinnoh', lo: 387, hi: 493 },
  { gen: 5, label: 'Gen V · Unova', lo: 494, hi: 649 },
  { gen: 6, label: 'Gen VI · Kalos', lo: 650, hi: 721 },
  { gen: 7, label: 'Gen VII · Alola', lo: 722, hi: 809 },
  { gen: 8, label: 'Gen VIII · Galar', lo: 810, hi: 905 },
  { gen: 9, label: 'Gen IX · Paldea', lo: 906, hi: 1025 },
];

export function dexNo(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}

/** Trainer art <img>: pixelated, with a silhouette fallback when the remote sprite fails. */
export function trainerArt(url: string, alt: string, cls = 'trainer-art'): HTMLElement {
  const im = h('img', { class: `${cls} pixelated`, src: url, alt, draggable: 'false', decoding: 'async' });
  im.addEventListener('error', () => {
    im.classList.add('is-broken');
    im.removeAttribute('src');
  });
  return im;
}

// ───────────────────────── creator / support links ─────────────────────────

export { CREATOR };

/** "Support on Ko-fi" / "Follow on X" links (new tab, no referrer). `compact` = icon + short label. */
export function creatorLinks(compact = false): HTMLElement {
  const a = (href: string, cls: string, icon: Node, label: string, title: string) =>
    h(
      'a',
      { class: `creator-link ${cls}${compact ? ' is-compact' : ''}`, href, target: '_blank', rel: 'noopener noreferrer', title, 'aria-label': title },
      icon,
      h('span', null, label),
    );
  return h(
    'span',
    { class: `creator-links${compact ? ' is-compact' : ''}` },
    a(CREATOR.kofi, 'is-kofi', svg(CUP_SVG, 'icon'), compact ? 'Ko-fi' : 'Support on Ko-fi', 'Support Pokémon Apex Arena on Ko-fi (opens in a new tab)'),
    a(CREATOR.x, 'is-x', h('span', { class: 'creator-x', 'aria-hidden': 'true' }, '𝕏'), compact ? 'X' : 'Follow on X', `Follow ${CREATOR.handle} on X (opens in a new tab)`),
  );
}
