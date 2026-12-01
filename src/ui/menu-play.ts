// PLAY setup: Quick Battle — you vs a CPU trainer, as a 4-step flow:
//   1 Format (6v6 / 3v3 / 1v1)  2 You (left of the VS layout)  3 Opponent (right)  4 Arena
// A sticky summary bar keeps every choice visible and Fight! is live as soon as the setup is valid, so a
// returning player can start straight away with their saved choices.

import './menu-play.css';
import type { PokemonSet, TrainerDef } from '../types';
import type { BattleConfig, Difficulty } from '../game/config';
import {
  AVATARS, ICONS, append, avatarUrl, clear, battleSeed, cloneTrainer, currentEra, eraTrainers, findTrainer, h, newSeed, playerTrainer,
  randomTeamInEra, randomTrainer, svg, toast, trainerArt, type MenuCtx, type View,
} from './menu-common';
import { trainerInEra, type Era } from '../data/era';
import { arenaById, arenasForEra, hasArena } from './menu-sprites';
import { arenaPicker, selectArena, shortName, teamStrip, trainerChooser } from './menu-parts';
import { getActiveTeam, getAvatar, getPlaySetup, getTrainerName, setAvatar, setPlaySetup, type PlaySetup } from './store';

type TeamSource = 'loadout' | 'random' | 'trainer';
type Party = 6 | 3 | 1;

const DIFF_COPY: Record<Difficulty, string> = {
  easy: 'Slow to react and rarely dodges. Best for learning the controls.',
  normal: 'A fair fight: aims, dodges big hits and plays type matchups.',
  hard: 'Sharp reactions, smart switches and punishing combos.',
};
const DIFF_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

const SOURCE_COPY: Record<TeamSource, { title: string; desc: string; short: string }> = {
  loadout: { title: 'My loadout', desc: 'Your active Team Builder team.', short: 'My loadout' },
  random: { title: 'Random team', desc: 'Random Pokémon from this side. Re-roll any time.', short: 'Random team' },
  trainer: { title: 'Random trainer', desc: 'Play as a famous trainer (never your opponent) with their own team.', short: 'Random trainer' },
};

const PARTY_COPY: Record<Party, { title: string; desc: string }> = {
  6: { title: '6 v 6', desc: 'Full teams. Counts for ranked points and full XP.' },
  3: { title: '3 v 3', desc: 'Three Pokémon each, the first three of each team. Casual: no ranked points.' },
  1: { title: '1 v 1', desc: 'One Pokémon each, the leads. A quick duel. Casual: no ranked points.' },
};

const STEPS = [
  { id: 'format', label: 'Format' },
  { id: 'you', label: 'You' },
  { id: 'opp', label: 'Opponent' },
  { id: 'arena', label: 'Arena' },
] as const;
const S_FORMAT = 0, S_YOU = 1, S_OPP = 2, S_ARENA = 3;

// ── extra Quick Battle choices (team source, party size, arena mode), per side ──
// PlaySetup in store.ts keeps opponent / difficulty / arena; these live next to it under the same "pbg:" prefix.
interface PlayExtra {
  team: TeamSource;
  party: Party;
  /** preset id picked by "Random trainer" */
  asTrainer?: string;
  /** seed of the random team on show */
  teamSeed?: number;
  /** "home" = fight on the opponent's home arena; "pick" = the arena chosen by hand */
  arenaMode: 'home' | 'pick';
}
const extraKey = (era: Era) => `pbg:playExtra:${era}`;
function getExtra(era: Era): PlayExtra {
  let p: Partial<PlayExtra> = {};
  try {
    p = JSON.parse(window.localStorage.getItem(extraKey(era)) ?? '{}') ?? {};
  } catch {
    /* storage unavailable or junk */
  }
  return {
    team: p.team === 'loadout' || p.team === 'random' || p.team === 'trainer' ? p.team : getActiveTeam().length ? 'loadout' : 'random',
    party: p.party === 3 || p.party === 1 ? p.party : 6,
    asTrainer: typeof p.asTrainer === 'string' ? p.asTrainer : undefined,
    teamSeed: typeof p.teamSeed === 'number' && Number.isFinite(p.teamSeed) ? p.teamSeed >>> 0 : undefined,
    arenaMode: p.arenaMode === 'pick' ? 'pick' : 'home',
  };
}
function setExtra(era: Era, x: PlayExtra): void {
  try {
    window.localStorage.setItem(extraKey(era), JSON.stringify(x));
  } catch {
    /* storage unavailable */
  }
}

