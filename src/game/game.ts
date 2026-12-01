// Battle screen: owns the sim, the canvas renderer and the HUD, and runs the frame loop.

import { Battle, type PlayerInput } from '../sim/battle';
import { Lockstep, MAX_DELAY } from './netplay';
import { GRACE_MS, type MatchEnd, type RoomServerMsg } from '../net/rt-types';
import { Renderer } from '../render/renderer';
import { ARENAS } from '../render/arena';
import { loadManifest, preload, spriteEntry } from '../render/sprites';
import { getSpecies } from '../data/dex';
import type { SpriteEntry } from '../types';
import type { BattleConfig, BattleResult } from './config';
import { Hud } from './hud';
import { arenaEra } from '../data/era';
import { MusicPlayer, endRecordingAudio, pickTrack, play, playEvents, recordingAudio, setMusicVolume, setSfxVolume, unlockAudio } from './sfx';
import { Recorder, downloadBlob, recordingSupported } from './recorder';
import { OUTRO_SECS } from '../render/broadcast';
import { getSettings, onSettingsChange } from '../ui/store';

const STEP = 1 / 60;
/** Spectators trail the slower player by this many ticks so jittery input batches don't stop-start the playback. */
const SPECTATE_BUFFER = 12;
/** Catch-up runs as many steps as fit in this much of a frame, so a long fast-forward never locks the page up. */
const CATCHUP_BUDGET_MS = 10;
/** Online, while the tab is hidden (no requestAnimationFrame): keep stepping from a timer so the match goes on. */
const HIDDEN_TICK_MS = 100;

export class BattleScreen {
  private root: HTMLElement;
  private cfg: BattleConfig;
  private canvas: HTMLCanvasElement;
  private battle!: Battle;
  private renderer!: Renderer;
  private hud!: Hud;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private speed: number;
  private paused = false;
  private running = false;
  private ended = false;
  /** brief freeze on heavy hits (hit-stop) */
  private hitStop = 0;
  private music: MusicPlayer | null = null;
  private endT = 0;
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private onExit: () => void;
  private onRematch: (cfg: BattleConfig) => void;
  private onResult?: (r: BattleResult) => void;
  private disposers: (() => void)[] = [];
  // ── online (lockstep) ──
  private ls: Lockstep | null = null;
  private onOnlineEnd?: (end: MatchEnd) => void;
  private serverEnd: MatchEnd | null = null;
  private stallMs = 0;
  private rttT = 0;
  /** spectator stalled: wait for SPECTATE_BUFFER ticks of input before playing on */
  private specHold = false;
  private peerDown: { side: 0 | 1; until: number } | null = null;
  /** winner the server declared when the match ended early (forfeit / disconnect) */
  private forcedWinner: 0 | 1 | null = null;
  // ── Studio recording ──
  private recorder: Recorder | null = null;
  private recPill: HTMLElement | null = null;
  private recDone = false;

  constructor(
    parent: HTMLElement,
    cfg: BattleConfig,
    onExit: () => void,
    onRematch: (cfg: BattleConfig) => void,
    onResult?: (r: BattleResult) => void,
    onOnlineEnd?: (end: MatchEnd) => void,
  ) {
    this.onResult = onResult;
    this.onOnlineEnd = onOnlineEnd;
    if (cfg.mode === 'online' && cfg.online) {
      // build the lockstep battle and start listening at once: the other player's inputs may arrive while we load
      const online = cfg.online;
      this.ls = new Lockstep(online.start, (m) => online.link.send(m));
      if (online.catchup) this.ls.catchup(online.catchup.logs, online.catchup.upto);
      this.ls.setRtt(online.link.rtt);
      const off = online.link.on((m) => {
        this.onNet(m);
        // hidden tab: incoming inputs drive the sim, so the other player never waits on us
        if (m.t === 'in' && document.hidden) this.tickHidden();
      });
      this.disposers.push(off);
      const timer = window.setInterval(() => document.hidden && this.tickHidden(), HIDDEN_TICK_MS);
      this.disposers.push(() => clearInterval(timer));
    }
    this.cfg = cfg;
    this.speed = cfg.speed;
    this.onExit = onExit;
    this.onRematch = onRematch;
    this.root = document.createElement('div');
    this.root.className = 'battle-screen';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'battle-canvas';
    this.root.appendChild(this.canvas);
    if (cfg.record) {
      // the canvas renders at the exact video size and is letterboxed on screen
      this.root.classList.add('is-recording');
    }
    parent.appendChild(this.root);
  }

