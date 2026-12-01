// TEAM BUILDER: six slots, slot detail (sprite, stats, ability, item, moves) and the species browser.

import type { PokemonSet, StatId } from '../types';
import { speciesEra } from '../data/era';
import { DEX, calcStats, getAbilityDesc, getItemDesc, getMove, getSpecies, allMoves, type MoveInfoEx } from '../data/dex';
import {
  ICONS, append, clear, currentEra, dexNo, h, loadSets, newSeed, randomTeamAnyEra, randomTeamInEra, openModal, speciesName, svg, toast, typeChip, typeChips,
  type MenuCtx, type ModalHandle, type View,
} from './menu-common';
import { portraitEl, spriteView } from './menu-sprites';
import { SpeciesBrowser } from './menu-species';
import { deleteSavedTeam, getActiveTeam, getSavedTeams, saveTeam, setActiveTeam } from './store';
import { teamStrip } from './menu-parts';

export const STAT_LABELS: [StatId, string][] = [
  ['hp', 'HP'], ['atk', 'Atk'], ['def', 'Def'], ['spa', 'SpA'], ['spd', 'SpD'], ['spe', 'Spe'],
];

/** Base-stat bars (shared with the Pokédex). */
export function statBars(base: Record<StatId, number>, extra?: Record<StatId, number>, extraLabel?: string): HTMLElement {
  const total = STAT_LABELS.reduce((s, [k]) => s + base[k], 0);
  return h(
    'div',
    { class: 'stats' },
    extra ? h('div', { class: 'stat-row stat-headrow' }, h('span'), h('span'), h('span', { class: 'label' }, 'Base'), h('span', { class: 'label' }, extraLabel ?? '')) : null,
    STAT_LABELS.map(([k, label]) => {
      const v = base[k];
      const pct = Math.min(100, (v / 200) * 100);
      const hue = Math.min(140, Math.max(0, (v - 30) * 1.1));
      return h(
        'div',
        { class: 'stat-row' },
        h('span', { class: 'stat-label' }, label),
        h('span', { class: 'stat-bar' }, h('span', { class: 'stat-fill', style: `width:${pct}%;--hue:${hue}` })),
        h('span', { class: 'stat-val' }, String(v)),
        extra ? h('span', { class: 'stat-val stat-extra' }, String(extra[k])) : null,
      );
    }),
    h('div', { class: 'stat-row stat-total' }, h('span', { class: 'stat-label' }, 'Total'), h('span'), h('span', { class: 'stat-val' }, String(total)), extra ? h('span') : null),
  );
}

const CAT_SHORT: Record<string, string> = { Physical: 'Phys', Special: 'Spec', Status: 'Status' };

function moveChipContent(m: MoveInfoEx | undefined, id: string): HTMLElement[] {
  if (!m) return [h('span', { class: 'mv-name' }, id)];
  return [
    h('span', { class: 'mv-name' }, m.name),
    h(
      'span',
      { class: 'mv-meta' },
      h('span', { class: `mv-cat cat-${m.category.toLowerCase()}` }, CAT_SHORT[m.category] ?? m.category),
      h('span', { class: 'mv-bp' }, m.basePower ? `${m.basePower} BP` : m.variablePower ? 'Var' : '—'),
    ),
  ];
}

// ───────────────────────── move picker ─────────────────────────

const learnCache = new Map<string, Promise<Set<string>>>();

