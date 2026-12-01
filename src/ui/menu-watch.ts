// STUDIO (owner only): AI vs AI 6v6 "Trainer Showdown", optionally recorded to a 1920×1080 / 1080×1920 video.

import type { TrainerDef } from '../types';
import type { BattleConfig } from '../game/config';
import { trainerInEra, type Era } from '../data/era';
import {
  ICONS, battleSeed, cloneTrainer, currentEra, findTrainer, h, newSeed, playerTrainer, presetTrainers, randomTrainer, segmented, svg, toast,
  type MenuCtx, type View,
} from './menu-common';
import { arenaById, arenasForEra, hasArena } from './menu-sprites';
import { arenaPicker, selectArena, teamStrip, trainerBanner, trainerChooser, type TrainerChoice } from './menu-parts';
import { defaultMatchup, getLastMatchup, getRecordPrefs, setLastMatchup, setRecordPrefs, type RecordFormat, type WatchMatchup } from './store';

interface SideState {
  choice: TrainerChoice;
  seed: number;
  trainer: TrainerDef | null;
  token: number;
}

/** A saved choice if it is still valid on this side, else the era default, else the n-th era trainer. */
function validChoice(id: string, fallback: string, era: Era, nth: number): string {
  if (id === 'random' || id === 'myteam') return id;
  const ok = (x: string) => {
    const t = findTrainer(x);
    return t && trainerInEra(t, era) ? t.id : undefined;
  };
  return ok(id) ?? ok(fallback) ?? presetTrainers()[nth]?.id ?? presetTrainers()[0]?.id ?? 'random';
}

