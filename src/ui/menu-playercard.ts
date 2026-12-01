// Player links: a trainer name that opens their full profile page (menu-player.ts). It is a real link to the shareable
// /?player=<id> URL, so ctrl / middle click opens a new tab as usual.
//   - default: navigates to the profile view (Back returns to `from`)
//   - inRoom: opens the profile in a NEW tab instead. Inside an online room / lobby, leaving the Online view would mean
//     leaving the room (and a seat or a match), so the room stays where it is and the profile opens beside it.

import { h, type MenuCtx, type ViewId } from './menu-common';
import { playerUrl, showPlayer } from './menu-player';

export interface PlayerLinkOpts {
  /** menu context: required to navigate in place (without it the link opens a new tab) */
  ctx?: MenuCtx | null;
  /** where the profile page's Back button returns to */
  from?: ViewId;
  /** open in a new tab (online rooms) */
  inRoom?: boolean;
}

/** A trainer name that opens their profile page when clicked (keyboard accessible: it is a link). */
export function playerLink(id: string, name: string, opts: PlayerLinkOpts = {}, cls = 'pc-link'): HTMLElement {
  const newTab = opts.inRoom || !opts.ctx;
  return h(
    'a',
    {
      class: cls,
      href: playerUrl(id),
      title: newTab ? `Open ${name}’s profile in a new tab` : `View ${name}’s profile`,
      ...(newTab ? { target: '_blank', rel: 'noopener' } : {}),
      onclick: (e: MouseEvent) => {
        e.stopPropagation();
        if (newTab || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // the browser opens the tab
        e.preventDefault();
        showPlayer(opts.ctx!, id, opts.from ?? 'ranks');
      },
    },
    name,
    newTab ? h('span', { class: 'pc-ext', 'aria-hidden': 'true' }, ' ↗') : null,
  );
}
