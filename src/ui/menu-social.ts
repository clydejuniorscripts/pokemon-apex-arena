// Friends + blocks on the client: a short-lived cache of GET /api/social, the action buttons shown on a trainer's
// profile page, the Friends panel on your own profile and the Blocked list in profile settings.
// Blocks never reveal themselves (server/social.ts): only YOUR blocks are known here.

import type { SocialAction, SocialPerson, SocialRelation, SocialRes } from '../net/types';
import { getSocial, socialAction } from '../net/client';
import { avatarUrl, h, openModal, toast, trainerArt, type MenuCtx, type ViewId } from './menu-common';
import { levelBadge } from './menu-progress';
import { openAccountSheet } from './menu-profile';
import { showPlayer } from './menu-player';
import { getProfile, onProfileChange } from './store';

const TTL_MS = 30_000;
let cache: { pid: string; at: number; data: SocialRes } | null = null;
let inflight: Promise<SocialRes | null> | null = null;
const listeners = new Set<(d: SocialRes | null) => void>();

onProfileChange((p) => {
  if (!p || p.id !== cache?.pid) cache = null;
});

function store(data: SocialRes): SocialRes {
  const pid = getProfile()?.id;
  if (pid) cache = { pid, at: Date.now(), data };
  for (const fn of listeners) fn(data);
  return data;
}

/** Your lists (cached for TTL_MS). null without a profile or when the API is unreachable. */
export function loadSocial(force = false): Promise<SocialRes | null> {
  const pid = getProfile()?.id;
  if (!pid) return Promise.resolve(null);
  if (!force && cache && cache.pid === pid && Date.now() - cache.at < TTL_MS) return Promise.resolve(cache.data);
  inflight ??= getSocial()
    .then((r) => (r.ok ? store(r.data) : null))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Called whenever the lists change (after any action). Returns an unsubscribe. */
export function onSocialChange(fn: (d: SocialRes | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Ids you blocked, from the cache (the server browser hides their lobbies). */
export function blockedIds(): Set<string> {
  return new Set(cache && cache.pid === getProfile()?.id ? cache.data.blocked.map((p) => p.id) : []);
}

export function relationOf(d: SocialRes | null, id: string): SocialRelation {
  if (getProfile()?.id === id) return 'self';
  if (!d) return 'none';
  const has = (l: SocialPerson[]) => l.some((p) => p.id === id);
  if (has(d.blocked)) return 'blocked';
  if (has(d.friends)) return 'friends';
  if (has(d.incoming)) return 'incoming';
  if (has(d.outgoing)) return 'outgoing';
  return 'none';
}

const DONE: Record<SocialAction, string> = {
  request: 'Friend request sent.',
  accept: 'You are now friends.',
  decline: 'Request declined.',
  cancel: 'Request cancelled.',
  remove: 'Friend removed.',
  block: 'Trainer blocked.',
  unblock: 'Trainer unblocked.',
};

/** Runs an action; toasts the outcome. Resolves to the new lists (null on failure). */
export async function act(action: SocialAction, id: string): Promise<SocialRes | null> {
  const r = await socialAction(action, id);
  if (!r.ok) {
    toast(r.status === 0 ? 'Offline — try again later.' : r.status === 401 ? 'Your profile needs to sign in again.' : r.error, 'bad');
    return null;
  }
  const d = store(r.data);
  // asking someone who already asked you makes you friends straight away
  toast(action === 'request' && relationOf(d, id) === 'friends' ? DONE.accept : DONE[action], 'good');
  return d;
}

function confirmBlock(name: string, onYes: () => void): void {
  const yes = h('button', { type: 'button', class: 'btn btn-primary btn-danger' }, 'Block');
  const no = h('button', { type: 'button', class: 'btn' }, 'Cancel');
  const m = openModal(
    `Block ${name}?`,
    h(
      'div',
      { class: 'pf-flow' },
      h('p', null, 'You won’t see their lobbies or friend requests, and the two of you can’t share a lobby or be matched together.'),
      h('p', { class: 'muted small' }, 'Any friendship or request between you ends. They are not told. You can unblock them in Profile settings.'),
      h('div', { class: 'set-foot' }, no, yes),
    ),
    { cls: 'pf-modal' },
  );
  no.onclick = () => m.close();
  yes.onclick = () => {
    m.close();
    onYes();
  };
}

/**
 * Friend / block buttons for trainer `id`, kept in sync with the lists. Without a profile on this device it offers
 * sign-in instead (a guest profile is also made by the first battle).
 */
export function socialButtons(id: string, name: string): HTMLElement {
  const box = h('div', { class: 'so-actions', 'aria-live': 'polite' });
  if (getProfile()?.id === id) return box;
  if (!getProfile()) {
    box.append(
      h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => openAccountSheet() }, 'Add friend'),
      h('span', { class: 'muted small' }, 'Sign in (or play a battle) to add friends.'),
    );
    return box;
  }
  let busy = false;
  const btn = (label: string, action: SocialAction, cls = 'btn btn-sm') =>
    h(
      'button',
      {
        type: 'button',
        class: cls,
        onclick: () => {
          if (busy) return;
          const run = () => {
            busy = true;
            box.setAttribute('aria-busy', 'true');
            void act(action, id).finally(() => {
              busy = false;
              box.removeAttribute('aria-busy');
            });
          };
          if (action === 'block') confirmBlock(name, run);
          else run();
        },
      },
      label,
    );
  const paint = (d: SocialRes | null) => {
    if (!box.isConnected && box.childElementCount) {
      off();
      return;
    }
    const rel = relationOf(d, id);
    const block = btn('Block', 'block', 'btn btn-sm btn-ghost btn-danger');
    const parts: HTMLElement[] =
      rel === 'blocked'
        ? [h('span', { class: 'so-state is-blocked' }, 'Blocked'), btn('Unblock', 'unblock')]
        : rel === 'friends'
          ? [h('span', { class: 'so-state is-friend' }, '✓ Friends'), btn('Remove friend', 'remove', 'btn btn-sm btn-ghost'), block]
          : rel === 'incoming'
            ? [btn('Accept friend request', 'accept', 'btn btn-sm btn-primary'), btn('Decline', 'decline'), block]
            : rel === 'outgoing'
              ? [h('span', { class: 'so-state' }, 'Request sent'), btn('Cancel request', 'cancel', 'btn btn-sm btn-ghost'), block]
              : [btn('Add friend', 'request', 'btn btn-sm btn-primary'), block];
    box.replaceChildren(...parts);
  };
  const off = onSocialChange(paint);
  box.append(h('span', { class: 'muted small' }, 'Loading…'));
  void loadSocial().then((d) => {
    paint(d);
    if (!d) box.replaceChildren(h('span', { class: 'muted small' }, 'Friends are unavailable right now.'));
  });
  return box;
}

/** One person row: avatar + name (opens their profile) + level, then `extra` buttons. */
function personRow(p: SocialPerson, open: (id: string) => void, ...extra: HTMLElement[]): HTMLElement {
  return h(
    'li',
    { class: 'so-row' },
    h(
      'a',
      {
        class: 'so-who',
        href: `?player=${encodeURIComponent(p.id)}`,
        onclick: (e: MouseEvent) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          open(p.id);
        },
      },
      h('span', { class: 'rk-avatar sm' }, trainerArt(avatarUrl(p.avatar), '')),
      h('strong', null, p.name),
      levelBadge(p.xp, 'sm'),
    ),
    extra.length ? h('span', { class: 'so-row-btns' }, ...extra) : null,
  );
}

