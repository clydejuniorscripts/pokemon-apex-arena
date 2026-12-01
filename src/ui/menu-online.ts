// ONLINE: FiveM-style server browser, host dialog and the lobby room (seats, teams, ready, rules, share code).
// The RoomClient lives at module level so it survives the menu → battle hand-off and the return afterwards.

import type { Era } from '../data/era';
import type { LobbyRules, LobbySummary, MatchEnd, PartySize, GameType, LevelRule, RoomPlayer, RoomServerMsg, RoomState } from '../net/rt-types';
import { STANDARD_RULES } from '../net/rt-types';
import { LobbyClient, RoomClient, createLobby, joinByCode, quickMatch, rtMock, type LobbyStats } from '../net/rt-client';
import { getProfileStats } from '../net/client';
import { onlineConfig } from '../game/netplay';
import {
  ICONS, append, avatarUrl, clear, currentEra, h, newSeed, openModal, randomTeamInEra, segmented, speciesName, svg, toast, trainerArt,
  type MenuCtx, type ModalHandle, type View,
} from './menu-common';
import { arenaById, arenaThumb, arenasForEra, ensureManifest, hasArena, portraitEl } from './menu-sprites';
import { socialRow } from './menu-socials';
import { playerLink } from './menu-playercard';
import { showPlayer } from './menu-player';
import { blockedIds, loadSocial } from './menu-social';
import { openAccountSheet } from './menu-profile';
import { applyMatchXp, levelBadge, tierBadge, tierChange } from './menu-progress';
import { getActiveTeam, getProfile, setActiveTeam } from './store';

// ───────────────────────── session (survives views and battles) ─────────────────────────

interface Session {
  client: RoomClient;
  role: 'player' | 'spectator';
  unsub: () => void;
}

let session: Session | null = null;
/** latest menu context (same object for the life of the Menu) */
let menuCtx: MenuCtx | null = null;
/** matches already handed to the battle screen */
const launched = new Set<string>();
/** result of the last online match, shown in the room until dismissed */
let lastEnd: MatchEnd | null = null;
let pendingJoin: string | null = null;
let spectatorWait = 0;

const ui: {
  screen: 'browser' | 'room';
  selected: string | null;
  sort: { key: SortKey; dir: 1 | -1 };
  f: { q: string; era: Era | 'all'; type: GameType | 'any'; party: PartySize | 0; open: boolean; hideBattle: boolean };
} = {
  screen: 'browser',
  selected: null,
  sort: { key: 'status', dir: 1 },
  f: { q: '', era: currentEra(), type: 'any', party: 0, open: false, hideBattle: false },
};

/** Deep link (?join=CODE): remembered until the online view opens. */
export function requestJoin(code: string): void {
  pendingJoin = code.trim().toUpperCase();
  ui.screen = 'room';
}

/** Menu hook: the battle screen finished an online match. */
export function noteOnlineEnd(end: MatchEnd): void {
  lastEnd = end;
  applyMatchXp(end, session?.client.lastStart?.you ?? null);
  if (session) ui.screen = 'room';
}

function myId(): string | null {
  return getProfile()?.id ?? (rtMock() ? 'me' : null);
}

function launch(start: NonNullable<RoomClient['lastStart']>, withCatchup: boolean): void {
  if (!session || !menuCtx || launched.has(start.matchId)) return;
  launched.add(start.matchId);
  lastEnd = null;
  const c = session.client;
  menuCtx.start(onlineConfig(c, start, withCatchup && c.lastCatchup ? c.lastCatchup : undefined));
}

function openSession(id: string, role: 'player' | 'spectator'): void {
  leaveSession(false);
  const client = new RoomClient(id, role);
  const unsub = client.on((msg: RoomServerMsg) => {
    if (msg.t === 'start') {
      if (role === 'player') launch(msg.start, false);
      else {
        // spectators: a late join gets a catchup right after the start; wait a moment for it
        clearTimeout(spectatorWait);
        spectatorWait = window.setTimeout(() => client.lastStart && launch(client.lastStart, true), 400);
      }
    } else if (msg.t === 'catchup' && client.lastStart) {
      clearTimeout(spectatorWait);
      launch(client.lastStart, true);
    } else if (msg.t === 'end') {
      lastEnd = msg.end;
      applyMatchXp(msg.end, client.lastStart?.you ?? null);
    }
  });
  session = { client, role, unsub };
  ui.screen = 'room';
  lastEnd = null;
}

function leaveSession(notify = true): void {
  if (!session) return;
  if (notify) session.client.send({ t: 'leave' });
  session.unsub();
  session.client.close();
  session = null;
  lastEnd = null;
}

// ───────────────────────── small bits ─────────────────────────

/** Result card: rating change + new tier (promotion / drop / placement) and the Trainer XP this match paid. */
function resultProgress(end: MatchEnd, side: 0 | 1): HTMLElement | null {
  const delta = end.ratingDelta?.[side];
  const after = end.ratings?.[side];
  const games = end.games?.[side];
  const xp = end.xp?.[side];
  const change = delta !== undefined && after !== undefined && games !== undefined ? tierChange({ rating: after - delta, games: games - 1 }, { rating: after, games }) : null;
  if (delta === undefined && !xp?.gained) return null;
  return h(
    'span',
    { class: 'on-result-prog' },
    delta !== undefined ? h('span', { class: 'on-delta' }, `${delta >= 0 ? '+' : ''}${delta} rating`) : null,
    after !== undefined && games !== undefined ? tierBadge(after, games, { showRating: true }) : null,
    change ? h('span', { class: `on-tier-change is-${change.kind}` }, change.text) : null,
    xp?.gained ? h('span', { class: 'on-xp' }, `+${xp.gained} XP`) : null,
  );
}

