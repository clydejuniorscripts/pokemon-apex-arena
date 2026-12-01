// Online profiles + leaderboards — shared contract between the client (src/ui, src/net) and the
// Cloudflare Pages Functions backend (functions/api/*, D1 database). See docs/leaderboard-api.md.

import type { PokemonSet } from '../types';
import type { InputFrame } from '../sim/battle';
import type { Era } from '../data/era';
import type { JourneyRef } from '../data/journey/types';

/** Platforms a player may link. Players enter only a handle; the site builds the URL itself (no free-form links). */
export type SocialPlatform = 'x' | 'bluesky' | 'twitch' | 'youtube' | 'tiktok' | 'instagram' | 'kofi';

export interface SocialLink {
  platform: SocialPlatform;
  /** handle only, without @ or URL — validated per platform server-side */
  handle: string;
}

/** Canonical profile URL for a link (client + server use the same builder). */
export const SOCIAL_URL: Record<SocialPlatform, (h: string) => string> = {
  x: (h) => `https://x.com/${h}`,
  bluesky: (h) => `https://bsky.app/profile/${h}`,
  twitch: (h) => `https://www.twitch.tv/${h}`,
  youtube: (h) => `https://www.youtube.com/@${h}`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  instagram: (h) => `https://www.instagram.com/${h}`,
  kofi: (h) => `https://ko-fi.com/${h}`,
};

/** Allowed handle shapes (case-insensitive). */
export const SOCIAL_HANDLE: Record<SocialPlatform, RegExp> = {
  x: /^[A-Za-z0-9_]{1,15}$/,
  bluesky: /^(?=.{3,253}$)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/,
  twitch: /^[A-Za-z0-9_]{4,25}$/,
  youtube: /^[A-Za-z0-9._-]{3,30}$/,
  tiktok: /^[A-Za-z0-9._]{2,24}$/,
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  kofi: /^[A-Za-z0-9_]{3,40}$/,
};

export const MAX_SOCIALS = 3;

export interface PublicProfile {
  id: string;
  name: string;
  /** Showdown trainer sprite id from the menu's avatar list, e.g. "ethan" */
  avatar: string;
  createdAt: number;
  /** up to MAX_SOCIALS links the player chose to show (empty if none) */
  socials?: SocialLink[];
  /** Trainer Level XP (cosmetic; level = levelInfo(xp) from ./progression). Server-verified results only. */
  xp?: number;
}

/** XP awarded by one result: `total` is the profile's XP after it (level-up = levelInfo(total - gained) < levelInfo(total)). */
export interface XpGain {
  gained: number;
  total: number;
}

/** Returned once on creation (and on recovery). The client stores token + recoveryCode locally. */
export interface OwnProfile extends PublicProfile {
  /** bearer token for authenticated calls — never shown to other players */
  token: string;
  /** human-friendly code to restore the profile on another device, e.g. "TORCHIC-7KQ2-M9XD-4TFH" */
  recoveryCode: string;
}

export interface CreateProfileReq {
  name: string; // 3–16 chars, letters/digits/space/_-., unique (case-insensitive), basic profanity filter
  avatar: string;
}

export interface RecoverReq {
  recoveryCode: string;
}

/** POST /api/profiles/recover: a full reset. Every device is signed out and every linked provider account is unlinked. */
export interface RecoverRes extends OwnProfile {
  /** providers that were linked and are now unlinked (re-link from the profile screen) */
  unlinkedProviders: AuthProvider[];
}

/** A finished Play-mode or Journey battle the player wants on the leaderboard. Watch mode never counts. */
export interface SubmitResultReq {
  mode: 'play';
  era: Era;
  arena: string;
  difficulty: 'easy' | 'normal' | 'hard';
  seed: number;
  /** the player's team exactly as the battle used it */
  playerTeam: PokemonSet[];
  /** server rebuilds the opponent from this id (TRAINERS id or Journey trainer key); unknown ids are unranked */
  opponentId: string;
  /** client-side copy of the opponent team, only used for unranked/random opponents */
  opponentTeam: PokemonSet[];
  journey?: JourneyRef;
  log: InputFrame[];
  ticks: number;
  claimedWinner: 0 | 1;
  time: number;
}

export interface SubmitResultRes {
  id: string;
  /** server replay agreed with the claimed result */
  verified: boolean;
  /** counts toward rankings (verified + known opponent + legal team) */
  ranked: boolean;
  won: boolean;
  points: number;
  /** player's rank on the era board after this result (null if unranked) */
  rank: number | null;
  reason?: string;
  /** Trainer XP from this result (0 gained when unverified) */
  xp?: XpGain;
}

