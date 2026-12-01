// DOM part of the battle HUD: pause / speed / exit buttons, the Play-mode control bar, network notices and the
// results screen. Everything presentational (scoreboard dock, banners, move names, VS intro) is drawn on the canvas
// by ../render/broadcast.ts so recordings include it.

import { CREATOR, CUP_SVG } from '../data/creator';
import { FEEDBACK_MAX, sendFeedback, type FeedbackCategory } from '../net/feedback';
import type { BattleEvent, BoostId, Side, StatusId, TrainerDef, TypeName } from '../types';
import { type Battle, type Fighter, moveCooldown, movePP } from '../sim/battle';
import { getMove, TYPE_COLORS } from '../data/dex';
import { portraitUrl, spriteEntry } from '../render/sprites';
import { Broadcast, INTRO_SECS } from '../render/broadcast';
import type { BattleConfig } from './config';
import { getSettings, saveSettings } from '../ui/store';
import type { Settings } from './config';
import './hud.css';

const UI = `${import.meta.env.BASE_URL}ui/emerald/`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface HudActions {
  pause(): void;
  setSpeed(s: number): void;
  exit(): void;
  rematch(): void;
  input: {
    move(i: number): void;
    dodge(): void;
    switchDir(d: number): void;
    stick(x: number, y: number): void;
  };
}

