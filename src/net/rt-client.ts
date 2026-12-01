// Online play client (contract: src/net/rt-types.ts, docs/online-play.md).
// - tickets for WebSocket URLs (guests get a profile automatically, no sign-up)
// - LobbyClient: live server-browser directory (socket, falls back to polling GET /api/rt/lobbies every 5 s)
// - RoomClient: one lobby + its match; implements RoomLink so the battle screen can keep using it
// - HTTP helpers: createLobby, joinByCode, quickMatch, PvP boards
// A local fake backend (localStorage 'pbg:rt-mock' = '1') fabricates lobbies and an opponent for UI work.

import type { Era } from '../data/era';
import type {
  CreateLobbyReq, JoinLobbyRes, LobbyClientMsg, LobbyRules, LobbyServerMsg, LobbySummary, MatchEnd, MatchStart,
  PvpLeaderboardRes, PvpProfileRes, QuickMatchReq, RoomClientMsg, RoomLink, RoomRole, RoomServerMsg, RoomState,
  RtTicketRes,
} from './rt-types';
import { STANDARD_RULES } from './rt-types';
import { API_BASE, apiRequest, ensureGuestProfile, type ApiResult } from './client';
import { getProfile } from '../ui/store';
import type { PokemonSet } from '../types';
import type { InputFrame } from '../sim/battle';

// ───────────────────────── mock switch ─────────────────────────

export function rtMock(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem('pbg:rt-mock') === '1';
  } catch {
    return false;
  }
}

// ───────────────────────── tickets ─────────────────────────

/** Short-lived ticket for a WebSocket URL. Creates a guest profile first if this device has none. */
export async function getTicket(): Promise<ApiResult<RtTicketRes>> {
  if (rtMock()) return { ok: true, data: { ticket: 'mock', expiresAt: Date.now() + 60_000 } };
  if (!getProfile() && !(await ensureGuestProfile())) return { ok: false, status: 0, error: 'Online play is offline.' };
  return apiRequest<RtTicketRes>('POST', '/rt/ticket', {}, 'required', 6000);
}

