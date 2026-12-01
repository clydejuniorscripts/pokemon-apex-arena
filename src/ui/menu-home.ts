// Home screen: centred title block → equal main tiles → equal secondary tiles → full-width "Your lineup" panel.

import type { PokemonSet } from '../types';
import { ERAS } from '../data/era';
import { offEraBadge } from './menu-teams';
import { ICONS, avatarUrl, currentEra, h, svg, trainerArt, typeChips, speciesName, speciesTypes, type MenuCtx, type View } from './menu-common';
import { spriteView } from './menu-sprites';
import { getActiveTeam, getAvatar, getJourney, getTrainerName } from './store';
import { STARTERS } from './menu-journey-data';
import { openSettings } from './menu-settings';

function actionCard(opts: {
  kicker: string;
  title: string;
  body: string;
  icon: string;
  go?: string;
  primary?: boolean;
  onClick: () => void;
}): HTMLElement {
  return h(
    'button',
    { type: 'button', class: `action-card card${opts.primary ? ' is-primary' : ''}`, onclick: opts.onClick },
    h('span', { class: 'action-icon' }, svg(opts.icon)),
    h(
      'span',
      { class: 'action-text' },
      h('span', { class: 'action-kicker label' }, opts.kicker),
      h('span', { class: 'action-title' }, opts.title),
      h('span', { class: 'action-body' }, opts.body),
    ),
    h('span', { class: 'action-go' }, opts.go ?? 'Open', svg(ICONS.arrow)),
  );
}

function lineupSlot(set: PokemonSet | undefined, i: number): HTMLElement {
  if (!set) {
    return h('div', { class: 'lineup-slot is-empty' }, h('span', { class: 'lineup-ball' }), h('span', { class: 'lineup-empty' }, `Slot ${i + 1}`));
  }
  const view = spriteView(set.species, 84);
  return h(
    'div',
    { class: 'lineup-slot' },
    h('div', { class: 'lineup-stage' }, view.el),
    h('div', { class: 'lineup-name' }, set.name || speciesName(set.species), h('span', { class: 'lineup-lv' }, `Lv${set.level}`)),
    offEraBadge(set.species),
    typeChips(speciesTypes(set.species), true),
  );
}

/** Big story-mode card (Old Generation home only). */
function journeyCard(ctx: MenuCtx): HTMLElement {
  const p = getJourney();
  const mascots = h('span', { class: 'jn-home-mascots', 'aria-hidden': 'true' });
  for (const id of p?.starter ? [p.starter] : STARTERS) mascots.appendChild(spriteView(id, 72).el);
  return h(
    'button',
    { type: 'button', class: 'action-card card jn-home-card', onclick: () => ctx.go('journey') },
    mascots,
    h(
      'span',
      { class: 'action-text' },
      h('span', { class: 'action-kicker label' }, 'Story mode · SoulGold roster'),
      h('span', { class: 'action-title jn-home-title' }, 'Johto Journey'),
      h(
        'span',
        { class: 'action-body' },
        p
          ? `${p.badges.length}/8 badges · ${p.beaten.length} trainers beaten · ${p.difficulty === 'hard' ? 'Hard' : 'Normal'} mode.`
          : 'From New Bark Town to Mt. Silver. Pick a partner and take on every trainer, gym and rival.',
      ),
    ),
    h('span', { class: 'action-go' }, p ? 'Continue' : 'Begin', svg(ICONS.arrow)),
  );
}

