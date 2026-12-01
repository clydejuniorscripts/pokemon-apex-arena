// PLAYER: a trainer's full profile page (its own view, ViewId 'player'). Opened from every player name / avatar:
// leaderboards, recent wins, the server browser's host, your own profile chip. Shareable as /?player=<id> (read on load
// by menu.ts; the address bar shows it while the page is open). Inside an online room names open this page in a NEW
// tab instead (src/ui/menu-playercard.ts), so the room and its seat are never left by accident.

import type { ProfileStatsRes } from '../net/types';
import type { PvpProfileRes } from '../net/rt-types';
import { getProfileStats } from '../net/client';
import { getPvpProfile } from '../net/rt-client';
import { CREATOR, avatarUrl, clear, h, toast, trainerArt, type MenuCtx, type View, type ViewId } from './menu-common';
import { ensureManifest } from './menu-sprites';
import { BADGES, badgeInfo } from './menu-journey-data';
import { badgeGem } from './menu-journey';
import { profileSettingsPanel, signInPanel } from './menu-profile';
import { socialRow } from './menu-socials';
import { clearProfile, getAvatar, getProfile, getTrainerName, onProfileChange } from './store';
import { levelCard, tierBadge } from './menu-progress';
import { ERA_SHORT, feedRows, lineupStrip, offlineCard, skeletonRows } from './menu-ranks';
import { friendsPanel, socialButtons } from './menu-social';

export const PLAYER_ID_RE = /^[a-z0-9]{6,32}$/;
/** Pseudo-id for "my profile" when this device has no saved profile yet (or its profile no longer exists). */
export const GUEST_ID = '@guest';

const BACK_LABEL: Partial<Record<ViewId, string>> = { ranks: 'Rankings', online: 'Online', home: 'Home', landing: 'Home', play: 'Play', journey: 'Journey' };

/** Which trainer the view shows and where Back goes. Survives view rebuilds (era switch, returning from a battle). */
const state: { id: string; from: ViewId } = { id: '', from: 'ranks' };
/** set while the player view is mounted: re-renders it for another trainer (Menu.go ignores same-view navigation) */
let rerender: (() => void) | null = null;

/** Open a trainer's profile page from anywhere. `from` is where its Back button returns to. */
export function showPlayer(ctx: MenuCtx, id: string, from: ViewId = 'ranks'): void {
  if (id !== GUEST_ID && !PLAYER_ID_RE.test(id)) return;
  if (rerender) {
    // already on a profile: keep the original Back target unless we came from a real view
    if (from !== 'player') state.from = from;
    state.id = id;
    rerender();
    return;
  }
  state.id = id;
  state.from = from;
  ctx.go('player');
}

/** Deep link (/?player=<id>, menu.ts): the view to open first. */
export function presetPlayer(id: string): boolean {
  if (!PLAYER_ID_RE.test(id)) return false;
  state.id = id;
  state.from = 'ranks';
  return true;
}

export const playerUrl = (id: string) => `${location.origin}${location.pathname}?player=${encodeURIComponent(id)}`;

/** Shows ?player=<id> in the address bar while the page is open (so it can be copied), removes it after. */
function setUrlParam(id: string | null): void {
  try {
    const q = new URLSearchParams(location.search);
    if (id) q.set('player', id);
    else q.delete('player');
    const rest = q.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  } catch {
    /* ignore */
  }
}

/** "My profile" for a visitor without a saved profile: what they get by signing up, and how. */
function guestPage(ctx: MenuCtx, rerender: () => void): HTMLElement {
  const perks: [string, string][] = [
    ['🏆', 'Get on the Rankings with every verified win'],
    ['🔁', 'Use the same profile on your phone and PC'],
    ['🤝', 'Add friends and see their profiles'],
    ['⚔️', 'Play Ranked online matches and earn a tier'],
  ];
  return h(
    'div',
    { class: 'rk-guest' },
    h(
      'section',
      { class: 'card panel rk-guest-hero' },
      h('span', { class: 'rk-guest-avatar' }, trainerArt(avatarUrl(getAvatar()), '')),
      h(
        'div',
        { class: 'rk-guest-text' },
        h('p', { class: 'label' }, 'Guest trainer'),
        h('h1', { class: 'view-title' }, getTrainerName()),
        h('p', { class: 'muted' }, 'You’re playing as a guest. Your battles work fine, but nothing is saved to a profile yet.'),
      ),
    ),
    h(
      'div',
      { class: 'rk-guest-grid' },
      h(
        'section',
        { class: 'card panel' },
        h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Sign up with Discord')),
        h('ul', { class: 'rk-guest-perks' }, perks.map(([icon, text]) => h('li', null, h('span', { 'aria-hidden': 'true' }, icon), text))),
        h('p', { class: 'muted small' }, 'Discord only shares your username with us, never your email or servers.'),
        signInPanel(rerender),
      ),
      h(
        'section',
        { class: 'card panel' },
        h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Or just play')),
        h('p', null, 'Win any Quick Battle or Journey fight and a guest profile is created for you automatically. You can link Discord later and keep everything.'),
        h(
          'div',
          { class: 'rk-guest-btns' },
          h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => ctx.go('play') }, 'Quick Battle'),
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ctx.go('journey') }, 'Journey'),
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ctx.go('ranks') }, 'See the Rankings'),
        ),
      ),
    ),
  );
}

