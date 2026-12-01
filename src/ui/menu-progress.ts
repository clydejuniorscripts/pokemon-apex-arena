// Progression UI: Trainer Level badge + XP bar, ranked tier badges (original geometric icons — no official art), the
// level-up banner, and helpers that apply a server XpGain to the stored profile. Maths lives in net/progression.ts.

import type { XpGain } from '../net/types';
import type { MatchEnd } from '../net/rt-types';
import { PLACEMENT_GAMES, levelInfo, nextTier, standing, xpForLevel, type Standing, type TierId } from '../net/progression';
import { h, svg } from './menu-common';
import { getProfile, setProfile } from './store';

// ───────────────────────── Trainer Level ─────────────────────────

/** Compact "Lv 12" pill. */
export function levelBadge(xp: number | undefined, size: 'sm' | 'md' = 'md'): HTMLElement {
  const { level } = levelInfo(xp);
  return h('span', { class: `lv-badge lv-${size}`, title: `Trainer Level ${level}`, 'aria-label': `Trainer Level ${level}` }, h('small', null, 'Lv'), String(level));
}

/** Thin XP bar towards the next level. */
export function levelBar(xp: number | undefined, cls = ''): HTMLElement {
  const info = levelInfo(xp);
  const pct = Math.round(info.frac * 100);
  const bar = h('span', {
    class: `lv-bar ${cls}`.trim(),
    role: 'progressbar',
    'aria-label': `Level ${info.level} progress`,
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(pct),
  });
  const fill = h('i');
  fill.style.width = `${pct}%`;
  bar.appendChild(fill);
  return bar;
}

/** Badge + bar + "340 / 400 XP to Lv 13" — profile sheet and profile page. */
export function levelCard(xp: number | undefined): HTMLElement {
  const info = levelInfo(xp);
  return h(
    'div',
    { class: 'lv-card' },
    levelBadge(xp),
    h(
      'span',
      { class: 'lv-card-text' },
      h('span', { class: 'lv-card-head' }, h('strong', null, `Trainer Level ${info.level}`), h('span', { class: 'muted small' }, info.need ? `${info.into} / ${info.need} XP` : 'Max level')),
      levelBar(xp),
      h('span', { class: 'muted small' }, info.need ? `${info.need - info.into} XP to Lv ${info.level + 1} · earned from verified battles` : 'Every battle still counts on the boards.'),
    ),
  );
}

// ───────────────────────── ranked tiers ─────────────────────────

/** Original badge silhouettes, one per tier (24×24): medallion → shield → winged shield → hex plate → cut gem → star crown. */
const TIER_SVG: Record<TierId | 'placement', string> = {
  bronze:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#c07a45" stroke="#6e3d1c" stroke-width="1.5"/><circle cx="12" cy="12" r="5.8" fill="none" stroke="#f0b98a" stroke-width="1.4"/><path d="M9 12.6 12 9.6l3 3" fill="none" stroke="#6e3d1c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  silver:
    '<svg viewBox="0 0 24 24"><path d="M12 2.2 20 5v6.4c0 5-3.4 8.7-8 10.4-4.6-1.7-8-5.4-8-10.4V5z" fill="#c9d1dc" stroke="#5f6b7c" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 4.6v15" stroke="#ffffff" stroke-opacity=".45" stroke-width="1.2"/><path d="M8 12.2 12 8.6l4 3.6" fill="none" stroke="#4b5666" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gold:
    '<svg viewBox="0 0 24 24"><path d="M2.5 8.5 6 7l-.2 5L2.8 11zM21.5 8.5 18 7l.2 5 3-1z" fill="#e0a92e" stroke="#8a5f12" stroke-width="1.1" stroke-linejoin="round"/><path d="M12 2.5 18.5 5v6.2c0 4.6-2.8 7.9-6.5 9.6-3.7-1.7-6.5-5-6.5-9.6V5z" fill="#f2c94c" stroke="#8a5f12" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.6 11 12 8l3.4 3M8.6 14.4 12 11.4l3.4 3" fill="none" stroke="#8a5f12" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  platinum:
    '<svg viewBox="0 0 24 24"><path d="M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9z" fill="#8fe3d6" stroke="#2b7f75" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 6.4 16.9 9.2v5.6L12 17.6l-4.9-2.8V9.2z" fill="#d6fff8" stroke="#2b7f75" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 6.4v11.2M7.1 9.2l9.8 5.6" stroke="#2b7f75" stroke-opacity=".55" stroke-width="1"/></svg>',
  diamond:
    '<svg viewBox="0 0 24 24"><path d="M6.4 4h11.2L22 9.4 12 21.4 2 9.4z" fill="#7cb8ff" stroke="#24539f" stroke-width="1.5" stroke-linejoin="round"/><path d="M2 9.4h20M9 4 7.4 9.4 12 21.4l4.6-12L15 4M12 4l-4.6 5.4M12 4l4.6 5.4" fill="none" stroke="#24539f" stroke-width="1" stroke-linejoin="round"/><path d="M7.4 9.4 12 21.4 9.4 9.4z" fill="#ffffff" fill-opacity=".4"/></svg>',
  master:
    '<svg viewBox="0 0 24 24"><path d="m12 1.5 2.4 4.6 5-1.4-1.4 5L22.5 12l-4.5 2.3 1.4 5-5-1.4-2.4 4.6-2.4-4.6-5 1.4 1.4-5L1.5 12 6 9.7l-1.4-5 5 1.4z" fill="#b57cff" stroke="#5a2196" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 7.4 15.6 12 12 16.6 8.4 12z" fill="#ffe08a" stroke="#9c6a10" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 7.4v9.2" stroke="#ffffff" stroke-opacity=".55" stroke-width="1"/></svg>',
  placement:
    '<svg viewBox="0 0 24 24"><path d="M12 2.2 20 5v6.4c0 5-3.4 8.7-8 10.4-4.6-1.7-8-5.4-8-10.4V5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.6 2.2" stroke-linejoin="round"/></svg>',
};

