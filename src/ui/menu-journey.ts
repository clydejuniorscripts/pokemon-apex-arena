// JOHTO JOURNEY — story mode on both sides (results always count on the old-generation board), following the SoulGold romhack's trainer
// roster (https://eemeliri.github.io/soulgold/trainers/). Mixed generations are allowed here only.

import type { PokemonSet, TrainerDef } from '../types';
import type { BattleConfig } from '../game/config';
import type { JourneyData, JourneyProgress, JourneyStage, JourneyTrainer } from '../data/journey/types';
import { getSpecies } from '../data/dex';
import {
  ICONS, append, avatarUrl, battleSeed, clear, currentEra, h, loadSets, newSeed, openModal, segmented, speciesName, svg, toast,
  trainerArt, typeChips, type MenuCtx, type View,
} from './menu-common';
import { arenaById, arenaThumb, ensureManifest, hasArena, portraitEl, spriteView } from './menu-sprites';
import { teamsView } from './menu-teams';
import {
  getActiveTeam, getAvatar, getJourney, getJourneyTeam, getTrainerName, resetJourney, setJourney, setJourneyTeam,
} from './store';
import {
  BADGES, BOSS_LABEL, badgeInfo, firstBlocker, generatedMoves, isBeaten, visibleTrainers, journeyTrainerDef, levelCap, loadJourney, nextGymBoss,
  partyFor, stageStats, stageUnlocked, trainerAvailable,
} from './menu-journey-data';

type Screen = 'map' | 'stage' | 'team';

/** Survives view rebuilds (e.g. returning from a battle lands back on the same stage). */
const ui: { screen: Screen; stageId?: string } = { screen: 'map' };

const STARTER_COPY: Record<string, string> = {
  chikorita: 'Steady and bulky. Shrugs off early Rock and Water gyms.',
  cyndaquil: 'Fast and fiery. Burns through Bugsy and Jasmine.',
  totodile: 'Hard-hitting and sturdy. Takes on Morty and Pryce head-on.',
};

/** Starter trios from every generation: the Journey is Johto's story, but you can bring any region's partner. */
const STARTER_GENS: { gen: number; region: string; ids: [string, string, string] }[] = [
  { gen: 1, region: 'Kanto', ids: ['bulbasaur', 'charmander', 'squirtle'] },
  { gen: 2, region: 'Johto', ids: ['chikorita', 'cyndaquil', 'totodile'] },
  { gen: 3, region: 'Hoenn', ids: ['treecko', 'torchic', 'mudkip'] },
  { gen: 4, region: 'Sinnoh', ids: ['turtwig', 'chimchar', 'piplup'] },
  { gen: 5, region: 'Unova', ids: ['snivy', 'tepig', 'oshawott'] },
  { gen: 6, region: 'Kalos', ids: ['chespin', 'fennekin', 'froakie'] },
  { gen: 7, region: 'Alola', ids: ['rowlet', 'litten', 'popplio'] },
  { gen: 8, region: 'Galar', ids: ['grookey', 'scorbunny', 'sobble'] },
  { gen: 9, region: 'Paldea', ids: ['sprigatito', 'fuecoco', 'quaxly'] },
];

/** fallback line for non-Johto starters, by slot (grass / fire / water) */
const SLOT_COPY = [
  'Grass type. Strong into the Rock, Ground and Water trainers; careful around Falkner, Bugsy and Pryce.',
  'Fire type. Burns through Bugsy, Jasmine’s Steel and Pryce’s Ice.',
  'Water type. Sturdy all game and great into the Rock and Ground teams.',
]

const DIFF_COPY = {
  normal: 'The romhack’s standard parties — already tougher than HeartGold/SoulGold.',
  hard: 'Uses the documented “(Hard)” rosters where they exist: full teams, better spreads.',
};

// ───────────────────────── helpers ─────────────────────────

function arenaImg(arenaId: string, cls: string): HTMLElement {
  const wrap = h('span', { class: `${cls} jn-thumb` });
  const img = h('img', { class: 'pixelated', alt: '', draggable: 'false' });
  img.addEventListener('error', () => {
    img.remove();
    wrap.classList.add('is-missing');
  });
  if (hasArena(arenaId)) {
    void arenaThumb(arenaById(arenaId)).then((u) => {
      if (u) img.src = u;
    });
  } else {
    // arena not registered (yet): its generated backdrop may already exist
    img.src = `${import.meta.env.BASE_URL}arenas/${arenaId}-backdrop.png`;
  }
  wrap.appendChild(img);
  return wrap;
}