export function watchView(ctx: MenuCtx): View {
  const era = currentEra();
  const saved = getLastMatchup(era);
  const def = defaultMatchup(era);
  const eraArenas = arenasForEra(era);
  const pickArena = (id: string) => (eraArenas.some((a) => a.id === id) ? id : undefined);
  const m: WatchMatchup = {
    left: validChoice(saved.left, def.left, era, 0),
    right: validChoice(saved.right, def.right, era, 1),
    arena: pickArena(saved.arena) ?? pickArena(def.arena) ?? eraArenas[0].id,
    speed: saved.speed,
  };
  if (m.left === m.right && m.left !== 'random') m.right = presetTrainers().find((t) => t.id !== m.left)?.id ?? 'random';
  /** Set once the user clicks an arena: from then on picking a trainer no longer moves the arena. */
  let arenaExplicit = false;
  const sides: [SideState, SideState] = [
    { choice: m.left, seed: newSeed(), trainer: null, token: 0 },
    { choice: m.right, seed: newSeed() ^ 0x5bd1e995, trainer: null, token: 0 },
  ];
  const sideEls: [HTMLElement, HTMLElement] = [h('section', { class: 'side side-left card' }), h('section', { class: 'side side-right card' })];
  const startBtn = h('button', { type: 'button', class: 'btn btn-primary btn-xl start-btn', disabled: true }, svg(ICONS.swords), 'Start battle');
  const arenaLabel = h('span', { class: 'action-bar-arena' });

  const persist = () => setLastMatchup({ ...m, left: sides[0].choice, right: sides[1].choice }, era);
  const rec = getRecordPrefs();
  const startLabel = () => {
    startBtn.replaceChildren(svg(rec.format === 'off' ? ICONS.swords : ICONS.play), rec.format === 'off' ? 'Start battle' : 'Record battle');
  };
  startLabel();

  /** Move the arena to a trainer's home ground (if it exists on this side) unless the user chose one. */
  const followHome = (id: string) => {
    if (arenaExplicit) return;
    const home = findTrainer(id)?.home;
    if (!hasArena(home) || !pickArena(home) || home === m.arena) return;
    m.arena = home;
    selectArena(arenaGrid, home);
    updateStart();
    persist();
  };

  const updateStart = () => {
    startBtn.disabled = !(sides[0].trainer && sides[1].trainer);
    arenaLabel.textContent = arenaById(m.arena).name;
  };

  const resolve = async (i: 0 | 1) => {
    const s = sides[i];
    const token = ++s.token;
    s.trainer = null;
    renderSide(i);
    updateStart();
    let t: TrainerDef | null = null;
    try {
      if (s.choice === 'random') t = await randomTrainer(s.seed);
      else if (s.choice === 'myteam') t = await playerTrainer(s.seed);
      else {
        const p = findTrainer(s.choice);
        t = p ? cloneTrainer(p) : await randomTrainer(s.seed);
      }
    } catch (err) {
      console.error('[menu] could not build trainer', err);
      toast('Could not build that team — try another trainer.', 'bad');
    }
    if (token !== s.token) return; // superseded
    s.trainer = t;
    renderSide(i);
    updateStart();
  };

  const slots = sides.map(() => ({ banner: h('div', { class: 'side-banner-slot' }), team: h('div', { class: 'side-team-slot' }), pick: h('div') }));

  const buildChooser = (i: 0 | 1) => {
    const s = sides[i];
    slots[i].pick.replaceChildren(
      trainerChooser(
        s.choice,
        (id) => {
          if (id === s.choice && id === 'random') s.seed = newSeed();
          s.choice = id;
          followHome(id);
          persist();
          void resolve(i);
        },
        { includeMyTeam: true, label: i ? 'Right trainer' : 'Left trainer' },
      ),
    );
  };

  for (const i of [0, 1] as const) {
    sideEls[i].append(
      slots[i].banner,
      h('div', { class: 'side-team' }, h('span', { class: 'label' }, 'Team'), slots[i].team),
      h('div', { class: 'side-pick' }, h('span', { class: 'label' }, i ? 'Choose the challenger' : 'Choose the defender'), slots[i].pick),
    );
    buildChooser(i);
  }

  const renderSide = (i: 0 | 1) => {
    const s = sides[i];
    const reroll =
      s.choice === 'random'
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm banner-reroll',
              onclick: () => {
                s.seed = newSeed();
                void resolve(i);
              },
            },
            svg(ICONS.refresh),
            'Reroll',
          )
        : null;
    const hadFocus = slots[i].banner.contains(document.activeElement);
    slots[i].banner.replaceChildren(trainerBanner(s.trainer, i, reroll));
    if (hadFocus) slots[i].banner.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    slots[i].team.replaceChildren(teamStrip(s.trainer?.team ?? null, 44));
  };

  const randomMatchup = () => {
    const pool = presetTrainers();
    if (pool.length >= 2) {
      const a = Math.floor(Math.random() * pool.length);
      let b = Math.floor(Math.random() * (pool.length - 1));
      if (b >= a) b++;
      sides[0].choice = pool[a].id;
      sides[1].choice = pool[b].id;
    } else {
      sides[0].choice = 'random';
      sides[1].choice = 'random';
    }
    sides[0].seed = newSeed();
    sides[1].seed = newSeed();
    // Usually the challenger's home ground, sometimes anywhere on this side.
    const home = findTrainer(sides[1].choice)?.home;
    m.arena = home && pickArena(home) && Math.random() < 0.7 ? home : eraArenas[Math.floor(Math.random() * eraArenas.length)].id;
    arenaExplicit = false;
    persist();
    selectArena(arenaGrid, m.arena);
    buildChooser(0);
    buildChooser(1);
    void resolve(0);
    void resolve(1);
    toast(`${sides[0].choice === 'random' ? 'A challenger' : findTrainer(sides[0].choice)?.name} vs ${sides[1].choice === 'random' ? 'a challenger' : findTrainer(sides[1].choice)?.name} — ${arenaById(m.arena).name}`);
  };

  const onArena = (id: string) => {
    m.arena = id;
    arenaExplicit = true;
    persist();
    updateStart();
  };
  const arenaGrid = arenaPicker(m.arena, onArena);
  const arenaWrap = h('div', null, arenaGrid);

  startBtn.addEventListener('click', () => {
    const [a, b] = [sides[0].trainer, sides[1].trainer];
    if (!a || !b) return;
    const right = cloneTrainer(b);
    if (right.id === a.id) right.id = `${right.id}-2`;
    const cfg: BattleConfig = {
      mode: 'watch',
      trainers: [cloneTrainer(a), right],
      arena: m.arena,
      seed: battleSeed(),
      difficulty: 'normal',
      speed: rec.format === 'off' ? m.speed : 1,
      era,
      record:
        rec.format === 'off'
          ? undefined
          : { width: rec.format === 'landscape' ? 1920 : 1080, height: rec.format === 'landscape' ? 1080 : 1920, music: rec.music },
    };
    persist();
    ctx.start(cfg);
  });

  const el = h(
    'div',
    { class: 'view view-watch' },
    h(
      'header',
      { class: 'view-head' },
      h(
        'div',
        null,
        h('p', { class: 'label' }, 'Studio · owner only'),
        h('h1', { class: 'view-title' }, 'Trainer Showdown'),
        h('p', { class: 'view-sub' }, 'Pick two trainers and an arena for an AI vs AI 6v6, and record the full battle as a video for YouTube.'),
      ),
      h('button', { type: 'button', class: 'btn', onclick: randomMatchup }, svg(ICONS.dice), 'Random matchup'),
    ),
    h('div', { class: 'versus' }, sideEls[0], h('div', { class: 'vs-badge display', 'aria-hidden': 'true' }, 'VS'), sideEls[1]),
    h('section', { class: 'block' }, h('h2', { class: 'block-title label' }, 'Arena'), arenaWrap),
    h(
      'section',
      { class: 'block studio-rec card' },
      h('h2', { class: 'block-title label' }, 'Record video'),
      h(
        'div',
        { class: 'studio-rec-row' },
        segmented<RecordFormat>(
          'Video format',
          [
            { value: 'off', label: 'Don’t record', hint: 'Just watch' },
            { value: 'landscape', label: '1920 × 1080', hint: 'YouTube (landscape, 60 fps)' },
            { value: 'portrait', label: '1080 × 1920', hint: 'Shorts / TikTok / Reels (portrait, 60 fps)' },
          ],
          rec.format,
          (v) => {
            rec.format = v;
            setRecordPrefs(rec);
            startLabel();
          },
        ),
        segmented<'on' | 'off'>(
          'Music in the video',
          [
            { value: 'on', label: 'Music on', hint: 'Battle music + sound effects' },
            { value: 'off', label: 'SFX only', hint: 'Sound effects only (add your own music later)' },
          ],
          rec.music ? 'on' : 'off',
          (v) => {
            rec.music = v === 'on';
            setRecordPrefs(rec);
          },
        ),
      ),
      h(
        'p',
        { class: 'muted small' },
        'Records the whole battle in real time at 60 fps, from the VS intro to the winner card, then downloads the file. Keep this tab in front while it records.',
      ),
    ),
    h(
      'div',
      { class: 'action-bar' },
      h(
        'div',
        { class: 'action-bar-left' },
        h('span', { class: 'label' }, 'Speed'),
        segmented<1 | 2 | 4>(
          'Battle speed',
          [
            { value: 1, label: '1×', hint: 'Normal speed' },
            { value: 2, label: '2×', hint: 'Double speed' },
            { value: 4, label: '4×', hint: 'Fast forward' },
          ],
          m.speed,
          (v) => {
            m.speed = v;
            persist();
          },
        ),
        arenaLabel,
      ),
      startBtn,
    ),
  );

  renderSide(0);
  renderSide(1);
  updateStart();
  void resolve(0);
  void resolve(1);

  return {
    el,
    hint: [
      ['↑↓←→', 'Navigate'],
      ['Enter', 'Pick'],
      ['Esc', 'Back'],
    ],
    destroy() {
      sides[0].token++;
      sides[1].token++;
    },
  };
}
