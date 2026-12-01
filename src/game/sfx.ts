// Battle audio: real Gen 3/4 sound effects (sampled), small synthesized accents, and battle music.

import type { BattleEvent, TrainerDef } from '../types';
import { MUSIC, SFX, SFX_EXTRA, type SfxKey } from '../data/audio';

let ctx: AudioContext | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let sfxVolume = 0.8;
let musicVolume = 0.6;
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();

function ac(): AudioContext | null {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    sfxBus = ctx.createGain();
    sfxBus.gain.value = sfxVolume;
    sfxBus.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicVolume;
    musicBus.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setSfxVolume(v: number) {
  sfxVolume = Math.max(0, Math.min(1, v));
  if (sfxBus) sfxBus.gain.value = sfxVolume;
}
export function setMusicVolume(v: number) {
  musicVolume = Math.max(0, Math.min(1, v));
  if (musicBus) musicBus.gain.value = musicVolume;
}

let recDest: MediaStreamAudioDestinationNode | null = null;

/** Studio recording: a stream carrying the game's sound effects (and the music, if asked). */
export function recordingAudio(music: boolean): MediaStream | null {
  const c = ac();
  if (!c || !sfxBus || !musicBus) return null;
  endRecordingAudio();
  recDest = c.createMediaStreamDestination();
  sfxBus.connect(recDest);
  if (music) musicBus.connect(recDest);
  return recDest.stream;
}

export function endRecordingAudio() {
  if (!recDest) return;
  try {
    sfxBus?.disconnect(recDest);
  } catch {
    /* not connected */
  }
  try {
    musicBus?.disconnect(recDest);
  } catch {
    /* not connected */
  }
  recDest = null;
}

/** Call from a user gesture so browsers allow audio; also warms the sample cache. */
export function unlockAudio() {
  if (!ac()) return;
  for (const url of [...Object.values(SFX), ...Object.values(SFX_EXTRA)]) load(url);
}

function load(url: string): Promise<AudioBuffer | null> {
  const c = ac();
  if (!c) return Promise.resolve(null);
  let p = loading.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((ab) => c.decodeAudioData(ab))
      .then((b) => {
        buffers.set(url, b);
        return b;
      })
      .catch(() => null);
    loading.set(url, p);
  }
  return p;
}