/** Moves the species (and its pre-evolutions / base forme) can learn. Empty set if unknown. */
function learnable(speciesId: string): Promise<Set<string>> {
  let p = learnCache.get(speciesId);
  if (!p) {
    p = (async () => {
      const out = new Set<string>();
      const seen = new Set<string>();
      const queue: string[] = [speciesId];
      const sp = getSpecies(speciesId);
      if (sp?.battleOnlyBase) queue.push(sp.battleOnlyBase);
      if (sp?.baseSpecies) queue.push(sp.baseSpecies.toLowerCase().replace(/[^a-z0-9]/g, ''));
      while (queue.length) {
        const id = queue.shift()!;
        if (seen.has(id)) continue;
        seen.add(id);
        try {
          const ls = await DEX.learnsets.get(id);
          for (const k of Object.keys(ls?.learnset ?? {})) out.add(k);
        } catch {
          /* no learnset */
        }
        const d = DEX.species.get(id);
        if (d.exists) {
          if (d.prevo) queue.push(d.prevo.toLowerCase().replace(/[^a-z0-9]/g, ''));
          if (d.changesFrom) queue.push(String(d.changesFrom).toLowerCase().replace(/[^a-z0-9]/g, ''));
        }
      }
      return out;
    })();
    learnCache.set(speciesId, p);
  }
  return p;
}

let battleMoves: MoveInfoEx[] | null = null;
function pickableMoves(): MoveInfoEx[] {
  if (!battleMoves) {
    battleMoves = allMoves()
      .filter((m) => {
        if (m.isNonstandard === 'Gigantamax' || m.isNonstandard === 'LGPE') return false;
        const d = DEX.moves.get(m.id);
        return !d.isZ && !d.isMax;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  return battleMoves;
}

function openMovePicker(set: PokemonSet, slotIndex: number, onPick: (id: string) => void): ModalHandle {
  const LIMIT = 140;
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search moves, types or categories…', autocomplete: 'off', spellcheck: 'false' });
  const list = h('div', { class: 'mp-list', role: 'listbox', 'aria-label': 'Moves' });
  const note = h('p', { class: 'mp-note muted' });
  let mode: 'learn' | 'all' = 'learn';
  let learnSet: Set<string> | null = null;
  const tabLearn = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'true' }, 'Learnable');
  const tabAll = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'false' }, 'All moves');
  const setMode = (m: 'learn' | 'all') => {
    mode = m;
    tabLearn.setAttribute('aria-checked', String(m === 'learn'));
    tabAll.setAttribute('aria-checked', String(m === 'all'));
    render();
  };
  tabLearn.addEventListener('click', () => setMode('learn'));
  tabAll.addEventListener('click', () => setMode('all'));

  const current = new Set(set.moves);
  const render = () => {
    const q = search.value.trim().toLowerCase();
    let pool = pickableMoves();
    if (mode === 'learn') {
      if (!learnSet) {
        clear(list);
        list.appendChild(h('p', { class: 'mp-note muted' }, 'Loading learnset…'));
        note.textContent = '';
        return;
      }
      if (learnSet.size) pool = pool.filter((m) => learnSet!.has(m.id));
    }
    const matches = q
      ? pool.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.type.toLowerCase() === q ||
            m.category.toLowerCase().startsWith(q) ||
            m.id.includes(q.replace(/[^a-z0-9]/g, '')),
        )
      : pool;
    clear(list);
    const frag = document.createDocumentFragment();
    for (const m of matches.slice(0, LIMIT)) {
      const on = current.has(m.id);
      frag.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `mp-row${on ? ' is-current' : ''}`,
            role: 'option',
            'aria-selected': String(on),
            disabled: on,
            title: m.shortDesc,
            onclick: () => onPick(m.id),
          },
          h('span', { class: 'mp-name' }, m.name),
          typeChip(m.type, true),
          h('span', { class: `mv-cat cat-${m.category.toLowerCase()}` }, CAT_SHORT[m.category]),
          h('span', { class: 'mp-num' }, m.basePower ? String(m.basePower) : '—'),
          h('span', { class: 'mp-num' }, m.accuracy === true ? '—' : `${m.accuracy}%`),
          h('span', { class: 'mp-desc' }, m.shortDesc),
        ),
      );
    }
    list.appendChild(frag);
    if (!matches.length) list.appendChild(h('p', { class: 'mp-note muted' }, 'No moves match.'));
    note.textContent =
      matches.length > LIMIT
        ? `Showing ${LIMIT} of ${matches.length} — keep typing to narrow it down.`
        : `${matches.length} move${matches.length === 1 ? '' : 's'}`;
    if (mode === 'learn' && learnSet && !learnSet.size) note.textContent += ' · Learnset unavailable, showing every move.';
  };
  let t = 0;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(render, 90);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = list.querySelector<HTMLButtonElement>('.mp-row:not([disabled])');
      first?.click();
      e.preventDefault();
    }
  });
  const body = h(
    'div',
    { class: 'move-picker' },
    h('div', { class: 'mp-tools' }, search, h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Move list' }, tabLearn, tabAll)),
    h('div', { class: 'mp-head' }, h('span', null, 'Move'), h('span', null, 'Type'), h('span', null, 'Cat'), h('span', null, 'BP'), h('span', null, 'Acc'), h('span', null, 'Effect')),
    list,
    note,
  );
  const modal = openModal(`Move ${slotIndex + 1} · ${set.name || speciesName(set.species)}`, body, { wide: true, cls: 'mp-modal' });
  void learnable(set.species).then((s) => {
    learnSet = s;
    render();
  });
  render();
  return modal;
}

