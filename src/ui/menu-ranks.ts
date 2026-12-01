// RANKS: leaderboards and the recent wins feed. The page is the same on both sides: it shows both generations' boards
// (or one, via the Gen filter) and tags every rank and win with the generation it was earned in. Trainer profiles are their own view (menu-player.ts).

import type { Era } from '../data/era';
import type { LeaderboardRes, LeaderboardRow, PublicProfile, WinRecord } from '../net/types';
import { getLeaderboard, getRecentWins, online, queuedCount } from '../net/client';
import {
  ICONS, avatarUrl, clear, findTrainer, h, segmented, speciesName, svg, trainerArt,
  type MenuCtx, type View,
} from './menu-common';
import { showPlayer } from './menu-player';
import { arenaById, ensureManifest, hasArena, portraitEl } from './menu-sprites';
import { openAccountSheet } from './menu-profile';
import { socialRow } from './menu-socials';
import { getProfile } from './store';
import { getPvpLeaderboard } from '../net/rt-client';
import type { PvpLeaderboardRes } from '../net/rt-types';
import { levelBadge, tierBadge } from './menu-progress';

type Period = 'all' | 'week';
type GenFilter = 'all' | Era;

/** Survives view rebuilds (era switch, returning from a battle). Independent of the side the visitor picked. */
const ui: { period: Period; board: 'cpu' | 'pvp'; gen: GenFilter } = { period: 'all', board: 'cpu', gen: 'all' };

const ERAS: Era[] = ['old', 'new'];
const BOARD_SIZE = 50;

/** Kept for older imports: profiles now open the dedicated player view. */
export { showPlayer };

export const ERA_SHORT: Record<Era, string> = { old: 'Gen 1–4', new: 'Gen 5–9' };

// ───────────────────────── bits ─────────────────────────

function genChip(era: Era): HTMLElement {
  return h('span', { class: `rk-gen rk-gen-${era}`, title: `Earned on the ${ERA_SHORT[era]} board` }, ERA_SHORT[era]);
}

export function lineupStrip(ids: string[], size = 30): HTMLElement {
  return h(
    'span',
    { class: 'rk-lineup', 'aria-label': ids.map(speciesName).join(', ') },
    ids.slice(0, 6).map((id) => h('span', { class: 'rk-mon', title: speciesName(id) }, portraitEl(id, size, speciesName(id).slice(0, 2)))),
  );
}

export function avatarImg(p: PublicProfile, cls = 'rk-avatar'): HTMLElement {
  return h('span', { class: cls }, trainerArt(avatarUrl(p.avatar), ''));
}