const TYPE_LABEL: Record<GameType, string> = { ranked: 'Ranked', casual: 'Casual', custom: 'Custom' };
const STATUS_LABEL: Record<string, string> = { waiting: 'Waiting', ready: 'Ready', battle: 'In battle', finished: 'Finished' };
const ERA_LABEL: Record<Era, string> = { old: 'Gen 1–4', new: 'Gen 5–9' };
const REASON_LABEL: Record<MatchEnd['reason'], string> = {
  ko: 'Knockout',
  forfeit: 'Forfeit',
  disconnect: 'Disconnect',
  desync: 'Desync — no result',
  disagree: 'Results disagreed — no result',
  aborted: 'Aborted',
};

function arenaName(id: string): string {
  if (id === 'random') return 'Random arena';
  const pretty = id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return hasArena(id) ? arenaById(id).name : pretty;
}

function arenaImg(id: string, cls: string): HTMLElement {
  const box = h('span', { class: `${cls} on-arena${id === 'random' ? ' is-random' : ''}` });
  if (id === 'random') {
    box.appendChild(svg(ICONS.dice, 'icon'));
    return box;
  }
  const img = h('img', { class: 'pixelated', alt: '' });
  img.addEventListener('error', () => img.remove());
  if (hasArena(id)) void arenaThumb(arenaById(id)).then((u) => u && (img.src = u));
  else img.src = `${import.meta.env.BASE_URL}arenas/${id}-backdrop.png`;
  box.appendChild(img);
  return box;
}

function eraChip(era: Era): HTMLElement {
  return h('span', { class: `on-chip on-era on-era-${era}` }, ERA_LABEL[era]);
}

function typeChip(t: GameType): HTMLElement {
  return h('span', { class: `on-chip on-type on-type-${t}` }, TYPE_LABEL[t]);
}

function statusChip(s: string): HTMLElement {
  return h('span', { class: `on-status on-status-${s}` }, h('i'), STATUS_LABEL[s] ?? s);
}

function rulesList(r: LobbyRules): HTMLElement {
  const row = (k: string, v: string) => h('li', null, h('span', null, k), h('b', null, v));
  return h(
    'ul',
    { class: 'on-rules' },
    row('Game type', TYPE_LABEL[r.type]),
    row('Side', ERA_LABEL[r.era]),
    row('Party', `${r.party}v${r.party}`),
    row('Level', `Every Pokémon at L${r.level}`),
    row('Arena', arenaName(r.arena)),
    row('Arena events', r.events ? 'On' : 'Off'),
    row('Spectators', r.spectators ? 'Allowed' : 'Off'),
    row('Visibility', r.visibility === 'public' ? 'Public' : 'Private (code only)'),
  );
}

function errorText(code: string, message: string): string {
  switch (code) {
    case 'full':
      return 'That lobby is full.';
    case 'ranked_matchmaking_only':
      return 'Ranked opponents are found by Ranked Match — you can still watch this lobby as a spectator.';
    case 'not_found':
      return 'That lobby no longer exists.';
    case 'unavailable':
      return 'You can’t join this lobby.';
    case 'spectators_off':
      return 'Spectators are turned off in this lobby.';
    case 'bad_team':
      return `Your team was rejected: ${message}`;
    case 'bad_rules':
      return `Those rules aren’t allowed: ${message}`;
    case 'rate_limited':
      return 'Slow down a little and try again.';
    default:
      return message || 'Something went wrong.';
  }
}

// ───────────────────────── host / rules dialog ─────────────────────────

