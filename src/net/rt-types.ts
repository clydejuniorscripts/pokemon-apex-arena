// Online play (real-time PvP) — shared contract between the client (src/net/rt-client.ts, src/ui/menu-online.ts,
// src/game/netplay.ts) and the realtime backend (realtime/ Durable Objects, reached through functions/api/rt/*).
// See docs/online-play.md.
//
// Model: deterministic LOCKSTEP. The server never runs the sim. It picks the seed, relays each player's input
// frames to the other player (and spectators), compares periodic state hashes, and records the result only when
// both clients report the same winner, tick count and final hash.

import type { PokemonSet } from '../types';
import type { InputFrame } from '../sim/battle';
import type { Era } from '../data/era';
import type { PublicProfile, XpGain } from './types';

// ───────────────────────── rules / lobby list ─────────────────────────

/** ranked = rated, rules fixed by the server; casual = unrated, same fixed rules; custom = unrated, host picks. */
export type GameType = 'ranked' | 'casual' | 'custom';
/** Party size each player brings (first N of their lineup). */
export type PartySize = 6 | 3 | 1;
/** Level rule: every Pokémon is set to this level at match start. */
export type LevelRule = 50 | 100;

export interface LobbyRules {
  era: Era;
  type: GameType;
  party: PartySize;
  level: LevelRule;
  /** arena id from ARENAS, or 'random' (resolved by the server at match start, from that era's arenas) */
  arena: string;
  /** random arena events (flood, eruption, …) */
  events: boolean;
  /** private lobbies are hidden from the list and joined by code / invite link only */
  visibility: 'public' | 'private';
  /** allow spectators */
  spectators: boolean;
}

/** Fixed rules for ranked + casual lobbies and Quick Match (only era / party / visibility come from the client). */
export const STANDARD_RULES: Omit<LobbyRules, 'era' | 'type' | 'visibility'> = {
  party: 6,
  level: 50,
  arena: 'random',
  events: true,
  spectators: true,
};

export type LobbyStatus = 'waiting' | 'ready' | 'battle' | 'finished';

/** One row in the server browser. */
export interface LobbySummary {
  id: string;
  host: Pick<PublicProfile, 'id' | 'name' | 'avatar'>;
  rules: LobbyRules;
  /** players seated (0–2) */
  players: number;
  spectators: number;
  status: LobbyStatus;
  /** host's country code from the edge (e.g. "US"), if known */
  region?: string;
  /** host rating for the lobby's era (ranked lobbies only) */
  rating?: number;
  /** host's ranked games in the lobby's era (ranked lobbies only; < PLACEMENT_GAMES = still placing) */
  hostGames?: number;
  /** host's Trainer XP (level badge) */
  hostXp?: number;
  createdAt: number;
}

/** Lobby-directory socket: GET /api/rt/lobby?ticket=… (WebSocket). */
export type LobbyClientMsg =
  | { t: 'sub'; era: Era | 'all' }
  | { t: 'ping'; ts: number };

export type LobbyServerMsg =
  | { t: 'list'; lobbies: LobbySummary[] }
  | { t: 'upsert'; lobby: LobbySummary }
  | { t: 'remove'; id: string }
  | { t: 'stats'; online: number; lobbies: number; battles: number }
  | { t: 'pong'; ts: number };

// HTTP (Bearer auth, JSON):
//   POST /api/rt/ticket                → RtTicketRes        (short-lived ticket for WebSocket URLs; 60 s, single use)
//   POST /api/rt/lobbies               CreateLobbyReq → JoinLobbyRes   (creates a lobby; caller is the host)
//   GET  /api/rt/lobbies?era=old|new   → LobbySummary[]     (public lobbies; fallback when the socket is unavailable)
//   GET  /api/rt/lobbies/code/:code    → JoinLobbyRes       (404 if no such open lobby)
//   POST /api/rt/quick                 QuickMatchReq → JoinLobbyRes   (joins an open public lobby that matches, else creates one)
//   GET  /api/pvp/leaderboard?era=old|new&limit=50 → PvpLeaderboardRes
//   GET  /api/pvp/profile/:id          → PvpProfileRes

export interface RtTicketRes {
  ticket: string;
  expiresAt: number;
}

export interface CreateLobbyReq {
  rules: LobbyRules;
}

export interface QuickMatchReq {
  era: Era;
  /** ranked or casual (default casual) */
  type?: 'ranked' | 'casual';
}

export interface JoinLobbyRes {
  id: string;
  /** 6-char join code (A–Z, 2–9, no look-alikes), shareable as ?join=CODE */
  code: string;
}

// ───────────────────────── room (one lobby + its match) ─────────────────────────

/** Room socket: GET /api/rt/room/:id?ticket=…&role=player|spectator (WebSocket). */
export type RoomRole = 'player' | 'spectator';

export interface RoomPlayer {
  side: 0 | 1;
  profile: Pick<PublicProfile, 'id' | 'name' | 'avatar'>;
  ready: boolean;
  connected: boolean;
  /** species ids of the submitted team (preview), [] until submitted */
  preview: string[];
  /** rating for the room's era (ranked) */
  rating?: number;
  /** ranked games played in the room's era (ranked; for the placement / tier badge) */
  games?: number;
  /** Trainer XP (level badge) */
  xp?: number;
}

export interface RoomState {
  id: string;
  code: string;
  hostId: string;
  rules: LobbyRules;
  status: LobbyStatus;
  players: RoomPlayer[];
  spectators: number;
  /** present while a match is running or just finished */
  matchId?: string;
}