/** Round brand icons for the results card's share row (inline SVG, no outside requests). */
const SHARE_ICONS: Record<string, string> = {
  native:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9zm-1.3 19.4h2L6.5 3.2H4.3z"/></svg>',
  facebook:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 22v-7.6h2.6l.4-3.2h-3V9.2c0-.9.3-1.6 1.6-1.6h1.6V4.8c-.3 0-1.3-.1-2.4-.1-2.3 0-3.9 1.4-3.9 4v2.5H7.9v3.2h2.6V22z"/></svg>',
  reddit:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="14.5" rx="8" ry="5.6"/><circle cx="19.6" cy="10.4" r="1.9"/><circle cx="4.4" cy="10.4" r="1.9"/><circle cx="17.2" cy="4" r="1.6"/><path d="M12 9l1.3-5.4 3.9 .9" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="9" cy="13.6" r="1.25" class="ic-cut"/><circle cx="15" cy="13.6" r="1.25" class="ic-cut"/><path d="M9 16.8c1.8 1.2 4.2 1.2 6 0" fill="none" class="ic-cut-stroke" stroke-width="1.2" stroke-linecap="round"/></svg>',
  discord:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 5.4A17 17 0 0 0 15.8 4l-.5 1.1a15.6 15.6 0 0 0-6.6 0L8.2 4A17 17 0 0 0 4 5.4C1.4 9.3.7 13 1.1 16.7A17 17 0 0 0 6.3 19.3l1.1-1.7c-.6-.2-1.2-.5-1.8-.9l.4-.3a12.1 12.1 0 0 0 12 0l.4.3c-.6.4-1.2.7-1.8.9l1.1 1.7a17 17 0 0 0 5.2-2.6c.4-4.3-.6-8-2.9-11.3zM8.7 14.4c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1zm6.6 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1z"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};
const SHARE_BTNS = (
  [
    ['native', 'Share'],
    ['x', 'Share on X'],
    ['facebook', 'Share on Facebook'],
    ['reddit', 'Share on Reddit'],
    ['discord', 'Copy your result and open the Pokémon Apex Arena Discord'],
    ['copy', 'Copy result text'],
  ] as const
)
  .map(([k, label]) => `<button type="button" class="res-share-ic ic-${k}" data-share="${k}" aria-label="${label}" title="${label}">${SHARE_ICONS[k]}</button>`)
  .join('');

export class Hud {
  readonly root: HTMLElement;
  /** the presentational overlay (scoreboard dock, banners, move names, intro) — drawn on the battle canvas */
  readonly broadcast: Broadcast;
  private bar: HTMLElement | null = null;
  /** height of the bottom control bar in CSS px (0 when there is none), kept current by a ResizeObserver */
  barHeight = 0;
  private moveCards: HTMLButtonElement[] = [];
  private teamSlots: HTMLElement[] = [];
  private dodgeFill: HTMLElement | null = null;
  private speedBtns: HTMLButtonElement[] = [];
  private pauseBtn: HTMLButtonElement;
  /** pause menu (offline) / options panel (online: the match keeps running) */
  private menu: HTMLElement | null = null;
  private menuReturn: HTMLElement | null = null;
  private cfg: BattleConfig;
  private act: HudActions;
  private barKey = '';
  /** this client controls a side (play mode, or an online player — not a spectator) */
  private human: boolean;
  private netNotice: HTMLElement;
  private verdict = '';
  /** seconds into the VS intro (−1 = not playing) */
  private introT = -1;
  private outro: { t: number; winner: Side } | null = null;

  constructor(parent: HTMLElement, cfg: BattleConfig, act: HudActions, arenaName = '') {
    this.cfg = cfg;
    this.act = act;
    this.human = cfg.mode === 'play' || (cfg.mode === 'online' && cfg.online?.start.you != null);
    this.root = el('div', `hud mode-${cfg.mode}`);
    this.root.dataset.era = cfg.era ?? 'old';
    // online players get the Play layout (control bar etc.)
    if (cfg.mode === 'online' && this.human) this.root.classList.add('mode-play');
    if (cfg.record) this.root.classList.add('is-recording');
    parent.appendChild(this.root);
    this.broadcast = new Broadcast(cfg.trainers, cfg.era ?? 'old', arenaName, cfg.record ? 'video' : this.human ? 'play' : 'watch');

    this.netNotice = el('div', 'hud-net');
    this.root.append(this.netNotice);

    // controls (pause / speed / exit)
    const ctl = el('div', 'hud-controls');
    this.pauseBtn = el('button', 'hud-btn', '❚❚') as HTMLButtonElement;
    this.pauseBtn.title = 'Pause (P)';
    this.pauseBtn.onclick = () => act.pause();
    // online battles can't pause (the other player's clock keeps going), so they get an options panel instead;
    // recordings run straight through
    if (cfg.mode !== 'online' && !cfg.record) ctl.appendChild(this.pauseBtn);
    if (cfg.mode === 'online') {
      const opt = el('button', 'hud-btn', '⚙') as HTMLButtonElement;
      opt.title = 'Options (Esc) — the match keeps running';
      opt.setAttribute('aria-label', 'Options');
      opt.onclick = () => this.toggleOptions();
      ctl.appendChild(opt);
    }
    if (cfg.mode === 'watch' && !cfg.record) {
      for (const s of [1, 2, 4]) {
        const b = el('button', 'hud-btn speed', `${s}×`) as HTMLButtonElement;
        b.onclick = () => act.setSpeed(s);
        this.speedBtns.push(b);
        ctl.appendChild(b);
      }
    }
    const exit = el('button', 'hud-btn', '✕') as HTMLButtonElement;
    exit.title = cfg.record ? 'Stop recording and leave' : cfg.mode === 'online' && this.human ? 'Forfeit and leave' : 'Leave battle (Esc)';
    exit.onclick = () => act.exit();
    ctl.appendChild(exit);
    this.root.appendChild(ctl);
    this.setSpeed(cfg.speed);

    if (this.human) this.buildPlayBar();
  }

  setSpeed(s: number) {
    this.speedBtns.forEach((b) => b.classList.toggle('on', b.textContent === `${s}×`));
  }
  setPaused(p: boolean) {
    this.pauseBtn.textContent = p ? '▶' : '❚❚';
    this.root.classList.toggle('paused', p);
    if (p) this.openMenu(true);
    else this.closeMenu();
  }

  /** Online: open/close the options panel (no pause — the other player's clock keeps going). */
  toggleOptions() {
    if (this.menu) this.closeMenu();
    else this.openMenu(false);
  }

  private closeMenu() {
    if (!this.menu) return;
    this.menu.remove();
    this.menu = null;
    // give focus back to whatever had it before the card opened
    const back = this.menuReturn;
    this.menuReturn = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  private openMenu(paused: boolean) {
    // re-opening (pause <-> options) keeps the original opener as the focus-return target
    const opener = this.menu ? this.menuReturn : (document.activeElement as HTMLElement | null);
    this.menu?.remove();
    this.menu = null;
    this.menuReturn = opener;
    const s = getSettings();
    const online = this.cfg.mode === 'online';
    const card = el('div', 'pm-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', paused ? 'Paused' : 'Options');
    card.append(el('div', 'pm-title', paused ? 'PAUSED' : 'OPTIONS'));
    if (!paused) card.append(el('p', 'pm-note', 'Online battles can’t be paused — the match is still running.'));

    const resume = el('button', 'pm-btn pm-primary', paused ? '▶ Resume' : 'Back to battle') as HTMLButtonElement;
    resume.onclick = () => (paused ? this.act.pause() : this.closeMenu());
    card.append(resume);

    const slider = (label: string, key: 'musicVolume' | 'sfxVolume') => {
      const row = el('label', 'pm-row');
      const val = el('span', 'pm-val', `${Math.round(s[key] * 100)}%`);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '5';
      input.value = String(Math.round(s[key] * 100));
      input.setAttribute('aria-label', label);
      input.style.setProperty('--pct', `${s[key] * 100}%`);
      input.oninput = () => {
        const v = Number(input.value) / 100;
        val.textContent = `${Math.round(v * 100)}%`;
        input.style.setProperty('--pct', `${v * 100}%`);
        saveSettings({ [key]: v } as Partial<Settings>); // the battle screen applies it live
      };
      row.append(el('span', 'pm-label', label), input, val);
      return row;
    };
    const check = (label: string, key: 'screenShake' | 'damageNumbers' | 'showNameTags') => {
      const row = el('label', 'pm-row pm-check');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = s[key];
      input.onchange = () => saveSettings({ [key]: input.checked } as Partial<Settings>);
      row.append(input, el('span', 'pm-label', label));
      return row;
    };
    const sound = el('div', 'pm-group');
    sound.append(el('div', 'pm-head', 'Sound'), slider('Music', 'musicVolume'), slider('Sound effects', 'sfxVolume'));
    const view = el('div', 'pm-group');
    view.append(el('div', 'pm-head', 'Display'), check('Screen shake', 'screenShake'), check('Damage numbers', 'damageNumbers'), check('Name tags', 'showNameTags'));
    card.append(sound, view);

    if (this.human) {
      card.append(
        el(
          'div',
          'pm-group pm-keys',
          `<div class="pm-head">Controls</div>
          <div><b>1–4</b> or <b>J K L ;</b> use a move</div><div><b>Space</b> dodge</div>
          <div><b>Q</b> / <b>E</b> switch Pokémon</div><div><b>WASD</b>, arrows or mouse to move</div>
          <div><b>${online ? 'Esc' : 'P / Esc'}</b> ${online ? 'options' : 'pause'}</div>`,
        ),
      );
    }

    const leave = el('button', 'pm-btn pm-danger', online && this.human ? 'Forfeit & leave' : 'Leave battle') as HTMLButtonElement;
    leave.onclick = () => this.act.exit();
    card.append(leave);

    const ov = el('div', `pm-overlay${paused ? '' : ' pm-live'}`);
    ov.append(card);
    // click outside the card: resume / close
    ov.addEventListener('pointerdown', (e) => {
      if (e.target !== ov) return;
      if (paused) this.act.pause();
      else this.closeMenu();
    });
    // modal: Tab / Shift+Tab cycle inside the card
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      const items = Array.from(card.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter(
        (n) => n.getClientRects().length > 0,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey ? cur === first || !card.contains(cur) : cur === last || !card.contains(cur)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    });
    this.root.append(ov);
    this.menu = ov;
    resume.focus();
  }

  // ───────────────────────── per-frame ─────────────────────────

  update(b: Battle, dt: number) {
    if (this.introT >= 0) this.introT += dt;
    if (this.outro) this.outro.t += dt;
    this.broadcast.update(b, dt);
    if (this.human && b.playerSide !== null) this.updateBar(b);
    // keep the corner buttons clear of a top dock that fills the width (phones)
    const d = this.broadcast.lastDock;
    const top = this.broadcast.dock === 'top' && d.W - (d.x + d.w) < 110 ? `${Math.round(d.y + d.h + 8)}px` : '12px';
    if (this.root.style.getPropertyValue('--ctl-top') !== top) this.root.style.setProperty('--ctl-top', top);
  }

  /** Draws the canvas overlay; the renderer calls this last each frame (CSS px). */
  drawOverlay(ctx: CanvasRenderingContext2D, b: Battle, w: number, h: number) {
    if (this.introT >= 0 && this.introT < INTRO_SECS) {
      this.broadcast.drawIntro(ctx, w, h, this.introT);
      return;
    }
    this.broadcast.draw(ctx, b, w, h);
    if (this.outro) this.broadcast.drawOutro(ctx, b, w, h, this.outro.t, this.outro.winner);
    else this.broadcast.drawBrand(ctx, w, h); // the winner card's CTA carries the site address instead
  }

  /** Recording only: the winner card over the final frames. */
  startOutro(winner: Side) {
    this.outro = { t: 0, winner };
  }

  // ───────────────────────── events ─────────────────────────

  onEvents(b: Battle, events: BattleEvent[]) {
    this.broadcast.onEvents(b, events);
  }

  showBanner(text: string, kind: 'fight' | 'ko' | 'win' | 'mega' | 'event', secs: number) {
    this.broadcast.showBanner(text, kind, secs);
  }

  // ───────────────────────── VS intro ─────────────────────────

  /** VS card on the canvas; resolves when it has finished. Needs the frame loop running (drawn by drawOverlay). */
  playIntro(): Promise<void> {
    this.introT = 0;
    return new Promise((res) => {
      const check = () => {
        if (this.introT >= INTRO_SECS || this.introT < 0) {
          this.introT = -1;
          res();
        } else setTimeout(check, 50);
      };
      setTimeout(check, 50);
    });
  }

  // ───────────────────────── Play-mode control bar ─────────────────────────

  private buildPlayBar() {
    const bar = el('div', 'play-bar');
    const team = el('div', 'pb-team');
    const moves = el('div', 'pb-moves');
    const dodge = el('button', 'pb-dodge', '<span class="k">SPACE</span><span>DODGE</span><i class="fill"></i>') as HTMLButtonElement;
    dodge.onpointerdown = (ev) => {
      ev.preventDefault();
      this.act.input.dodge();
    };
    this.dodgeFill = dodge.querySelector('.fill');
    for (let i = 0; i < 4; i++) {
      const c = el('button', 'pb-move', '') as HTMLButtonElement;
      c.onpointerdown = (ev) => {
        ev.preventDefault();
        this.act.input.move(i);
      };
      this.moveCards.push(c);
      moves.appendChild(c);
    }
    bar.append(team, moves, dodge);
    this.root.appendChild(bar);
    this.bar = bar;
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (this.barHeight = bar.offsetHeight)).observe(bar);

    // touch joystick
    const stick = el('div', 'pb-stick', '<div class="knob"></div>');
    const knob = stick.firstElementChild as HTMLElement;
    let id: number | null = null;
    let cx = 0;
    let cy = 0;
    const move = (x: number, y: number) => {
      let dx = x - cx;
      let dy = y - cy;
      const d = Math.hypot(dx, dy);
      const max = 44;
      if (d > max) {
        dx = (dx / d) * max;
        dy = (dy / d) * max;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.act.input.stick(dx / max, dy / max);
    };
    stick.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e.clientX, e.clientY);
    });
    stick.addEventListener('pointermove', (e) => e.pointerId === id && move(e.clientX, e.clientY));
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      knob.style.transform = '';
      this.act.input.stick(0, 0);
    };
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    this.root.appendChild(stick);
    this.teamSlots = [];
    team.dataset.empty = '1';
  }

  private updateBar(b: Battle) {
    const side = b.playerSide!;
    const f = b.active[side];
    const team = this.bar!.querySelector('.pb-team') as HTMLElement;
    if (team.dataset.empty) {
      delete team.dataset.empty;
      b.teams[side].forEach((x, i) => {
        const s = el('button', 'pb-slot', `<i class="pic"></i><span>${esc(x.name)}</span><b class="mini"><u></u></b>`) as HTMLButtonElement;
        const e = spriteEntry(x.species.id, x.species.baseSpecies);
        const url = portraitUrl(e);
        if (url) (s.querySelector('.pic') as HTMLElement).style.backgroundImage = `url("${url}")`;
        // switch through the input (never call the sim directly: online lockstep + replays need every action in the log)
        s.onclick = () => {
          const cur = b.active[side];
          if (!cur || cur === x || x.hp <= 0) return;
          const n = b.teams[side].length;
          const fwd = (i - cur.slot + n) % n;
          if (fwd) this.act.input.switchDir(fwd <= n / 2 ? 1 : -1);
        };
        this.teamSlots.push(s);
        team.appendChild(s);
      });
      team.insertAdjacentHTML('beforeend', '<div class="pb-hint"><b>Q</b>/<b>E</b> switch</div>');
    }
    b.teams[side].forEach((x, i) => {
      const s = this.teamSlots[i];
      s.classList.toggle('active', x === f);
      s.classList.toggle('out', x.hp <= 0);
      (s.querySelector('u') as HTMLElement).style.width = `${(x.hp / x.maxHp) * 100}%`;
    });
    if (!f) return;
    const key = `${f.uid}`;
    if (this.barKey !== key) {
      this.barKey = key;
      f.set.moves.slice(0, 4).forEach((id, i) => {
        const m = getMove(id);
        const c = this.moveCards[i];
        if (!m) {
          c.innerHTML = '';
          c.disabled = true;
          return;
        }
        c.disabled = false;
        // the button takes the move's type colour; the category sets a texture (physical stripes, special rings, status dots)
        c.style.setProperty('--c', TYPE_COLORS[m.type as TypeName] ?? '#888');
        c.className = `pb-move cat-${m.category.toLowerCase()}`;
        c.title = `${m.name} — ${m.type} · ${m.category}${m.category === 'Status' ? '' : ` · ${m.basePower} power`}`;
        c.innerHTML = `<span class="k">${i + 1}</span><span class="nm">${esc(m.name)}</span><span class="meta"><span class="ty">${m.type}</span><img class="cat" alt="${m.category}" src="${UI}cat-${m.category.toLowerCase()}.png" /><span class="bp">${m.category === 'Status' ? '' : m.basePower}</span><span class="pp"></span></span><i class="cd"></i><span class="cdt"></span>`;
      });
      for (let i = f.set.moves.length; i < 4; i++) {
        this.moveCards[i].innerHTML = '';
        this.moveCards[i].disabled = true;
      }
    }
    f.set.moves.slice(0, 4).forEach((id, i) => {
      const m = getMove(id);
      if (!m) return;
      const c = this.moveCards[i];
      const cd = Math.max(0, f.moveCd[m.id] ?? 0);
      const total = moveCooldown(m);
      (c.querySelector('.cd') as HTMLElement).style.height = `${Math.min(1, cd / total) * 100}%`;
      (c.querySelector('.cdt') as HTMLElement).textContent = cd > 0 ? cd.toFixed(1) : '';
      const pp = f.pp[m.id] ?? 0;
      (c.querySelector('.pp') as HTMLElement).textContent = `${pp}/${movePP(m)} PP`;
      c.classList.toggle('ready', cd <= 0 && pp > 0 && f.phase === 'idle');
      c.classList.toggle('cooling', cd > 0);
      c.classList.toggle('nopp', pp <= 0);
    });
    if (this.dodgeFill) this.dodgeFill.style.width = `${(1 - Math.max(0, f.dodgeCd) / 2) * 100}%`;
  }

  /** Online status pill ("Waiting for opponent…"); null hides it. */
  setNetNotice(text: string | null) {
    if (text) this.netNotice.textContent = text;
    this.netNotice.classList.toggle('show', !!text);
  }

  /** Online: the server's verdict line on the results card (recorded / rating change / no result). */
  setVerdict(text: string) {
    this.verdict = text;
    const line = this.root.querySelector('.res-verdict');
    if (line) line.textContent = text;
  }

  // ───────────────────────── results ─────────────────────────

  showResults(b: Battle, t: [TrainerDef, TrainerDef]) {
    const w = b.winner ?? 0;
    const all = b.teams.flat();
    const mvp = all.reduce((a, x) => ((b.dealt.get(x.uid) ?? 0) + (b.kos.get(x.uid) ?? 0) * 500 > (b.dealt.get(a.uid) ?? 0) + (b.kos.get(a.uid) ?? 0) * 500 ? x : a));
    const mvpUrl = portraitUrl(spriteEntry(mvp.species.id, mvp.species.baseSpecies));
    const row = (x: Fighter) => {
      const url = portraitUrl(spriteEntry(x.species.id, x.species.baseSpecies));
      return `<tr class="${x.hp > 0 ? '' : 'fainted'}"><td><i class="pic" style="${url ? `background-image:url('${url}')` : ''}"></i>${esc(x.name)}</td><td>${b.dealt.get(x.uid) ?? 0}</td><td>${b.kos.get(x.uid) ?? 0}</td><td>${x.hp > 0 ? `${Math.ceil((x.hp / x.maxHp) * 100)}%` : 'KO'}</td></tr>`;
    };
    const ov = el('div', 'results');
    const me = b.playerSide ?? 0;
    const playerWon = this.human && w === me;
    const headline = this.human ? (playerWon ? 'VICTORY!' : 'DEFEAT') : `${esc(t[w].name.replace(/^Professor\s+/i, '').toUpperCase())} WINS!`;
    const online = this.cfg.mode === 'online';
    ov.innerHTML = `
      <div class="res-card">
        <div class="res-head" style="--c:${/^#[0-9a-f]{3,8}$/i.test(t[w].color) ? t[w].color : '#888'}">
          <img src="${esc(t[w].art)}" alt="" />
          <div><div class="res-label">${this.human ? (online ? 'ONLINE BATTLE' : 'BATTLE OVER') : 'WINNER'}</div><div class="res-title">${headline}</div>
          <div class="res-sub">${b.remaining(w)} Pokémon left · ${Math.floor(b.time / 60)}:${String(Math.floor(b.time % 60)).padStart(2, '0')}</div></div>
        </div>
        <div class="res-mvp"><i class="pic big" style="${mvpUrl ? `background-image:url('${mvpUrl}')` : ''}"></i><div><div class="res-label">MVP</div><div class="mvp-name">${esc(mvp.name)}</div><div class="res-sub">${b.dealt.get(mvp.uid) ?? 0} damage · ${b.kos.get(mvp.uid) ?? 0} K.O.</div></div></div>
        <div class="res-tables">
          ${[0, 1].map((s) => `<table><thead><tr><th>${esc(t[s].name)}</th><th>DMG</th><th>KO</th><th>HP</th></tr></thead><tbody>${b.teams[s].map(row).join('')}</tbody></table>`).join('')}
        </div>
        ${this.human ? `<div class="res-share">
          <span class="res-share-label">Share your ${playerWon ? 'win' : 'battle'}</span>
          <div class="res-share-btns">${SHARE_BTNS}</div>
          <span class="res-share-status" role="status"></span>
        </div>` : ''}
        <div class="res-support">
          <p class="res-support-note">Enjoying Pokémon Apex Arena? It’s free — donations help pay for the website and servers. They don’t unlock anything.</p>
          <div class="res-support-btns">
            <a class="btn-res res-kofi" href="${CREATOR.kofi}" target="_blank" rel="noopener noreferrer" title="Support Pokémon Apex Arena on Ko-fi (opens in a new tab)">${CUP_SVG}<span>Support on Ko-fi</span></a>
            <button type="button" class="btn-res" data-a="feedback">Send feedback</button>
          </div>
          <form class="res-fb" hidden>
            <div class="res-fb-cats" role="radiogroup" aria-label="Feedback type">
              ${(['bug', 'idea', 'balance', 'other'] as FeedbackCategory[])
                .map((c, i) => `<label><input type="radio" name="fb-cat" value="${c}"${i === 0 ? ' checked' : ''} /><span>${{ bug: 'Bug', idea: 'Idea', balance: 'Balance', other: 'Other' }[c]}</span></label>`)
                .join('')}
            </div>
            <textarea class="res-fb-text" maxlength="${FEEDBACK_MAX}" rows="3" placeholder="What happened, or what would make the game better? (no personal info)" aria-label="Your feedback"></textarea>
            <div class="res-fb-foot">
              <span class="res-fb-status" role="status"></span>
              <span class="res-fb-count">0/${FEEDBACK_MAX}</span>
              <button type="button" class="btn-res" data-a="fb-cancel">Cancel</button>
              <button type="submit" class="btn-res primary" data-a="fb-send">Send</button>
            </div>
          </form>
        </div>
        ${online ? `<div class="res-verdict">${esc(this.verdict || 'Confirming the result with the server…')}</div>` : ''}
        <div class="res-actions">${
          online
            ? '<button class="btn-res primary" data-a="exit">BACK TO LOBBY</button>'
            : '<button class="btn-res primary" data-a="rematch">REMATCH</button><button class="btn-res" data-a="exit">MAIN MENU</button>'
        }</div>
      </div>`;
    ov.querySelector('[data-a=rematch]')?.addEventListener('click', () => this.act.rematch());
    ov.querySelector('[data-a=exit]')!.addEventListener('click', () => this.act.exit());
    this.bindFeedback(ov, b);
    if (this.human) this.bindShare(ov, b, playerWon, me);
    this.root.appendChild(ov);
  }

  /** Share-your-result buttons: the system share sheet (with a battle screenshot when allowed), X, Facebook, Reddit, copy. */
  private bindShare(ov: HTMLElement, b: Battle, won: boolean, me: number) {
    const t = this.cfg.trainers;
    const opp = t[me === 0 ? 1 : 0].name.replace(/^Professor\s+/i, 'Prof. ');
    const left = b.remaining(me as Side);
    const url = 'https://pokemonapexarena.com/';
    const text = won
      ? `I beat ${opp} in Pokémon Apex Arena with ${left} Pokémon left! Think you can do better?`
      : `${opp} beat me in Pokémon Apex Arena. Rematch time! Can you take them down?`;
    const status = ov.querySelector<HTMLElement>('.res-share-status')!;
    const say = (msg: string) => {
      status.textContent = msg;
      window.setTimeout(() => (status.textContent = ''), 3000);
    };
    const open = (href: string): void => {
      window.open(href, '_blank', 'noopener,noreferrer');
    };
    const shot = (): Promise<File | null> =>
      new Promise((resolve) => {
        const canvas = this.root.parentElement?.querySelector<HTMLCanvasElement>('canvas.battle-canvas');
        if (!canvas) return resolve(null);
        try {
          canvas.toBlob((blob) => resolve(blob ? new File([blob], 'apex-arena-result.png', { type: 'image/png' }) : null), 'image/png');
        } catch {
          resolve(null); // cross-origin sprites can make the canvas unreadable; share text only
        }
      });
    const handlers: Record<string, () => void | Promise<void>> = {
      native: async () => {
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (!nav.share) return handlers.copy();
        const data: ShareData = { title: 'Pokémon Apex Arena', text, url };
        const file = await shot();
        if (file && nav.canShare?.({ files: [file] })) data.files = [file];
        try {
          await nav.share(data);
        } catch {
          /* cancelled */
        }
      },
      x: () => open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`),
      facebook: () => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`),
      reddit: () => open(`https://www.reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(text)}`),
      discord: async () => {
        // Discord has no share link: copy the message, then open the community server to paste it in #share-your-wins
        try {
          await navigator.clipboard.writeText(`${text} ${url}`);
          say('Copied! Paste it in the Discord.');
        } catch {
          /* clipboard blocked: the invite still opens */
        }
        open('https://discord.gg/B3UUkz6PFE');
      },
      copy: async () => {
        try {
          await navigator.clipboard.writeText(`${text} ${url}`);
          say('Copied — paste it anywhere.');
        } catch {
          say('Couldn’t copy on this browser.');
        }
      },
    };
    for (const btn of ov.querySelectorAll<HTMLButtonElement>('[data-share]')) {
      btn.addEventListener('click', () => void handlers[btn.dataset.share!]?.());
    }
  }

  /** Feedback form on the results card: category + message → POST /api/feedback. */
  private bindFeedback(ov: HTMLElement, b: Battle) {
    const open = ov.querySelector<HTMLButtonElement>('[data-a=feedback]')!;
    const form = ov.querySelector<HTMLFormElement>('.res-fb')!;
    const text = form.querySelector<HTMLTextAreaElement>('.res-fb-text')!;
    const count = form.querySelector<HTMLElement>('.res-fb-count')!;
    const status = form.querySelector<HTMLElement>('.res-fb-status')!;
    const send = form.querySelector<HTMLButtonElement>('[data-a=fb-send]')!;
    const show = (on: boolean) => {
      form.hidden = !on;
      open.hidden = on;
      if (on) text.focus();
    };
    open.addEventListener('click', () => show(true));
    form.querySelector('[data-a=fb-cancel]')!.addEventListener('click', () => show(false));
    text.addEventListener('input', () => (count.textContent = `${text.value.length}/${FEEDBACK_MAX}`));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const message = text.value.trim();
      if (!message) {
        status.textContent = 'Write a few words first.';
        return;
      }
      const category = (form.querySelector<HTMLInputElement>('input[name=fb-cat]:checked')?.value ?? 'other') as FeedbackCategory;
      send.disabled = true;
      status.textContent = 'Sending…';
      const r = await sendFeedback({
        category,
        message,
        context: {
          mode: this.cfg.mode,
          era: this.cfg.era,
          arena: this.cfg.arena,
          ticks: b.tick,
          matchId: this.cfg.online?.start.matchId,
        },
      });
      send.disabled = false;
      if (r.ok) {
        form.innerHTML = '<p class="res-fb-thanks">Thanks! Your feedback was sent.</p>';
      } else {
        status.textContent = r.status === 429 ? 'You’ve sent a lot of feedback — try again later.' : 'Couldn’t send right now. Try again in a bit.';
      }
    });
  }

  destroy() {
    this.root.remove();
  }
}
