// Reusable menu building blocks: arena picker, team strip, trainer chooser, VS banner.

import type { PokemonSet, TrainerDef } from '../types';
import { ICONS, avatarUrl, currentEra, h, speciesName, svg, trainerArt, trainerGroups } from './menu-common';
import { arenaThumb, arenasForEra, portraitEl } from './menu-sprites';
import { getAvatar, getTrainerName } from './store';

/** Grid of arena cards (active era only) with painted thumbnails. */
export function arenaPicker(selected: string, onChange: (id: string) => void, cls = ''): HTMLElement {
  const wrap = h('div', { class: `arena-grid ${cls}`, role: 'radiogroup', 'aria-label': 'Arena' });
  for (const a of arenasForEra(currentEra())) {
    const img = h('img', { class: 'arena-img pixelated', alt: '', draggable: 'false' });
    // Painting is synchronous work; defer so the view appears first.
    requestAnimationFrame(() => {
      void arenaThumb(a).then((url) => {
        if (url) img.src = url;
      });
    });
    const card = h(
      'button',
      {
        type: 'button',
        class: 'arena-card card',
        role: 'radio',
        'aria-checked': String(a.id === selected),
        'data-id': a.id,
        style: `--rim:${a.rim}`,
        onclick: () => {
          selectArena(wrap, a.id);
          onChange(a.id);
        },
      },
      h('span', { class: 'arena-thumb' }, img, h('span', { class: 'arena-shine' })),
      h('span', { class: 'arena-meta' }, h('span', { class: 'arena-name' }, a.name), h('span', { class: 'arena-sub' }, a.subtitle)),
    );
    wrap.appendChild(card);
  }
  return wrap;
}

/** Programmatically mark an arena card as selected (e.g. a trainer's home arena). */
export function selectArena(grid: HTMLElement, id: string): void {
  for (const c of Array.from(grid.querySelectorAll<HTMLElement>('.arena-card'))) {
    c.setAttribute('aria-checked', String(c.dataset.id === id));
  }
}

/** Six portrait chips for a team (empty sockets for missing slots). */
export function teamStrip(team: PokemonSet[] | null, size = 40, cls = ''): HTMLElement {
  const strip = h('div', { class: `team-strip ${cls}` });
  for (let i = 0; i < 6; i++) {
    const s = team?.[i];
    if (!team) strip.appendChild(h('span', { class: 'team-sock is-loading', style: `--s:${size}px` }));
    else if (!s) strip.appendChild(h('span', { class: 'team-sock is-empty', style: `--s:${size}px` }));
    else {
      const name = s.name || speciesName(s.species);
      strip.appendChild(
        h('span', { class: 'team-sock', style: `--s:${size}px`, title: `${name} · Lv${s.level}` }, portraitEl(s.species, size, name.slice(0, 2))),
      );
    }
  }
  return strip;
}

export type TrainerChoice = string; // preset id | 'random' | 'myteam'

/**
 * Trainer buttons for the active era, grouped by region, after a "Quick picks" row
 * (Random + optionally My Team).
 */
export function trainerChooser(
  selected: TrainerChoice,
  onPick: (id: TrainerChoice) => void,
  opts: { includeMyTeam?: boolean; label: string },
): HTMLElement {
  const root = h('div', { class: 'trainer-chooser-wrap', role: 'radiogroup', 'aria-label': opts.label });
  const btns: HTMLButtonElement[] = [];
  const mk = (grid: HTMLElement, id: string, name: string, art: HTMLElement | SVGElement, color: string, title?: string) => {
    const b = h(
      'button',
      {
        type: 'button',
        class: 'tc-btn',
        role: 'radio',
        'aria-checked': String(id === selected),
        title: title ? `${name} — ${title}` : name,
        style: `--tc:${color}`,
        onclick: () => {
          for (const x of btns) x.setAttribute('aria-checked', String(x === b));
          onPick(id);
        },
      },
      h('span', { class: 'tc-art' }, art),
      h('span', { class: 'tc-name' }, name),
    );
    btns.push(b);
    grid.appendChild(b);
  };
  const quick = h('div', { class: 'trainer-chooser' });
  mk(quick, 'random', 'Random', svg(ICONS.dice, 'icon tc-dice'), '#7c5cff', 'A random challenger');
  if (opts.includeMyTeam) mk(quick, 'myteam', 'My Team', trainerArt(avatarUrl(getAvatar()), '', 'tc-img'), '#3b82f6', getTrainerName());
  root.appendChild(h('div', { class: 'tc-group' }, h('span', { class: 'tc-region' }, 'Quick picks'), quick));
  for (const g of trainerGroups()) {
    const grid = h('div', { class: 'trainer-chooser' });
    for (const t of g.trainers) mk(grid, t.id, shortName(t.name), trainerArt(t.art, '', 'tc-img'), t.color, t.title);
    root.appendChild(h('div', { class: 'tc-group' }, h('span', { class: 'tc-region' }, g.region), grid));
  }
  // Bring the selected trainer into view inside the scroll box once attached.
  requestAnimationFrame(() => {
    const sel = btns.find((b) => b.getAttribute('aria-checked') === 'true');
    if (sel && root.scrollHeight > root.clientHeight) root.scrollTop = Math.max(0, sel.offsetTop - root.offsetTop - 40);
  });
  return root;
}

export function shortName(n: string): string {
  return n.replace(/^Professor\s+/i, 'Prof. ');
}

/** Big VS-screen style trainer banner (art in a framed box + name). */
export function trainerBanner(t: TrainerDef | null, side: 0 | 1, extra?: HTMLElement | null): HTMLElement {
  const name = t ? t.name : 'Loading…';
  return h(
    'div',
    { class: `banner banner-${side ? 'right' : 'left'}`, style: t ? `--tcolor:${t.color}` : null },
    h('span', { class: 'banner-frame' }, t ? trainerArt(t.art, t.name, 'banner-art') : h('span', { class: 'banner-art-ph' })),
    h(
      'span',
      { class: 'banner-text' },
      h('span', { class: 'label banner-side' }, t?.title ?? (side ? 'Red corner' : 'Blue corner')),
      h('span', { class: 'banner-name display' }, name),
      t?.region ? h('span', { class: 'banner-region' }, t.region) : null,
      extra ?? null,
    ),
  );
}

export function playerName(): string {
  return getTrainerName();
}