// ───────────────────────── era ─────────────────────────

/** "Off-era" marker for a species from the other side of the site (it still battles normally). */
export function offEraBadge(speciesId: string, big = false): HTMLElement | null {
  const sp = getSpecies(speciesId);
  if (!sp) return null;
  const e = speciesEra(sp);
  if (e === currentEra()) return null;
  return h(
    'span',
    { class: `era-badge${big ? ' tag' : ''}`, title: `${sp.name} is from the ${e === 'old' ? 'Gen 1–4' : 'Gen 5–9'} side. It can still battle here.` },
    'Off-era',
  );
}

// ───────────────────────── view ─────────────────────────

/** Where the Team Builder reads/writes its team (default: the player's active team). */
export interface TeamSource {
  load(): PokemonSet[];
  save(team: PokemonSet[]): void;
  kicker?: string;
  title?: string;
  sub?: string;
  /** mixed generations: species grid starts on "All gens", random picks ignore the era, no off-era badges */
  allGens?: boolean;
  /** extra toolbar buttons (e.g. "Back to map") */
  tools?: HTMLElement[];
  /** hide named save/load (they are for the active team) */
  noSaved?: boolean;
}

const ACTIVE_TEAM: TeamSource = { load: getActiveTeam, save: setActiveTeam };

export function teamsView(ctx: MenuCtx, src: TeamSource = ACTIVE_TEAM): View {
  const randomSix = (seed: number) => (src.allGens ? randomTeamAnyEra(seed, 6) : randomTeamInEra(seed, 6));
  const eraBadge = (id: string, big = false) => (src.allGens ? null : offEraBadge(id, big));
  let team: PokemonSet[] = src.load();
  let sel = Math.min(team.length, 5);
  if (team.length) sel = 0;
  let savedId: string | undefined;
  let busy = false;

  const slotsEl = h('div', { class: 'tb-slots-list', role: 'listbox', 'aria-label': 'Team slots' });
  const detailEl = h('div', { class: 'tb-detail-body' });
  const nameInput = h('input', { class: 'input tb-name', type: 'text', maxlength: '32', placeholder: 'Team name', 'aria-label': 'Team name', value: 'My Team' });
  let browser: SpeciesBrowser;

  const commit = () => {
    src.save(team);
    renderSlots();
    renderDetail();
    browser.updateMarks();
  };

  const renderSlots = () => {
    const hadFocus = slotsEl.contains(document.activeElement);
    clear(slotsEl);
    for (let i = 0; i < 6; i++) {
      const s = team[i];
      const isSel = i === sel;
      const main = h(
        'button',
        {
          type: 'button',
          class: 'tb-slot-main',
          role: 'option',
          'aria-selected': String(isSel),
          onclick: () => {
            sel = s ? i : Math.min(i, team.length);
            renderSlots();
            renderDetail();
          },
        },
        s ? portraitEl(s.species, 40, speciesName(s.species).slice(0, 2)) : h('span', { class: 'tb-slot-ball' }),
        s
          ? h(
              'span',
              { class: 'tb-slot-text' },
              h('span', { class: 'tb-slot-name' }, s.name || speciesName(s.species)),
              h('span', { class: 'tb-slot-sub' }, eraBadge(s.species), `Lv${s.level}`, s.item ? ` · ${s.item}` : ''),
            )
          : h('span', { class: 'tb-slot-text' }, h('span', { class: 'tb-slot-name muted' }, `Slot ${i + 1}`), h('span', { class: 'tb-slot-sub' }, i === team.length ? 'Pick a Pokémon →' : 'Empty')),
        s ? typeChips(getSpecies(s.species)?.types ?? [], true) : null,
      );
      const row = h('div', { class: `tb-slot${isSel ? ' is-selected' : ''}${s ? '' : ' is-empty'}` }, main);
      if (s) {
        row.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'tb-slot-x',
              title: `Remove ${speciesName(s.species)}`,
              'aria-label': `Remove ${speciesName(s.species)}`,
              onclick: () => removeAt(i),
            },
            svg(ICONS.x),
          ),
        );
      }
      slotsEl.appendChild(row);
    }
    if (hadFocus) slotsEl.querySelectorAll<HTMLElement>('.tb-slot-main')[sel]?.focus({ preventScroll: true });
  };

  const removeAt = (i: number) => {
    const s = team[i];
    team = team.filter((_, j) => j !== i);
    if (sel >= team.length) sel = Math.max(0, team.length);
    if (sel > 5) sel = 5;
    commit();
    if (s) toast(`${speciesName(s.species)} left the team.`);
  };

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= team.length) return;
    [team[i], team[j]] = [team[j], team[i]];
    sel = j;
    commit();
  };

  const putSpecies = async (id: string) => {
    if (busy) return;
    const base = getSpecies(id)?.baseSpecies;
    const dupe = base ? team.findIndex((s) => getSpecies(s.species)?.baseSpecies === base) : -1;
    if (dupe >= 0 && dupe !== sel) {
      toast(`${speciesName(team[dupe].species)} is already on your team (one of each species).`, 'bad');
      return;
    }
    busy = true;
    try {
      const sets = await loadSets();
      const set = sets.randomSet(id, newSeed());
      const at = Math.min(sel, team.length);
      if (at >= 6) return;
      if (at === team.length) team.push(set);
      else team[at] = set;
      sel = at;
      commit();
      toast(`${set.name || speciesName(id)} joined in slot ${at + 1}.`, 'good');
    } catch (err) {
      console.error('[menu] randomSet failed', err);
      toast(`No battle set available for ${speciesName(id)}.`, 'bad');
    } finally {
      busy = false;
    }
  };

  const renderDetail = () => {
    clear(detailEl);
    const s = team[sel];
    if (!s) {
      detailEl.appendChild(
        h(
          'div',
          { class: 'tb-empty' },
          h('span', { class: 'tb-empty-ball' }),
          h('h3', null, `Slot ${Math.min(sel, team.length) + 1} is open`),
          h('p', { class: 'muted' }, 'Pick any Pokémon from the list — it arrives with a competitive random-battle set you can tweak.'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm',
              onclick: async () => {
                const pool = (await randomSix(newSeed())).filter((x) => !team.some((t) => getSpecies(t.species)?.baseSpecies === getSpecies(x.species)?.baseSpecies));
                if (pool[0]) void putSpecies(pool[0].species);
              },
            },
            svg(ICONS.dice),
            'Surprise me',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm btn-ghost tb-browse',
              onclick: () => {
                browser.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                browser.focusSearch();
              },
            },
            svg(ICONS.search),
            'Browse Pokémon',
          ),
        ),
      );
      return;
    }
    const sp = getSpecies(s.species);
    const view = spriteView(s.species, 132, 120);
    const ability = h('div', { class: 'tb-abilities' });
    const abilityDesc = h('p', { class: 'tb-desc' }, getAbilityDesc(s.ability) || '—');
    for (const a of sp?.abilities ?? [s.ability]) {
      ability.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'pill',
            'aria-pressed': String(a === s.ability),
            onclick: () => {
              s.ability = a;
              src.save(team);
              for (const b of Array.from(ability.children)) b.setAttribute('aria-pressed', String(b.textContent === a));
              abilityDesc.textContent = getAbilityDesc(a) || '—';
            },
          },
          a,
        ),
      );
    }
    const moves = h('div', { class: 'tb-moves' });
    for (let i = 0; i < 4; i++) {
      const id = s.moves[i];
      const m = id ? getMove(id) : undefined;
      moves.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `move-chip${id ? '' : ' is-empty'}`,
            'data-type': m?.type ?? null,
            title: m ? `${m.name} — ${m.shortDesc}` : 'Add a move',
            onclick: () => {
              const modal = openMovePicker(s, i, (newId) => {
                const next = [...s.moves];
                if (i < next.length) next[i] = newId;
                else next.push(newId);
                s.moves = next.slice(0, 4);
                src.save(team);
                modal.close();
                renderDetail();
                detailEl.querySelectorAll<HTMLElement>('.move-chip')[i]?.focus({ preventScroll: true });
              });
            },
          },
          id ? moveChipContent(m, id) : [h('span', { class: 'mv-name' }, '+ Add move')],
        ),
      );
    }
    const stats = sp ? calcStats(sp, s.level, s.nature) : null;
    append(detailEl, [
      h(
        'div',
        { class: 'tb-hero' },
        h('div', { class: 'stage' }, view.el),
        h(
          'div',
          { class: 'tb-hero-info' },
          h('span', { class: 'label' }, sp ? dexNo(sp.num) : ''),
          h('h3', { class: 'tb-mon-name' }, s.name || speciesName(s.species)),
          typeChips(sp?.types ?? []),
          h(
            'div',
            { class: 'tb-tags' },
            h('span', { class: 'tag' }, `Lv ${s.level}`),
            s.nature ? h('span', { class: 'tag' }, s.nature) : null,
            (s as { role?: string }).role ? h('span', { class: 'tag tag-gold' }, (s as { role?: string }).role!) : null,
            eraBadge(s.species, true),
          ),
        ),
      ),
      h(
        'div',
        { class: 'tb-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm',
            onclick: async () => {
              try {
                const sets = await loadSets();
                const fresh = sets.randomSet(s.species, newSeed());
                team[sel] = fresh;
                commit();
                toast('New set rolled.', 'good');
              } catch {
                toast('Could not reroll this set.', 'bad');
              }
            },
          },
          svg(ICONS.refresh),
          'Reroll set',
        ),
        h('button', { type: 'button', class: 'btn btn-sm btn-icon', title: 'Move up', 'aria-label': 'Move up', disabled: sel === 0, onclick: () => move(sel, -1) }, svg(ICONS.up)),
        h('button', { type: 'button', class: 'btn btn-sm btn-icon', title: 'Move down', 'aria-label': 'Move down', disabled: sel >= team.length - 1, onclick: () => move(sel, 1) }, svg(ICONS.down)),
        h('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: () => removeAt(sel) }, 'Remove'),
      ),
      h('div', { class: 'tb-section' }, h('span', { class: 'label' }, 'Moves'), moves),
      h('div', { class: 'tb-section' }, h('span', { class: 'label' }, 'Ability'), ability, abilityDesc),
      h(
        'div',
        { class: 'tb-section' },
        h('span', { class: 'label' }, 'Item'),
        h('p', { class: 'tb-item' }, h('strong', null, s.item || 'None'), s.item ? h('span', { class: 'tb-desc' }, getItemDesc(s.item)) : null),
      ),
      sp ? h('div', { class: 'tb-section' }, h('span', { class: 'label' }, 'Stats'), statBars(sp.baseStats, stats ?? undefined, `Lv${s.level}`)) : null,
    ]);
  };

  const randomize = async () => {
    try {
      team = await randomSix(newSeed());
      sel = 0;
      savedId = undefined;
      commit();
      toast('Fresh random six — good luck!', 'good');
    } catch {
      toast('Could not build a random team.', 'bad');
    }
  };

  const openLoad = () => {
    const list = h('div', { class: 'saved-list' });
    let modal: ModalHandle;
    const render = () => {
      clear(list);
      const all = getSavedTeams();
      if (!all.length) {
        list.appendChild(h('p', { class: 'muted' }, 'No saved teams yet. Name your team and hit Save to keep it here.'));
        return;
      }
      for (const t of all) {
        list.appendChild(
          h(
            'div',
            { class: 'saved-row card' },
            h('div', { class: 'saved-info' }, h('strong', null, t.name), teamStrip(t.team, 32)),
            h(
              'div',
              { class: 'saved-btns' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-primary',
                  onclick: () => {
                    team = t.team.map((x) => ({ ...x, moves: [...x.moves] }));
                    savedId = t.id;
                    nameInput.value = t.name;
                    sel = 0;
                    commit();
                    modal.close();
                    toast(`Loaded “${t.name}”.`, 'good');
                  },
                },
                'Load',
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-danger',
                  onclick: () => {
                    deleteSavedTeam(t.id);
                    if (savedId === t.id) savedId = undefined;
                    render();
                  },
                },
                'Delete',
              ),
            ),
          ),
        );
      }
    };
    render();
    modal = openModal('Saved teams', list);
  };

  const save = () => {
    if (!team.length) {
      toast('Add at least one Pokémon before saving.', 'bad');
      return;
    }
    const rec = saveTeam(nameInput.value, team, savedId);
    savedId = rec.id;
    nameInput.value = rec.name;
    toast(`Saved “${rec.name}”.`, 'good');
  };

  browser = new SpeciesBrowser({
    onPick: (id) => void putSpecies(id),
    marked: () => new Set(team.map((s) => s.species)),
    pickLabel: 'Add',
    allGens: src.allGens,
  });

  const el = h(
    'div',
    { class: 'view view-teams' },
    h(
      'header',
      { class: 'view-head' },
      h(
        'div',
        null,
        h('p', { class: 'label' }, src.kicker ?? 'Build · Your active team'),
        h('h1', { class: 'view-title' }, src.title ?? 'Team Builder'),
        h('p', { class: 'view-sub' }, src.sub ?? 'Select a slot, then pick a Pokémon. Changes save automatically as your active team.'),
      ),
      h(
        'div',
        { class: 'tb-toolbar' },
        ...(src.tools ?? []),
        src.noSaved ? null : nameInput,
        src.noSaved ? null : h('button', { type: 'button', class: 'btn btn-sm', onclick: save }, svg(ICONS.save), 'Save'),
        src.noSaved ? null : h('button', { type: 'button', class: 'btn btn-sm', onclick: openLoad }, 'Load'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => void randomize() }, svg(ICONS.dice), 'Randomize'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-ghost btn-danger',
            onclick: () => {
              if (!team.length) return;
              team = [];
              sel = 0;
              savedId = undefined;
              commit();
              toast('Team cleared.');
            },
          },
          'Clear',
        ),
      ),
    ),
    h(
      'div',
      { class: 'tb-grid' },
      h('section', { class: 'card panel tb-slots' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Team'), h('span', { class: 'panel-head-meta' }, '6 max')), slotsEl),
      h('section', { class: 'card panel tb-detail' }, detailEl),
      h('section', { class: 'card panel tb-browser' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'All Pokémon')), browser.el),
    ),
  );

  renderSlots();
  renderDetail();

  return {
    el,
    hint: [
      ['↑↓←→', 'Navigate'],
      ['Enter', 'Pick'],
      ['Esc', 'Back'],
    ],
    destroy() {
      browser.destroy();
    },
  };
}