/** Play a sampled effect. Silently skips if not decoded yet (it'll be ready next time). */
export function play(key: SfxKey | keyof typeof SFX_EXTRA, gain = 1, rate = 1) {
  const c = ac();
  if (!c || !sfxBus || sfxVolume <= 0) return;
  const url = (SFX as Record<string, string>)[key] ?? (SFX_EXTRA as Record<string, string>)[key];
  const b = buffers.get(url);
  if (!b) {
    load(url);
    return;
  }
  const src = c.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g).connect(sfxBus);
  src.start();
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0) {
  const c = ac();
  if (!c || !sfxBus || sfxVolume <= 0) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain: number, lp: number, delay = 0, sweepTo?: number) {
  const c = ac();
  if (!c || !sfxBus || !noiseBuf || sfxVolume <= 0) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(lp, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

let lastHit = 0;

export function playEvents(events: BattleEvent[]) {
  for (const e of events) {
    switch (e.t) {
      case 'sendOut':
        play('throw', 0.8);
        setTimeout(() => play('sendOut', 0.9), 480);
        break;
      case 'recall':
        play('recall', 0.8);
        break;
      case 'moveUse':
        noise(0.16, 0.12, 2600, 0, 500); // whoosh accent
        break;
      case 'hit': {
        if (e.damage <= 0) break;
        const now = performance.now();
        if (now - lastHit < 45) break;
        lastHit = now;
        if (e.eff > 1) play('hitSuper');
        else if (e.eff < 1) play('hitWeak');
        else play('hit');
        if (e.crit) tone(1500, 0.08, 'square', 0.05, 2400);
        break;
      }
      case 'miss':
        noise(0.24, 0.1, 4200, 0, 300);
        break;
      case 'heal':
        tone(660, 0.12, 'sine', 0.06, 990);
        tone(990, 0.16, 'sine', 0.05, 1320, 0.08);
        break;
      case 'boost':
        e.amount > 0 ? tone(440, 0.24, 'triangle', 0.07, 880) : tone(660, 0.24, 'triangle', 0.07, 330);
        break;
      case 'ability':
        tone(784, 0.1, 'square', 0.05);
        tone(1175, 0.18, 'square', 0.05, undefined, 0.08);
        break;
      case 'weather':
        if (e.weather) noise(1.4, 0.16, 1200, 0, 400);
        break;
      case 'faint':
        play('faint', 0.9);
        noise(1.6, 0.08, 2200, 0.35, 900); // crowd roar
        break;
      case 'win':
        play('victory', 0.9);
        break;
    }
  }
}

// ───────────────────────── music ─────────────────────────

const CHAMPIONS = /red|blue|lance|cynthia|steven|wallace|alder|diantha|leon|geeta|champion/;
const VILLAINS = /giovanni|rocket|archie|maxie|cyrus|ghetsis|lysandre|n$/;
const RIVALS = /silver|rival|gold|hop|nemona/;
const LEADERS = /brock|misty|surge|erika|koga|janine|sabrina|blaine|falkner|bugsy|whitney|morty|chuck|jasmine|pryce|clair|lorelei|bruno|agatha|will|karen/;

/** Picks the theme that fits the opposing trainer (like the games do). */
/** Arena details used to pick music (a subset of ArenaTheme, so sfx stays independent of the renderer). */
export interface MusicArena {
  id: string;
  name?: string;
  region?: string;
  kind?: string;
}

const NEW_REGIONS = /sinnoh|unova|kalos|alola|galar|paldea/i;
const CHAMPION_ARENA = /league|plateau|stadium|summit|pillar|victory-road|cerulean-cave|area-zero|battle-tree|champion|elite|hall-of-fame|sky/;
const VILLAIN_ARENA = /hideout|rocket|silph|galactic|plasma|aqua|magma|flare|skull|power-plant|pokemon-tower|lab/;

/**
 * Battle music follows the arena first (gyms, villain bases and legendary/league venues each have their own
 * theme), then the opponent (champions, villains, rivals), and otherwise rotates by arena so routes vary.
 */
export function pickTrack(t: TrainerDef, arena?: MusicArena) {
  const by = (tid: string) => MUSIC.find((m) => m.id === tid) ?? MUSIC[0];
  const who = `${t.id} ${t.title ?? ''}`.toLowerCase();
  const where = `${arena?.id ?? ''} ${(arena?.name ?? '').toLowerCase()}`;
  const newSide = NEW_REGIONS.test(arena?.region ?? '');
  // signature opponents keep their own theme anywhere
  if (/cynthia/.test(who)) return by('dppt-champion');
  if (VILLAINS.test(who)) return by('hgss-team-rocket');
  // then the arena sets the mood
  if (arena) {
    if (/gym/.test(where)) return by('hgss-gym-leader-kanto');
    if (VILLAIN_ARENA.test(where)) return by('hgss-team-rocket');
    if (CHAMPION_ARENA.test(where)) return by(newSide ? 'dppt-champion' : 'hgss-champion');
  }
  if (CHAMPIONS.test(who)) return by(newSide ? 'dppt-champion' : 'hgss-champion');
  if (RIVALS.test(who)) return by('hgss-rival');
  if (LEADERS.test(who) || /gym|elite/.test(who)) return by('hgss-gym-leader-kanto');
  // ordinary routes, towns, caves: alternate between the two trainer-battle themes per arena
  if (arena) {
    let h = 0;
    for (const c of arena.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return by(h % 3 === 0 ? 'hgss-rival' : 'hgss-trainer-kanto');
  }
  return by('hgss-trainer-kanto');
}

/** Streams a track and restarts it (crossfaded) before the rip's built-in fade-out. */
export class MusicPlayer {
  private els: HTMLAudioElement[] = [];
  private cur = 0;
  private timer = 0;
  private stopped = false;

  constructor(private track: (typeof MUSIC)[number]) {}

  start() {
    const c = ac();
    if (!c || !musicBus) return;
    for (let i = 0; i < 2; i++) {
      const el = new Audio(this.track.src);
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      c.createMediaElementSource(el).connect(musicBus);
      this.els.push(el);
    }
    this.playOn(0);
  }

  private playOn(i: number) {
    if (this.stopped) return;
    const el = this.els[i];
    el.currentTime = 0;
    el.volume = 1;
    el.play().catch(() => undefined);
    this.cur = i;
    const restartIn = Math.max(10, this.track.fadeStart - 2) * 1000;
    this.timer = window.setTimeout(() => {
      // crossfade the old one out while the new one starts
      const old = this.els[i];
      this.playOn(1 - i);
      const t0 = performance.now();
      const fade = () => {
        const k = (performance.now() - t0) / 1500;
        old.volume = Math.max(0, 1 - k);
        if (k < 1 && !this.stopped) requestAnimationFrame(fade);
        else old.pause();
      };
      fade();
    }, restartIn);
  }

  pause(p: boolean) {
    const el = this.els[this.cur];
    if (!el) return;
    if (p) el.pause();
    else el.play().catch(() => undefined);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const el of this.els) {
      el.pause();
      el.src = '';
    }
  }
}