export function playerView(ctx: MenuCtx): View {
  const el = h('div', { class: 'view view-ranks view-player' });
  let token = 0;
  let destroyed = false;

  const back = () => ctx.go(state.from === 'player' ? 'ranks' : state.from);

  const render = () => {
    const my = ++token;
    clear(el);
    const id = state.id;
    const isMe = getProfile()?.id === id;
    const box = h('div', { class: 'rk-profile' }, skeletonRows(5));
    el.append(h('button', { type: 'button', class: 'btn btn-sm rk-back', onclick: back }, `‹ ${BACK_LABEL[state.from] ?? 'Back'}`), box);
    if (id === GUEST_ID) {
      setUrlParam(null);
      // signed in meanwhile (Discord / recovery code): show the real profile
      const me = getProfile();
      if (me) {
        state.id = me.id;
        render();
        return;
      }
      box.replaceChildren(guestPage(ctx, render));
      return;
    }
    setUrlParam(id);
    if (!PLAYER_ID_RE.test(id)) {
      box.replaceChildren(h('section', { class: 'card panel rk-offline' }, h('h3', null, 'Trainer not found')));
      return;
    }
    void Promise.all([getProfileStats(id), getPvpProfile(id), ensureManifest()]).then(([res, pvp]) => {
      if (my !== token || destroyed) return;
      if (!res.ok && res.status === 404 && isMe) {
        // this device's saved profile no longer exists on the server (deleted): drop it and offer a fresh start
        clearProfile();
        state.id = GUEST_ID;
        render();
        return;
      }
      if (!res.ok) {
        box.replaceChildren(
          res.status === 0
            ? offlineCard(render)
            : h('section', { class: 'card panel rk-offline' }, h('h3', null, res.status === 404 ? 'Trainer not found' : 'Couldn’t load this profile'), h('p', { class: 'muted' }, res.status === 404 ? 'This trainer doesn’t exist or deleted their profile.' : res.error)),
        );
        return;
      }
      box.replaceChildren(...page(res.data, pvp.ok ? pvp.data : null, isMe));
    });
    window.scrollTo({ top: 0 });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(playerUrl(state.id));
      toast('Profile link copied.', 'good');
    } catch {
      toast('Couldn’t copy — use the address bar instead.', 'bad');
    }
  };

  const page = (s: ProfileStatsRes, pvpInfo: PvpProfileRes | null, isMe: boolean): HTMLElement[] => {
    const total = s.wins + s.losses;
    const rate = total ? Math.round((s.wins / total) * 100) : 0;
    const ratings = pvpInfo ? [...pvpInfo.ratings].sort((x, y) => (x.era === 'old' ? 0 : 1) - (y.era === 'old' ? 0 : 1)) : [];
    const pvpW = ratings.reduce((a, r) => a + r.wins, 0);
    const pvpL = ratings.reduce((a, r) => a + r.losses, 0);
    const stat = (label: string, value: string) => h('div', { class: 'rk-stat' }, h('span', { class: 'label' }, label), h('strong', null, value));
    const earned = new Set(s.badges.map((b) => badgeInfo(b)?.name ?? b));
    const open = (pid: string) => showPlayer(ctx, pid, 'player');
    return [
      h(
        'section',
        { class: 'card panel rk-hero' },
        h('span', { class: 'rk-hero-art' }, trainerArt(avatarUrl(s.profile.avatar), s.profile.name)),
        h(
          'div',
          { class: 'rk-hero-text' },
          h('p', { class: 'label' }, isMe ? 'Your profile' : 'Trainer'),
          h('h1', { class: 'view-title' }, s.profile.name),
          h('p', { class: 'muted small' }, `Joined ${s.profile.createdAt ? new Date(s.profile.createdAt).toLocaleDateString() : '—'}`),
          socialRow(s.profile.socials),
          h(
            'div',
            { class: 'rk-progress' },
            levelCard(s.profile.xp),
            ratings.length
              ? h(
                  'div',
                  { class: 'rk-tiers' },
                  ratings.map((r) =>
                    h(
                      'span',
                      { class: 'rk-tier' },
                      h('span', { class: 'label' }, `Online ${ERA_SHORT[r.era]}`),
                      tierBadge(r.rating, r.wins + r.losses, { showRating: true }),
                      h('span', { class: 'rk-tier-wl' }, `${r.wins}–${r.losses}`),
                    ),
                  ),
                )
              : null,
          ),
          h(
            'div',
            { class: 'rk-stats' },
            stat('CPU wins', String(s.wins)),
            stat('CPU losses', String(s.losses)),
            stat('Win rate', total ? `${rate}%` : '—'),
            stat('Points', s.points.toLocaleString()),
            stat('Online W–L', `${pvpW}–${pvpL}`),
            stat('Rank Gen 1–4', s.rank.old ? `#${s.rank.old}` : '—'),
            stat('Rank Gen 5–9', s.rank.new ? `#${s.rank.new}` : '—'),
            stat('Badges', `${earned.size}/16`),
          ),
          isMe ? null : socialButtons(s.profile.id, s.profile.name),
          h(
            'div',
            { class: 'rk-own-tools' },
            isMe ? h('a', { class: 'btn btn-sm', href: '#profile-settings', onclick: (e: Event) => { e.preventDefault(); el.querySelector('#profile-settings')?.scrollIntoView({ behavior: 'smooth' }); } }, 'Edit profile') : null,
            h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => void copyLink() }, 'Copy profile link'),
          ),
          isMe
            ? null
            : h('a', { class: 'rk-report', href: CREATOR.x, target: '_blank', rel: 'noopener noreferrer', title: 'Report this profile to the site creator on X' }, 'Report profile'),
        ),
      ),
      ...(isMe
        ? [
            friendsPanel(ctx, state.from),
            h(
              'section',
              { class: 'card panel so-settings', id: 'profile-settings' },
              h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Profile settings'), h('span', { class: 'panel-head-meta' }, 'Only you see this')),
              profileSettingsPanel({ onGone: () => ctx.go('home') }),
            ),
          ]
        : []),
      h(
        'section',
        { class: 'card panel rk-badges' },
        h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Johto Journey badges'), h('span', { class: 'panel-head-meta' }, `${earned.size}/16`)),
        h('div', { class: 'rk-badge-strip' }, BADGES.map((b) => badgeGem(b.name, earned.has(b.name)))),
      ),
      h(
        'div',
        { class: 'rk-grid' },
        h(
          'section',
          { class: 'card panel' },
          h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Favourite lineups'), h('span', { class: 'panel-head-meta' }, 'Wins')),
          s.lineups.length
            ? h('ol', { class: 'rk-lineups' }, s.lineups.map((l) => h('li', null, lineupStrip(l.lineup, 36), h('span', { class: 'rk-count' }, `×${l.wins}`))))
            : h('p', { class: 'muted small' }, 'No wins yet.'),
        ),
        h('section', { class: 'card panel rk-feed' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Recent wins')), feedRows(s.recentWins, open, 'No verified wins yet.')),
      ),
    ];
  };

  rerender = render;
  render();
  // your own page: re-render when the name / avatar you see in the header changes (not on every profile refresh)
  let shown = getProfile();
  const offProfile = onProfileChange((p) => {
    const was = shown;
    shown = p;
    if (state.id !== was?.id || destroyed) return;
    if (!p) return; // signed out / deleted: the settings panel navigates away
    if (p.name !== was.name || p.avatar !== was.avatar) render();
  });

  return {
    el,
    hint: [
      ['Esc', 'Back'],
    ],
    onEscape() {
      back();
      return true;
    },
    destroy() {
      destroyed = true;
      token++;
      offProfile();
      if (rerender === render) rerender = null;
      setUrlParam(null);
    },
  };
}