/** Everything a client needs to build the identical Battle. Sent to both players (and spectators / reconnects). */
export interface MatchStart {
  matchId: string;
  seed: number;
  /** resolved arena id */
  arena: string;
  events: boolean;
  era: Era;
  /** teams exactly as the sim must use them (party size + level rule already applied by the server) */
  teams: [PokemonSet[], PokemonSet[]];
  profiles: [Pick<PublicProfile, 'id' | 'name' | 'avatar'>, Pick<PublicProfile, 'id' | 'name' | 'avatar'>];
  /** input delay in ticks: input sampled at local tick t is applied at tick t + delay */
  delay: number;
  /** recipient's side; null for spectators */
  you: 0 | 1 | null;
}

/**
 * A batch of one side's input changes. Every frame's tick is in (previous upto, upto]. After receiving it, the
 * receiver knows that side's input for every tick ≤ upto (a tick with no frame = input unchanged from before).
 * Clients send a batch about every 3 ticks (20 Hz), with or without frames, so the other side can keep stepping.
 */
export interface InputBatch {
  upto: number;
  f: InputFrame[];
}

/** Ticks between state hashes. */
export const HASH_EVERY = 60;
/** How long a disconnected or stalled player has before forfeiting. */
export const GRACE_MS = 20_000;

export type EndReason = 'ko' | 'forfeit' | 'disconnect' | 'desync' | 'disagree' | 'aborted';

export interface MatchEnd {
  matchId: string;
  /** null = no winner (desync / disagree / aborted) */
  winner: 0 | 1 | null;
  reason: EndReason;
  /** true when the result was written to the database */
  recorded: boolean;
  /** ranked: rating change per side */
  ratingDelta?: [number, number];
  /** ranked: each side's rating after the match (before = after − ratingDelta; tier up/down from ./progression) */
  ratings?: [number, number];
  /** ranked: each side's ranked games in this era after the match (placement) */
  games?: [number, number];
  /** recorded matches: Trainer XP per side (gained may be 0: forfeits pay the winner only, very short matches pay nobody) */
  xp?: [XpGain, XpGain];
  /**
   * ranked result recorded without a rating change: under 30 s of play, the pair's 24 h rated cap was reached, the
   * winner's 24 h rated-win cap was reached, or a player deleted their profile (only the other side's XP is written)
   */
  unrated?: 'too_short' | 'pair_cap' | 'daily_cap' | 'profile_deleted';
  /**
   * how the server settled it: 'no_confirm' = only one side reported the end and the other did not confirm in time;
   * 'void_penalty' = a desync / disagree by a profile with repeated voids, scored as that profile's forfeit
   */
  settled?: 'no_confirm' | 'void_penalty';
}

export type RoomClientMsg =
  | { t: 'team'; team: PokemonSet[] }
  | { t: 'ready'; ready: boolean }
  /** host only, while waiting; for ranked/casual only era/visibility may change */
  | { t: 'rules'; rules: LobbyRules }
  | { t: 'in'; b: InputBatch }
  | { t: 'hash'; tick: number; h: number }
  | { t: 'over'; winner: 0 | 1; tick: number; h: number }
  | { t: 'forfeit' }
  | { t: 'rematch' }
  | { t: 'leave' }
  | { t: 'ping'; ts: number };

export type RoomServerMsg =
  | { t: 'room'; room: RoomState }
  | { t: 'start'; start: MatchStart }
  /** reconnect / late spectator: every batch so far for both sides, then live 'in' messages follow */
  | { t: 'catchup'; logs: [InputFrame[], InputFrame[]]; upto: [number, number] }
  | { t: 'in'; side: 0 | 1; b: InputBatch }
  | { t: 'peer'; side: 0 | 1; connected: boolean; graceMs: number }
  | { t: 'end'; end: MatchEnd }
  | { t: 'error'; code: RoomErrorCode; message: string }
  | { t: 'pong'; ts: number };

export type RoomErrorCode =
  | 'not_found'
  | 'full'
  | 'bad_ticket'
  | 'bad_team'
  | 'bad_rules'
  | 'not_host'
  | 'not_player'
  | 'spectators_off'
  | 'rate_limited'
  /** ranked seats are given out by Quick Match only (POST /api/rt/quick); joining by id / code is spectating only */
  | 'ranked_matchmaking_only'
  /** malformed or out-of-order InputBatch */
  | 'bad_input'
  | 'server_error'
  /** neutral refusal (a block between you and someone in the room; never says who blocked whom) */
  | 'unavailable';

// ───────────────────────── PvP stats ─────────────────────────

export interface PvpRating {
  era: Era;
  rating: number;
  wins: number;
  losses: number;
}

export interface PvpLeaderboardRow {
  rank: number;
  profile: PublicProfile;
  rating: number;
  wins: number;
  losses: number;
  /** species ids of the lineup they won with most */
  topLineup: string[];
}

export interface PvpLeaderboardRes {
  era: Era;
  rows: PvpLeaderboardRow[];
  /** caller's own row when signed in and ranked */
  me?: PvpLeaderboardRow;
}

export interface PvpMatchRecord {
  matchId: string;
  era: Era;
  type: GameType;
  winner: PublicProfile;
  loser: PublicProfile;
  winnerLineup: string[];
  reason: EndReason;
  ticks: number;
  at: number;
}

export interface PvpProfileRes {
  profile: PublicProfile;
  ratings: PvpRating[];
  recent: PvpMatchRecord[];
}

/** Minimal connection interface the battle driver (src/game/netplay.ts) needs; rt-client's RoomClient implements it. */
export interface RoomLink {
  send(msg: RoomClientMsg): void;
  /** subscribe to server messages; returns unsubscribe */
  on(handler: (msg: RoomServerMsg) => void): () => void;
  /** measured round-trip time in ms (0 if unknown) */
  readonly rtt: number;
  readonly connected: boolean;
}
