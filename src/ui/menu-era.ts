// Old Generation / New Generation choice (the "Choose your side" section of the landing page).

import { ERAS, type Era } from '../data/era';
import { h } from './menu-common';
import { ensureManifest, entryFor, spriteView } from './menu-sprites';

/** Iconic Pokémon per side, in preference order; only those with a sprite are shown (max 5). */
const MASCOTS: Record<Era, string[]> = {
  old: ['charizard', 'pikachu', 'lugia', 'rayquaza', 'garchomp', 'mewtwo', 'gengar', 'blaziken', 'lucario', 'typhlosion', 'dialga'],
  new: ['zekrom', 'greninja', 'decidueye', 'cinderace', 'koraidon', 'reshiram', 'sylveon', 'dragapult', 'meowscarada', 'incineroar', 'miraidon'],
};

const TAGLINES: Record<Era, string> = {
  old: 'Kanto to Sinnoh. Pixel-perfect classics, Gym Leaders and the original rivals.',
  new: 'Unova to Paldea. Modern champions, regional forms and Terastal-era power.',
};

/** Two big side-by-side era cards (stacked on phones). `current` is marked as the active side. */
export function eraChoice(current: Era | null, onPick: (e: Era) => void): HTMLElement {
  const panels = ERAS.map((info) => {
    const stage = h('div', { class: 'era-mascots' });
    const fill = () => {
      stage.replaceChildren();
      const ids = MASCOTS[info.id].filter((id) => entryFor(id)).slice(0, 5);
      ids.forEach((id, i) => {
        const big = i === 0;
        const v = spriteView(id, big ? 210 : 128, big ? 210 : 128);
        stage.appendChild(h('span', { class: `era-mascot${big ? ' is-lead' : ''}`, style: `--i:${i}` }, v.el));
      });
    };
    fill();
    void ensureManifest().then(fill);
    return h(
      'button',
      {
        type: 'button',
        class: `era-panel era-panel-${info.id}${current === info.id ? ' is-current' : ''}`,
        'data-era': info.id,
        'aria-label': `${info.label}, ${info.short}: ${info.regions.join(', ')}`,
        onclick: () => onPick(info.id),
      },
      h('span', { class: 'era-panel-bg', 'aria-hidden': 'true' }),
      h(
        'span',
        { class: 'era-panel-head' },
        h('span', { class: 'era-kicker' }, info.short),
        h('span', { class: 'era-title display' }, info.label),
        h('span', { class: 'era-regions' }, info.regions.map((r) => h('span', { class: 'era-region' }, r))),
      ),
      stage,
      h(
        'span',
        { class: 'era-panel-foot' },
        h('span', { class: 'era-blurb' }, TAGLINES[info.id]),
        h('span', { class: 'era-cta' }, current === info.id ? 'Continue' : 'Enter', ' ›'),
      ),
    );
  });
  return h('div', { class: 'era-panels' }, panels[0], h('span', { class: 'era-vs display', 'aria-hidden': 'true' }, 'or'), panels[1]);
}
