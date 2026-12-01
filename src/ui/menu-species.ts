// Searchable / filterable species grid shared by the Team Builder and the Pokédex.
// Renders lazily in pages of 60 (IntersectionObserver sentinel + "Show more" fallback) with static
// CSS-cropped thumbnails — never one canvas per tile.

import { allSpecies, BATTLE_TYPES, getSpecies, type SpeciesInfoEx } from '../data/dex';
import { allSpriteIds } from '../render/sprites';
import { speciesEra } from '../data/era';
import { GENS, ICONS, clear, currentEra, dexNo, h, svg } from './menu-common';
import { ensureManifest, spriteThumb } from './menu-sprites';

const PAGE = 60;

let catalog: SpeciesInfoEx[] | null = null;
let catalogHasSprites = false;

/** Every species with a sprite in the manifest (or every species when the manifest is missing). */
export function speciesCatalog(): SpeciesInfoEx[] {
  const ids = allSpriteIds();
  if (catalog && catalogHasSprites === ids.length > 0) return catalog;
  catalogHasSprites = ids.length > 0;
  if (!ids.length) {
    catalog = allSpecies().slice();
  } else {
    const seen = new Set<string>();
    const out: SpeciesInfoEx[] = [];
    for (const id of ids) {
      const sp = getSpecies(id);
      if (!sp || seen.has(sp.id)) continue;
      seen.add(sp.id);
      out.push(sp);
    }
    out.sort((a, b) => a.num - b.num || (a.forme ? 1 : 0) - (b.forme ? 1 : 0) || a.name.localeCompare(b.name));
    catalog = out;
  }
  return catalog;
}

export interface SpeciesBrowserOpts {
  onPick(id: string): void;
  /** Highlights the given ids (e.g. species already on the team). */
  marked?: () => Set<string>;
  pickLabel?: string;
  /** Start with "All gens" ticked (e.g. Johto Journey allows mixed generations). */
  allGens?: boolean;
}

export class SpeciesBrowser {
  readonly el: HTMLElement;
  private grid: HTMLElement;
  private sentinel: HTMLElement;
  private more: HTMLButtonElement;
  private count: HTMLElement;
  private search: HTMLInputElement;
  private typeSel: HTMLSelectElement;
  private genSel: HTMLSelectElement;
  private formsToggle: HTMLInputElement;
  private allGensToggle: HTMLInputElement;
  private list: SpeciesInfoEx[] = [];
  private shown = 0;
  private io: IntersectionObserver | null = null;
  private debounce = 0;