const small = (label: string, onclick: () => void, cls = 'btn btn-sm') => h('button', { type: 'button', class: cls, onclick }, label);

/** Your Friends panel (own profile page): friends, requests in and out, and blocked trainers. */
export function friendsPanel(ctx: MenuCtx, from: ViewId): HTMLElement {
  const body = h('div', { class: 'so-panel-body' }, h('p', { class: 'muted small' }, 'Loading friends…'));
  const count = h('span', { class: 'panel-head-meta' });
  const card = h('section', { class: 'card panel so-panel', id: 'friends' }, h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Friends'), count), body);
  const open = (id: string) => showPlayer(ctx, id, from);
  const run = (a: SocialAction, id: string) => void act(a, id);
  const paint = (d: SocialRes | null) => {
    if (!card.isConnected && card.dataset.painted) {
      off();
      return;
    }
    card.dataset.painted = '1';
    if (!d) {
      body.replaceChildren(h('p', { class: 'muted small' }, 'Friends are unavailable right now.'));
      return;
    }
    count.textContent = `${d.friends.length}/${d.maxFriends}`;
    const section = (title: string, rows: HTMLElement[]) => (rows.length ? [h('h3', { class: 'so-sub' }, title), h('ul', { class: 'so-list' }, ...rows)] : []);
    body.replaceChildren(
      ...section(
        `Friend requests (${d.incoming.length})`,
        d.incoming.map((p) => personRow(p, open, small('Accept', () => run('accept', p.id), 'btn btn-sm btn-primary'), small('Decline', () => run('decline', p.id)))),
      ),
      ...(d.friends.length
        ? section('Your friends', d.friends.map((p) => personRow(p, open, small('Remove', () => run('remove', p.id), 'btn btn-sm btn-ghost'))))
        : [h('p', { class: 'muted small so-empty' }, 'No friends yet. Open a trainer’s profile from the rankings or a lobby and tap Add friend.')]),
      ...section(`Sent requests (${d.outgoing.length})`, d.outgoing.map((p) => personRow(p, open, small('Cancel', () => run('cancel', p.id), 'btn btn-sm btn-ghost')))),
      ...section(`Blocked (${d.blocked.length})`, d.blocked.map((p) => personRow(p, open, small('Unblock', () => run('unblock', p.id))))),
    );
  };
  const off = onSocialChange(paint);
  void loadSocial(true).then(paint);
  return card;
}

/** Profile settings → "Blocked trainers": the list with Unblock buttons. */
export function openBlockedSheet(): void {
  const body = h('div', { class: 'pf-flow' }, h('p', { class: 'muted small' }, 'Loading…'));
  const m = openModal('Blocked trainers', body, { cls: 'pf-modal' });
  const paint = (d: SocialRes | null) => {
    if (!body.isConnected && body.dataset.painted) {
      off();
      return;
    }
    body.dataset.painted = '1';
    if (!d) {
      body.replaceChildren(h('p', { class: 'muted' }, 'Couldn’t load your blocked list. Try again later.'));
      return;
    }
    body.replaceChildren(
      d.blocked.length
        ? h('ul', { class: 'so-list' }, ...d.blocked.map((p) => personRow(p, () => undefined, small('Unblock', () => void act('unblock', p.id)))))
        : h('p', { class: 'muted' }, 'You haven’t blocked anyone.'),
      h('p', { class: 'muted small' }, 'Blocked trainers can’t see you’re blocking them. Their lobbies are hidden for you and you’re never matched together.'),
    );
  };
  const off = onSocialChange(paint);
  void loadSocial(true).then(paint);
  void m;
}
