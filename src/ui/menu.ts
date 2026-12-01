// Pokémon Apex Arena — front-end menus.
// Usage:  const menu = new Menu(rootEl, { start(cfg) { ... } }); menu.show();
// The menu never hides itself on start(); the caller decides (usually menu.hide() then mount the battle).

import './theme.css';
import './menu.css';
import './menu-era.css';
import './menu-journey.css';
import './menu-ranks.css';
import './menu-landing.css';
import './menu-online.css';
import './menu-progress.css';
import './brand.css';
import './mobile.css';
import type { BattleConfig, BattleResult, MenuCallbacks } from '../game/config';
import {
  CREATOR, ICONS, applyEra, clear, creatorLinks, closeAllModals, currentEra, h, logoMark, setModalHost, setToastHost, svg, toast, topModal,
  type MenuCtx, type View, type ViewId,
} from './menu-common';
import { ERAS, type Era } from '../data/era';
import { getEra, setEra } from './store';
import { ensureManifest, setAnimationsPaused } from './menu-sprites';
import { loadSets } from './menu-common';
import { homeView } from './menu-home';
import { watchView } from './menu-watch';
import { playView } from './menu-play';
import { teamsView } from './menu-teams';
import { dexView } from './menu-dex';
import { openSettings } from './menu-settings';
import { landingAnchor, landingView } from './menu-landing';
import { noteOnlineEnd, onlineView, requestJoin } from './menu-online';
import type { MatchEnd } from '../net/rt-types';
import { journeyView } from './menu-journey';
import { findTrainer as findJourneyTrainer, loadJourney } from './menu-journey-data';
import { getFlag, getJourney, getProfile, isStudio, setFlag, setJourney } from './store';
import { ranksView } from './menu-ranks';
import { cryptoButton } from './donate';
import { GUEST_ID, playerView, presetPlayer, showPlayer } from './menu-player';
import { handleAuthRedirect, maybeLinkNudge, openAccountSheet, profileChip, refreshProfile } from './menu-profile';
import { applyXpGain, showLevelUp } from './menu-progress';
import { online, submitOrQueue } from '../net/client';
import type { SubmitResultReq } from '../net/types';

/** Top nav, grouped by purpose so players can tell at a glance where to battle, build or compete. */
const TAB_GROUPS: { label: string; tabs: { id: ViewId; label: string }[] }[] = [
  { label: '', tabs: [{ id: 'home', label: 'Home' }] },
  { label: 'Battle', tabs: [{ id: 'play', label: 'Play' }, { id: 'journey', label: 'Journey' }, { id: 'online', label: 'Online' }, { id: 'watch', label: 'Studio' }] },
  { label: 'Collection', tabs: [{ id: 'teams', label: 'Teams' }, { id: 'dex', label: 'Pokédex' }] },
  { label: 'Compete', tabs: [{ id: 'ranks', label: 'Ranks' }] },
];

const FACTORIES: Record<ViewId, (ctx: MenuCtx) => View> = {
  landing: landingView,
  online: onlineView,
  home: homeView,
  play: playView,
  watch: watchView,
  teams: teamsView,
  dex: dexView,
  journey: journeyView,
  ranks: ranksView,
  player: playerView,
};

export class Menu {
  private el: HTMLElement;
  private main: HTMLElement;
  private hintRow: HTMLElement;
  private tabs = new Map<ViewId, HTMLButtonElement>();
  private view: View | null = null;
  /** the site always opens on the landing page (deep links like ?player= / ?join= override it) */
  private viewId: ViewId = 'landing';
  private visible = false;
  private ctx: MenuCtx;
  private onKey = (e: KeyboardEvent) => {
    this.keyboardUser = true;
    this.handleKey(e);
  };
  private onPointer = () => {
    this.keyboardUser = false;
  };
  private keyboardUser = false;
  private eraBtns = new Map<Era, HTMLButtonElement>();