export function homeView(ctx: MenuCtx): View {
  const team = getActiveTeam();
  const era = currentEra();
  const info = ERAS.find((e) => e.id === era) ?? ERAS[0];

  const quick = actionCard({
    kicker: 'Play',
    title: 'Quick Battle',
    body: 'You vs a CPU trainer. Move, aim and dodge in real time.',
    icon: ICONS.play,
    go: 'Play',
    primary: true,
    onClick: () => ctx.go('play'),
  });
  const builder = actionCard({
    kicker: 'Build',
    title: 'Team Builder',
    body: `Pick six from every ${info.short} Pokémon. Tune moves, save lineups.`,
    icon: ICONS.team,
    go: 'Build',
    onClick: () => ctx.go('teams'),
  });
  const ranks = actionCard({
    kicker: 'Compete',
    title: 'Rankings',
    body: 'Top trainers, their wins and the lineups that won.',
    icon: ICONS.trophy,
    go: 'View',
    onClick: () => ctx.go('ranks'),
  });
  const settings = actionCard({
    kicker: 'Options',
    title: 'Settings',
    body: 'Volume, screen shake, damage numbers and name tags.',
    icon: ICONS.gear,
    go: 'Open',
    onClick: () => openSettings(),
  });
  const online = actionCard({
    kicker: 'Online',
    title: 'Play Online',
    body: 'Battle friends with a code, or jump into the server browser for a live match.',
    icon: ICONS.globe,
    go: 'Find a match',
    primary: true,
    onClick: () => ctx.go('online'),
  });
  const dex = actionCard({
    kicker: 'Browse',
    title: 'Pokédex',
    body: `Stats, types, abilities and moves for every ${info.short} Pokémon.`,
    icon: ICONS.book,
    go: 'Browse',
    onClick: () => ctx.go('dex'),
  });
  // Three equal main tiles + three equal secondary tiles. (Trainer Showdown / AI vs AI lives in the owner-only Studio.)
  const main = era === 'old' ? [quick, online, journeyCard(ctx)] : [quick, online, builder];
  const more = era === 'old' ? [builder, ranks, settings] : [ranks, dex, settings];

  const hero = h(
    'header',
    { class: 'home-hero' },
    h(
      'div',
      { class: 'home-era' },
      h('span', { class: 'home-era-badge' }, info.label, h('b', null, info.short)),
      h('span', { class: 'home-era-regions' }, info.regions.join(' · ')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost home-era-switch', onclick: () => ctx.chooseEra() }, 'Switch side'),
    ),
    h('p', { class: 'label home-eyebrow' }, 'Real-time 6v6 trainer battles'),
    h('h1', { class: 'home-title display' }, h('span', { class: 'home-title-a' }, 'Pokémon'), h('span', { class: 'home-title-b' }, 'Apex Arena')),
    h(
      'p',
      { class: 'home-tagline' },
      `Two trainers, twelve Pokémon, one arena. ${info.blurb} Take the field yourself, or pull up a seat and watch.`,
    ),
  );
  const modes = h('nav', { class: 'home-modes', 'aria-label': 'Game modes', style: `--cols:${main.length}` }, main);
  const moreRow = h('nav', { class: 'home-more', 'aria-label': 'More' }, more);

  const slots = h('div', { class: 'lineup-grid' });
  for (let i = 0; i < 6; i++) slots.appendChild(lineupSlot(team[i], i));
  const lineup = h(
    'section',
    { class: 'home-lineup card' },
    h(
      'header',
      { class: 'panel-head' },
      h('span', { class: 'label' }, 'Your lineup'),
      h('span', { class: 'panel-head-meta' }, `${team.length}/6`),
    ),
    h(
      'div',
      { class: 'lineup-top' },
      h(
        'div',
        { class: 'lineup-trainer' },
        h('span', { class: 'lineup-avatar' }, trainerArt(avatarUrl(getAvatar()), 'Your trainer')),
        h('span', null, h('span', { class: 'label' }, 'Trainer'), h('strong', { class: 'lineup-trainer-name' }, getTrainerName())),
      ),
      h(
        'p',
        { class: 'lineup-note' },
        team.length ? 'This six goes into Quick Battle and Journey fights.' : 'No team yet. Build one, or jump straight in — we’ll hand you a random six.',
      ),
      h(
        'div',
        { class: 'lineup-foot' },
        h('button', { type: 'button', class: 'btn', onclick: () => ctx.go('teams') }, team.length ? 'Edit team' : 'Build a team'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => ctx.go('play') }, 'Battle'),
      ),
    ),
    slots,
  );

  const el = h('div', { class: 'view view-home' }, hero, modes, moreRow, lineup);
  return {
    el,
    hint: [
      ['↑↓←→', 'Navigate'],
      ['Enter', 'Select'],
      ['Esc', 'Back'],
    ],
    mounted() {
      el.querySelector<HTMLElement>('.action-card')?.focus({ preventScroll: true });
    },
  };
}