export interface LeaderboardRow {
  rank: number;
  profile: PublicProfile;
  wins: number;
  losses: number;
  points: number;
  /** species ids of the lineup this player has won with most often */
  topLineup: string[];
  lastWinAt: number | null;
}

export interface LeaderboardRes {
  era: Era;
  period: 'all' | 'week';
  rows: LeaderboardRow[];
  /** the caller's own row when authenticated and outside the page */
  me?: LeaderboardRow;
}

export interface WinRecord {
  id: string;
  profile: PublicProfile;
  era: Era;
  arena: string;
  difficulty: 'easy' | 'normal' | 'hard';
  opponentId: string;
  opponentName: string;
  /** species ids in team order */
  lineup: string[];
  remaining: number;
  time: number;
  points: number;
  createdAt: number;
}

export interface ProfileStatsRes {
  profile: PublicProfile;
  wins: number;
  losses: number;
  points: number;
  rank: { old: number | null; new: number | null };
  /** most-used winning lineups with counts */
  lineups: { lineup: string[]; wins: number }[];
  recentWins: WinRecord[];
  /** Journey badges earned (as submitted by verified Journey boss wins) */
  badges: string[];
}

export interface ApiError {
  error: string;
}

// ───────────────────────── profile edits + sign-in (OAuth) ─────────────────────────

/** PATCH /api/profiles/me — at least one field. Same name rules as creation; 409 if the name is taken. */
export interface UpdateProfileReq {
  name?: string;
  avatar?: string;
  /** replaces the whole list; [] clears it */
  socials?: SocialLink[];
}

/** GET /api/profiles/me (Bearer) */
export interface MeRes extends PublicProfile {
  /** linked sign-in providers */
  providers: AuthProvider[];
  /** false for profiles created through OAuth (they sign in with the provider instead) */
  hasRecoveryCode: boolean;
}

export type AuthProvider = 'discord' | 'x' | 'google' | 'github' | 'dev';

/** GET /api/auth/providers — only providers configured on the server (`dev` only in local dev). */
export interface AuthProvidersRes {
  providers: AuthProvider[];
}

/** POST /api/auth/link-ticket (Bearer) → one-time ticket (5 min) for /api/auth/:provider/start?link=1&ticket=… */
export interface LinkTicketRes {
  ticket: string;
  expiresAt: number;
}

/** POST /api/auth/exchange — the `auth` code from the callback redirect's URL fragment (60 s, single use). */
export interface AuthExchangeReq {
  code: string;
}

/**
 * Signed-in profile. `token` is a fresh bearer token for this device. `recoveryCode` is '' — recovery codes are only
 * shown when a guest profile is created (or recovered); OAuth profiles sign in with their provider.
 */
export type AuthExchangeRes = OwnProfile & { isNew: boolean; providers: AuthProvider[] };

/** POST /api/auth/logout-all (Bearer): a fresh token for this device, plus the provider accounts still linked. */
export interface LogoutAllRes {
  token: string;
  providers: AuthProvider[];
}

/**
 * POST /api/auth/unlink (Bearer). Refused (409) if it would leave the profile with no way to sign in, and (403) when this
 * device signed in through a different account that was linked more recently than the one being unlinked.
 */
export interface UnlinkReq {
  provider: AuthProvider;
}

// ───────────────────────── friends + blocks (functions/api/social/*) ─────────────────────────

/** A trainer in your friends / requests / blocked lists. `since` = when that relation started (ms). */
export interface SocialPerson {
  id: string;
  name: string;
  avatar: string;
  xp: number;
  since: number;
}

/** How YOU relate to one trainer. Only your own blocks are ever reported (someone blocking you reads as 'none'). */
export type SocialRelation = 'none' | 'friends' | 'incoming' | 'outgoing' | 'blocked' | 'self';

/** GET /api/social (Bearer); every POST /api/social/:action returns it too (the lists after the action). */
export interface SocialRes {
  friends: SocialPerson[];
  incoming: SocialPerson[];
  outgoing: SocialPerson[];
  blocked: SocialPerson[];
  maxFriends: number;
}

/** POST /api/social/:action (Bearer) { id } — request | accept | decline | cancel | remove | block | unblock. */
export type SocialAction = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock';
export const SOCIAL_ACTIONS: readonly SocialAction[] = ['request', 'accept', 'decline', 'cancel', 'remove', 'block', 'unblock'];