function ago(ts: number | null): string {
  if (!ts) return '—';
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function opponentLabel(w: WinRecord): string {
  return w.opponentName || findTrainer(w.opponentId)?.name || w.opponentId;
}

function arenaLabel(id: string): string {
  const pretty = id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return hasArena(id) ? arenaById(id).name : pretty;
}

export function skeletonRows(n: number): HTMLElement {
  return h('div', { class: 'rk-rows', 'aria-busy': 'true' }, Array.from({ length: n }, () => h('div', { class: 'rk-row rk-skel' }, h('span'), h('span'), h('span'))));
}

export function offlineCard(retry: () => void): HTMLElement {
  const q = queuedCount();
  return h(
    'section',
    { class: 'card panel rk-offline' },
    svg(ICONS.refresh, 'icon rk-offline-icon'),
    h('h3', null, 'Leaderboards are offline'),
    h(
      'p',
      { class: 'muted' },
      'The ranking server can’t be reached right now. You can keep playing — ',
      q ? `${q} finished battle${q === 1 ? ' is' : 's are'} saved and will be submitted automatically.` : 'your Play-mode results are saved and submitted when it’s back.',
    ),
    h('button', { type: 'button', class: 'btn btn-sm', onclick: retry }, 'Try again'),
  );
}

/** Recent-wins list; `open` shows the winner's profile. */
export function feedRows(wins: WinRecord[], open: (id: string) => void, empty = 'No wins yet on this side. Yours could be first.'): HTMLElement {
  if (!wins.length) return h('p', { class: 'muted small rk-feed-empty' }, empty);
  return h(
    'ol',
    { class: 'rk-feed-rows' },
    wins.map((w) =>
      h(
        'li',
        null,
        h(
          'button',
          { type: 'button', class: 'rk-win', onclick: () => open(w.profile.id) },
          avatarImg(w.profile, 'rk-avatar sm'),
          h(
            'span',
            { class: 'rk-win-text' },
            h('span', null, h('strong', null, w.profile.name), ' beat ', h('strong', null, opponentLabel(w))),
            h('span', { class: 'rk-sub' }, genChip(w.era), ` ${arenaLabel(w.arena)} · ${w.difficulty} · ${w.remaining} left · ${ago(w.createdAt)}`),
            lineupStrip(w.lineup, 24),
          ),
          w.points ? h('span', { class: 'rk-win-pts' }, `+${w.points}`) : null,
        ),
      ),
    ),
  );
}

// ───────────────────────── view ─────────────────────────

export function ranksView(ctx: MenuCtx): View {
  const el = h('div', { class: 'view view-ranks' });
  let token = 0;
  let destroyed = false;

  const go = (player: string) => showPlayer(ctx, player, 'ranks');

  // ── board ──
  const renderBoard = () => {
    const my = ++token;
    const me = getProfile();
    const boardBox = h('div', { class: 'rk-board' }, skeletonRows(8));
    const feedBox = h('div', { class: 'rk-feed-list' }, skeletonRows(4));
    const head = h(
      'header',
      { class: 'view-head' },
      h(
        'div',
        null,
        h('p', { class: 'label' }, ui.gen === 'all' ? 'Online · All generations' : `Online · ${ERA_SHORT[ui.gen]}`),
        h('h1', { class: 'view-title' }, 'Rankings'),
        h(
          'p',
          { class: 'view-sub' },
          ui.board === 'pvp'
            ? 'Online player-vs-player ratings from ranked matches. Both players’ games must agree on the result.'
            : 'Verified Play-mode and Journey wins. Every win is replayed on the server before it counts.',
        ),
      ),
      h(
        'div',
        { class: 'tb-toolbar' },
        segmented<'cpu' | 'pvp'>(
          'Board',
          [
            { value: 'cpu', label: 'vs CPU' },
            { value: 'pvp', label: 'Online (PvP)' },
          ],
          ui.board,
          (v) => {
            ui.board = v;
            render();
          },
        ),
        segmented<GenFilter>(
          'Generation',
          [
            { value: 'all', label: 'All gens' },
            { value: 'old', label: 'Gen 1–4' },
            { value: 'new', label: 'Gen 5–9' },
          ],
          ui.gen,
          (v) => {
            ui.gen = v;
            render();
          },
        ),
        ui.board === 'pvp' ? null : segmented<Period>(
          'Period',
          [
            { value: 'all', label: 'All time' },
            { value: 'week', label: 'This week' },
          ],
          ui.period,
          (v) => {
            ui.period = v;
            render();
          },
        ),
        me
          ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => go(me.id) }, 'My profile')
          : h(
              'button',
              { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => openAccountSheet({ onShowProfile: (id) => go(id) }) },
              'Save my wins',
            ),
      ),
    );
    el.append(
      head,
      h(
        'div',
        { class: 'rk-grid' },
        h('section', { class: 'card panel rk-board-card' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, ui.board === 'pvp' ? 'Online ranked' : ui.period === 'week' ? 'Last 7 days' : 'All time'), h('span', { class: 'panel-head-meta' }, ui.board === 'pvp' ? 'W–L · Rating · Winning lineup' : 'W–L · Points · Winning lineup')), boardBox),
        h('section', { class: 'card panel rk-feed' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Recent wins')), feedBox),
      ),
    );

    const eras: Era[] = ui.gen === 'all' ? ERAS : [ui.gen];
    const feedP = Promise.all(eras.map((e) => getRecentWins(e, 20))).then((all) => ({
      ok: all.some((f) => f.ok),
      data: all
        .flatMap((f) => (f.ok ? f.data : []))
        .sort((x, y) => y.createdAt - x.createdAt)
        .slice(0, 20),
    }));
    const showFeed = (feed: { ok: boolean; data: WinRecord[] }) =>
      feedBox.replaceChildren(feed.ok ? feedRows(feed.data, go, 'No wins yet. Yours could be first.') : h('p', { class: 'muted small' }, 'Recent wins unavailable.'));
    const errorOf = (lbs: { ok: boolean; status?: number; error?: string }[]) => lbs.find((lb) => !lb.ok);

    if (ui.board === 'pvp') {
      void Promise.all([Promise.all(eras.map((e) => getPvpLeaderboard(e))), feedP, ensureManifest()]).then(([lbs, feed]) => {
        if (my !== token || destroyed) return;
        if (lbs.every((lb) => !lb.ok && lb.status === 0)) {
          el.querySelector('.rk-grid')?.replaceWith(offlineCard(() => render()));
          return;
        }
        const good = lbs.flatMap((lb) => (lb.ok ? [lb.data] : []));
        const bad = errorOf(lbs as { ok: boolean; status?: number; error?: string }[]);
        boardBox.replaceChildren(
          good.length
            ? pvpRows(good)
            : h('p', { class: 'muted rk-empty' }, bad?.status === 404 ? 'Online rankings open soon.' : `Couldn’t load the board: ${bad?.error ?? ''}`),
        );
        showFeed(feed);
      });
      return;
    }
    void Promise.all([Promise.all(eras.map((e) => getLeaderboard(e, ui.period))), feedP, ensureManifest()]).then(([lbs, feed]) => {
      if (my !== token || destroyed) return;
      if (lbs.every((lb) => !lb.ok && lb.status === 0)) {
        el.querySelector('.rk-grid')?.replaceWith(offlineCard(() => render()));
        return;
      }
      const good = lbs.flatMap((lb) => (lb.ok ? [lb.data] : []));
      const bad = errorOf(lbs as { ok: boolean; status?: number; error?: string }[]);
      boardBox.replaceChildren(good.length ? boardRows(good) : h('p', { class: 'muted rk-empty' }, `Couldn’t load the board: ${bad?.error ?? ''}`));
      showFeed(feed);
    });
  };

  /** Online PvP board: same row layout, rating in place of points. */
  const pvpRows = (lbs: PvpLeaderboardRes[]): HTMLElement => {
    const meId = getProfile()?.id;
    type R = PvpLeaderboardRes['rows'][number];
    const conv = (r: R): LeaderboardRow => ({
      rank: r.rank,
      profile: r.profile,
      wins: r.wins,
      losses: r.losses,
      points: r.rating,
      topLineup: r.topLineup,
      lastWinAt: null,
    });
    const merged = lbs
      .flatMap((lb) => lb.rows.map((r) => ({ r, era: lb.era })))
      .sort((x, y) => y.r.rating - x.r.rating || y.r.wins - x.r.wins)
      .slice(0, BOARD_SIZE);
    if (!merged.length) {
      return h(
        'div',
        { class: 'rk-empty' },
        h('span', { class: 'tb-empty-ball' }),
        h('h3', null, 'No ranked online matches yet'),
        h('p', { class: 'muted' }, 'Win a Ranked Match in the server browser to get on the board.'),
        h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => ctx.go('online') }, 'Play Online'),
      );
    }
    const tier = (r: R) => tierBadge(r.rating, r.wins + r.losses);
    const rows = h('div', { class: 'rk-rows' }, merged.map(({ r, era }, i) => row({ ...conv(r), rank: i + 1 }, r.profile.id === meId, false, 'rating', tier(r), era)));
    for (const lb of lbs) {
      const me = lb.me;
      if (me && !merged.some((m) => m.era === lb.era && m.r.profile.id === me.profile.id)) rows.appendChild(row(conv(me), true, true, 'rating', tier(me), lb.era));
    }
    return rows;
  };

  /** `sub` replaces the "Last win …" line (the PvP board shows the ranked tier there). */
  const row = (r: LeaderboardRow, mine: boolean, pinned = false, unit = 'pts', sub?: HTMLElement, era?: Era): HTMLElement =>
    h(
      // a div (not a button) so the row can contain real social links
      'div',
      {
        role: 'button',
        tabindex: '0',
        class: `rk-row${mine ? ' is-me' : ''}${pinned ? ' is-pinned' : ''}${r.rank <= 3 ? ` is-top rk-top-${r.rank}` : ''}`,
        onclick: () => go(r.profile.id),
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            go(r.profile.id);
          }
        },
        'aria-label': `Rank ${r.rank}, ${r.profile.name}${era ? `, ${ERA_SHORT[era]}` : ''}, ${r.wins} wins, ${r.losses} losses, ${r.points} ${unit === 'rating' ? 'rating' : 'points'}`,
      },
      h('span', { class: 'rk-rank' }, r.rank <= 3 ? h('span', { class: 'rk-medal' }, String(r.rank)) : `#${r.rank}`),
      avatarImg(r.profile),
      h(
        'span',
        { class: 'rk-name' },
        h('span', { class: 'rk-name-line' }, h('strong', null, r.profile.name), era ? genChip(era) : null, levelBadge(r.profile.xp, 'sm'), socialRow(r.profile.socials, true), r.profile.socials?.length ? h('span', { class: 'rk-links-chip', 'aria-hidden': 'true' }, `🔗${r.profile.socials.length}`) : null),
        h('span', { class: 'rk-sub' }, sub ?? (r.lastWinAt ? `Last win ${ago(r.lastWinAt)}` : 'No wins yet')),
      ),
      h('span', { class: 'rk-wl' }, h('b', null, String(r.wins)), '–', String(r.losses)),
      h('span', { class: 'rk-pts' }, h('b', null, r.points.toLocaleString()), h('small', null, unit)),
      r.topLineup.length ? lineupStrip(r.topLineup) : h('span', { class: 'rk-lineup muted small' }, '—'),
    );

  const boardRows = (lbs: LeaderboardRes[]): HTMLElement => {
    const meId = getProfile()?.id;
    const merged = lbs
      .flatMap((lb) => lb.rows.map((r) => ({ r, era: lb.era })))
      .sort((x, y) => y.r.points - x.r.points || y.r.wins - x.r.wins)
      .slice(0, BOARD_SIZE);
    if (!merged.length) {
      const which = ui.gen === 'all' ? '' : `${ERA_SHORT[ui.gen]} `;
      return h(
        'div',
        { class: 'rk-empty' },
        h('span', { class: 'tb-empty-ball' }),
        h('h3', null, 'Be the first to rank'),
        h('p', { class: 'muted' }, `No ranked ${which}wins ${ui.period === 'week' ? 'this week' : 'yet'} — win a Quick Battle to claim #1.`),
        h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => ctx.go('play') }, 'Quick Battle'),
      );
    }
    const rows = h('div', { class: 'rk-rows' }, merged.map(({ r, era }, i) => row({ ...r, rank: i + 1 }, r.profile.id === meId, false, 'pts', undefined, era)));
    for (const lb of lbs) {
      const me = lb.me;
      if (me && !merged.some((m) => m.era === lb.era && m.r.profile.id === me.profile.id)) rows.appendChild(row(me, true, true, 'pts', undefined, lb.era));
    }
    return rows;
  };

  function render(): void {
    clear(el);
    renderBoard();
  }

  render();
  void online();

  return {
    el,
    hint: [
      ['↑↓', 'Browse'],
      ['Enter', 'Open profile'],
      ['Esc', 'Back'],
    ],
    destroy() {
      destroyed = true;
      token++;
    },
  };
}