export function tierIcon(id: TierId | 'placement', cls = 'tier-icon'): SVGElement {
  return svg(TIER_SVG[id], cls);
}

function tierText(s: Standing): string {
  return s.tier ? s.tier.label : `Placement ${PLACEMENT_GAMES - s.placementLeft}/${PLACEMENT_GAMES}`;
}

/**
 * Tier badge from a rating + ranked games played. `compact` = icon only (with a tooltip); otherwise icon + label.
 * During placement (first PLACEMENT_GAMES ranked games) it shows a dashed outline and "Placement n/5".
 */
export function tierBadge(rating: number, games: number, opts: { compact?: boolean; showRating?: boolean } = {}): HTMLElement {
  const s = standing(rating, games);
  const id = s.tier?.id ?? 'placement';
  const nx = s.tier ? nextTier(rating) : null;
  const title = s.tier
    ? `${s.tier.label} · ${rating} rating${nx ? ` · ${nx.gap} to ${nx.tier.label}` : ''}`
    : `Placement: ${s.placementLeft} ranked ${s.placementLeft === 1 ? 'game' : 'games'} until your tier is revealed`;
  return h(
    'span',
    { class: `tier-badge tier-${id}${opts.compact ? ' is-compact' : ''}`, title, 'aria-label': title },
    tierIcon(id),
    opts.compact ? null : h('span', { class: 'tier-name' }, tierText(s)),
    opts.showRating && !opts.compact ? h('span', { class: 'tier-rating' }, String(rating)) : null,
  );
}

/** "Promoted to Gold" / "Dropped to Silver" / "Placed in Gold" / "Placement 3/5" for a rating change; null if nothing to say. */
export function tierChange(before: { rating: number; games: number }, after: { rating: number; games: number }): { text: string; kind: 'up' | 'down' | 'placed' | 'placing' } | null {
  const a = standing(before.rating, before.games);
  const b = standing(after.rating, after.games);
  if (!b.tier) return { text: `Placement ${PLACEMENT_GAMES - b.placementLeft}/${PLACEMENT_GAMES}`, kind: 'placing' };
  if (!a.tier) return { text: `Placed in ${b.tier.label}!`, kind: 'placed' };
  if (b.tier.min > a.tier.min) return { text: `Promoted to ${b.tier.label}!`, kind: 'up' };
  if (b.tier.min < a.tier.min) return { text: `Dropped to ${b.tier.label}`, kind: 'down' };
  return null;
}

// ───────────────────────── XP gains + level-up ─────────────────────────

/** Applies a server XpGain to the stored profile. Returns the new level when this gain crossed one, else null. */
export function applyXpGain(gain: XpGain | undefined): number | null {
  if (!gain) return null;
  const p = getProfile();
  if (p && p.xp !== gain.total) setProfile({ ...p, xp: gain.total });
  if (gain.gained <= 0) return null;
  const before = levelInfo(gain.total - gain.gained).level;
  const after = levelInfo(gain.total).level;
  return after > before ? after : null;
}

let banner: HTMLElement | null = null;

/** Celebration banner (top of the screen, over menus and the battle results). */
export function showLevelUp(level: number): void {
  banner?.remove();
  const el = h(
    'div',
    { class: 'lv-up', role: 'status', 'aria-live': 'polite' },
    h('span', { class: 'lv-up-burst', 'aria-hidden': 'true' }),
    levelBadge(xpForLevel(level)),
    h('span', { class: 'lv-up-text' }, h('strong', null, 'Level up!'), h('span', null, `You reached Trainer Level ${level}`)),
  );
  banner = el;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 400);
    if (banner === el) banner = null;
  }, 4200);
}

const seenEnds = new Set<string>();

/** Online match end: apply this player's XP once per match and celebrate a level-up. */
export function applyMatchXp(end: MatchEnd, mySide: 0 | 1 | null): void {
  if (mySide === null || !end.xp || seenEnds.has(end.matchId)) return;
  seenEnds.add(end.matchId);
  const lv = applyXpGain(end.xp[mySide]);
  if (lv) showLevelUp(lv);
}
