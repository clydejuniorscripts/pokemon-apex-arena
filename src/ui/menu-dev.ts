// Standalone preview harness: mounts the menu into <body> and logs the BattleConfig on start.
// Use by pointing a script tag (or a temporary main.ts import) at this module.

import { Menu } from './menu';
import type { BattleConfig } from '../game/config';

const root = document.createElement('div');
root.id = 'menu-dev-root';
document.body.appendChild(root);

const menu = new Menu(root, {
  start(cfg: BattleConfig) {
    console.log('[menu-dev] start', cfg);
    console.log(
      `[menu-dev] ${cfg.mode.toUpperCase()} · ${cfg.trainers[0].name} vs ${cfg.trainers[1].name} · ${cfg.arena} · seed ${cfg.seed} · ${cfg.difficulty} · ${cfg.speed}x`,
    );
  },
});
menu.show();

(window as unknown as { menu: Menu }).menu = menu;
