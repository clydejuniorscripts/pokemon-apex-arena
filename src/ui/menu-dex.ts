// POKÉDEX: species grid + detail card (animated sprite with anim/direction controls, stats, abilities, credits).

import type { AnimKey, Dir8 } from '../types';
import { getAbilityDesc, getSpecies } from '../data/dex';
import { ICONS, currentEra, dexNo, h, loadSets, newSeed, openModal, segmented, svg, toast, typeChips, type MenuCtx, type View } from './menu-common';
import { ensureManifest, hasAnySprites, spriteView } from './menu-sprites';
import { SpeciesBrowser } from './menu-species';
import { statBars } from './menu-teams';
import { getActiveTeam, setActiveTeam } from './store';

const ANIM_ORDER: AnimKey[] = ['Idle', 'Walk', 'Attack', 'Shoot', 'Charge', 'Hop', 'Hurt', 'Faint'];

async function openDexEntry(id: string, ctx: MenuCtx): Promise<void> {
  await ensureManifest();
  const sp = getSpecies(id);
  if (!sp) return;
  const view = spriteView(id, 200, 180);
  const entry = view.entry();
  let dir: Dir8 = 0;

  // One button per distinct sheet (several logical anims can resolve to the same file).
  const anims: AnimKey[] = [];
  if (entry) {
    const seen = new Set<string>();
    for (const k of ANIM_ORDER) {
      const sheet = entry.anims[k];
      if (!sheet || seen.has(sheet.file)) continue;
      seen.add(sheet.file);
      anims.push(k);
    }
  }
  const animCtl = anims.length
    ? segmented<AnimKey>(
        'Animation',
        anims.map((a) => ({ value: a, label: a })),
        'Idle',
        (a) => view.setAnim(a),
        'seg-wrap',
      )
    : null;
  const rotate = entry
    ? h(
        'button',
        {
          type: 'button',
          class: 'btn btn-sm',
          title: 'Rotate',
          onclick: () => {
            dir = (((dir + 1) % 8) as Dir8);
            view.setDir(dir);
          },
        },
        svg(ICONS.rotate),
        'Turn',
      )
    : null;

  const credits = entry?.credits?.filter(Boolean) ?? [];
  const body = h(
    'div',
    { class: 'dex-detail' },
    h(
      'div',
      { class: 'dex-left' },
      h('div', { class: 'stage stage-lg' }, view.el, entry ? null : h('p', { class: 'stage-missing muted' }, 'No sprite yet')),
      entry ? h('div', { class: 'dex-anim-ctl' }, animCtl, rotate) : null,
    ),
    h(
      'div',
      { class: 'dex-right' },
      h('div', { class: 'dex-title' }, h('span', { class: 'label' }, dexNo(sp.num)), h('h3', { class: 'dex-name' }, sp.name), typeChips(sp.types)),
      h(
        'div',
        { class: 'dex-facts' },
        sp.tier ? h('span', { class: 'tag' }, sp.tier) : null,
        sp.isMega ? h('span', { class: 'tag tag-gold' }, 'Mega') : null,
        sp.forme && !sp.isMega ? h('span', { class: 'tag' }, sp.forme) : null,
        h('span', { class: 'tag' }, `${sp.weightkg} kg`),
        h('span', { class: 'tag' }, `BST ${sp.bst}`),
      ),
      h('div', { class: 'tb-section' }, h('span', { class: 'label' }, 'Base stats'), statBars(sp.baseStats)),
      h(
        'div',
        { class: 'tb-section' },
        h('span', { class: 'label' }, 'Abilities'),
        h(
          'ul',
          { class: 'dex-abilities' },
          sp.abilities.map((a) => h('li', null, h('strong', null, a), h('span', { class: 'tb-desc' }, getAbilityDesc(a)))),
        ),
      ),
      h(
        'div',
        { class: 'tb-section' },
        h('span', { class: 'label' }, 'Sprite credits'),
        h(
          'p',
          { class: 'dex-credits' },
          credits.length ? credits.join(', ') : entry ? 'PMD Sprite Collab contributors' : 'No sprite in the collection yet.',
        ),
        h('p', { class: 'dex-license muted' }, 'From the PMD Sprite Collab (sprites.pmdcollab.org), licensed CC BY-NC 4.0.'),
      ),
      h(
        'div',
        { class: 'dex-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-primary btn-sm',
            onclick: async () => {
              const team = getActiveTeam();
              if (team.some((s) => getSpecies(s.species)?.baseSpecies === sp.baseSpecies)) {
                toast(`${sp.name} is already on your team.`, 'bad');
                return;
              }
              if (team.length >= 6) {
                toast('Your team is full — open the Team Builder to swap someone out.', 'bad');
                return;
              }
              try {
                const sets = await loadSets();
                team.push(sets.randomSet(sp.id, newSeed()));
                setActiveTeam(team);
                toast(`${sp.name} joined your team (${team.length}/6).`, 'good');
              } catch {
                toast(`No battle set available for ${sp.name}.`, 'bad');
              }
            },
          },
          svg(ICONS.plus),
          'Add to team',
        ),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ctx.go('teams') }, 'Team Builder'),
      ),
    ),
  );
  openModal(sp.name, body, { wide: true, cls: 'dex-modal' });
}

export function dexView(ctx: MenuCtx): View {
  const browser = new SpeciesBrowser({
    onPick: (id) => void openDexEntry(id, ctx),
    marked: () => new Set(getActiveTeam().map((s) => s.species)),
    pickLabel: 'View',
  });
  const el = h(
    'div',
    { class: 'view view-dex' },
    h(
      'header',
      { class: 'view-head' },
      h(
        'div',
        null,
        h('p', { class: 'label' }, 'Reference'),
        h('h1', { class: 'view-title' }, 'Pokédex'),
        h(
          'p',
          { class: 'view-sub' },
          hasAnySprites()
            ? `Every ${currentEra() === 'old' ? 'Gen 1–4' : 'Gen 5–9'} Pokémon with a sprite in the game. Open one to watch its animations and check its stats. Tick “All gens” to see the other side too.`
            : 'Every Pokémon in the data set. Sprites appear here once the sprite pack is built.',
        ),
      ),
    ),
    h('section', { class: 'card panel dex-panel' }, browser.el),
  );
  return {
    el,
    hint: [
      ['↑↓←→', 'Browse'],
      ['Enter', 'Open'],
      ['Esc', 'Close / back'],
    ],
    destroy() {
      browser.destroy();
    },
  };
}