  async start() {
    unlockAudio();
    const st = getSettings();
    setSfxVolume(st.sfxVolume > 1 ? st.sfxVolume / 100 : st.sfxVolume);
    setMusicVolume(st.musicVolume > 1 ? st.musicVolume / 100 : st.musicVolume);
    this.disposers.push(
      onSettingsChange((s) => {
        setSfxVolume(s.sfxVolume > 1 ? s.sfxVolume / 100 : s.sfxVolume);
        setMusicVolume(s.musicVolume > 1 ? s.musicVolume / 100 : s.musicVolume);
        this.renderer.opts = { shake: s.screenShake, numbers: s.damageNumbers, tags: s.showNameTags };
      }),
    );
    const loading = document.createElement('div');
    loading.className = 'battle-loading';
    loading.innerHTML = '<div class="spin"></div><div>Loading sprites…</div>';
    this.root.appendChild(loading);

    await loadManifest();
    // preload every forme a fighter can appear as: its set species, the base forme (megas start there)
    // and any mega forme a held stone can turn it into — so the transformation never pops in
    const ids = new Set<string>();
    for (const s of this.cfg.trainers.flatMap((t) => t.team)) {
      const sp = getSpecies(s.species);
      const id = sp?.id ?? s.species;
      ids.add(id);
      if (sp?.isMega) ids.add(getSpecies(sp.baseSpecies)?.id ?? id);
      else if (s.item) for (const suf of ['mega', 'megax', 'megay', 'megaz']) if (getSpecies(id + suf)?.isMega) ids.add(id + suf);
    }
    const entries = [...ids]
      .map((id) => spriteEntry(id, getSpecies(id)?.baseSpecies))
      .filter((e): e is SpriteEntry => !!e);
    await Promise.race([preload(entries), new Promise((r) => setTimeout(r, 8000))]);
    await document.fonts?.ready;
    loading.remove();

    const theme = ARENAS.find((a) => a.id === this.cfg.arena) ?? ARENAS[0];
    this.battle = this.ls
      ? this.ls.battle
      : new Battle({
          seed: this.cfg.seed,
          teams: [this.cfg.trainers[0].team, this.cfg.trainers[1].team],
          names: [this.cfg.trainers[0].name, this.cfg.trainers[1].name],
          playerSide: this.cfg.mode === 'play' ? 0 : null,
          difficulty: this.cfg.difficulty,
        });
    this.renderer = new Renderer(this.canvas, theme, this.cfg.trainers);
    const prefs = getSettings();
    // which generation's real trainers fill the stands (renderer reads `era` when it supports it)
    Object.assign(this.renderer, { era: this.cfg.era ?? arenaEra(this.cfg.arena) });
    this.renderer.opts = { shake: prefs.screenShake, numbers: prefs.damageNumbers, tags: prefs.showNameTags };
    this.hud = new Hud(
      this.root,
      this.cfg,
      {
      pause: () => this.togglePause(),
      setSpeed: (s) => {
        this.speed = s;
        this.hud.setSpeed(s);
      },
      exit: () => this.exit(),
      rematch: () => this.rematch(),
      input: {
        move: (i) => (this.inp.move = i),
        dodge: () => (this.inp.dodge = true),
        switchDir: (d) => (this.inp.switchDir = d),
        stick: (x, y) => {
          this.stick.x = x;
          this.stick.y = y;
        },
      },
      },
      theme.name,
    );
    // the broadcast overlay (scoreboard, banners, move names, intro) is drawn on the canvas, last each frame
    this.hud.broadcast.toScreen = (x, y) => this.renderer.toScreen(x, y);
    this.renderer.overlay = (ctx, w, h) => {
      this.hud.drawOverlay(ctx, this.battle, w, h);
      const d = this.hud.broadcast.lastDock;
      this.renderer.safeTop = this.hud.broadcast.dock === 'top' ? d.y + d.h : 0;
      this.renderer.safeBottom = this.cfg.record ? 0 : this.hud.barHeight;
    };
    if (this.cfg.record) {
      this.renderer.setFixedSize({ w: this.cfg.record.width, h: this.cfg.record.height });
      // Shorts: get closer to the action
      if (this.cfg.record.height > this.cfg.record.width) this.renderer.portraitSpan = 600;
    }
    this.bindInput();
    const fit = () => {
      // recording: show the fixed-size canvas letterboxed in the window
      const r = this.cfg.record;
      if (!r) return;
      const k = Math.min(this.root.clientWidth / r.width, this.root.clientHeight / r.height);
      this.canvas.style.width = `${Math.floor(r.width * k)}px`;
      this.canvas.style.height = `${Math.floor(r.height * k)}px`;
    };
    fit();
    const onResize = () => {
      fit();
      this.renderer.resize();
    };
    window.addEventListener('resize', onResize);
    this.disposers.push(() => window.removeEventListener('resize', onResize));

    // draw the arena behind the intro
    this.renderer.render(this.battle, 0);
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.paused = true;
    play('vsIntro');
    const arenaTheme = ARENAS.find((x) => x.id === this.cfg.arena);
    this.music = new MusicPlayer(pickTrack(this.cfg.trainers[1], arenaTheme));
    this.music.start();
    this.disposers.push(() => this.music?.stop());
    if (this.cfg.record) this.startRecording();
    await this.hud.playIntro();
    if (!this.running) return;
    this.last = performance.now();
    this.hud.showBanner('FIGHT!', 'fight', 1.1);
    this.paused = false;
  }

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = this.advance(now, false);
    this.renderer.render(this.battle, this.paused ? 0 : dt);
    this.hud.update(this.battle, dt);
    if (this.recPill && this.recorder) {
      const s = Math.floor(this.recorder.seconds);
      this.recPill.textContent = `● REC ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}  ·  ${this.cfg.record!.width}×${this.cfg.record!.height}`;
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Online match in a hidden tab: step the sim (no drawing) so inputs keep flowing to the room. */
  private tickHidden() {
    if (this.running && this.ls && this.battle) this.advance(performance.now(), true);
  }

  /** Run the sim up to `now`; returns the frame dt. `hidden`: the tab is in the background (no rendering, no sound). */
  private advance(now: number, hidden: boolean): number {
    const t0 = performance.now();
    const dt = Math.max(0, Math.min(hidden ? 1 : 0.05, (now - this.last) / 1000));
    this.last = now;
    if (!this.paused) {
      this.applyInput();
      const scale = this.renderer.slowmo > 0 ? 0.35 : 1;
      if (this.hitStop > 0) this.hitStop -= dt;
      else this.acc += dt * this.speed * scale;
      let steps = 0;
      let maxSteps = hidden ? 240 : 12;
      let quiet = this.speed > 2 || hidden;
      if (this.ls) {
        const ls = this.ls;
        // Fell behind (slow device, tab was hidden, reconnect, late spectator): run extra steps to catch up.
        // A player is behind when the opponent's inputs run well past the input delay; a spectator when both do.
        const known = ls.you === null ? Math.min(ls.known[0], ls.known[1]) : ls.known[1 - ls.you];
        const target = ls.you === null ? SPECTATE_BUFFER : MAX_DELAY;
        const lag = known - this.battle.tick - target;
        if (lag > 20) {
          this.acc += Math.min(lag, 240) * STEP;
          maxSteps = 240;
          quiet = quiet || lag > 60;
        }
        // spectators: after a stall, wait for a little buffer instead of stepping each batch as it lands
        if (ls.you === null) {
          const headroom = known - this.battle.tick;
          if (headroom <= 0) this.specHold = true;
          else if (headroom >= SPECTATE_BUFFER) this.specHold = false;
        }
        this.rttT -= dt;
        if (this.rttT <= 0) {
          this.rttT = 1;
          this.ls.setRtt(this.cfg.online!.link.rtt);
        }
      }
      let stalled = false;
      if (this.specHold) {
        stalled = true;
        this.acc = Math.min(this.acc, STEP * 2);
      }
      while (!this.specHold && this.acc >= STEP && steps < maxSteps) {
        // a long catch-up is spread over several frames rather than freezing this one
        if (steps >= 12 && performance.now() - t0 > CATCHUP_BUDGET_MS) break;
        if (this.ls) {
          if (!this.ls.step(STEP)) {
            stalled = true;
            this.acc = Math.min(this.acc, STEP * 2);
            break;
          }
        } else this.battle.step(STEP);
        this.acc -= STEP;
        steps++;
        const ev = this.battle.drain();
        if (ev.length) {
          this.renderer.onEvents(this.battle, ev);
          this.hud.onEvents(this.battle, ev);
          if (!quiet) playEvents(ev);
          for (const e of ev) {
            if (e.t === 'hit' && e.damage > 0) {
              const f = this.battle.active[e.side];
              const frac = f ? e.damage / f.maxHp : 0;
              if (frac > 0.18 || e.crit) this.hitStop = Math.max(this.hitStop, Math.min(0.12, 0.04 + frac * 0.15));
            }
          }
        }
      }
      // a catch-up cut short by the frame budget carries over, but never piles up without bound
      if (this.ls) this.acc = Math.min(this.acc, 240 * STEP);
      if (this.ls) this.updateNetNotice(stalled, dt);
      if ((this.battle.over || this.forcedWinner !== null) && !this.ended) {
        this.ended = true;
        this.endT = 0;
        const w = this.battle.over ? (this.battle.winner ?? 0) : this.forcedWinner!;
        // CPU fights report locally (journey + leaderboard); online results come from the server
        if (!this.ls) this.onResult?.({ cfg: this.cfg, winner: w, time: this.battle.time, remaining: this.battle.remaining(w), log: this.battle.inputLog, ticks: this.battle.tick });
        this.hud.showBanner(`${this.cfg.trainers[w].name.replace(/^Professor\s+/i, '').toUpperCase()} WINS!`, 'win', 2.4);
      }
      if (this.ended && this.recorder) {
        // recording: winner card, then stop + download, then the normal results
        this.endT += dt;
        const w = this.battle.winner ?? this.forcedWinner ?? 0;
        if (this.endT > 2.4 && this.endT - dt <= 2.4) this.hud.startOutro(w);
        if (this.endT > 2.4 + OUTRO_SECS && !this.recDone) {
          this.recDone = true;
          void this.finishRecording(false).then(() => this.hud.showResults(this.battle, this.cfg.trainers));
        }
      } else if (this.ended) {
        this.endT += dt;
        if (this.endT > 2.6 && this.endT - dt <= 2.6) {
          if (this.forcedWinner !== null && !this.battle.over) this.battle.winner = this.forcedWinner;
          this.hud.showResults(this.battle, this.cfg.trainers);
          if (this.ls) this.hud.setNetNotice(null);
        }
      }
    }
    return dt;
  }

  // ───────────────────────── Studio recording ─────────────────────────

  private startRecording() {
    const r = this.cfg.record!;
    if (!recordingSupported()) {
      this.hud.setNetNotice('This browser can’t record video — use Chrome or Edge.');
      return;
    }
    try {
      this.recorder = new Recorder(this.canvas, recordingAudio(r.music), r);
      this.recorder.start();
    } catch (err) {
      console.warn('[studio] recording failed to start', err);
      this.recorder = null;
      this.hud.setNetNotice('Recording could not start.');
      return;
    }
    this.recPill = document.createElement('div');
    this.recPill.className = 'rec-pill';
    this.root.appendChild(this.recPill);
  }

  /** Stop, save the file. `partial` = the battle was left early. */
  private async finishRecording(partial: boolean) {
    const rec = this.recorder;
    if (!rec) return;
    this.recorder = null;
    const blob = await rec.stop();
    endRecordingAudio();
    this.recPill?.remove();
    const slug = (t: string) => t.toLowerCase().replace(/^professor\s+/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const [a, b] = this.cfg.trainers;
    const r = this.cfg.record!;
    const name = `apex-arena_${slug(a.name)}-vs-${slug(b.name)}_${slug(this.cfg.arena)}_${r.width}x${r.height}${partial ? '_partial' : ''}.${rec.extension}`;
    if (blob.size) downloadBlob(blob, name);
  }

  /** Where keyboard / touch / pad input goes: the sim (play) or the lockstep scheduler (online). */
  private get inp(): PlayerInput {
    return this.ls ? this.ls.local : this.battle.input;
  }

  /** This client controls a side (play mode or an online player, not a spectator). */
  private get human(): boolean {
    return this.cfg.mode === 'play' || (!!this.ls && this.ls.you !== null);
  }

  // ───────────────────────── online ─────────────────────────

  private onNet(m: RoomServerMsg) {
    const ls = this.ls;
    if (!ls) return;
    switch (m.t) {
      case 'in':
        ls.receive(m.side, m.b);
        break;
      case 'catchup':
        ls.catchup(m.logs, m.upto);
        break;
      case 'peer':
        this.peerDown = m.connected ? null : { side: m.side, until: performance.now() + (m.graceMs || GRACE_MS) };
        break;
      case 'end':
        this.onServerEnd(m.end);
        break;
      case 'error':
        this.hud?.setNetNotice(m.message);
        break;
      default:
        break;
    }
  }

  private onServerEnd(end: MatchEnd) {
    this.serverEnd = end;
    this.peerDown = null;
    const you = this.ls?.you ?? null;
    let text: string;
    if (end.winner === null) {
      text =
        end.reason === 'desync'
          ? 'The two games went out of sync — no result was recorded.'
          : end.reason === 'disagree'
            ? 'The players reported different results — no result was recorded.'
            : 'The match was called off — no result was recorded.';
    } else {
      const won = you !== null && end.winner === you;
      const how = end.reason === 'forfeit' ? ' by forfeit' : end.reason === 'disconnect' ? ' (opponent disconnected)' : '';
      const delta = end.ratingDelta && you !== null ? end.ratingDelta[you] : 0;
      const rating = end.ratingDelta && you !== null ? ` · Rating ${delta >= 0 ? '+' : ''}${delta}` : '';
      text = you === null ? `Result confirmed${how}.` : `${won ? 'Win' : 'Loss'}${how}${end.recorded ? ' recorded' : ''}${rating}.`;
    }
    this.hud?.setVerdict(text);
    // the match ended before a KO here (forfeit / disconnect / desync): end the local battle too
    if (!this.battle?.over && !this.ended) {
      if (end.winner !== null) this.forcedWinner = end.winner;
      else this.hud?.setNetNotice(text);
    }
  }

  private updateNetNotice(stalled: boolean, dt: number) {
    if (this.ended) return;
    this.stallMs = stalled ? this.stallMs + dt * 1000 : 0;
    if (this.peerDown) {
      const left = Math.max(0, Math.ceil((this.peerDown.until - performance.now()) / 1000));
      const who = this.cfg.trainers[this.peerDown.side].name;
      this.hud.setNetNotice(`${who} disconnected — waiting ${left}s`);
    } else if (this.serverEnd && this.serverEnd.winner === null) {
      // keep the "no result" notice up
    } else if (this.stallMs > 400) {
      this.hud.setNetNotice(this.ls?.you === null ? 'Buffering…' : 'Waiting for opponent…');
    } else this.hud.setNetNotice(null);
  }

  private applyInput() {
    if (!this.human) return;
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (Math.abs(this.stick.x) > 0.15 || Math.abs(this.stick.y) > 0.15) {
      x = this.stick.x;
      y = this.stick.y;
    }
    // gamepad
    const pad = navigator.getGamepads?.().find((p) => p);
    if (pad) {
      const [ax, ay] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
      if (Math.hypot(ax, ay) > 0.25) {
        x = ax;
        y = ay;
      }
      const pressed = (i: number) => pad.buttons[i]?.pressed;
      const edge = (this as unknown as { _pad?: boolean[] })._pad ?? [];
      [0, 1, 2, 3].forEach((i) => {
        if (pressed(i) && !edge[i]) this.inp.move = i;
      });
      if ((pressed(5) || pressed(7)) && !(edge[5] || edge[7])) this.inp.dodge = true;
      if (pressed(4) && !edge[4]) this.inp.switchDir = 1;
      (this as unknown as { _pad?: boolean[] })._pad = pad.buttons.map((b) => b.pressed);
    }
    this.inp.mx = x;
    this.inp.my = y;
  }

  private bindInput() {
    const down = (e: KeyboardEvent) => {
      // typing in a form (results feedback box) must not drive the battle
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return;
      if (e.code === 'Escape') {
        if (this.ended) this.exit();
        else if (this.ls) this.hud?.toggleOptions(); // online: options panel, the match keeps running
        else this.togglePause();
        return;
      }
      if (e.code === 'KeyP') return this.togglePause();
      if (!this.human && this.ls) return;
      if (this.cfg.mode === 'watch') {
        if (e.code === 'Digit1') this.hud && (this.speed = 1, this.hud.setSpeed(1));
        if (e.code === 'Digit2') this.hud && (this.speed = 2, this.hud.setSpeed(2));
        if (e.code === 'Digit3' || e.code === 'Digit4') this.hud && (this.speed = 4, this.hud.setSpeed(4));
        return;
      }
      this.keys.add(e.code);
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (n >= 0) this.inp.move = n;
      if (e.code === 'KeyJ') this.inp.move = 0;
      if (e.code === 'KeyK') this.inp.move = 1;
      if (e.code === 'KeyL') this.inp.move = 2;
      if (e.code === 'Semicolon') this.inp.move = 3;
      if (e.code === 'Space') {
        e.preventDefault();
        this.inp.dodge = true;
      }
      if (e.code === 'KeyQ') this.inp.switchDir = -1;
      if (e.code === 'KeyE') this.inp.switchDir = 1;
      if (e.code.startsWith('Arrow')) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const blur = () => this.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    this.disposers.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    });
  }

  private togglePause() {
    if (this.ended || !this.hud || this.ls) return;
    this.paused = !this.paused;
    this.music?.pause(this.paused);
    this.hud.setPaused(this.paused);
  }

  private rematch() {
    const cfg = { ...this.cfg, seed: (Math.random() * 2 ** 32) >>> 0 };
    this.destroy();
    this.onRematch(cfg);
  }

  private exit() {
    if (this.ls) {
      const over = this.ended || this.battle?.over || !!this.serverEnd;
      if (!over && this.ls.you !== null) {
        if (!window.confirm('Leave the battle? This counts as a forfeit.')) return;
        this.cfg.online!.link.send({ t: 'forfeit' });
      }
      const end: MatchEnd = this.serverEnd ?? { matchId: this.ls.start.matchId, winner: null, reason: 'aborted', recorded: false };
      this.destroy();
      this.onOnlineEnd?.(end);
      this.onExit();
      return;
    }
    if (this.recorder) void this.finishRecording(true);
    this.destroy();
    this.onExit();
  }

  /** for debugging from the console */
  get debugBattle() {
    return this.battle;
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.disposers.forEach((d) => d());
    this.hud?.destroy();
    this.root.remove();
  }
}