function wsUrl(path: string, params: Record<string, string>): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}${API_BASE}${path}?${new URLSearchParams(params).toString()}`;
}

// ───────────────────────── HTTP helpers ─────────────────────────

async function authed<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  if (!getProfile() && !(await ensureGuestProfile())) return { ok: false, status: 0, error: 'Online play is offline.' };
  return apiRequest<T>(method, path, body, 'required');
}

export function createLobby(rules: LobbyRules): Promise<ApiResult<JoinLobbyRes>> {
  if (rtMock()) return Promise.resolve({ ok: true, data: mock.create(rules) });
  return authed('POST', '/rt/lobbies', { rules } satisfies CreateLobbyReq);
}

export function joinByCode(code: string): Promise<ApiResult<JoinLobbyRes>> {
  const c = code.trim().toUpperCase();
  if (rtMock()) return Promise.resolve(mock.byCode(c));
  return authed('GET', `/rt/lobbies/code/${encodeURIComponent(c)}`);
}

export function quickMatch(req: QuickMatchReq): Promise<ApiResult<JoinLobbyRes>> {
  if (rtMock()) return Promise.resolve({ ok: true, data: mock.create({ ...STANDARD_RULES, era: req.era, type: req.type ?? 'casual', visibility: 'public' }) });
  return authed('POST', '/rt/quick', req);
}

export function listLobbies(era: Era): Promise<ApiResult<LobbySummary[]>> {
  if (rtMock()) return Promise.resolve({ ok: true, data: mock.list().filter((l) => l.rules.era === era) });
  return apiRequest('GET', `/rt/lobbies?era=${era}`, undefined, 'optional', 6000);
}

export function getPvpLeaderboard(era: Era, limit = 50): Promise<ApiResult<PvpLeaderboardRes>> {
  return apiRequest('GET', `/pvp/leaderboard?era=${era}&limit=${limit}`, undefined, 'optional');
}

export function getPvpProfile(id: string): Promise<ApiResult<PvpProfileRes>> {
  return apiRequest('GET', `/pvp/profile/${encodeURIComponent(id)}`);
}

// ───────────────────────── lobby directory ─────────────────────────

export interface LobbyStats {
  online: number;
  lobbies: number;
  battles: number;
}

export type DirectoryStatus = 'connecting' | 'live' | 'polling' | 'offline';

/** Live list of lobbies for an era ('all' = both). Call close() when the browser view goes away. */
export class LobbyClient {
  readonly lobbies = new Map<string, LobbySummary>();
  stats: LobbyStats | null = null;
  status: DirectoryStatus = 'connecting';
  private era: Era | 'all';
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private closed = false;
  private backoff = 1000;
  private failures = 0;
  private pollTimer = 0;
  private retryTimer = 0;
  private mockTimer = 0;

  constructor(era: Era | 'all') {
    this.era = era;
    void this.connect();
  }

  on(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setEra(era: Era | 'all'): void {
    if (era === this.era) return;
    this.era = era;
    this.lobbies.clear();
    if (this.ws?.readyState === WebSocket.OPEN) this.send({ t: 'sub', era });
    else if (this.status === 'polling' || rtMock()) void this.poll();
    this.emit();
  }

  /** Force a refresh (Retry button). */
  refresh(): void {
    if (this.status === 'offline' || this.status === 'polling') {
      this.failures = 0;
      clearTimeout(this.retryTimer);
      void this.connect();
    }
  }

  close(): void {
    this.closed = true;
    clearInterval(this.pollTimer);
    clearTimeout(this.retryTimer);
    clearInterval(this.mockTimer);
    this.ws?.close();
    this.ws = null;
    this.listeners.clear();
  }

  private send(msg: LobbyClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private async connect(): Promise<void> {
    if (this.closed) return;
    if (rtMock()) {
      this.status = 'live';
      await this.poll();
      clearInterval(this.mockTimer);
      this.mockTimer = window.setInterval(() => {
        mock.churn();
        void this.poll();
      }, 4000);
      return;
    }
    this.status = this.lobbies.size ? this.status : 'connecting';
    this.emit();
    const t = await getTicket();
    if (this.closed) return;
    if (!t.ok) return this.socketFailed();
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl('/rt/lobby', { ticket: t.data.ticket }));
    } catch {
      return this.socketFailed();
    }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.failures = 0;
      this.backoff = 1000;
      this.status = 'live';
      clearInterval(this.pollTimer);
      this.send({ t: 'sub', era: this.era });
      this.emit();
    };
    ws.onmessage = (ev) => {
      let msg: LobbyServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as LobbyServerMsg;
      } catch {
        return;
      }
      this.apply(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws === ws) this.ws = null;
      if (this.closed) return;
      // 4001 = replaced: this profile opened more lobby sockets (other tabs) than the server keeps; poll instead of
      // reconnecting at once, which would only push another tab's socket out
      if (!opened || ev.code === 4001) return this.socketFailed();
      // dropped after working: reconnect with backoff
      this.retryTimer = window.setTimeout(() => void this.connect(), this.backoff);
      this.backoff = Math.min(15_000, this.backoff * 2);
    };
  }

  /** Socket unavailable: poll over HTTP every 5 s and retry the socket every 30 s. */
  private socketFailed(): void {
    if (this.closed) return;
    this.failures++;
    clearInterval(this.pollTimer);
    void this.poll();
    this.pollTimer = window.setInterval(() => void this.poll(), 5000);
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      clearInterval(this.pollTimer);
      void this.connect();
    }, this.failures > 3 ? 60_000 : 30_000);
  }

  private async poll(): Promise<void> {
    const eras: Era[] = this.era === 'all' ? ['old', 'new'] : [this.era];
    const res = await Promise.all(eras.map((e) => listLobbies(e)));
    if (this.closed) return;
    if (res.every((r) => !r.ok)) {
      this.status = 'offline';
      this.emit();
      return;
    }
    if (!rtMock()) this.status = 'polling';
    this.lobbies.clear();
    for (const r of res) if (r.ok) for (const l of r.data) this.lobbies.set(l.id, l);
    if (rtMock()) this.stats = mock.stats();
    else {
      const all = [...this.lobbies.values()];
      this.stats = { online: this.stats?.online ?? 0, lobbies: all.length, battles: all.filter((l) => l.status === 'battle').length };
    }
    this.emit();
  }

  private apply(msg: LobbyServerMsg): void {
    switch (msg.t) {
      case 'list':
        this.lobbies.clear();
        for (const l of msg.lobbies) this.lobbies.set(l.id, l);
        break;
      case 'upsert':
        this.lobbies.set(msg.lobby.id, msg.lobby);
        break;
      case 'remove':
        this.lobbies.delete(msg.id);
        break;
      case 'stats':
        this.stats = { online: msg.online, lobbies: msg.lobbies, battles: msg.battles };
        break;
      case 'pong':
        return;
    }
    this.emit();
  }
}

// ───────────────────────── room ─────────────────────────

/**
 * One lobby room + its match. Implements RoomLink for the battle driver; survives the menu → battle hand-off
 * (only close() it when the player leaves). Reconnects with a fresh ticket if the socket drops.
 */
export class RoomClient implements RoomLink {
  readonly id: string;
  readonly role: RoomRole;
  rtt = 0;
  connected = false;
  state: RoomState | null = null;
  lastStart: MatchStart | null = null;
  lastCatchup: { logs: [InputFrame[], InputFrame[]]; upto: [number, number] } | null = null;
  lastEnd: MatchEnd | null = null;
  private ws: WebSocket | null = null;
  private handlers = new Set<(msg: RoomServerMsg) => void>();
  private outbox: RoomClientMsg[] = [];
  private closed = false;
  private backoff = 800;
  private pingTimer = 0;
  private retryTimer = 0;
  private mockRoom: MockRoom | null = null;

  constructor(id: string, role: RoomRole = 'player') {
    this.id = id;
    this.role = role;
    void this.connect();
  }

  on(handler: (msg: RoomServerMsg) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  send(msg: RoomClientMsg): void {
    if (this.mockRoom) {
      this.mockRoom.recv(msg);
      return;
    }
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else if (msg.t !== 'ping' && msg.t !== 'in' && msg.t !== 'hash') this.outbox.push(msg); // inputs resend via catchup
  }

  close(): void {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    this.mockRoom?.stop();
    this.ws?.close();
    this.ws = null;
    this.connected = false;
    this.handlers.clear();
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /** @internal also used by the mock */
  dispatch(msg: RoomServerMsg): void {
    switch (msg.t) {
      case 'room':
        this.state = msg.room;
        break;
      case 'start':
        this.lastStart = msg.start;
        this.lastEnd = null;
        this.lastCatchup = null;
        break;
      case 'catchup':
        this.lastCatchup = { logs: msg.logs, upto: msg.upto };
        break;
      case 'end':
        this.lastEnd = msg.end;
        break;
      case 'pong':
        this.rtt = Math.max(0, performance.now() - msg.ts);
        break;
    }
    for (const fn of [...this.handlers]) {
      try {
        fn(msg);
      } catch (err) {
        console.error('[rt] room handler failed', err);
      }
    }
  }

  private async connect(): Promise<void> {
    if (this.closed) return;
    if (rtMock()) {
      this.mockRoom = new MockRoom(this);
      this.connected = true;
      return;
    }
    const t = await getTicket();
    if (this.closed) return;
    if (!t.ok) {
      this.dispatch({ t: 'error', code: 'server_error', message: t.status === 0 ? 'Online play is offline.' : t.error });
      return this.retry();
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl(`/rt/room/${encodeURIComponent(this.id)}`, { ticket: t.data.ticket, role: this.role }));
    } catch {
      return this.retry();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.backoff = 800;
      for (const m of this.outbox.splice(0)) ws.send(JSON.stringify(m));
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 2000);
      this.send({ t: 'ping', ts: performance.now() });
    };
    ws.onmessage = (ev) => {
      try {
        this.dispatch(JSON.parse(String(ev.data)) as RoomServerMsg);
      } catch {
        /* ignore malformed */
      }
    };
    ws.onclose = (ev) => {
      if (this.ws === ws) this.ws = null;
      this.connected = false;
      clearInterval(this.pingTimer);
      if (this.closed) return;
      // 4xxx close codes = the server refused us for good (not found / full / bad ticket handled via 'error')
      if (ev.code >= 4400 && ev.code < 4500) return;
      this.retry();
    };
  }

  private retry(): void {
    if (this.closed) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => void this.connect(), this.backoff);
    this.backoff = Math.min(10_000, this.backoff * 2);
  }
}

// ───────────────────────── fake backend (UI work only) ─────────────────────────

const MOCK_NAMES = ['Kai', 'Mira', 'Ashley', 'Ren', 'Juno', 'Toby', 'Sol', 'Iris', 'Hana', 'Leo', 'Nova', 'Zed', 'Pip', 'Ada'];
const MOCK_AVATARS = ['ethan', 'lyra', 'red', 'may', 'dawn', 'hilbert', 'hilda', 'nate', 'rosa', 'calem', 'serena', 'victor', 'gloria', 'lucas'];
const MOCK_REGIONS = ['US', 'GB', 'DE', 'BR', 'JP', 'FR', 'CA', 'AU', 'JM', 'MX'];
const MOCK_ARENAS: Record<Era, string[]> = {
  old: ['cerulean-cave', 'mt-silver', 'indigo-plateau', 'cinnabar-volcano', 'pewter-gym', 'spear-pillar'],
  new: ['wyndon-stadium', 'ns-castle', 'area-zero', 'battle-tree', 'prism-tower', 'nimbasa-gym'],
};
const MOCK_TEAMS: PokemonSet[][] = [
  ['garchomp', 'gengar', 'scizor', 'rotomwash', 'tyranitar', 'togekiss'],
  ['dragapult', 'kingambit', 'greninja', 'corviknight', 'volcarona', 'toxapex'],
].map((ids) => ids.map((species) => ({ species, level: 50, ability: '', moves: ['tackle', 'protect', 'bodyslam', 'rest'] })));

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

const mock = (() => {
  const lobbies = new Map<string, LobbySummary & { code: string }>();
  const fake = (i: number): LobbySummary & { code: string } => {
    const era: Era = i % 3 === 0 ? 'new' : 'old';
    const type = (['ranked', 'casual', 'custom'] as const)[i % 3];
    const custom = type === 'custom';
    const status = pick(['waiting', 'waiting', 'ready', 'battle'] as const);
    return {
      id: `mock-${i}-${Math.random().toString(36).slice(2, 6)}`,
      code: code6(),
      host: { id: `h${i}`, name: MOCK_NAMES[i % MOCK_NAMES.length], avatar: MOCK_AVATARS[i % MOCK_AVATARS.length] },
      rules: {
        era,
        type,
        party: custom ? pick([6, 3, 1] as const) : 6,
        level: custom ? pick([50, 100] as const) : 50,
        arena: custom ? pick(MOCK_ARENAS[era]) : 'random',
        events: custom ? Math.random() > 0.3 : true,
        visibility: 'public',
        spectators: custom ? Math.random() > 0.2 : true,
      },
      players: status === 'waiting' ? 1 : 2,
      spectators: status === 'battle' ? Math.floor(Math.random() * 9) : Math.floor(Math.random() * 3),
      status,
      region: pick(MOCK_REGIONS),
      rating: type === 'ranked' ? 900 + Math.floor(Math.random() * 900) : undefined,
      hostGames: type === 'ranked' ? Math.floor(Math.random() * 40) : undefined,
      hostXp: Math.floor(Math.random() * 30000),
      createdAt: Date.now() - i * 41_000,
    };
  };
  for (let i = 0; i < 16; i++) {
    const l = fake(i);
    lobbies.set(l.id, l);
  }
  let seq = 100;
  return {
    list: () => [...lobbies.values()].filter((l) => l.rules.visibility === 'public'),
    stats: (): LobbyStats => ({
      online: 40 + Math.floor(Math.random() * 30),
      lobbies: lobbies.size,
      battles: [...lobbies.values()].filter((l) => l.status === 'battle').length,
    }),
    churn: () => {
      const all = [...lobbies.values()];
      const l = pick(all);
      if (l && !l.id.startsWith('mine-')) {
        if (Math.random() < 0.3) lobbies.delete(l.id);
        else l.status = pick(['waiting', 'ready', 'battle'] as const);
      }
      if (lobbies.size < 14) {
        const n = fake(seq++);
        lobbies.set(n.id, n);
      }
    },
    create: (rules: LobbyRules): JoinLobbyRes => {
      const me = getProfile();
      const l: LobbySummary & { code: string } = {
        id: `mine-${seq++}`,
        code: code6(),
        host: { id: me?.id ?? 'me', name: me?.name ?? 'You', avatar: me?.avatar ?? 'ethan' },
        rules,
        players: 1,
        spectators: 0,
        status: 'waiting',
        region: 'JM',
        createdAt: Date.now(),
      };
      lobbies.set(l.id, l);
      return { id: l.id, code: l.code };
    },
    byCode: (c: string): ApiResult<JoinLobbyRes> => {
      const l = [...lobbies.values()].find((x) => x.code === c);
      return l ? { ok: true, data: { id: l.id, code: l.code } } : { ok: false, status: 404, error: 'No open lobby with that code.' };
    },
    get: (id: string) => lobbies.get(id),
  };
})();

/** Simulates the room server: you are side 0 (or a spectator); a fake opponent joins, submits a team and readies. */
class MockRoom {
  private timers: number[] = [];
  private room: RoomState;
  private myTeam: PokemonSet[] = [];

  constructor(private client: RoomClient) {
    const l = mock.get(client.id);
    const me = getProfile();
    const meP = { id: me?.id ?? 'me', name: me?.name ?? 'You', avatar: me?.avatar ?? 'ethan' };
    const host = l?.host ?? meP;
    const iAmHost = host.id === meP.id;
    const ranked = (l?.rules.type ?? 'casual') === 'ranked';
    // progression: my XP from the stored profile; ranked seats get a rating + ranked games (mine sits just under Gold)
    const mine = { xp: me?.xp ?? 0, ...(ranked ? { rating: 1092, games: 7 } : {}) };
    const hostProg = { xp: l?.hostXp ?? 4200, ...(ranked ? { rating: l?.rating ?? 1000, games: l?.hostGames ?? 0 } : {}) };
    this.room = {
      id: client.id,
      code: l?.code ?? code6(),
      hostId: host.id,
      rules: l?.rules ?? { ...STANDARD_RULES, era: 'old', type: 'casual', visibility: 'public' },
      status: 'waiting',
      players:
        client.role === 'spectator'
          ? [
              { side: 0, profile: host, ready: true, connected: true, preview: MOCK_TEAMS[0].map((s) => s.species), ...hostProg },
              { side: 1, profile: { id: 'opp', name: 'Mira', avatar: 'lyra' }, ready: false, connected: true, preview: [], xp: 900 },
            ]
          : iAmHost
            ? [{ side: 0, profile: meP, ready: false, connected: true, preview: [], ...mine }]
            : [
                { side: 0, profile: host, ready: false, connected: true, preview: MOCK_TEAMS[0].map((s) => s.species), ...hostProg },
                { side: 1, profile: meP, ready: false, connected: true, preview: [], ...mine },
              ],
      spectators: l?.spectators ?? 0,
    };
    this.later(150, () => this.push());
    if (iAmHost && client.role === 'player') {
      this.later(2500, () => {
        this.room.players.push({
          side: 1,
          profile: { id: 'opp', name: pick(MOCK_NAMES), avatar: pick(MOCK_AVATARS) },
          ready: false,
          connected: true,
          preview: [],
          xp: 2600,
          ...(this.room.rules.type === 'ranked' ? { rating: 1130, games: 12 } : {}),
        });
        this.push();
      });
      this.later(4000, () => {
        this.room.players[1].preview = MOCK_TEAMS[1].map((s) => s.species);
        this.push();
      });
      this.later(5500, () => {
        this.room.players[1].ready = true;
        this.push();
        this.maybeStart();
      });
    } else if (client.role === 'player') {
      this.later(3000, () => {
        this.room.players[0].ready = true;
        this.push();
        this.maybeStart();
      });
    }
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private push(): void {
    const snap = structuredClone(this.room);
    // like a real socket: deliver asynchronously
    this.later(20, () => this.client.dispatch({ t: 'room', room: snap }));
  }

  private mySide(): 0 | 1 {
    const me = getProfile()?.id ?? 'me';
    return (this.room.players.find((p) => p.profile.id === me)?.side ?? 0) as 0 | 1;
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t);
  }

  private maybeStart(): void {
    if (this.room.status === 'waiting' && this.room.players.length === 2 && this.room.players.every((p) => p.ready)) {
      this.room.status = 'ready';
      this.later(900, () => this.start());
    }
  }

  recv(msg: RoomClientMsg): void {
    const side = this.mySide();
    const me = this.room.players.find((p) => p.side === side);
    switch (msg.t) {
      case 'ping':
        this.later(40 + Math.random() * 40, () => this.client.dispatch({ t: 'pong', ts: msg.ts }));
        return;
      case 'team':
        if (!msg.team.length) {
          this.client.dispatch({ t: 'error', code: 'bad_team', message: 'Your team is empty.' });
          return;
        }
        this.myTeam = msg.team;
        if (me) me.preview = msg.team.slice(0, this.room.rules.party).map((s) => s.species);
        this.push();
        return;
      case 'ready':
        if (me) me.ready = msg.ready;
        this.push();
        this.maybeStart();
        return;
      case 'rules':
        this.room.rules = msg.rules;
        for (const p of this.room.players) p.ready = false;
        this.push();
        return;
      case 'in':
        // the fake opponent never presses anything: acknowledge its side so lockstep keeps stepping
        this.client.dispatch({ t: 'in', side: (1 - side) as 0 | 1, b: { upto: msg.b.upto, f: [] } });
        return;
      case 'over':
      case 'forfeit': {
        this.room.status = 'finished';
        const winner = msg.t === 'over' ? msg.winner : ((1 - side) as 0 | 1);
        const ranked = this.room.rules.type === 'ranked';
        const bySide = (s: 0 | 1) => this.room.players.find((p) => p.side === s);
        const delta: [number, number] = winner === 0 ? [12, -12] : [-12, 12];
        const xpGain: [number, number] = winner === 0 ? [80, msg.t === 'over' ? 25 : 0] : [msg.t === 'over' ? 25 : 0, 80];
        const xpOf = (s: 0 | 1) => ({ gained: xpGain[s], total: (bySide(s)?.xp ?? 0) + xpGain[s] });
        this.client.dispatch({
          t: 'end',
          end: {
            matchId: this.room.matchId ?? 'mock',
            winner,
            reason: msg.t === 'over' ? 'ko' : 'forfeit',
            recorded: true,
            ...(ranked
              ? {
                  ratingDelta: delta,
                  ratings: [(bySide(0)?.rating ?? 1000) + delta[0], (bySide(1)?.rating ?? 1000) + delta[1]] as [number, number],
                  games: [(bySide(0)?.games ?? 0) + 1, (bySide(1)?.games ?? 0) + 1] as [number, number],
                }
              : {}),
            xp: [xpOf(0), xpOf(1)],
          },
        });
        for (const s of [0, 1] as const) {
          const p = bySide(s);
          if (!p) continue;
          p.xp = xpOf(s).total;
          if (ranked) {
            p.rating = (p.rating ?? 1000) + delta[s];
            p.games = (p.games ?? 0) + 1;
          }
        }
        this.room.status = 'waiting';
        for (const p of this.room.players) p.ready = false;
        this.push();
        return;
      }
      case 'rematch':
        // the fake opponent always accepts
        for (const p of this.room.players) p.ready = true;
        this.push();
        this.maybeStart();
        return;
      default:
        return;
    }
  }

  private start(): void {
    const r = this.room;
    r.status = 'battle';
    r.matchId = `m-${Date.now()}`;
    this.push();
    const n = r.rules.party;
    const lvl = (t: PokemonSet[]) => t.slice(0, n).map((s) => ({ ...s, level: r.rules.level }));
    const side = this.mySide();
    const mine = lvl(this.myTeam.length ? this.myTeam : MOCK_TEAMS[0]);
    const theirs = lvl(MOCK_TEAMS[1]);
    const p0 = r.players.find((p) => p.side === 0)!.profile;
    const p1 = r.players.find((p) => p.side === 1)?.profile ?? { id: 'opp', name: 'Mira', avatar: 'lyra' };
    this.client.dispatch({
      t: 'start',
      start: {
        matchId: r.matchId,
        seed: (Math.random() * 0xffffffff) >>> 0,
        arena: r.rules.arena === 'random' ? pick(MOCK_ARENAS[r.rules.era]) : r.rules.arena,
        events: r.rules.events,
        era: r.rules.era,
        teams: side === 0 ? [mine, theirs] : [theirs, mine],
        profiles: [p0, p1],
        delay: 4,
        you: this.client.role === 'spectator' ? null : side,
      },
    });
  }
}