export function badgeGem(name: string, earned: boolean, small = false): HTMLElement {
  const info = badgeInfo(name);
  return h(
    'span',
    {
      class: `badge-gem${earned ? ' is-earned' : ''}${small ? ' sm' : ''}`,
      style: `--badge:${info?.color ?? '#ffcb05'}`,
      title: `${name}${earned ? ' — earned' : ''}`,
      'aria-label': `${name}${earned ? ', earned' : ', not earned'}`,
    },
    h('span', { class: 'badge-gem-shape' }),
  );
}

function partyStrip(party: PokemonSet[] | { species: string; level: number }[], size = 34): HTMLElement {
  return h(
    'div',
    { class: 'jn-party' },
    party.map((m) =>
      h(
        'span',
        { class: 'jn-mon', title: `${speciesName(m.species)} · Lv${m.level}` },
        portraitEl(m.species, size, speciesName(m.species).slice(0, 2)),
        h('span', { class: 'jn-lv' }, `Lv${m.level}`),
      ),
    ),
  );
}

async function starterSet(species: string): Promise<PokemonSet> {
  const sets = await loadSets();
  const s = sets.randomSet(species, newSeed());
  const moves = s.moves.length ? s.moves : generatedMoves(species, 5, sets);
  return { ...s, moves, level: 5 };
}

/** The player's side for a journey fight: their Journey team, everyone at the level cap. */
function journeyPlayer(team: PokemonSet[], cap: number): TrainerDef {
  return {
    id: 'player',
    name: getTrainerName(),
    art: avatarUrl(getAvatar()),
    color: '#2a75bb',
    region: 'Johto',
    team: team.slice(0, 6).map((s) => ({ ...s, moves: [...s.moves], level: cap })),
  };
}

// ───────────────────────── view ─────────────────────────