/** Host a lobby (or edit rules while waiting). Ranked/casual lock everything except side and visibility. */
export function openHostDialog(initial: LobbyRules, title: string, submitLabel: string, onSubmit: (r: LobbyRules) => void): ModalHandle {
  const r: LobbyRules = { ...initial };
  const body = h('form', { class: 'on-host', novalidate: true });
  const m = openModal(title, body, { cls: 'on-host-modal', wide: true });
  const render = () => {
    const fixed = r.type !== 'custom';
    if (fixed) Object.assign(r, STANDARD_RULES);
    // visual arena picker: a thumbnail card per map of this side, plus "Random"
    const arenaGrid = h('div', { class: `arena-grid on-arena-grid${fixed ? ' is-fixed' : ''}`, role: 'radiogroup', 'aria-label': 'Arena' });
    const mark = () => {
      for (const c of Array.from(arenaGrid.querySelectorAll<HTMLElement>('.arena-card'))) c.setAttribute('aria-checked', String(c.dataset.id === r.arena));
    };
    const arenaCard = (id: string, name: string, sub: string, thumb: HTMLElement, rim = '') =>
      h(
        'button',
        {
          type: 'button',
          class: 'arena-card card',
          role: 'radio',
          'aria-checked': String(r.arena === id),
          'data-id': id,
          disabled: fixed && id !== 'random',
          style: rim ? `--rim:${rim}` : '',
          onclick: () => {
            if (fixed) return;
            r.arena = id;
            mark();
          },
        },
        h('span', { class: 'arena-thumb' }, thumb, h('span', { class: 'arena-shine' })),
        h('span', { class: 'arena-meta' }, h('span', { class: 'arena-name' }, name), h('span', { class: 'arena-sub' }, sub)),
      );
    arenaGrid.appendChild(arenaCard('random', 'Random arena', 'Picked when the battle starts', h('span', { class: 'on-arena-random' }, svg(ICONS.dice, 'icon'))));
    // ranked / casual always use a random arena: show just that card
    for (const a of fixed ? [] : arenasForEra(r.era)) {
      const img = h('img', { class: 'arena-img pixelated', alt: '', draggable: 'false', loading: 'lazy' });
      requestAnimationFrame(() => void arenaThumb(a).then((u) => u && (img.src = u)));
      arenaGrid.appendChild(arenaCard(a.id, a.name, a.subtitle, img, a.rim));
    }
    // keep the chosen map in view when the dialog opens
    requestAnimationFrame(() => arenaGrid.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' }));
    const check = (label: string, key: 'events' | 'spectators') => {
      const c = h('input', { type: 'checkbox', checked: r[key], disabled: fixed });
      c.addEventListener('change', () => {
        r[key] = c.checked;
      });
      return h('label', { class: 'check' }, c, h('span', null, label));
    };
    const field = (label: string, ctl: HTMLElement) => h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), ctl);
    body.replaceChildren(
      field(
        'Game type',
        segmented<GameType>(
          'Game type',
          [
            { value: 'casual', label: 'Casual' },
            { value: 'ranked', label: 'Ranked' },
            { value: 'custom', label: 'Custom' },
          ],
          r.type,
          (v) => {
            r.type = v;
            render();
          },
          'seg-wide',
        ),
      ),
      h('p', { class: 'muted small on-host-note' }, fixed ? 'Ranked and casual use the standard rules: 6v6, level 50, random arena, events and spectators on.' : 'Custom lobbies are unrated — set any rules you like.'),
      field(
        'Side',
        segmented<Era>(
          'Side',
          [
            { value: 'old', label: 'Gen 1–4' },
            { value: 'new', label: 'Gen 5–9' },
          ],
          r.era,
          (v) => {
            r.era = v;
            if (!arenasForEra(v).some((a) => a.id === r.arena)) r.arena = 'random';
            render();
          },
          'seg-wide',
        ),
      ),
      h(
        'div',
        { class: `on-host-grid${fixed ? ' is-fixed' : ''}` },
        field(
          'Party',
          segmented<PartySize>(
            'Party size',
            [
              { value: 6, label: '6v6' },
              { value: 3, label: '3v3' },
              { value: 1, label: '1v1' },
            ],
            r.party,
            (v) => (r.party = v),
            'seg-wide',
          ),
        ),
        field(
          'Level',
          segmented<LevelRule>(
            'Level',
            [
              { value: 50, label: 'L50' },
              { value: 100, label: 'L100' },
            ],
            r.level,
            (v) => (r.level = v),
            'seg-wide',
          ),
        ),
      ),
      field(fixed ? 'Arena · random for ranked and casual (pick Custom to choose a map)' : 'Arena', arenaGrid),
      h('div', { class: 'on-host-checks' }, check('Arena events', 'events'), check('Allow spectators', 'spectators')),
      field(
        'Visibility',
        segmented<'public' | 'private'>(
          'Visibility',
          [
            { value: 'public', label: 'Public' },
            { value: 'private', label: 'Private (code)' },
          ],
          r.visibility,
          (v) => (r.visibility = v),
          'seg-wide',
        ),
      ),
      h('div', { class: 'set-foot' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => m.close() }, 'Cancel'), h('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel)),
    );
    // disabled segmented buttons when locked
    if (fixed) for (const b of Array.from(body.querySelectorAll<HTMLButtonElement>('.on-host-grid .seg-btn'))) b.disabled = true;
  };
  body.addEventListener('submit', (e) => {
    e.preventDefault();
    m.close();
    onSubmit({ ...r });
  });
  render();
  return m;
}

// ───────────────────────── view ─────────────────────────

type SortKey = 'host' | 'type' | 'era' | 'party' | 'level' | 'arena' | 'players' | 'spectators' | 'status' | 'region';

const STATUS_ORDER: Record<string, number> = { waiting: 0, ready: 1, battle: 2, finished: 3 };

