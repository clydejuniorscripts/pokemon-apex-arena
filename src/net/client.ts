// Typed client for the online profiles + leaderboards API (docs/leaderboard-api.md, src/net/types.ts).
// Offline-first: every call resolves to { ok:false } instead of throwing; result submissions that cannot
// reach the server are queued in localStorage (max 20) and retried later.

import type {
  AuthExchangeRes, AuthProvider, AuthProvidersRes, CreateProfileReq, LeaderboardRes, LogoutAllRes, MeRes, OwnProfile,
  ProfileStatsRes, PublicProfile, RecoverReq, RecoverRes, SocialAction, SocialRes, SubmitResultReq, SubmitResultRes, UpdateProfileReq,
  WinRecord,
} from './types';
import type { Era } from '../data/era';
import { getAvatar, getProfile, getResultQueue, setProfile, setResultQueue } from '../ui/store';

const BASE = `${import.meta.env.BASE_URL}api`;
const TIMEOUT_MS = 8000;
const MAX_QUEUE = 20;

export type ApiResult<T> =
  | { ok: true; data: T }
  /** status 0 = network/offline (no API reachable); otherwise the HTTP status */
  | { ok: false; status: number; error: string };

async function request<T>(method: string, path: string, body?: unknown, auth: 'none' | 'optional' | 'required' = 'none', timeout = TIMEOUT_MS): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth !== 'none') {
    const token = getProfile()?.token;
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (auth === 'required') return { ok: false, status: 401, error: 'No profile on this device.' };
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : 0;
  try {
    const res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl?.signal,
    });
    const type = res.headers.get('content-type') ?? '';
    // A static host / dev server without the API answers with the SPA's index.html: treat as offline.
    if (!type.includes('application/json')) {
      markOnline(false);
      return { ok: false, status: 0, error: 'Leaderboards are offline.' };
    }
    const json = (await res.json().catch(() => null)) as unknown;
    if (res.status >= 500 && res.status !== 501) markOnline(false);
    else markOnline(true);
    if (!res.ok) {
      const err = json && typeof json === 'object' && 'error' in json ? String((json as { error: unknown }).error) : `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: err };
    }
    return { ok: true, data: json as T };
  } catch (err) {
    markOnline(false);
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return { ok: false, status: 0, error: aborted ? 'The leaderboard server timed out.' : 'Leaderboards are offline.' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ───────────────────────── health ─────────────────────────

let lastOnline: boolean | null = null;
let lastCheck = 0;
const listeners = new Set<(online: boolean) => void>();

function markOnline(v: boolean): void {
  lastCheck = Date.now();
  if (v === lastOnline) return;
  lastOnline = v;
  for (const fn of listeners) fn(v);
  if (v) void flushQueue();
}

/** Last known reachability (null = not checked yet). */
export function isOnline(): boolean | null {
  return lastOnline;
}

export function onOnlineChange(fn: (online: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Health check (cached for 30 s): is the leaderboard API reachable? */
export async function online(force = false): Promise<boolean> {
  if (!force && lastOnline !== null && Date.now() - lastCheck < 30_000) return lastOnline;
  const r = await request<WinRecord[]>('GET', '/wins/recent?era=old&limit=1', undefined, 'none', 4000);
  return r.ok || (r.status !== 0 && r.status < 500);
}

// ───────────────────────── endpoints ─────────────────────────

export function createProfile(req: CreateProfileReq): Promise<ApiResult<OwnProfile>> {
  return request('POST', '/profiles', req);
}

export function recoverProfile(req: RecoverReq): Promise<ApiResult<RecoverRes>> {
  return request('POST', '/profiles/recover', req);
}

export function getProfileStats(id: string): Promise<ApiResult<ProfileStatsRes>> {
  return request('GET', `/profiles/${encodeURIComponent(id)}`);
}

export function updateAvatar(avatar: string): Promise<ApiResult<PublicProfile>> {
  return request('PATCH', '/profiles/me', { avatar }, 'required');
}

/** Rename and/or change avatar. 409 when the name is taken. */
export function updateProfile(req: UpdateProfileReq): Promise<ApiResult<PublicProfile>> {
  return request('PATCH', '/profiles/me', req, 'required');
}

/** Friends, friend requests and blocks of this device's profile (functions/api/social). */
export function getSocial(): Promise<ApiResult<SocialRes>> {
  return request('GET', '/social', undefined, 'required');
}

/** A friend / block action on another trainer; resolves to the lists after it. */
export function socialAction(action: SocialAction, id: string): Promise<ApiResult<SocialRes>> {
  return request('POST', `/social/${action}`, { id }, 'required');
}

export function getMe(): Promise<ApiResult<MeRes>> {
  return request('GET', '/profiles/me', undefined, 'required');
}

// ───────────────────────── sign-in (OAuth) ─────────────────────────

export function getAuthProviders(): Promise<ApiResult<AuthProvidersRes>> {
  return request('GET', '/auth/providers', undefined, 'none', 5000);
}

export function exchangeAuthCode(code: string): Promise<ApiResult<AuthExchangeRes>> {
  return request('POST', '/auth/exchange', { code });
}

export function unlinkProvider(provider: AuthProvider): Promise<ApiResult<unknown>> {
  return request('POST', '/auth/unlink', { provider }, 'required');
}

/** Ends this device's session on the server (best effort; the caller forgets the local profile either way). */
export function logout(): Promise<ApiResult<{ ok: true }>> {
  return request('POST', '/auth/logout', {}, 'required', 5000);
}

/** Permanently deletes the stored profile on the server. `confirm` must be the profile's current name. */
export function deleteProfile(confirm: string): Promise<ApiResult<{ ok: true }>> {
  return request('DELETE', '/profiles/me', { confirm }, 'required');
}

/**
 * "Sign out everywhere": the server ends every session and rotates the token; this device keeps working with the new
 * token it gets back (stored here). Linked provider accounts stay linked; the response lists them.
 */
export async function logoutEverywhere(): Promise<ApiResult<LogoutAllRes>> {
  const r = await request<LogoutAllRes>('POST', '/auth/logout-all', {}, 'required');
  const p = getProfile();
  if (r.ok && p) setProfile({ ...p, token: r.data.token, ...(Array.isArray(r.data.providers) ? { providers: r.data.providers } : {}) });
  return r;
}

/**
 * Leave the page for the provider's sign-in. With a profile on this device the provider is LINKED to it: a same-origin
 * POST with the bearer token sets the sign-in cookie and returns the provider URL (a link can never be started from a
 * URL someone else sends), so every saved win carries over. Otherwise it is a plain sign-in navigation.
 * Resolves only on failure (the page navigates away on success).
 */
export async function startProviderSignIn(provider: AuthProvider): Promise<ApiResult<never>> {
  const ret = location.pathname + location.search;
  let target = `${BASE}/auth/${provider}/start?${new URLSearchParams({ return: ret }).toString()}`;
  if (getProfile()) {
    const r = await request<{ url: string }>('POST', `/auth/${provider}/start`, { return: ret }, 'required');
    if (!r.ok) return r;
    const url = new URL(r.data.url, location.href);
    // only ever leave for https (or this origin): never a javascript: or other scheme from a tampered response
    if (url.protocol !== 'https:' && url.origin !== location.origin) return { ok: false, status: 400, error: 'Bad sign-in URL.' };
    target = url.toString();
  }
  try {
    // Proves the sign-in that comes back was started in this tab (blocks "log in as me" links, see handleAuthRedirect).
    sessionStorage.setItem('pbg-auth-pending', String(Date.now()));
  } catch {
    /* ignore */
  }
  location.assign(target);
  return { ok: false, status: -2, error: 'redirecting' };
}

// ───────────────────────── automatic guest profile ─────────────────────────

let guestPromise: Promise<boolean> | null = null;

/** Guest name like "Trainer-4821" (retried with a new number when taken). */
function guestName(): string {
  return `Trainer-${Math.floor(1000 + Math.random() * 9000)}`;
}

/**
 * Make sure this device has a profile: silently creates a guest ("Trainer-4821", current avatar) when the
 * API is reachable. Resolves true when a profile exists afterwards; `onCreated` fires once for a new guest.
 */
export function ensureGuestProfile(onCreated?: (p: OwnProfile) => void): Promise<boolean> {
  if (getProfile()) return Promise.resolve(true);
  if (!guestPromise) {
    guestPromise = (async () => {
      for (let i = 0; i < 6; i++) {
        const r = await createProfile({ name: guestName(), avatar: getAvatar() });
        if (r.ok) {
          setProfile({ ...r.data, providers: [] });
          onCreated?.(r.data);
          return true;
        }
        if (r.status !== 409) return false; // offline or refused: try again on the next result
      }
      return false;
    })().finally(() => {
      guestPromise = null;
    });
  }
  return guestPromise;
}

export function submitResult(req: SubmitResultReq): Promise<ApiResult<SubmitResultRes>> {
  return request('POST', '/results', req, 'required', 20_000);
}

export function getLeaderboard(era: Era, period: 'all' | 'week', limit = 50): Promise<ApiResult<LeaderboardRes>> {
  return request('GET', `/leaderboard?era=${era}&period=${period}&limit=${limit}`, undefined, 'optional');
}

export function getRecentWins(era: Era, limit = 20): Promise<ApiResult<WinRecord[]>> {
  return request('GET', `/wins/recent?era=${era}&limit=${limit}`);
}

// ───────────────────────── submission queue ─────────────────────────

export function queuedCount(): number {
  return getResultQueue().length;
}

/** Keep a result for later (oldest dropped beyond 20). */
export function enqueueResult(req: SubmitResultReq): void {
  const q = getResultQueue();
  q.push(req);
  setResultQueue(q.slice(-MAX_QUEUE));
}

/**
 * Submit now, or queue when there is no profile yet / the API is unreachable / the server errors.
 * Client errors (4xx other than 401/429) are final and not retried.
 */
export async function submitOrQueue(
  req: SubmitResultReq,
  onGuestCreated?: (p: OwnProfile) => void,
): Promise<ApiResult<SubmitResultRes> | { ok: false; status: -1; error: string }> {
  if (!getProfile() && !(await ensureGuestProfile(onGuestCreated))) {
    enqueueResult(req);
    return { ok: false, status: -1, error: 'queued: leaderboards offline' };
  }
  const r = await submitResult(req);
  if (!r.ok && (r.status === 0 || r.status >= 500 || r.status === 429)) enqueueResult(req);
  return r;
}

let flushing = false;

/** Retry queued submissions (needs a profile + a reachable API). Returns the number submitted. */
export async function flushQueue(): Promise<number> {
  if (flushing) return 0;
  const q = getResultQueue();
  if (!q.length) return 0;
  if (!getProfile() && !(await ensureGuestProfile())) return 0;
  flushing = true;
  let sent = 0;
  try {
    const rest: SubmitResultReq[] = [];
    for (let i = 0; i < q.length; i++) {
      const r = await submitResult(q[i]);
      if (r.ok) sent++;
      else if (r.status === 0 || r.status >= 500 || r.status === 429) {
        rest.push(...q.slice(i)); // stop at the first transient failure; keep the remainder in order
        break;
      }
      // other 4xx: drop (would never succeed)
    }
    setResultQueue(rest);
  } finally {
    flushing = false;
  }
  return sent;
}

/** Shared request helper for other API clients (rt-client.ts): same timeout, auth and offline handling. */
export { request as apiRequest, BASE as API_BASE };