export function journeyView(ctx: MenuCtx): View {
  const el = h('div', { class: 'view view-journey' });
  let data: JourneyData | null = null;
  let sub: View | null = null;
  let poll = 0;

  const closeSub = () => {
    sub?.destroy?.();
    sub = null;
  };

  const go = (screen: Screen, stageId?: string) => {
    ui.screen = screen;
    if (stageId !== undefined) ui.stageId = stageId;
    render();
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => el.querySelector<HTMLElement>('.jn-focus, button:not([disabled])')?.focus({ preventScroll: true }));
  };

  const head = (kicker: string, title: string, subText: string, ...tools: (HTMLElement | null)[]) =>
    h(
      'header',
      { class: 'view-head' },
      h('div', null, h('p', { class: 'label' }, kicker), h('h1', { class: 'view-title' }, title), h('p', { class: 'view-sub' }, subText)),
      tools.some(Boolean) ? h('div', { class: 'tb-toolbar' }, tools) : null,
    );

  // ── states ──
  const renderMissing = () => {
    append(el, [
      head('Story mode', 'Johto Journey', 'Every trainer from the SoulGold romhack, stage by stage.'),
      h(
        'section',
        { class: 'card panel jn-locked' },
        h('span', { class: 'tb-empty-ball' }),
        h('h3', null, 'Journey data is being prepared'),
        h('p', { class: 'muted' }, 'The trainer roster is still being imported. This page checks again automatically.'),
      ),
    ]);
    clearInterval(poll);
    poll = window.setInterval(() => {
      void Promise.all([loadJourney(), ensureManifest()]).then(([d]) => {
        if (d) {
          clearInterval(poll);
          data = d;
          render();
        }
      });
    }, 8000);
  };

  // ── setup (first start) ──
  const renderSetup = () => {
    let starter: string | null = null;
    let difficulty: JourneyProgress['difficulty'] = 'normal';
    const begin = h('button', { type: 'button', class: 'btn btn-primary btn-xl', disabled: true }, 'Begin journey');
    const starters = h('div', { class: 'jn-starters', role: 'radiogroup', 'aria-label': 'Starter Pokémon' });
    // Gen 1–4 side offers the Gen 1–4 starters, Gen 5–9 side the Gen 5–9 ones
    const oldSide = currentEra() === 'old';
    const gens = STARTER_GENS.filter((g) => (oldSide ? g.gen <= 4 : g.gen >= 5));
    const firstGen = oldSide ? 2 : 5;
    const renderStarters = (gen: number) => {
      const trio = gens.find((g) => g.gen === gen) ?? gens[0];
      clear(starters);
      const cards: HTMLButtonElement[] = [];
      trio.ids.forEach((id, slot) => {
        const sp = getSpecies(id);
        const view = spriteView(id, 150, 140);
        const b = h(
          'button',
          {
            type: 'button',
            class: 'card jn-starter',
            role: 'radio',
            'aria-checked': String(starter === id),
            onclick: () => {
              starter = id;
              for (const c of cards) c.setAttribute('aria-checked', String(c === b));
              begin.disabled = false;
            },
          },
          h('span', { class: 'stage jn-starter-stage' }, view.el),
          h('span', { class: 'jn-starter-name' }, sp?.name ?? id),
          typeChips(sp?.types ?? []),
          h('span', { class: 'jn-starter-copy' }, STARTER_COPY[id] ?? SLOT_COPY[slot]),
        );
        cards.push(b);
        starters.appendChild(b);
      });
    };
    const genPicker = segmented<number>(
      'Starter generation',
      gens.map((g) => ({ value: g.gen, label: `Gen ${g.gen}`, hint: g.region })),
      firstGen,
      (v) => {
        genRegion.textContent = gens.find((g) => g.gen === v)?.region ?? '';
        renderStarters(v);
      },
      'jn-gens',
    );
    const genRegion = h('span', { class: 'jn-gen-region' }, gens.find((g) => g.gen === firstGen)?.region ?? '');
    renderStarters(firstGen);
    const diffCopy = h('p', { class: 'diff-copy' }, DIFF_COPY.normal);
    begin.addEventListener('click', async () => {
      if (!starter) return;
      begin.disabled = true;
      try {
        const set = await starterSet(starter);
        setJourneyTeam([set]);
        setJourney({ difficulty, battleMode: 'play', beaten: [], badges: [], starter });
        toast(`${speciesName(starter)} joins you. Good luck, ${getTrainerName()}!`, 'good');
        go('map');
      } catch (err) {
        console.error('[journey] starter set failed', err);
        toast('Could not prepare your starter — try again.', 'bad');
        begin.disabled = false;
      }
    });
    append(el, [
      head(
        'Story mode',
        'Johto Journey',
        'Every trainer from the SoulGold romhack, in story order. Earn all 8 Johto badges, conquer the League, then face what waits on Mt. Silver.',
      ),
      h(
        'section',
        { class: 'block' },
        h('h2', { class: 'block-title label' }, 'Choose your partner'),
        h('div', { class: 'jn-gen-row' }, genPicker, genRegion),
        starters,
      ),
      h(
        'section',
        { class: 'jn-options' },
        h(
          'div',
          { class: 'card panel' },
          h('span', { class: 'field-label' }, 'Difficulty'),
          segmented<JourneyProgress['difficulty']>(
            'Difficulty',
            [
              { value: 'normal', label: 'Normal' },
              { value: 'hard', label: 'Hard' },
            ],
            'normal',
            (v) => {
              difficulty = v;
              diffCopy.textContent = DIFF_COPY[v];
            },
            'seg-wide',
          ),
          diffCopy,
        ),
      ),
      h('div', { class: 'action-bar' }, h('span', { class: 'action-bar-arena' }, 'Level cap rule: your team fights at the next Gym Leader’s top level.'), begin),
    ]);
  };

  // ── map ──
  const renderMap = (d: JourneyData, p: JourneyProgress) => {
    const cap = levelCap(d, p);
    const next = nextGymBoss(d, p);
    const team = getJourneyTeam();

    const summary = h(
      'section',
      { class: 'card panel jn-summary' },
      h(
        'div',
        { class: 'jn-sum-trainer' },
        h('span', { class: 'lineup-avatar' }, trainerArt(avatarUrl(getAvatar()), 'Your trainer')),
        h(
          'span',
          { class: 'jn-sum-text' },
          h('span', { class: 'label' }, 'Trainer'),
          h('strong', { class: 'lineup-trainer-name' }, getTrainerName()),
          h('span', { class: 'jn-tags' }, h('span', { class: 'tag' }, p.difficulty === 'hard' ? 'Hard' : 'Normal'), h('span', { class: 'tag' }, `${p.badges.length}/8 badges`)),
        ),
      ),
      h(
        'div',
        { class: 'jn-cap' },
        h('span', { class: 'label' }, 'Level cap'),
        h('strong', { class: 'jn-cap-num' }, `Level cap: ${cap}`),
        h('span', { class: 'jn-cap-next' }, next ? `Next: ${next.trainer.name} · ${next.stage.name}` : 'No caps left — full power.'),
      ),
      h(
        'div',
        { class: 'jn-sum-team' },
        h('span', { class: 'label' }, `Journey team · ${team.length}/6`),
        team.length ? partyStrip(team.map((s) => ({ species: s.species, level: cap })), 34) : h('p', { class: 'muted small' }, 'No team — add Pokémon.'),
        h(
          'div',
          { class: 'jn-sum-btns' },
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => go('team') }, svg(ICONS.team), 'Edit team'),
        ),
      ),
    );

    const badgeCase = h(
      'section',
      { class: 'card panel jn-badges' },
      h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Badge case'), h('span', { class: 'panel-head-meta' }, `${p.badges.length}/8`)),
      ['Johto', 'Kanto'].map((region) =>
        h(
          'div',
          { class: 'jn-badge-row' },
          h('span', { class: 'jn-badge-region' }, region),
          h(
            'div',
            { class: 'jn-badge-grid' },
            BADGES.filter((b) => b.region === region).map((b) =>
              h(
                'span',
                { class: 'jn-badge-slot' },
                badgeGem(b.name, p.badges.some((x) => badgeInfo(x)?.name === b.name)),
                h('span', { class: 'jn-badge-name' }, b.name.replace(' Badge', '')),
              ),
            ),
          ),
        ),
      ),
    );

    const route = h('ol', { class: 'jn-route', 'aria-label': 'Journey route' });
    let lastRegion = '';
    let currentMarked = false;
    for (const s of d.stages) {
      if (s.region !== lastRegion) {
        route.appendChild(h('li', { class: 'jn-region' }, h('span', null, s.region)));
        lastRegion = s.region;
      }
      const unlocked = stageUnlocked(d, p, s);
      const st = stageStats(p, s);
      const isCurrent = unlocked && !st.cleared && !currentMarked;
      if (isCurrent) currentMarked = true;
      const blocker = unlocked ? null : firstBlocker(d, p, s);
      const badges = [...new Set(s.trainers.filter((t) => t.badge && t.boss).map((t) => t.badge!))];
      route.appendChild(
        h(
          'li',
          { class: `jn-stop${unlocked ? '' : ' is-locked'}${st.cleared && unlocked ? ' is-cleared' : ''}${isCurrent ? ' is-current' : ''}` },
          h('span', { class: 'jn-dot', 'aria-hidden': 'true' }),
          h(
            'button',
            {
              type: 'button',
              class: `card jn-node${isCurrent ? ' jn-focus' : ''}`,
              disabled: !unlocked,
              'aria-label': `${s.name}${unlocked ? '' : ' (locked)'}`,
              onclick: () => go('stage', s.id),
            },
            arenaImg(s.arena, 'jn-node-thumb'),
            h(
              'span',
              { class: 'jn-node-text' },
              h('span', { class: 'jn-node-kicker' }, `${s.region} · Stop ${s.order + 1}`),
              h('span', { class: 'jn-node-name' }, s.name),
              h(
                'span',
                { class: 'jn-node-meta' },
                unlocked ? `${st.beaten}/${st.total} trainers` : blocker ? `Beat ${blocker} first` : 'Locked',
                isCurrent ? h('span', { class: 'tag tag-gold' }, 'You are here') : null,
                st.cleared && unlocked && st.gated ? h('span', { class: 'tag' }, 'Cleared') : null,
              ),
            ),
            badges.length ? h('span', { class: 'jn-node-badges' }, badges.map((b) => badgeGem(b, p.badges.includes(b), true))) : null,
          ),
        ),
      );
    }

    append(el, [
      head(
        'Story mode',
        'Johto Journey',
        'Follow the route. Each stop unlocks when every boss before it is down — regular trainers are optional.',
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-ghost btn-danger',
            onclick: () => {
              const m = openModal(
                'Reset journey?',
                h(
                  'div',
                  { class: 'jn-confirm' },
                  h('p', null, 'This clears your badges, beaten trainers and Journey team. It cannot be undone.'),
                  h(
                    'div',
                    { class: 'set-foot' },
                    h('button', { type: 'button', class: 'btn btn-sm', onclick: () => m.close() }, 'Keep going'),
                    h(
                      'button',
                      {
                        type: 'button',
                        class: 'btn btn-sm btn-danger',
                        onclick: () => {
                          resetJourney();
                          m.close();
                          ui.screen = 'map';
                          render();
                          toast('Journey reset. Pick a new partner!');
                        },
                      },
                      'Reset',
                    ),
                  ),
                ),
              );
            },
          },
          'Reset journey',
        ),
      ),
      h('div', { class: 'jn-map' }, h('div', { class: 'jn-side' }, summary, badgeCase), h('section', { class: 'jn-route-wrap' }, route)),
    ]);
  };

  // ── stage ──
  const renderStage = (d: JourneyData, p: JourneyProgress, s: JourneyStage) => {
    const cap = levelCap(d, p);
    const list = h('div', { class: 'jn-trainers' });
    for (const t of visibleTrainers(s, p)) list.appendChild(trainerCard(d, p, s, t, cap));
    append(el, [
      h(
        'div',
        { class: 'jn-stage-head card' },
        arenaImg(s.arena, 'jn-stage-art'),
        h(
          'div',
          { class: 'jn-stage-text' },
          h('button', { type: 'button', class: 'btn btn-sm jn-back', onclick: () => go('map') }, '‹ Route map'),
          h('p', { class: 'label' }, `${s.region} · Stop ${s.order + 1}`),
          h('h1', { class: 'view-title' }, s.name),
          h('p', { class: 'jn-stage-meta' }, h('span', { class: 'tag tag-gold' }, `Level cap: ${cap}`), h('span', { class: 'tag' }, `${stageStats(p, s).beaten}/${stageStats(p, s).total} beaten`), hasArena(s.arena) ? h('span', { class: 'tag' }, arenaById(s.arena).name) : null),
        ),
      ),
      list,
    ]);
  };

  const trainerCard = (d: JourneyData, p: JourneyProgress, s: JourneyStage, t: JourneyTrainer, cap: number): HTMLElement => {
    const beaten = isBeaten(p, t);
    const avail = trainerAvailable(p, t, s);
    const party = partyFor(t, p.difficulty);
    const fight = h(
      'button',
      {
        type: 'button',
        class: `btn ${t.boss ? 'btn-primary' : ''} jn-fight`,
        disabled: !avail,
        onclick: () => void startFight(d, s, t, cap),
      },
      svg(ICONS.swords),
      beaten ? 'Rematch' : 'Fight',
    );
    return h(
      'article',
      { class: `card jn-trainer${t.boss ? ` is-boss boss-${t.boss}` : ''}${beaten ? ' is-beaten' : ''}${avail ? '' : ' is-locked'}` },
      h('span', { class: 'jn-tr-art' }, trainerArt(t.art, t.name)),
      h(
        'div',
        { class: 'jn-tr-info' },
        h(
          'div',
          { class: 'jn-tr-title' },
          h('strong', { class: 'jn-tr-name' }, t.name),
          t.boss ? h('span', { class: 'jn-boss-tag' }, BOSS_LABEL[t.boss]) : null,
          beaten ? h('span', { class: 'jn-beaten', title: 'Beaten' }, '✓ Beaten') : null,
        ),
        h(
          'span',
          { class: 'jn-tr-cls' },
          t.cls && (!t.boss || t.cls !== BOSS_LABEL[t.boss]) ? t.cls : '',
          t.badge ? h('span', { class: 'jn-tr-badge' }, badgeGem(t.badge, p.badges.includes(t.badge), true), t.badge) : null,
          p.difficulty === 'hard' && t.hard ? h('span', { class: 'tag' }, 'Hard roster') : null,
        ),
        partyStrip(party, 34),
        avail ? null : h('span', { class: 'jn-lock' }, `Unlocks at ${t.requiresBadges} badges`),
      ),
      fight,
    );
  };

  const startFight = async (d: JourneyData, s: JourneyStage, t: JourneyTrainer, cap: number) => {
    const p = getJourney();
    if (!p) return;
    let team = getJourneyTeam();
    if (!team.length) {
      toast('Your Journey team is empty — add a Pokémon first.', 'bad');
      go('team');
      return;
    }
    let sets: Awaited<ReturnType<typeof loadSets>>;
    try {
      sets = await loadSets();
    } catch (err) {
      console.error('[journey] set generator failed to load', err);
      toast('Could not prepare the battle — try again.', 'bad');
      return;
    }
    // documented parties without movesets get the games' level-up moves
    const opp = journeyTrainerDef(t, p.difficulty, sets);
    if (!opp.team.length) {
      toast(`${t.name} has no documented party.`, 'bad');
      return;
    }
    team = team.slice(0, 6).map((m) => (m.moves.length ? m : { ...m, moves: generatedMoves(m.species, cap, sets) }));
    const cfg: BattleConfig = {
      // Journey is always player-controlled (no auto battle)
      mode: 'play',
      trainers: [journeyPlayer(team, cap), opp],
      // passed through unchanged: the battle screen falls back to ARENAS[0] for unknown ids
      arena: s.arena,
      seed: battleSeed(),
      difficulty: p.difficulty === 'hard' ? 'hard' : 'normal',
      speed: 1,
      era: 'old',
      journey: { stage: s.id, trainer: t.key, difficulty: p.difficulty },
    };
    void d;
    ctx.start(cfg);
  };

  // ── team (embedded Team Builder on the Journey team) ──
  const renderTeam = (d: JourneyData, p: JourneyProgress) => {
    const cap = levelCap(d, p);
    const back = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => go('map') }, '‹ Route map');
    const importBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm',
        title: 'Keep your starter and fill the other slots from the Team Builder’s active team',
        onclick: () => {
          const cur = getJourneyTeam();
          const keep = cur.filter((s) => s.species === p.starter).slice(0, 1);
          const extra = getActiveTeam().filter((s) => !keep.some((k) => getSpecies(k.species)?.baseSpecies === getSpecies(s.species)?.baseSpecies));
          const next = [...keep, ...extra].slice(0, 6);
          if (!extra.length) {
            toast('Your active team is empty — build one in Teams first.', 'bad');
            return;
          }
          setJourneyTeam(next);
          toast(`Imported ${next.length - keep.length} Pokémon from your active team.`, 'good');
          render();
        },
      },
      'Import active team',
    );
    closeSub();
    sub = teamsView(ctx, {
      load: getJourneyTeam,
      save: setJourneyTeam,
      kicker: 'Johto Journey · Your team',
      title: 'Journey Team',
      sub: `Mixed generations are allowed on the Journey. Everyone fights at the level cap — currently Lv ${cap}.`,
      allGens: true,
      noSaved: true,
      tools: [back, importBtn],
    });
    el.appendChild(sub.el);
    sub.mounted?.();
  };

  // ── dispatcher ──
  function render(): void {
    closeSub();
    clear(el);
    if (!data) {
      el.appendChild(h('p', { class: 'muted jn-loading' }, 'Loading the Johto route…'));
      void Promise.all([loadJourney(), ensureManifest()]).then(([d]) => {
        clear(el);
        if (!d) return renderMissing();
        data = d;
        render();
      });
      return;
    }
    const p = getJourney();
    if (!p) return renderSetup();
    const stage = ui.stageId ? data.stages.find((s) => s.id === ui.stageId) : undefined;
    if (ui.screen === 'stage' && stage && stageUnlocked(data, p, stage)) return renderStage(data, p, stage);
    if (ui.screen === 'team') return renderTeam(data, p);
    ui.screen = 'map';
    renderMap(data, p);
  }

  render();

  return {
    el,
    hint: [
      ['↑↓←→', 'Navigate'],
      ['Enter', 'Select'],
      ['Esc', 'Back'],
    ],
    onEscape() {
      if (ui.screen !== 'map' && getJourney()) {
        go('map');
        return true;
      }
      return false;
    },
    destroy() {
      clearInterval(poll);
      closeSub();
    },
  };
}
