// Settings dialog. Values persist through store.ts; the battle screen reads them with getSettings().

import type { Settings } from '../game/config';
import { CREATOR, h, openModal, toast, type ModalHandle } from './menu-common';
import { cryptoButton } from './donate';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from './store';

let current: ModalHandle | null = null;

function slider(label: string, key: 'musicVolume' | 'sfxVolume', s: Settings): HTMLElement {
  const out = h('span', { class: 'set-val' }, `${Math.round(s[key] * 100)}%`);
  const input = h('input', {
    type: 'range',
    class: 'range',
    min: 0,
    max: 100,
    step: 5,
    value: String(Math.round(s[key] * 100)),
    'aria-label': label,
    oninput: () => {
      const v = Number(input.value) / 100;
      out.textContent = `${Math.round(v * 100)}%`;
      input.style.setProperty('--pct', `${v * 100}%`);
      saveSettings({ [key]: v } as Partial<Settings>);
    },
  });
  input.style.setProperty('--pct', `${s[key] * 100}%`);
  return h('label', { class: 'set-row' }, h('span', { class: 'set-label' }, label), input, out);
}

function toggle(label: string, desc: string, key: 'screenShake' | 'damageNumbers' | 'showNameTags', s: Settings): HTMLElement {
  const input = h('input', {
    type: 'checkbox',
    class: 'switch-input',
    checked: s[key],
    onchange: () => saveSettings({ [key]: input.checked } as Partial<Settings>),
  });
  return h(
    'label',
    { class: 'set-row set-toggle' },
    h('span', { class: 'set-text' }, h('span', { class: 'set-label' }, label), h('span', { class: 'set-desc' }, desc)),
    input,
    h('span', { class: 'switch', 'aria-hidden': 'true' }),
  );
}

export function openSettings(): void {
  if (current) return;
  const s = getSettings();
  const body = h('div', { class: 'settings' });
  const build = (st: Settings) => {
    body.replaceChildren(
      h('h3', { class: 'set-group label' }, 'Audio'),
      slider('Music', 'musicVolume', st),
      slider('Sound effects', 'sfxVolume', st),
      h('h3', { class: 'set-group label' }, 'Battle'),
      toggle('Screen shake', 'Camera kick on big hits and knockouts.', 'screenShake', st),
      toggle('Damage numbers', 'Pop-up numbers when a move connects.', 'damageNumbers', st),
      toggle('Name tags', 'Show names above Pokémon in the arena.', 'showNameTags', st),
      h('h3', { class: 'set-group label' }, 'Support the site'),
      h(
        'div',
        { class: 'set-row set-support' },
        h('span', { class: 'set-text' }, h('span', { class: 'set-desc' }, 'Free to play. Donations only help pay for hosting — they don’t unlock anything.')),
        h(
          'span',
          { class: 'set-support-btns' },
          h('a', { class: 'btn btn-sm creator-link is-kofi', href: CREATOR.kofi, target: '_blank', rel: 'noopener noreferrer' }, 'Ko-fi'),
          cryptoButton(),
        ),
      ),
      h(
        'div',
        { class: 'set-foot' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-ghost',
            onclick: () => {
              build(saveSettings({ ...DEFAULT_SETTINGS }));
              toast('Settings reset to defaults.');
            },
          },
          'Reset defaults',
        ),
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => current?.close() }, 'Done'),
      ),
    );
  };
  build(s);
  current = openModal('Settings', body, {
    cls: 'settings-modal',
    onClose: () => {
      current = null;
    },
  });
}