/** A radio card (title + one-line description) — reuses .tc-btn so both era skins apply. */
function optionGroup<T extends string | number>(
  label: string,
  options: { value: T; title: string; desc: string; icon?: SVGElement | HTMLElement }[],
  value: T,
  onPick: (v: T) => void,
  cls = '',
): { el: HTMLElement; set(v: T): void } {
  const el = h('div', { class: `qb-opts ${cls}`, role: 'radiogroup', 'aria-label': label });
  const btns = options.map((o) =>
    h(
      'button',
      {
        type: 'button',
        class: 'tc-btn qb-opt',
        role: 'radio',
        'aria-checked': String(o.value === value),
        'data-v': String(o.value),
        onclick: () => {
          set(o.value);
          onPick(o.value);
        },
      },
      o.icon ? h('span', { class: 'qb-opt-icon' }, o.icon) : null,
      h('span', { class: 'qb-opt-text' }, h('span', { class: 'qb-opt-title' }, o.title), h('span', { class: 'qb-opt-desc' }, o.desc)),
    ),
  );
  const set = (v: T) => {
    for (const b of btns) b.setAttribute('aria-checked', String(b.dataset.v === String(v)));
  };
  append(el, btns);
  return { el, set };
}

export function playView(ctx: MenuCtx): View {
  const era = currentEra();
  const saved = getPlaySetup(era);
  const eraArenas = arenasForEra(era);
  const inEra = (id: string | undefined): id is string => !!id && eraArenas.some((a) => a.id === id);
  const savedOpp = findTrainer(saved.opponent);
  const setup: PlaySetup = {
    opponent: savedOpp && trainerInEra(savedOpp, era) ? savedOpp.id : 'random',
    difficulty: saved.difficulty,
    arena: inEra(saved.arena) ? saved.arena : eraArenas[0].id,
  };
  const extra = getExtra(era);
  const loadout = getActiveTeam();
  // a saved "My loadout" choice with no team saved any more falls back to a random six so Fight! still works
  if (extra.team === 'loadout' && !loadout.length) extra.team = 'random';
  let arenaExplicit = extra.arenaMode === 'pick';
  const homeOf = (id: string) => {
    const home = findTrainer(id)?.home;
    return id !== 'random' && hasArena(home) && inEra(home) ? home : undefined;
  };
  if (!arenaExplicit) setup.arena = homeOf(setup.opponent) ?? setup.arena;

  let arenaGrid: HTMLElement;
  let oppSeed = newSeed();
  let opponent: TrainerDef | null = null;
  let token = 0;
  let youToken = 0;
  let youTeam: PokemonSet[] | null = null; // random-team mode
  let youTrainer: TrainerDef | null = null; // random-trainer mode
  let starting = false;
  let step = 0;

  const persist = () => {
    setPlaySetup(setup, era);
    extra.arenaMode = arenaExplicit ? 'pick' : 'home';
    setExtra(era, extra);
  };

  const fightBtn = h('button', { type: 'button', class: 'btn btn-primary btn-xl fight-btn', disabled: true }, svg(ICONS.swords), 'Fight!');
  const youReady = () =>
    extra.team === 'loadout' ? loadout.length > 0 : extra.team === 'random' ? !!youTeam : !!youTrainer;
  const valid = () => !!opponent && youReady();
  const fightHint = h('span', { class: 'qb-fight-hint', 'aria-live': 'polite' });

  // ── summary bar ──
  const sumYou = h('span', { class: 'qb-sum-val' });
  const sumOpp = h('span', { class: 'qb-sum-val' });
  const sumArena = h('span', { class: 'qb-sum-val' });
  const sumRules = h('span', { class: 'qb-sum-val' });
  const sumItem = (k: string, v: HTMLElement, goto: number) =>
    h(
      'button',
      { type: 'button', class: 'qb-sum', title: `Change ${k.toLowerCase()}`, onclick: () => go(goto) },
      h('span', { class: 'qb-sum-key' }, k),
      v,
    );

  const stepVals: HTMLElement[] = STEPS.map(() => h('span', { class: 'qb-step-val' }));
  const youName = () => (extra.team === 'trainer' && youTrainer ? youTrainer.name : getTrainerName());
  const youSummary = () => {
    if (extra.team === 'loadout') return loadout.length ? `My loadout (${Math.min(extra.party, loadout.length)})` : 'No team saved';
    if (extra.team === 'random') return 'Random team';
    return youTrainer ? `As ${shortName(youTrainer.name)}` : 'Random trainer…';
  };
  const oppSummary = () => `${opponent ? shortName(opponent.name) : 'Picking…'} · ${DIFF_NAME[setup.difficulty]}`;
  const arenaSummary = () => `${arenaById(setup.arena).name}${arenaExplicit || !homeOf(setup.opponent) ? '' : ' (home)'}`;
  const rulesSummary = () => `${extra.party} v ${extra.party}`;

  const updateFight = () => {
    fightBtn.disabled = starting || !valid();
    sumYou.textContent = youSummary();
    sumOpp.textContent = oppSummary();
    sumArena.textContent = arenaSummary();
    sumRules.textContent = rulesSummary();
    stepVals[S_FORMAT].textContent = rulesSummary();
    stepVals[S_YOU].textContent = youSummary();
    stepVals[S_OPP].textContent = oppSummary();
    stepVals[S_ARENA].textContent = arenaById(setup.arena).name;
    // team previews follow the format: slots past the party size are dimmed
    vs.dataset.party = String(extra.party);
    fightHint.textContent = !youReady()
      ? extra.team === 'loadout'
        ? 'Build a team or pick another team option.'
        : 'Getting your team ready…'
      : !opponent
        ? 'Picking a challenger…'
        : '';
  };

  // ── 1 · YOU ──
  const youHead = h('div', { class: 'opp-head qb-head' });
  const renderYou = () => {
    const hadFocus = youHead.contains(document.activeElement);
    clear(youHead);
    const asT = extra.team === 'trainer' ? youTrainer : null;
    const team = extra.team === 'loadout' ? (loadout.length ? loadout : []) : extra.team === 'random' ? youTeam : asT?.team ?? null;
    const reroll =
      extra.team === 'random' || extra.team === 'trainer'
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm btn-icon',
              title: extra.team === 'random' ? 'Re-roll random team' : 'Pick another random trainer',
              'aria-label': extra.team === 'random' ? 'Re-roll random team' : 'Pick another random trainer',
              onclick: () => rerollYou(),
            },
            svg(ICONS.refresh),
          )
        : null;
    append(youHead, [
      h(
        'span',
        { class: 'opp-art', style: `--tcolor:${asT ? asT.color : '#3b82f6'}` },
        asT ? trainerArt(asT.art, asT.name) : extra.team === 'trainer' ? null : trainerArt(avatarUrl(getAvatar()), getTrainerName()),
      ),
      h(
        'span',
        { class: 'opp-info' },
        h('span', { class: 'opp-name' }, extra.team === 'trainer' && !asT ? 'Picking a trainer…' : youName()),
        team && !team.length ? h('span', { class: 'muted small' }, 'No team saved yet') : teamStrip(team, 32),
      ),
      reroll,
    ]);
    if (hadFocus) youHead.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    renderSourceDetail();
    avatarField.hidden = extra.team === 'trainer';
    updateFight();
  };

  /** pick a random preset from this side that is not the chosen opponent (or the current pick, when re-rolling) */
  const pickTrainer = (avoidCurrent: boolean): TrainerDef | null => {
    const pool = eraTrainers(era).filter((t) => t.id !== setup.opponent && t.id !== opponent?.id && t.team.length);
    const fresh = avoidCurrent && pool.length > 1 ? pool.filter((t) => t.id !== extra.asTrainer) : pool;
    if (!fresh.length) return null;
    return fresh[newSeed() % fresh.length];
  };
  const resolveYou = async () => {
    const my = ++youToken;
    if (extra.team === 'random') {
      youTeam = null;
      renderYou();
      if (extra.teamSeed === undefined) {
        extra.teamSeed = newSeed();
        persist();
      }
      let t: PokemonSet[] | null = null;
      try {
        t = await randomTeamInEra(extra.teamSeed, 6);
      } catch (err) {
        console.error('[menu] random team failed', err);
        toast('Could not build a random team.', 'bad');
      }
      if (my !== youToken) return;
      youTeam = t;
    } else if (extra.team === 'trainer') {
      const keep = extra.asTrainer ? findTrainer(extra.asTrainer) : undefined;
      const ok = keep && trainerInEra(keep, era) && keep.id !== setup.opponent && keep.id !== opponent?.id ? keep : pickTrainer(false);
      youTrainer = ok ?? null;
      if (ok && ok.id !== extra.asTrainer) {
        extra.asTrainer = ok.id;
        persist();
      }
    }
    renderYou();
  };
  const rerollYou = () => {
    if (extra.team === 'random') extra.teamSeed = newSeed();
    else if (extra.team === 'trainer') {
      const t = pickTrainer(true);
      extra.asTrainer = t?.id;
    }
    persist();
    void resolveYou();
  };

  const sourceDetail = h('div', { class: 'qb-detail' });
  const renderSourceDetail = () => {
    clear(sourceDetail);
    if (extra.team === 'loadout') {
      append(sourceDetail, [
        loadout.length
          ? h(
              'p',
              { class: 'qb-note' },
              extra.party < 6 && loadout.length > extra.party
                ? `Your Team Builder team. In ${extra.party} v ${extra.party} you bring the first ${extra.party === 1 ? 'one (your lead)' : extra.party}.`
                : `Your Team Builder team, ${Math.min(6, loadout.length)} Pokémon.`,
            )
          : h(
              'p',
              { class: 'qb-note is-warn' },
              "You haven't saved a team yet. Build one in the Team Builder, or play now with a random team.",
            ),
        h(
          'div',
          { class: 'qb-actions' },
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ctx.go('teams') }, loadout.length ? 'Edit team' : 'Build a team'),
          loadout.length ? null : h('button', { type: 'button', class: 'btn btn-sm', onclick: () => pickSource('random') }, 'Use a random team'),
        ),
      ]);
    } else if (extra.team === 'random') {
      append(sourceDetail, [
        h('p', { class: 'qb-note' }, `Not happy with ${extra.party === 1 ? 'your Pokémon' : `the ${extra.party === 6 ? 'six' : 'three'}`}? Re-roll for a new team.`),
        h('div', { class: 'qb-actions' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => rerollYou() }, svg(ICONS.refresh), 'Re-roll team')),
      ]);
    } else {
      append(sourceDetail, [
        h(
          'p',
          { class: 'qb-note' },
          youTrainer
            ? `You play as ${youTrainer.name}${youTrainer.title ? `, ${youTrainer.title}` : ''}, with ${extra.party < 6 ? `the first ${extra.party === 1 ? 'Pokémon' : extra.party} of ` : ''}their team.`
            : 'Picking a trainer…',
        ),
        h(
          'div',
          { class: 'qb-actions' },
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => rerollYou() }, svg(ICONS.refresh), 'Another trainer'),
        ),
      ]);
    }
  };

  const sourceOpts = optionGroup<TeamSource>(
    'Your team',
    (['loadout', 'random', 'trainer'] as const).map((v) => ({
      value: v,
      title: SOURCE_COPY[v].title,
      desc: v === 'loadout' && !loadout.length ? 'No team saved yet. Build one in the Team Builder.' : SOURCE_COPY[v].desc,
      icon: svg(v === 'loadout' ? ICONS.team : v === 'random' ? ICONS.dice : ICONS.rotate),
    })),
    extra.team,
    (v) => pickSource(v),
  );
  const pickSource = (v: TeamSource) => {
    extra.team = v;
    sourceOpts.set(v);
    persist();
    void resolveYou();
  };

  // avatar picker: collapsed behind a button so step 1 stays short
  const avatarRow = h('div', { class: 'avatar-row', role: 'radiogroup', 'aria-label': 'Avatar', id: 'qb-avatars', hidden: true });
  const avatarBtns: HTMLButtonElement[] = [];
  for (const a of [...AVATARS].sort((x, y) => (x.era === era ? 0 : 1) - (y.era === era ? 0 : 1))) {
    const b = h(
      'button',
      {
        type: 'button',
        class: 'avatar-btn',
        role: 'radio',
        title: a.name,
        'aria-label': a.name,
        'aria-checked': String(a.id === getAvatar()),
        onclick: () => {
          setAvatar(a.id);
          for (const x of avatarBtns) x.setAttribute('aria-checked', String(x === b));
          renderYou();
        },
      },
      trainerArt(avatarUrl(a.id), ''),
      h('span', { class: 'avatar-name' }, a.name),
    );
    avatarBtns.push(b);
    avatarRow.appendChild(b);
  }
  const avatarToggle = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-sm',
      'aria-expanded': 'false',
      'aria-controls': 'qb-avatars',
      onclick: () => {
        avatarRow.hidden = !avatarRow.hidden;
        avatarToggle.setAttribute('aria-expanded', String(!avatarRow.hidden));
        avatarToggle.textContent = avatarRow.hidden ? 'Change avatar' : 'Done';
      },
    },
    'Change avatar',
  );
  const avatarField = h(
    'div',
    { class: 'field qb-avatar-field' },
    h('div', { class: 'qb-field-row' }, h('span', { class: 'field-label' }, 'Avatar'), avatarToggle),
    avatarRow,
  );

  const youEdit = h(
    'div',
    { class: 'qb-edit' },
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Your team'), sourceOpts.el, sourceDetail),
    avatarField,
  );

  // ── 2 · OPPONENT ──
  const oppHead = h('div', { class: 'opp-head qb-head' });
  const renderOpp = () => {
    const t = opponent;
    const hadFocus = oppHead.contains(document.activeElement);
    clear(oppHead);
    append(oppHead, [
      h('span', { class: 'opp-art', style: t ? `--tcolor:${t.color}` : null }, t ? trainerArt(t.art, t.name) : null),
      h('span', { class: 'opp-info' }, h('span', { class: 'opp-name' }, t ? t.name : 'Picking a challenger…'), teamStrip(t?.team ?? null, 32)),
      setup.opponent === 'random'
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm btn-icon',
              title: 'New random opponent',
              'aria-label': 'New random opponent',
              onclick: () => {
                oppSeed = newSeed();
                void resolveOpp();
              },
            },
            svg(ICONS.refresh),
          )
        : null,
    ]);
    if (hadFocus) oppHead.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    updateFight();
  };
  const resolveOpp = async () => {
    const my = ++token;
    opponent = null;
    renderOpp();
    let t: TrainerDef | null = null;
    try {
      const p = setup.opponent !== 'random' ? findTrainer(setup.opponent) : undefined;
      t = p ? cloneTrainer(p) : await randomTrainer(oppSeed);
    } catch (err) {
      console.error('[menu] opponent build failed', err);
      toast('Could not build the opponent team.', 'bad');
    }
    if (my !== token) return;
    opponent = t;
    renderOpp();
  };

  const applyHome = () => {
    const home = homeOf(setup.opponent);
    if (!arenaExplicit && home) {
      setup.arena = home;
      selectArena(arenaGrid, home);
      arenaUI.reveal();
    }
    renderHomeNote();
  };

  const chooser = trainerChooser(
    setup.opponent,
    (id) => {
      if (id === 'random' && setup.opponent === 'random') oppSeed = newSeed();
      setup.opponent = id;
      // Fight on the opponent's home ground unless an arena was picked by hand.
      applyHome();
      persist();
      // playing as a random trainer: never the same trainer as the opponent
      if (extra.team === 'trainer' && youTrainer?.id === id) {
        extra.asTrainer = pickTrainer(true)?.id;
        persist();
        void resolveYou();
      }
      void resolveOpp();
    },
    { label: 'Opponent trainer' },
  );
  const diffOpts = optionGroup<Difficulty>(
    'Difficulty',
    (['easy', 'normal', 'hard'] as const).map((v) => ({ value: v, title: DIFF_NAME[v], desc: DIFF_COPY[v] })),
    setup.difficulty,
    (v) => {
      setup.difficulty = v;
      persist();
      updateFight();
    },
    'qb-opts-3',
  );
  const oppEdit = h(
    'div',
    { class: 'qb-edit' },
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Trainer'), chooser),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Difficulty'), diffOpts.el),
  );

  const sideCard = (side: 'you' | 'opp', title: string, head: HTMLElement, edit: HTMLElement, goto: number) => {
    const change = h('button', { type: 'button', class: 'btn btn-sm qb-change', onclick: () => go(goto) }, 'Change');
    return {
      el: h(
        'section',
        { class: `card panel qb-side qb-${side}`, 'aria-label': title },
        h('header', { class: 'panel-head' }, h('span', { class: 'label' }, title), change),
        head,
        edit,
      ),
      change,
      edit,
    };
  };
  const youCard = sideCard('you', 'You', youHead, youEdit, S_YOU);
  const oppCard = sideCard('opp', 'Opponent', oppHead, oppEdit, S_OPP);
  const vs = h('div', { class: 'qb-vs' }, youCard.el, h('div', { class: 'qb-vs-mid', 'aria-hidden': 'true' }, h('span', { class: 'vs-badge display' }, 'VS')), oppCard.el);

  // ── 3 · ARENA ──
  const homeNote = h('p', { class: 'qb-note' });
  const homeBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-sm qb-home-btn',
      'aria-pressed': String(!arenaExplicit),
      onclick: () => {
        arenaExplicit = false;
        applyHome();
        persist();
        updateFight();
      },
    },
    "Opponent's home",
  );
  const renderHomeNote = () => {
    const home = homeOf(setup.opponent);
    homeBtn.setAttribute('aria-pressed', String(!arenaExplicit));
    homeBtn.disabled = !home;
    homeNote.textContent = home
      ? arenaExplicit
        ? `You picked the arena. Tap "Opponent's home" to fight at ${arenaById(home).name} instead.`
        : `Fighting on your opponent's home ground: ${arenaById(home).name}. Pick any arena to change it.`
      : 'Random challengers have no home arena. Pick any arena you like.';
  };
  arenaGrid = arenaPicker(
    setup.arena,
    (id) => {
      setup.arena = id;
      arenaExplicit = true;
      persist();
      renderHomeNote();
      updateFight();
    },
    'arena-strip',
  );
  const arenaUI = arenaCarousel(arenaGrid, homeBtn);
  const arenaPanel = h('div', { class: 'qb-panel' }, arenaUI.el, homeNote);

  // ── 4 · OPTIONS ──
  const partyOpts = optionGroup<Party>(
    'Battle format',
    ([6, 3, 1] as const).map((v) => ({ value: v, title: PARTY_COPY[v].title, desc: PARTY_COPY[v].desc })),
    extra.party,
    (v) => {
      extra.party = v;
      persist();
      renderYou();
    },
    'qb-opts-3',
  );
  const optionsPanel = h(
    'section',
    { class: 'card panel qb-panel qb-options' },
    h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Battle format')),
    h('p', { class: 'qb-note qb-lead' }, 'How many Pokémon does each trainer bring? You can change this any time.'),
    partyOpts.el,
    h('div', { class: 'panel-sub' }, h('span', { class: 'label' }, 'Controls')),
    h(
      'div',
      { class: 'controls-mini' },
      ...([
        ['WASD', 'Move / aim'],
        ['1–4', 'Moves'],
        ['Space', 'Dodge'],
        ['Q / E', 'Switch'],
      ] as const).map(([k, v]) => h('span', { class: 'hint' }, h('kbd', null, k), v)),
    ),
  );

  // ── stepper ──
  const stepBtns = STEPS.map((s, i) =>
    h(
      'button',
      { type: 'button', class: 'qb-step', onclick: () => go(i) },
      h('span', { class: 'qb-step-num' }, String(i + 1)),
      h('span', { class: 'qb-step-text' }, h('span', { class: 'qb-step-label' }, s.label), stepVals[i]),
    ),
  );
  const stepper = h(
    'nav',
    { class: 'qb-steps', 'aria-label': 'Battle setup steps' },
    h('ol', null, ...stepBtns.map((b) => h('li', null, b))),
  );
  const backBtn = h('button', { type: 'button', class: 'btn', onclick: () => go(step - 1) }, 'Back');
  const nextBtn = h('button', { type: 'button', class: 'btn btn-primary qb-next', onclick: () => (step < STEPS.length - 1 ? go(step + 1) : fight()) });
  const stepNav = h('div', { class: 'qb-stepnav' }, backBtn, h('span', { class: 'qb-stepnav-count' }), nextBtn);

  const body = h('div', { class: 'qb-body' }, optionsPanel, vs, arenaPanel);

  function go(i: number, focus = true): void {
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    stepBtns.forEach((b, k) => {
      if (k === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
      b.classList.toggle('is-done', k < step);
    });
    // the VS preview stays under the format step too, so the dimmed slots show what 3 v 3 / 1 v 1 means
    vs.hidden = step === S_ARENA;
    vs.dataset.step = step === S_OPP ? 'opp' : 'you';
    youCard.edit.hidden = step !== S_YOU;
    oppCard.edit.hidden = step !== S_OPP;
    youCard.change.hidden = step === S_YOU;
    oppCard.change.hidden = step === S_OPP;
    youCard.el.classList.toggle('is-active', step === S_YOU);
    oppCard.el.classList.toggle('is-active', step === S_OPP);
    arenaPanel.hidden = step !== S_ARENA;
    optionsPanel.hidden = step !== S_FORMAT;
    backBtn.disabled = step === 0;
    (stepNav.querySelector('.qb-stepnav-count') as HTMLElement).textContent = `Step ${step + 1} of ${STEPS.length}`;
    clear(nextBtn);
    append(nextBtn, step < STEPS.length - 1 ? [`Next: ${STEPS[step + 1].label}`, svg(ICONS.arrow)] : [svg(ICONS.swords), 'Fight!']);
    nextBtn.classList.toggle('fight-btn', step === STEPS.length - 1);
    nextBtn.disabled = step === STEPS.length - 1 && fightBtn.disabled;
    if (step === S_ARENA) requestAnimationFrame(() => arenaUI.reveal());
    if (step === S_OPP) requestAnimationFrame(() => chooser.querySelector<HTMLElement>('.tc-btn[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' }));
    if (focus) {
      stepBtns[step].focus({ preventScroll: true });
      if (el.isConnected && stepper.getBoundingClientRect().top < 0) stepper.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  // keep the step-4 Fight! button in sync with the main one
  new MutationObserver(() => {
    if (step === STEPS.length - 1) nextBtn.disabled = fightBtn.disabled;
  }).observe(fightBtn, { attributes: true, attributeFilter: ['disabled'] });

  async function fight(): Promise<void> {
    if (!valid() || starting) return;
    starting = true;
    updateFight();
    try {
      const seed = battleSeed();
      let me: TrainerDef;
      if (extra.team === 'loadout') me = await playerTrainer(seed);
      else if (extra.team === 'random' && youTeam)
        me = { id: 'player', name: getTrainerName(), art: avatarUrl(getAvatar()), color: '#3b82f6', team: youTeam.map((s) => ({ ...s, moves: [...s.moves] })) };
      else if (youTrainer) me = { ...cloneTrainer(youTrainer), id: 'player' };
      else throw new Error('team not ready');
      const opp = cloneTrainer(opponent!);
      if (opp.id === me.id) opp.id = `${opp.id}-cpu`;
      const n = extra.party;
      if (n < 6) {
        me.team = me.team.slice(0, n);
        opp.team = opp.team.slice(0, n);
        // the server replays a named trainer with their full six; a shortened team is reported as a custom (casual) one
        if (findTrainer(opp.id)?.id === opp.id) opp.id = `${opp.id}-${n}v${n}`;
      }
      const cfg: BattleConfig = {
        mode: 'play',
        trainers: [me, opp],
        arena: setup.arena,
        era,
        seed,
        difficulty: setup.difficulty,
        speed: 1,
      };
      persist();
      ctx.start(cfg);
    } catch (err) {
      console.error('[menu] could not start', err);
      toast('Could not start the battle.', 'bad');
    } finally {
      starting = false;
      updateFight();
    }
  }
  fightBtn.addEventListener('click', () => void fight());

  const el = h(
    'div',
    { class: 'view view-play view-qb' },
    h(
      'header',
      { class: 'view-head' },
      h(
        'div',
        null,
        h('p', { class: 'label' }, 'Play · You vs CPU'),
        h('h1', { class: 'view-title' }, 'Quick Battle'),
        h('p', { class: 'view-sub' }, 'Four quick steps: format, you, opponent, arena. Or hit Fight! now with your saved setup.'),
      ),
    ),
    stepper,
    body,
    stepNav,
    h(
      'div',
      { class: 'action-bar qb-bar' },
      h(
        'div',
        { class: 'qb-summary', role: 'group', 'aria-label': 'Battle summary' },
        sumItem('Format', sumRules, S_FORMAT),
        sumItem('You', sumYou, S_YOU),
        sumItem('Vs', sumOpp, S_OPP),
        sumItem('Arena', sumArena, S_ARENA),
      ),
      h('div', { class: 'qb-fight' }, fightHint, fightBtn),
    ),
  );

  renderHomeNote();
  go(0, false);
  renderOpp();
  void resolveOpp();
  void resolveYou();

  return {
    el,
    hint: [
      ['WASD', 'Move & aim'],
      ['1–4', 'Use move'],
      ['Space', 'Dodge'],
      ['Q/E', 'Switch'],
      ['Esc', 'Back'],
    ],
    destroy() {
      token++;
      youToken++;
    },
  };
}

/** Horizontal, swipeable arena row with arrow buttons; `reveal()` scrolls the selected arena into view. */
function arenaCarousel(strip: HTMLElement, extra?: HTMLElement): { el: HTMLElement; reveal(): void } {
  const scroll = (dir: number) => strip.scrollBy({ left: dir * Math.max(240, strip.clientWidth * 0.8), behavior: 'smooth' });
  const prev = h('button', { type: 'button', class: 'btn btn-icon arena-nav', 'aria-label': 'Previous arenas', onclick: () => scroll(-1) }, '‹');
  const next = h('button', { type: 'button', class: 'btn btn-icon arena-nav', 'aria-label': 'More arenas', onclick: () => scroll(1) }, '›');
  const update = () => {
    prev.disabled = strip.scrollLeft <= 2;
    next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
  };
  strip.addEventListener('scroll', update, { passive: true });
  const reveal = () => {
    if (!strip.clientWidth) return; // hidden step: try again when shown
    const card = strip.querySelector<HTMLElement>('.arena-card[aria-checked="true"]');
    // scroll the strip only (scrollIntoView would also move the page)
    if (card) strip.scrollLeft = card.offsetLeft - strip.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2;
    update();
  };
  requestAnimationFrame(reveal);
  // selecting a card (or a rival's home arena) keeps it visible
  strip.addEventListener('click', () => requestAnimationFrame(update));
  const el = h(
    'section',
    { class: 'block play-arenas arena-carousel' },
    h(
      'div',
      { class: 'arena-carousel-head' },
      h('h2', { class: 'block-title label' }, 'Arena'),
      h('div', { class: 'arena-carousel-nav' }, extra ?? null, prev, next),
    ),
    strip,
  );
  return { el, reveal };
}