  constructor(private opts: SpeciesBrowserOpts) {
    this.search = h('input', {
      class: 'input sb-search',
      type: 'search',
      placeholder: 'Search name or dex number…',
      'aria-label': 'Search Pokémon',
      autocomplete: 'off',
      spellcheck: 'false',
      oninput: () => {
        clearTimeout(this.debounce);
        this.debounce = window.setTimeout(() => this.refresh(), 120);
      },
    });
    this.typeSel = h(
      'select',
      { class: 'input sb-select', 'aria-label': 'Filter by type', onchange: () => this.refresh() },
      h('option', { value: '' }, 'All types'),
      BATTLE_TYPES.map((t) => h('option', { value: t }, t)),
    );
    this.genSel = h('select', { class: 'input sb-select', 'aria-label': 'Filter by generation', onchange: () => this.refresh() });
    this.allGensToggle = h('input', {
      type: 'checkbox',
      checked: !!opts.allGens,
      onchange: () => {
        this.fillGens();
        this.refresh();
      },
    });
    this.fillGens();
    this.formsToggle = h('input', { type: 'checkbox', checked: true, onchange: () => this.refresh() });
    this.count = h('span', { class: 'label sb-count' });
    this.grid = h('div', { class: 'sb-grid', role: 'list' });
    this.sentinel = h('div', { class: 'sb-sentinel', 'aria-hidden': 'true' });
    this.more = h('button', { type: 'button', class: 'btn btn-sm sb-more', onclick: () => this.renderMore() }, 'Show more');
    this.el = h(
      'section',
      { class: 'species-browser' },
      h(
        'div',
        { class: 'sb-tools' },
        h('label', { class: 'sb-search-wrap' }, svg(ICONS.search, 'icon sb-search-icon'), this.search),
        h('div', { class: 'sb-filters' }, this.typeSel, this.genSel,
          h('label', { class: 'check', title: 'Include Mega, regional and other alternate formes' }, this.formsToggle, h('span', null, 'Formes')),
          h('label', { class: 'check check-allgens', title: 'Show Pokémon from the other side of the site too' }, this.allGensToggle, h('span', null, 'All gens'))),
      ),
      h('div', { class: 'sb-meta' }, this.count),
      this.grid,
      this.sentinel,
      h('div', { class: 'sb-more-row' }, this.more),
    );
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) this.renderMore();
        },
        { rootMargin: '600px 0px' },
      );
      this.io.observe(this.sentinel);
    }
    this.refresh();
    void ensureManifest().then(() => this.refresh());
  }

  /** Generation options: only the active era's gens unless "All gens" is ticked. */
  private fillGens(): void {
    const prev = this.genSel.value;
    const all = this.allGensToggle.checked;
    const era = currentEra();
    const gens = GENS.filter((g) => all || (era === 'old' ? g.gen <= 4 : g.gen >= 5));
    clear(this.genSel);
    this.genSel.appendChild(h('option', { value: '' }, all ? 'All generations' : era === 'old' ? 'Gen I–IV' : 'Gen V–IX'));
    for (const g of gens) this.genSel.appendChild(h('option', { value: String(g.gen) }, g.label));
    this.genSel.value = gens.some((g) => String(g.gen) === prev) ? prev : '';
  }

  focusSearch(): void {
    this.search.focus({ preventScroll: true });
  }

  /** Re-apply filters (also call after the team changes to refresh "on team" marks). */
  refresh(): void {
    const q = this.search.value.trim().toLowerCase();
    const type = this.typeSel.value;
    const gen = GENS.find((g) => String(g.gen) === this.genSel.value);
    const forms = this.formsToggle.checked;
    const era = this.allGensToggle.checked ? null : currentEra();
    const qNum = /^#?\d+$/.test(q) ? parseInt(q.replace('#', ''), 10) : NaN;
    this.list = speciesCatalog().filter((s) => {
      if (!forms && s.forme) return false;
      if (era && speciesEra(s) !== era) return false;
      if (type && !s.types.includes(type as never)) return false;
      if (gen && (s.num < gen.lo || s.num > gen.hi)) return false;
      if (q) {
        if (!Number.isNaN(qNum)) return s.num === qNum;
        return s.name.toLowerCase().includes(q) || s.id.includes(q.replace(/[^a-z0-9]/g, ''));
      }
      return true;
    });
    this.count.textContent = `${this.list.length} Pokémon`;
    clear(this.grid);
    this.shown = 0;
    if (!this.list.length) {
      this.grid.appendChild(h('p', { class: 'sb-empty' }, 'No Pokémon match those filters. Try clearing the search or picking "All types".'));
    }
    this.renderMore();
  }

  /** Update on-team marks without re-rendering. */
  updateMarks(): void {
    const marked = this.opts.marked?.() ?? new Set<string>();
    for (const el of Array.from(this.grid.querySelectorAll<HTMLElement>('.sb-tile'))) {
      el.classList.toggle('is-marked', marked.has(el.dataset.id ?? ''));
    }
  }

  private renderMore(): void {
    if (this.shown >= this.list.length) {
      this.more.hidden = true;
      return;
    }
    const marked = this.opts.marked?.() ?? new Set<string>();
    const frag = document.createDocumentFragment();
    const end = Math.min(this.list.length, this.shown + PAGE);
    for (let i = this.shown; i < end; i++) frag.appendChild(this.tile(this.list[i], marked.has(this.list[i].id)));
    this.grid.appendChild(frag);
    this.shown = end;
    this.more.hidden = this.shown >= this.list.length;
    // The observer only fires on changes; keep filling while the sentinel is still near the viewport.
    requestAnimationFrame(() => {
      if (this.shown >= this.list.length || !this.sentinel.isConnected || this.sentinel.offsetParent === null) return;
      if (this.sentinel.getBoundingClientRect().top < window.innerHeight + 300) this.renderMore();
    });
  }

  private tile(s: SpeciesInfoEx, marked: boolean): HTMLElement {
    return h(
      'button',
      {
        type: 'button',
        class: `sb-tile${marked ? ' is-marked' : ''}`,
        role: 'listitem',
        'data-id': s.id,
        title: `${this.opts.pickLabel ?? 'Pick'} ${s.name}`,
        onclick: () => this.opts.onPick(s.id),
      },
      h('span', { class: 'sb-num' }, dexNo(s.num)),
      spriteThumb(s.id, 64, dexNo(s.num)),
      h('span', { class: 'sb-name' }, s.name),
      h('span', { class: 'sb-types' }, s.types.map((t) => h('i', { class: 'type-dot', 'data-type': t, title: t }))),
    );
  }

  destroy(): void {
    this.io?.disconnect();
    clearTimeout(this.debounce);
  }
}