export function onlineView(ctx: MenuCtx): View {
  menuCtx = ctx;
  const el = h('div', { class: 'view view-online' });
  let dir: LobbyClient | null = null;
  const cleanups: (() => void)[] = [];

  const go = (screen: 'browser' | 'room') => {
    ui.screen = screen;
    render();
    window.scrollTo({ top: 0 });
  };

  const busy = async <T,>(btn: HTMLButtonElement | null, fn: () => Promise<T>): Promise<T> => {
    if (btn) btn.disabled = true;
    try {
      return await fn();
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  const enterById = (id: string, role: 'player' | 'spectator') => {
    openSession(id, role);
    go('room');
  };

  const doQuick = async (type: 'casual' | 'ranked', btn: HTMLButtonElement) => {
    const r = await busy(btn, () => quickMatch({ era: currentEra(), type }));
    if (!r.ok) return toast(r.status === 0 ? 'Online play is offline right now.' : r.error, 'bad');
    enterById(r.data.id, 'player');
  };

  const doJoinCode = async (code: string, btn: HTMLButtonElement | null) => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(c)) return toast('Codes are 6 letters/numbers, like K7QX2M.', 'bad');
    const r = await busy(btn, () => joinByCode(c));
    if (!r.ok) return toast(r.status === 404 ? `No open lobby with code ${c}.` : r.status === 0 ? 'Online play is offline right now.' : r.error, 'bad');
    enterById(r.data.id, 'player');
  };

  const doHost = () =>
    openHostDialog({ ...STANDARD_RULES, era: currentEra(), type: 'casual', visibility: 'public' }, 'Host a lobby', 'Create lobby', async (rules) => {
      const r = await createLobby(rules);
      if (!r.ok) return toast(r.status === 0 ? 'Online play is offline right now.' : r.error, 'bad');
      enterById(r.data.id, 'player');
    });

  // ── browser ──
  const renderBrowser = () => {
    const statsEl = h('div', { class: 'on-stats', 'aria-live': 'polite' });
    const tableBox = h('div', { class: 'on-table-box' });
    const details = h('aside', { class: 'card on-details', 'aria-label': 'Lobby details' });
    const codeIn = h('input', { class: 'input on-code-in', type: 'text', maxlength: '6', placeholder: 'CODE', 'aria-label': 'Lobby code', autocomplete: 'off', spellcheck: 'false' });
    const codeBtn = h('button', { type: 'submit', class: 'btn' }, 'Join');
    const codeForm = h('form', { class: 'on-code-form', novalidate: true }, codeIn, codeBtn);
    codeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      void doJoinCode(codeIn.value, codeBtn);
    });
    const quickBtn = h('button', { type: 'button', class: 'btn btn-primary btn-xl on-big' }, svg(ICONS.play), h('span', null, 'Quick Match', h('small', null, 'Casual')));
    quickBtn.addEventListener('click', () => void doQuick('casual', quickBtn));
    const rankedBtn = h('button', { type: 'button', class: 'btn btn-xl on-big on-ranked' }, svg(ICONS.trophy), h('span', null, 'Ranked Match', h('small', null, 'Rated')));
    rankedBtn.addEventListener('click', () => void doQuick('ranked', rankedBtn));
    const friendsCount = h('span', { class: 'on-friends-n', hidden: true });
    const friendsBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm on-friends-btn',
        title: 'Your friends and friend requests',
        onclick: () => {
          const me = getProfile();
          if (me) showPlayer(ctx, me.id, 'online');
          else openAccountSheet();
        },
      },
      'Friends',
      friendsCount,
    );
    // blocked hosts are hidden from the list; incoming requests show on the Friends button
    void loadSocial().then((d) => {
      if (!d) return;
      friendsCount.hidden = !d.incoming.length;
      friendsCount.textContent = String(d.incoming.length);
      friendsCount.setAttribute('aria-label', `${d.incoming.length} friend request${d.incoming.length === 1 ? '' : 's'}`);
      paint();
    });
    const hostBtn = h('button', { type: 'button', class: 'btn btn-xl on-big', onclick: doHost }, svg(ICONS.plus), h('span', null, 'Host a Lobby', h('small', null, 'Your rules')));

    // filters
    const f = ui.f;
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Search host…', value: f.q, 'aria-label': 'Search by host name' });
    search.addEventListener('input', () => {
      f.q = search.value;
      paint();
    });
    const sel = <T extends string | number>(label: string, value: T, opts: [T, string][], set: (v: T) => void) => {
      const s = h('select', { class: 'input on-filter', 'aria-label': label }, opts.map(([v, l]) => h('option', { value: String(v), selected: v === value }, l)));
      s.addEventListener('change', () => {
        const o = opts.find(([v]) => String(v) === s.value);
        if (o) set(o[0]);
        paint();
      });
      return s;
    };
    const eraSel = sel<Era | 'all'>('Side', f.era, [['old', 'Gen 1–4'], ['new', 'Gen 5–9'], ['all', 'All sides']], (v) => {
      f.era = v;
      dir?.setEra(v);
    });
    const typeSel = sel<GameType | 'any'>('Game type', f.type, [['any', 'Any type'], ['ranked', 'Ranked'], ['casual', 'Casual'], ['custom', 'Custom']], (v) => (f.type = v));
    const partySel = sel<PartySize | 0>('Party size', f.party, [[0, 'Any party'], [6, '6v6'], [3, '3v3'], [1, '1v1']], (v) => (f.party = v));
    const toggle = (label: string, key: 'open' | 'hideBattle') => {
      const c = h('input', { type: 'checkbox', checked: f[key] });
      c.addEventListener('change', () => {
        f[key] = c.checked;
        paint();
      });
      return h('label', { class: 'check' }, c, h('span', null, label));
    };

    el.append(
      h(
        'header',
        { class: 'view-head on-head' },
        h('div', null, h('p', { class: 'label' }, 'Online · Play with friends or anyone'), h('h1', { class: 'view-title' }, 'Server Browser'), h('p', { class: 'view-sub' }, 'Real-time PvP. Your active Team Builder lineup is your team. No sign-up — a guest profile is made for you.')),
        h('div', { class: 'on-head-side' }, statsEl, friendsBtn),
      ),
      h('div', { class: 'on-actions' }, quickBtn, rankedBtn, hostBtn, h('div', { class: 'card on-code' }, h('span', { class: 'label' }, 'Join by code'), codeForm)),
      h('div', { class: 'on-filters' }, search, eraSel, typeSel, partySel, toggle('Has open seat', 'open'), toggle('Hide in-battle', 'hideBattle')),
      h('div', { class: 'on-main' }, h('section', { class: 'card on-list' }, tableBox), details),
    );
    if (rtMock()) el.prepend(h('p', { class: 'on-mock' }, 'Demo data (pbg:rt-mock) — lobbies are fabricated.'));

    dir = new LobbyClient(f.era);
    cleanups.push(() => {
      dir?.close();
      dir = null;
    });

    const filtered = (): LobbySummary[] => {
      const q = f.q.trim().toLowerCase();
      const hidden = blockedIds(); // lobbies hosted by trainers you blocked
      const list = [...(dir?.lobbies.values() ?? [])].filter(
        (l) =>
          !hidden.has(l.host.id) &&
          (f.era === 'all' || l.rules.era === f.era) &&
          (f.type === 'any' || l.rules.type === f.type) &&
          (!f.party || l.rules.party === f.party) &&
          (!f.open || (l.players < 2 && l.status === 'waiting')) &&
          (!f.hideBattle || l.status !== 'battle') &&
          (!q || l.host.name.toLowerCase().includes(q)),
      );
      const { key, dir: d } = ui.sort;
      const val = (l: LobbySummary): string | number => {
        switch (key) {
          case 'host':
            return l.host.name.toLowerCase();
          case 'type':
            return l.rules.type;
          case 'era':
            return l.rules.era;
          case 'party':
            return l.rules.party;
          case 'level':
            return l.rules.level;
          case 'arena':
            return arenaName(l.rules.arena);
          case 'players':
            return l.players;
          case 'spectators':
            return l.spectators;
          case 'region':
            return l.region ?? 'ZZ';
          default:
            return STATUS_ORDER[l.status] * 10 + (2 - l.players);
        }
      };
      return list.sort((a, b) => {
        const x = val(a);
        const y = val(b);
        return (x < y ? -1 : x > y ? 1 : b.createdAt - a.createdAt) * d;
      });
    };

    const COLS: [SortKey, string][] = [
      ['host', 'Host'],
      ['type', 'Type'],
      ['era', 'Side'],
      ['party', 'Party'],
      ['level', 'Level'],
      ['arena', 'Arena'],
      ['players', 'Players'],
      ['spectators', 'Watching'],
      ['status', 'Status'],
      ['region', 'Region'],
    ];

    const canJoin = (l: LobbySummary) => l.players < 2 && l.status === 'waiting';
    // ranked seats are filled only by matchmaking, so 'Join' on a ranked lobby runs Ranked Match instead
    const joinDirect = (l: LobbySummary) => canJoin(l) && l.rules.type !== 'ranked';
    const canWatch = (l: LobbySummary) => l.rules.spectators;

    const paintDetails = (l: LobbySummary | undefined) => {
      details.classList.toggle('is-open', !!l);
      if (!l) {
        details.replaceChildren(h('div', { class: 'on-details-empty' }, svg(ICONS.globe, 'icon'), h('p', null, 'Select a lobby to see its rules.'), h('p', { class: 'muted small' }, 'Double-click (or press Enter) to join.')));
        return;
      }
      const hostBox = h(
        'div',
        { class: 'on-d-host' },
        h('span', { class: 'rk-avatar' }, trainerArt(avatarUrl(l.host.avatar), '')),
        h(
          'span',
          null,
          playerLink(l.host.id, l.host.name, { ctx: menuCtx, from: 'online' }, 'pc-link pc-link-strong'),
          h(
            'span',
            { class: 'on-seat-rank' },
            l.hostXp !== undefined ? levelBadge(l.hostXp, 'sm') : null,
            l.rules.type === 'ranked' && l.rating ? tierBadge(l.rating, l.hostGames ?? 0, { showRating: true }) : null,
          ),
          h('span', { class: 'on-d-socials' }),
        ),
      );
      void getProfileStats(l.host.id).then((r) => {
        if (!r.ok) return;
        const row = socialRow(r.data.profile.socials, false);
        const slot = hostBox.querySelector('.on-d-socials');
        if (row && slot) slot.replaceChildren(row);
      });
      const join: HTMLButtonElement =
        l.rules.type === 'ranked'
          ? h('button', { type: 'button', class: 'btn btn-primary', title: 'Ranked opponents are found by matchmaking', onclick: () => void doQuick('ranked', join) }, 'Find ranked match')
          : h('button', { type: 'button', class: 'btn btn-primary', disabled: !canJoin(l), onclick: () => enterById(l.id, 'player') }, 'Join');
      const watch = h('button', { type: 'button', class: 'btn', disabled: !canWatch(l), onclick: () => enterById(l.id, 'spectator') }, svg(ICONS.eye), 'Spectate');
      details.replaceChildren(
        h('button', { type: 'button', class: 'btn btn-ghost btn-icon on-d-close', 'aria-label': 'Close details', onclick: () => select(null) }, svg(ICONS.x)),
        arenaImg(l.rules.arena, 'on-d-arena'),
        h('h2', { class: 'on-d-title' }, `${l.host.name}’s lobby`),
        h('div', { class: 'on-d-chips' }, typeChip(l.rules.type), eraChip(l.rules.era), statusChip(l.status)),
        hostBox,
        rulesList(l.rules),
        h('p', { class: 'muted small' }, `${l.players}/2 players · ${l.spectators} watching${l.region ? ` · ${l.region}` : ''}`),
        h('div', { class: 'on-d-btns' }, join, watch),
      );
    };

    const select = (id: string | null) => {
      ui.selected = id;
      for (const tr of Array.from(tableBox.querySelectorAll<HTMLElement>('.on-row'))) tr.setAttribute('aria-selected', String(tr.dataset.id === id));
      paintDetails(id ? dir?.lobbies.get(id) : undefined);
    };

    const paintStats = (s: LobbyStats | null) => {
      const stat = (n: number | string, label: string) => h('span', { class: 'on-stat' }, h('b', null, String(n)), label);
      statsEl.replaceChildren(
        stat(s?.online ?? '—', s?.online === 1 ? 'player online' : 'players online'),
        stat(s?.lobbies ?? dir?.lobbies.size ?? '—', (s?.lobbies ?? dir?.lobbies.size) === 1 ? 'open lobby' : 'open lobbies'),
        stat(s?.battles ?? '—', s?.battles === 1 ? 'battle live' : 'battles live'),
      );
    };

    const paint = () => {
      if (!dir) return;
      paintStats(dir.stats);
      if (dir.status === 'offline') {
        tableBox.replaceChildren(
          h(
            'div',
            { class: 'on-empty' },
            svg(ICONS.globe, 'icon'),
            h('h3', null, 'Online play unavailable'),
            h('p', { class: 'muted' }, 'The online server can’t be reached right now. Quick Battles against the CPU still work.'),
            h('div', { class: 'on-empty-btns' }, h('button', { type: 'button', class: 'btn', onclick: () => dir?.refresh() }, 'Try again'), h('button', { type: 'button', class: 'btn btn-primary', onclick: () => ctx.go('play') }, 'Quick Battle')),
          ),
        );
        paintDetails(undefined);
        return;
      }
      if (dir.status === 'connecting' && !dir.lobbies.size) {
        tableBox.replaceChildren(h('div', { class: 'on-skel' }, Array.from({ length: 6 }, () => h('div', { class: 'on-skel-row' }))));
        return;
      }
      const rows = filtered();
      if (!rows.length) {
        tableBox.replaceChildren(
          h(
            'div',
            { class: 'on-empty' },
            h('span', { class: 'tb-empty-ball' }),
            h('h3', null, dir.lobbies.size ? 'No lobbies match your filters' : 'No open lobbies yet'),
            h('p', { class: 'muted' }, 'Host one and share the code with a friend, or hit Quick Match to be paired with the next challenger.'),
            h('div', { class: 'on-empty-btns' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: doHost }, 'Host a Lobby')),
          ),
        );
        paintDetails(undefined);
        return;
      }
      const thead = h(
        'thead',
        null,
        h(
          'tr',
          null,
          COLS.map(([k, label]) =>
            h(
              'th',
              { scope: 'col', 'aria-sort': ui.sort.key === k ? (ui.sort.dir === 1 ? 'ascending' : 'descending') : 'none', class: `on-col-${k}` },
              h(
                'button',
                {
                  type: 'button',
                  class: 'on-sort',
                  onclick: () => {
                    ui.sort = { key: k, dir: ui.sort.key === k ? ((-ui.sort.dir) as 1 | -1) : 1 };
                    paint();
                  },
                },
                label,
                ui.sort.key === k ? (ui.sort.dir === 1 ? ' ▲' : ' ▼') : '',
              ),
            ),
          ),
        ),
      );
      const tbody = h(
        'tbody',
        null,
        rows.map((l) => {
          const tr = h(
            'tr',
            {
              class: `on-row on-row-${l.status}`,
              tabindex: '0',
              'data-id': l.id,
              'aria-selected': String(ui.selected === l.id),
              onclick: () => select(l.id),
              ondblclick: () => joinDirect(l) ? enterById(l.id, 'player') : canWatch(l) && enterById(l.id, 'spectator'),
              onkeydown: (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (ui.selected === l.id) {
                    if (joinDirect(l)) enterById(l.id, 'player');
                    else if (canWatch(l)) enterById(l.id, 'spectator');
                  } else select(l.id);
                }
              },
            },
            h(
              'td',
              { class: 'on-col-host', 'data-label': 'Host' },
              h(
                'span',
                { class: 'on-host-cell' },
                h('span', { class: 'rk-avatar sm' }, trainerArt(avatarUrl(l.host.avatar), '')),
                l.hostXp !== undefined ? levelBadge(l.hostXp, 'sm') : null,
                h('span', { class: 'on-host-name' }, l.host.name),
                l.rules.type === 'ranked' && l.rating ? tierBadge(l.rating, l.hostGames ?? 0, { compact: true }) : null,
                l.rules.type === 'ranked' && l.rating ? h('span', { class: 'on-rating' }, String(l.rating)) : null,
              ),
            ),
            h('td', { class: 'on-col-type', 'data-label': 'Type' }, typeChip(l.rules.type)),
            h('td', { class: 'on-col-era', 'data-label': 'Side' }, eraChip(l.rules.era)),
            h('td', { class: 'on-col-party', 'data-label': 'Party' }, `${l.rules.party}v${l.rules.party}`),
            h('td', { class: 'on-col-level', 'data-label': 'Level' }, `L${l.rules.level}`),
            h('td', { class: 'on-col-arena', 'data-label': 'Arena' }, h('span', { class: 'on-arena-cell' }, arenaImg(l.rules.arena, 'on-arena-thumb'), h('span', null, arenaName(l.rules.arena)))),
            h('td', { class: 'on-col-players', 'data-label': 'Players' }, h('b', null, `${l.players}/2`)),
            h('td', { class: 'on-col-spectators', 'data-label': 'Watching' }, l.rules.spectators ? String(l.spectators) : '—'),
            h('td', { class: 'on-col-status', 'data-label': 'Status' }, statusChip(l.status)),
            h('td', { class: 'on-col-region', 'data-label': 'Region' }, l.region ?? '—'),
          );
          return tr;
        }),
      );
      const hadFocus = tableBox.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : null;
      tableBox.replaceChildren(h('table', { class: 'on-table' }, thead, tbody));
      if (hadFocus) tableBox.querySelector<HTMLElement>(`.on-row[data-id="${CSS.escape(hadFocus)}"]`)?.focus({ preventScroll: true });
      if (ui.selected && !dir.lobbies.has(ui.selected)) ui.selected = null;
      paintDetails(ui.selected ? dir.lobbies.get(ui.selected) : undefined);
    };
    cleanups.push(dir.on(paint));
    paint();
    void ensureManifest();
  };

  // ── room ──
  const renderRoom = () => {
    const s = session;
    if (!s) {
      go('browser');
      return;
    }
    const c = s.client;
    const errBox = h('p', { class: 'on-error', role: 'alert' });
    const box = h('div', { class: 'on-room' }, h('div', { class: 'on-skel' }, h('div', { class: 'on-skel-row' }), h('div', { class: 'on-skel-row' })));
    el.append(errBox, box);
    let teamSent = false;

    const sendTeam = () => {
      const team = getActiveTeam();
      if (!team.length || s.role !== 'player') return;
      teamSent = true; // before send: the reply may arrive synchronously
      c.send({ t: 'team', team });
    };

    const seat = (p: RoomPlayer | undefined, side: 0 | 1, room: RoomState) => {
      if (!p) {
        return h(
          'div',
          { class: `card on-seat on-seat-${side} is-empty` },
          h('span', { class: 'on-seat-wait' }, h('span', { class: 'tb-empty-ball' })),
          h('strong', null, 'Waiting for a challenger…'),
          h('p', { class: 'muted small' }, 'Share the code or invite link.'),
        );
      }
      const me = p.profile.id === myId();
      const party = room.rules.party;
      return h(
        'div',
        { class: `card on-seat on-seat-${side}${me ? ' is-me' : ''}${p.ready ? ' is-ready' : ''}` },
        h('span', { class: 'on-seat-art' }, trainerArt(avatarUrl(p.profile.avatar), p.profile.name)),
        h(
          'span',
          { class: 'on-seat-name' },
          h('i', { class: `on-dot${p.connected ? ' is-on' : ''}`, title: p.connected ? 'Connected' : 'Disconnected' }),
          playerLink(p.profile.id, p.profile.name, { inRoom: true }, 'pc-link pc-link-strong'),
          me ? h('span', { class: 'tag' }, 'You') : null,
          p.profile.id === room.hostId ? h('span', { class: 'tag' }, 'Host') : null,
        ),
        p.xp !== undefined || p.rating
          ? h(
              'span',
              { class: 'on-seat-rank' },
              p.xp !== undefined ? levelBadge(p.xp) : null,
              p.rating ? tierBadge(p.rating, p.games ?? 0) : null,
              p.rating ? h('span', { class: 'on-rating' }, `${p.rating} rating`) : null,
            )
          : null,
        h('span', { class: `on-ready${p.ready ? ' is-ready' : ''}` }, p.ready ? 'Ready' : 'Not ready'),
        h(
          'span',
          { class: 'on-preview' },
          p.preview.length
            ? p.preview.slice(0, party).map((id) => h('span', { class: 'on-mon', title: speciesName(id) }, portraitEl(id, 34, speciesName(id).slice(0, 2))))
            : h('span', { class: 'muted small' }, 'Choosing a team…'),
        ),
      );
    };

    const paintRoom = () => {
      const room = c.state;
      if (!room) return;
      const me = room.players.find((p) => p.profile.id === myId());
      const isHost = room.hostId === myId();
      const hostName = room.players.find((p) => p.profile.id === room.hostId)?.profile.name ?? 'Host';
      const team = getActiveTeam();
      const invite = `${location.origin}${location.pathname}?join=${room.code}`;
      const copy = async (text: string, what: string) => {
        try {
          await navigator.clipboard.writeText(text);
          toast(`${what} copied.`, 'good');
        } catch {
          toast(text);
        }
      };
      const readyBtn = h(
        'button',
        {
          type: 'button',
          class: `btn btn-xl ${me?.ready ? '' : 'btn-primary'} on-ready-btn`,
          disabled: !me || !team.length || room.status === 'battle',
          onclick: () => {
            if (!teamSent) sendTeam();
            c.send({ t: 'ready', ready: !me?.ready });
          },
        },
        me?.ready ? 'Not ready' : 'Ready!',
      );
      const end = lastEnd;
      const mySide = me?.side ?? null;
      const result = end
        ? h(
            'section',
            { class: `card on-result${end.winner === null ? ' is-void' : end.winner === mySide ? ' is-win' : mySide !== null ? ' is-loss' : ''}` },
            h(
              'strong',
              { class: 'on-result-title' },
              end.winner === null ? 'No result' : mySide === null ? `${room.players.find((p) => p.side === end.winner)?.profile.name ?? 'Side ' + (end.winner + 1)} wins` : end.winner === mySide ? 'Victory!' : 'Defeat',
            ),
            h('span', null, REASON_LABEL[end.reason], end.recorded ? ' · result recorded' : ' · not recorded'),
            mySide !== null ? resultProgress(end, mySide) : null,
            h(
              'div',
              { class: 'on-result-btns' },
              s.role === 'player' ? h('button', { type: 'button', class: 'btn btn-primary', onclick: () => c.send({ t: 'rematch' }) }, 'Rematch') : null,
              h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => ((lastEnd = null), paintRoom()) }, 'Dismiss'),
            ),
          )
        : null;

      clear(box);
      append(box, [
        h(
          'header',
          { class: 'on-room-head' },
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => (leaveSession(), go('browser')) }, '‹ Leave'),
          h('div', { class: 'on-room-title' }, h('p', { class: 'label' }, s.role === 'spectator' ? 'Spectating' : 'Lobby'), h('h1', { class: 'view-title' }, isHost ? 'Your lobby' : `${hostName}’s lobby`)),
          h('div', { class: 'on-d-chips' }, typeChip(room.rules.type), eraChip(room.rules.era), statusChip(room.status), h('span', { class: 'on-chip' }, `👁 ${room.spectators}`)),
        ),
        result,
        s.role === 'spectator' ? h('p', { class: 'on-spec-note card' }, 'You’re spectating — the battle opens automatically when it starts.') : null,
        h(
          'div',
          { class: 'on-vs' },
          seat(room.players.find((p) => p.side === 0), 0, room),
          h('span', { class: 'on-vs-badge display', 'aria-hidden': 'true' }, 'VS'),
          seat(room.players.find((p) => p.side === 1), 1, room),
        ),
        s.role === 'player'
          ? h(
              'section',
              { class: 'card on-you' },
              h('div', { class: 'on-you-text' }, h('span', { class: 'label' }, `Your team · first ${room.rules.party} at L${room.rules.level}`), team.length ? h('span', { class: 'on-preview' }, team.slice(0, room.rules.party).map((m) => h('span', { class: 'on-mon', title: speciesName(m.species) }, portraitEl(m.species, 34, speciesName(m.species).slice(0, 2))))) : h('span', { class: 'on-warn' }, 'Your active team is empty.'), h('span', { class: 'on-team-btns' }, team.length ? null : h('button', { type: 'button', class: 'btn btn-sm', onclick: async () => { setActiveTeam(await randomTeamInEra(newSeed(), 6)); teamSent = false; sendTeam(); paintRoom(); } }, 'Use a random six'), h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => ctx.go('teams') }, team.length ? 'Change team in Team Builder' : 'Build a team'))),
              readyBtn,
            )
          : null,
        h(
          'div',
          { class: 'on-room-grid' },
          h(
            'section',
            { class: 'card on-share' },
            h('span', { class: 'label' }, 'Lobby code'),
            h('code', { class: 'on-code-big', tabindex: '0' }, room.code),
            h('div', { class: 'on-share-btns' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => void copy(room.code, 'Code') }, 'Copy code'), h('button', { type: 'button', class: 'btn btn-sm', onclick: () => void copy(invite, 'Invite link') }, 'Copy invite link')),
            h('p', { class: 'muted small' }, room.rules.visibility === 'private' ? 'Private lobby — only people with the code can join.' : 'Public lobby — listed in the server browser.'),
          ),
          h(
            'section',
            { class: 'card on-room-rules' },
            h('header', { class: 'panel-head' }, h('span', { class: 'label' }, 'Rules'), isHost && room.status === 'waiting' ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => openHostDialog(room.rules, 'Edit rules', 'Save rules', (rules) => c.send({ t: 'rules', rules })) }, 'Edit rules') : null),
            rulesList(room.rules),
          ),
        ),
      ]);
    };

    const onMsg = (msg: RoomServerMsg) => {
      if (msg.t === 'room') {
        if (!teamSent && s.role === 'player' && msg.room.players.some((p) => p.profile.id === myId())) sendTeam();
        errBox.textContent = '';
        paintRoom();
      } else if (msg.t === 'error') {
        errBox.textContent = errorText(msg.code, msg.message);
        if (msg.code === 'not_found' || msg.code === 'full' || msg.code === 'spectators_off' || msg.code === 'ranked_matchmaking_only' || msg.code === 'unavailable') {
          leaveSession(false);
          toast(errorText(msg.code, msg.message), 'bad');
          go('browser');
        }
      } else if (msg.t === 'end') paintRoom();
    };
    cleanups.push(c.on(onMsg));
    if (c.state) {
      if (!teamSent && s.role === 'player') sendTeam();
      paintRoom();
    }
    void ensureManifest().then(() => c.state && paintRoom());
  };

  function render(): void {
    for (const f of cleanups.splice(0)) f();
    clear(el);
    if (pendingJoin) {
      const code = pendingJoin;
      pendingJoin = null;
      ui.screen = 'browser';
      renderBrowser();
      void doJoinCode(code, null);
      return;
    }
    if (ui.screen === 'room' && session) renderRoom();
    else {
      ui.screen = 'browser';
      renderBrowser();
    }
  }

  render();

  return {
    el,
    hint: [
      ['↑↓', 'Browse'],
      ['Enter', 'Select / join'],
      ['Esc', 'Back'],
    ],
    onEscape() {
      if (ui.screen === 'room' && session) {
        if (session.client.state?.status === 'battle') return true;
        leaveSession();
        go('browser');
        return true;
      }
      return false;
    },
    // NOTE: never close the RoomClient here — the battle screen keeps using it during a match.
    destroy() {
      for (const f of cleanups.splice(0)) f();
    },
  };
}