  constructor(private root: HTMLElement, private cb: MenuCallbacks) {
    this.readJoinLink();
    this.ctx = {
      go: (id) => this.go(id),
      start: (cfg: BattleConfig) => this.cb.start(cfg),
      openSettings: () => openSettings(),
      chooseEra: () => {
        landingAnchor('ld-choose');
        this.go('landing', true);
      },
      setEra: (e, next) => this.setEra(e, next),
    };

    const brand = h(
      'button',
      { type: 'button', class: 'nav-brand', 'aria-label': 'Pokémon Apex Arena', title: 'Pokémon Apex Arena — about the game', onclick: () => this.go('landing') },
      logoMark(),
      h('span', { class: 'nav-brand-text' }, h('span', { class: 'nav-brand-a' }, 'Pokémon'), h('span', { class: 'nav-brand-b' }, 'Apex Arena')),
    );
    const tabBar = h('nav', { class: 'nav-tabs', 'aria-label': 'Main' });
    for (const g of TAB_GROUPS) {
      const row = h('div', { class: 'nav-group-tabs' });
      for (const t of g.tabs) {
        // the Studio (AI vs AI + video recording) is for the site owner only
        if (t.id === 'watch' && !isStudio()) continue;
        const b = h('button', { type: 'button', class: 'nav-tab', 'data-view': t.id, onclick: () => this.go(t.id) }, t.id === 'online' ? svg(ICONS.globe, 'icon nav-tab-icon') : null, t.label);
        this.tabs.set(t.id, b);
        row.appendChild(b);
      }
      tabBar.appendChild(
        h('div', { class: `nav-group${g.label ? '' : ' nav-group-solo'}`, role: 'group', 'aria-label': g.label || 'Home' }, g.label ? h('span', { class: 'nav-group-label', 'aria-hidden': 'true' }, g.label) : null, row),
      );
    }
    const eraToggle = h('div', { class: 'era-toggle', role: 'radiogroup', 'aria-label': 'Generation side' });
    for (const info of ERAS) {
      const b = h(
        'button',
        {
          type: 'button',
          class: 'era-toggle-btn',
          role: 'radio',
          'data-era': info.id,
          title: `${info.label}: ${info.regions.join(', ')}`,
          'aria-checked': 'false',
          onclick: () => this.setEra(info.id, this.viewId === 'landing' ? 'home' : undefined),
        },
        info.short,
      );
      this.eraBtns.set(info.id, b);
      eraToggle.appendChild(b);
    }
    // your own chip opens your profile page (owner controls inline); without a profile, the guest page with sign-up
    const chip = profileChip(() => {
      const me = getProfile();
      showPlayer(this.ctx, me ? me.id : GUEST_ID, this.viewId === 'player' ? 'player' : this.viewId);
    });
    const gear = h(
      'button',
      { type: 'button', class: 'btn btn-ghost btn-icon nav-gear', 'aria-label': 'Settings', title: 'Settings', onclick: () => openSettings() },
      svg(ICONS.gear),
    );

    this.main = h('main', { class: 'pbm-main', id: 'pbm-main' });
    this.hintRow = h('div', { class: 'foot-hints' });
    const toasts = h('div', { class: 'toast-host', 'aria-live': 'polite' });
    const modals = h('div', { class: 'modal-host' });
    setToastHost(toasts);
    setModalHost(modals);

    this.el = h(
      'div',
      { class: 'pbm', hidden: true },
      h('header', { class: 'pbm-nav' }, h('div', { class: 'pbm-nav-inner' }, brand, tabBar, chip, eraToggle, gear)),
      this.main,
      h(
        'footer',
        { class: 'pbm-foot' },
        this.hintRow,
        h(
          'p',
          { class: 'foot-credit' },
          'Sprites: PMD Sprite Collab contributors (CC BY-NC 4.0) · Trainer art: Pokémon Showdown · ',
          'Pokémon © Nintendo / Creatures / GAME FREAK. Non-commercial fan project.',
        ),
        h('p', { class: 'foot-creator' }, h('span', null, 'Made by ', h('b', null, CREATOR.handle)), creatorLinks(true), cryptoButton('creator-link is-compact is-crypto')),
        h(
          'p',
          { class: 'foot-legal' },
          h('a', { href: '/privacy' }, 'Privacy'),
          ' · ',
          h('a', { href: '/terms' }, 'Terms'),
          ' · ',
          h('a', { href: '/eula' }, 'EULA'),
        ),
      ),
      toasts,
      modals,
    );
    root.appendChild(this.el);
    this.paintEra(currentEra());
    // Painted menu art (public/ui/*.webp). Missing files simply fall through to the CSS gradients.
    const ui = `${import.meta.env.BASE_URL}ui/`;
    this.el.style.setProperty('--art-old', `url("${ui}era-old.webp")`);
    this.el.style.setProperty('--art-new', `url("${ui}era-new.webp")`);
    this.el.style.setProperty('--art-hero', `url("${ui}menu-hero.webp")`);

    // Leaderboard API reachability; a successful check also retries queued result submissions.
    void online();
    // Finish a Discord sign-in / link that redirected back here (#auth=… / #authError=…).
    void handleAuthRedirect();
    // Trainer Level on the nav chip: pull the server's XP for this profile.
    void refreshProfile();
    // Warm up the slow bits in the background.
    void ensureManifest();
    // The random-set generator is a multi-MB chunk: warm it only after the page has loaded and gone idle
    // (or on the first tap / key press), so it never competes with the landing page's first paint.
    let warmed = false;
    const warmSets = () => {
      if (warmed) return;
      warmed = true;
      removeEventListener('pointerdown', warmSets, true);
      removeEventListener('keydown', warmSets, true);
      void loadSets().catch(() => undefined);
    };
    addEventListener('pointerdown', warmSets, { capture: true, once: true, passive: true });
    addEventListener('keydown', warmSets, { capture: true, once: true, passive: true });
    const whenIdle = () =>
      setTimeout(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(warmSets, { timeout: 4000 });
        else warmSets();
      }, 8000);
    if (document.readyState === 'complete') whenIdle();
    else addEventListener('load', whenIdle, { once: true });
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    this.el.hidden = false;
    setAnimationsPaused(false);
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('pointerdown', this.onPointer, true);
    // Rebuild the current view so it reflects anything changed while hidden (team, settings).
    this.go(this.viewId, true);
    const queued = this.pending.splice(0);
    queued.forEach((n, i) => setTimeout(() => toast(n.msg, n.kind), 350 + i * 500));
    if (this.wantLinkNudge) setTimeout(() => this.linkNudge(), 1500);
  }

  /** Switch the whole site to a generation side (persisted; re-skins <html data-era>). */
  setEra(era: Era, next?: ViewId): void {
    const changed = era !== currentEra() || !getEra();
    if (!changed) {
      this.paintEra(era);
      if (next) this.go(next);
      return;
    }
    const apply = () => {
      setEra(era);
      applyEra(era);
      this.paintEra(era);
      if (this.pendingJoin) {
        requestJoin(this.pendingJoin);
        this.pendingJoin = null;
        this.go('online', true);
      } else this.go(next ?? this.viewId, true);
    };
    // Quick wipe in the new side's colours; swap the palette while the wipe covers the screen.
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) apply();
    else {
      const wipe = h('div', { class: `era-wipe era-wipe-${era}`, 'aria-hidden': 'true' });
      document.body.appendChild(wipe);
      setTimeout(apply, 230);
      setTimeout(() => wipe.remove(), 700);
    }
    const info = ERAS.find((e) => e.id === era)!;
    setTimeout(() => toast(`${info.label} · ${info.regions.join(' · ')}`, 'good'), reduce ? 0 : 420);
  }

  private paintEra(era: Era): void {
    this.el.dataset.era = era;
    // no side highlighted until the visitor has actually picked one
    for (const [id, b] of this.eraBtns) b.setAttribute('aria-checked', String(!!getEra() && id === era));
    // Journey is open on both sides; each side offers its own generations' starters
    const jt = this.tabs.get('journey');
    if (jt) {
      jt.classList.remove('is-locked');
      jt.title = 'Johto Journey — story mode';
    }
  }

  // ───────────────────────── battle results ─────────────────────────

  private pending: { msg: string; kind: 'info' | 'good' | 'bad' }[] = [];

  private notify(msg: string, kind: 'info' | 'good' | 'bad'): void {
    if (this.visible) toast(msg, kind);
    else this.pending.push({ msg, kind });
  }

  /** Called by the app when a battle ends. Journey wins mark the trainer beaten and award badges. */
  // ───────────────────────── online play ─────────────────────────

  private pendingJoin: string | null = null;

  /** ?join=CODE deep link: open the lobby (after the side is chosen), then strip the param from the URL. */
  private readJoinLink(): void {
    let code: string | null = null;
    try {
      const q = new URLSearchParams(location.search);
      // ?player=<id>: a shared trainer profile. The view keeps the param in the address bar while it is open.
      const player = q.get('player');
      if (player && presetPlayer(player)) this.viewId = 'player';
      code = q.get('join');
      if (code) {
        q.delete('join');
        const rest = q.toString();
        history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
      }
    } catch {
      /* ignore */
    }
    if (!code || !/^[A-Za-z0-9]{4,8}$/.test(code)) return;
    if (getEra()) {
      requestJoin(code);
      this.viewId = 'online';
    } else this.pendingJoin = code; // landing first; joins right after a side is picked
  }

  /** Called by the battle screen when an online match ends (server's MatchEnd): back to the lobby room. */
  reportOnlineEnd(end: MatchEnd): void {
    noteOnlineEnd(end);
    this.viewId = 'online';
    if (this.visible) this.go('online', true);
  }

  reportResult(r: BattleResult): void {
    if (r.cfg.mode === 'play') this.submitOnline(r);
    this.reportJourney(r);
  }

  /** Play-mode (incl. Journey) results go to the leaderboard; losses too (win rate), silently. */
  private submitOnline(r: BattleResult): void {
    const cfg = r.cfg;
    const req: SubmitResultReq = {
      mode: 'play',
      era: cfg.era ?? currentEra(),
      arena: cfg.arena,
      difficulty: cfg.difficulty,
      seed: cfg.seed,
      playerTeam: cfg.trainers[0].team,
      opponentId: cfg.trainers[1].id,
      opponentTeam: cfg.trainers[1].team,
      journey: cfg.journey,
      log: r.log ?? [],
      ticks: r.ticks ?? 0,
      claimedWinner: r.winner,
      time: r.time,
    };
    const won = r.winner === 0;
    const onGuest = () => {
      if (getFlag('guestToast')) return;
      setFlag('guestToast');
      this.notify('Your wins are being saved — link Discord to keep them on any device.', 'info');
    };
    void submitOrQueue(req, onGuest).then((res) => {
      // Trainer XP (wins and verified losses) — the level-up banner shows over menus and the battle results alike
      if (res.ok) {
        const lv = applyXpGain(res.data.xp);
        if (lv) showLevelUp(lv);
      }
      if (!won) return;
      if (res.ok) {
        const d = res.data;
        const label = (cfg.era ?? currentEra()) === 'new' ? 'Gen 5–9' : 'Gen 1–4';
        const xp = d.xp?.gained ? ` · +${d.xp.gained} XP` : '';
        if (d.ranked) this.notify(`Win verified · +${d.points} pts${d.rank ? ` · Rank #${d.rank} (${label})` : ''}${xp}`, 'good');
        else this.notify(`Win saved (unranked${d.reason ? `: ${d.reason}` : ''})`, 'info');
        this.wantLinkNudge = true;
        if (this.visible) this.linkNudge();
      } else if (res.status === -1 || res.status === 0) {
        this.notify('Win saved — it will be submitted when the leaderboards are back online.', 'info');
      } else {
        this.notify(`Leaderboard: ${res.error}`, 'bad');
      }
    });
  }

  private wantLinkNudge = false;

  /** Gentle "link Discord" card for guest profiles after a win (menu-profile limits it to once per session). */
  private linkNudge(): void {
    if (!this.wantLinkNudge) return;
    this.wantLinkNudge = false;
    maybeLinkNudge(this.el);
  }

  private reportJourney(r: BattleResult): void {
    const ref = r.cfg.journey;
    if (!ref) return;
    const foe = r.cfg.trainers[1]?.name ?? 'The trainer';
    if (r.winner !== 0) {
      this.notify(`${foe} won this time. Rework your team and try again!`, 'bad');
      return;
    }
    const p = getJourney();
    if (!p) return;
    if (!p.beaten.includes(ref.trainer)) p.beaten.push(ref.trainer);
    setJourney(p);
    void loadJourney().then((d) => {
      const hit = d ? findJourneyTrainer(d, ref.stage, ref.trainer) : null;
      const badge = hit?.trainer.badge;
      const cur = getJourney() ?? p;
      if (badge && !cur.badges.includes(badge)) {
        cur.badges.push(badge);
        setJourney(cur);
        this.notify(`${badge} earned!`, 'good');
      } else {
        this.notify(`You beat ${foe}!`, 'good');
      }
      if (this.visible && this.viewId === 'journey') this.go('journey', true);
    });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    closeAllModals();
    this.el.hidden = true;
    setAnimationsPaused(true);
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('pointerdown', this.onPointer, true);
  }

  /** Switch screens. */
  go(id: ViewId, force = false): void {
    if (id === 'watch' && !isStudio()) id = 'home';
    // Leaving the homepage without having picked a side: default to Gen 1–4 (owner decision). setEra navigates on.
    if (id !== 'landing' && !getEra()) {
      this.setEra('old', id);
      return;
    }
    if (id === this.viewId && this.view && !force) return;
    closeAllModals();
    this.view?.destroy?.();
    this.viewId = id;
    const v = FACTORIES[id](this.ctx);
    this.view = v;
    clear(this.main);
    this.main.dataset.view = id;
    v.el.classList.add('view-enter');
    this.main.appendChild(v.el);
    const enter = () => v.el.classList.remove('view-enter');
    requestAnimationFrame(enter);
    setTimeout(enter, 60); // rAF is paused in background tabs
    for (const [tid, b] of this.tabs) {
      const on = tid === id;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    clear(this.hintRow);
    for (const [k, label] of v.hint) {
      this.hintRow.appendChild(h('span', { class: 'hint' }, h('kbd', null, k), label));
    }
    if (!force) window.scrollTo({ top: 0 });
    v.mounted?.();
    // Keep keyboard users anchored: land on the first control of the new screen.
    const ae = document.activeElement;
    if (this.keyboardUser && (!ae || ae === document.body || !ae.isConnected)) {
      this.main.querySelector<HTMLElement>('button:not([disabled]), input, select')?.focus({ preventScroll: true });
    }
  }

  // ───────────────────────── keyboard ─────────────────────────

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible || e.defaultPrevented) return;
    const target = e.target as HTMLElement | null;
    if (e.key === 'Escape') {
      const m = topModal();
      if (m) {
        m.close();
        e.preventDefault();
        return;
      }
      // Let a search box clear itself first.
      if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return;
      if (this.view?.onEscape?.()) {
        e.preventDefault();
        return;
      }
      if (this.viewId !== 'home') {
        this.go('home');
        e.preventDefault();
      }
      return;
    }
    const dirs: Record<string, [number, number]> = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    };
    const d = dirs[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    if (target) {
      const tag = target.tagName;
      if (tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (tag === 'INPUT') {
        const type = (target as HTMLInputElement).type;
        if (type === 'range' && d[0] !== 0) return;
        if (type !== 'checkbox' && type !== 'range' && d[0] !== 0) return; // caret movement
      }
      if (target.closest('[data-nav-native]')) return;
    }
    const scope: ParentNode = topModal()?.el ?? this.el;
    if (this.spatialMove(scope, d[0], d[1])) e.preventDefault();
  }

  /** Move focus to the nearest focusable element in a direction. */
  private spatialMove(scope: ParentNode, dx: number, dy: number): boolean {
    const sel = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"], a[href]';
    const items = Array.from(scope.querySelectorAll<HTMLElement>(sel)).filter((el) => {
      if (el.closest('[hidden]') || el.closest('.modal-host') && !topModal()) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!items.length) return false;
    const cur = document.activeElement as HTMLElement | null;
    if (!cur || cur === document.body || !items.includes(cur)) {
      const first = items.find((el) => el.closest('.pbm-main')) ?? items[0];
      first.focus();
      return true;
    }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const bx = r.left + r.width / 2;
      const by = r.top + r.height / 2;
      const px = (bx - ax) * dx + (by - ay) * dy; // distance along the direction
      if (px <= 4) continue;
      // overlap on the cross axis is strongly preferred (stays in the same row/column)
      const cross = dx !== 0 ? Math.abs(by - ay) : Math.abs(bx - ax);
      const overlap = dx !== 0 ? r.bottom > a.top && r.top < a.bottom : r.right > a.left && r.left < a.right;
      const score = px + cross * (overlap ? 0.5 : 3) + (overlap ? 0 : 60);
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (!best) return false;
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    return true;
  }
}

export default Menu;
