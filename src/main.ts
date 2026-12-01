// App entry: menus ↔ battle screen.

import './app.css';
import type { BattleConfig, BattleResult, MenuCallbacks } from './game/config';
import type { MatchEnd } from './net/rt-types';
import { BattleScreen } from './game/game';
import { loadManifest, spriteEntry } from './render/sprites';
import { setSpriteFilter } from './data/sprite-filter';
import { getSpecies } from './data/dex';
import { TRAINERS } from './data/trainers';
import { play, unlockAudio } from './game/sfx';
import { setStudio } from './ui/store';

interface MenuLike {
  show(): void;
  hide(): void;
  /** optional: menus record journey progress / stats */
  reportResult?(r: BattleResult): void;
  /** optional: an online battle ended (server verdict) — the menu returns to the lobby room */
  reportOnlineEnd?(end: MatchEnd): void;
}
type MenuCtor = new (root: HTMLElement, cb: MenuCallbacks) => MenuLike;

const app = document.getElementById('app')!;
// The menu module is optional at dev time so the battle can be previewed on its own.
const menuModules = import.meta.glob<{ Menu: MenuCtor }>('./ui/menu.ts');
const themeCss = import.meta.glob('./ui/theme.css');
for (const load of Object.values(themeCss)) load();

let menu: MenuLike | null = null;
let screen: BattleScreen | null = null;
/** online verdict waiting for the menu to be visible again */
let pendingOnlineEnd: MatchEnd | null = null;

function startBattle(cfg: BattleConfig) {
  menu?.hide();
  screen = new BattleScreen(
    app,
    cfg,
    showMenu,
    startBattle,
    (r) => menu?.reportResult?.(r),
    (end) => (pendingOnlineEnd = end),
  );
  if (import.meta.env.DEV) (window as unknown as { pb: unknown }).pb = screen;
  screen.start();
}

async function showMenu() {
  screen = null;
  const load = menuModules['./ui/menu.ts'];
  if (!load) {
    quickWatch();
    return;
  }
  if (!menu) {
    const { Menu } = await load();
    const host = document.createElement('div');
    host.className = 'menu-host';
    app.appendChild(host);
    menu = new Menu(host, { start: startBattle });
  }
  menu.show();
  if (pendingOnlineEnd) {
    const end = pendingOnlineEnd;
    pendingOnlineEnd = null;
    menu.reportOnlineEnd?.(end);
  }
}

function quickWatch(mode: 'watch' | 'play' = 'watch') {
  const oak = TRAINERS.find((t) => t.id === 'oak') ?? TRAINERS[0];
  const gio = TRAINERS.find((t) => t.id === 'giovanni') ?? TRAINERS[1];
  startBattle({ mode, trainers: [oak, gio], arena: 'cerulean-cave', seed: (Math.random() * 2 ** 32) >>> 0, difficulty: 'normal', speed: 1, era: 'old' });
}

// menu UI sounds (Gen 4 GUI SFX)
document.addEventListener('pointerdown', () => unlockAudio(), { once: true });
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement | null;
  if (!screen && t?.closest('.menu-host button, .menu-host [role=button], .menu-host a')) play('confirm', 0.6);
});
document.addEventListener('keydown', (e) => {
  if (screen) return;
  if (e.key.startsWith('Arrow')) play('cursor', 0.5);
  else if (e.key === 'Escape') play('cancel', 0.6);
});

// owner-only Studio: ?studio unlocks it on this device, ?studio=0 locks it again (the param is removed from the URL)
{
  const params = new URLSearchParams(location.search);
  if (params.has('studio')) {
    setStudio(params.get('studio') !== '0');
    params.delete('studio');
    const qs = params.toString();
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }
}

loadManifest().then(() => setSpriteFilter((id) => !!spriteEntry(id, getSpecies(id)?.baseSpecies)));
const q = new URLSearchParams(location.search).get('quick');
if (q === 'watch' || q === 'play') quickWatch(q);
else showMenu();
