// Online battles: lockstep driver around the deterministic Battle sim (see docs/online-play.md).
//
// Both players run the same Battle (humans = [0, 1], every side played from an input log). Local input sampled while
// the sim is at tick t is scheduled for tick t + D and sent to the room; the sim only steps tick t once both sides'
// inputs through t are known. D is chosen per client from its own ping (frames carry absolute ticks, so the two
// clients need not use the same delay). Spectators do the same with both sides remote.

import type { Side, TrainerDef } from '../types';
import type { BattleConfig, OnlineMatch } from './config';
import { HASH_EVERY, type InputBatch, type MatchStart, type RoomClientMsg, type RoomLink } from '../net/rt-types';
import { avatarUrl, isAvatar } from '../data/avatars';
import { Battle, type InputFrame, type PlayerInput } from '../sim/battle';


function playerTrainer(p: MatchStart['profiles'][number], side: 0 | 1, start: MatchStart): TrainerDef {
  return {
    id: `pvp-${p.id}`,
    name: p.name,
    art: avatarUrl(p.avatar),
    color: side === 0 ? '#2a75bb' : '#c0392b',
    team: start.teams[side],
    title: 'Online trainer',
    overworld: isAvatar(p.avatar) ? p.avatar : undefined,
  };
}

/** The BattleConfig for an online match: everything comes from the server's MatchStart. */
export function onlineConfig(link: RoomLink, start: MatchStart, catchup?: OnlineMatch['catchup']): BattleConfig {
  return {
    mode: 'online',
    trainers: [playerTrainer(start.profiles[0], 0, start), playerTrainer(start.profiles[1], 1, start)],
    arena: start.arena,
    seed: start.seed,
    difficulty: 'normal',
    speed: 1,
    era: start.era,
    online: { link, start, catchup },
  };
}

/** Ticks between outgoing input batches (60 / 3 = 20 Hz). */
const SEND_EVERY = 3;
/** Never send batches faster than this (the room allows 60 messages/s per socket, pings and hashes included). */
const MIN_FLUSH_MS = 33;
/** The server rejects batches spanning more ticks than this. */
const MAX_BATCH_SPAN = 600;
const TICK_MS = 1000 / 60;
export const MAX_DELAY = 15;
/**
 * At most this many hashes per second. A client catching up (hidden tab, slow device, reconnect) runs hundreds of
 * ticks in one go; one hash per HASH_EVERY ticks would then blow the room's 60 messages/s limit and get the socket
 * closed mid-match. Skipping a few hashes is harmless: the server only compares ticks both sides reported.
 */
const MIN_HASH_MS = 250;

/** Input delay (ticks) that covers one-way latency + batching + a little jitter. */
export function delayFor(rttMs: number, min: number): number {
  const ms = rttMs / 2 + SEND_EVERY * TICK_MS + 12;
  return Math.max(min, Math.min(MAX_DELAY, Math.ceil(ms / TICK_MS)));
}

export class Lockstep {
  readonly battle: Battle;
  readonly you: Side | null;
  /** the local player's live input; the battle screen writes keyboard / touch / pad state here */
  readonly local: PlayerInput = { mx: 0, my: 0, move: null, dodge: false, switchDir: 0 };
  /** inputs known through this tick (inclusive), per side */
  readonly known: [number, number];
  /** every frame seen per side (for the 'over' report and debugging) */
  readonly logs: [InputFrame[], InputFrame[]] = [[], []];
  /** current local input delay in ticks */
  delay: number;
  /** consecutive frames spent waiting for the other side (UI shows "waiting for opponent…") */
  stalledMs = 0;
  overSent = false;
  private readonly minDelay: number;
  private out: InputFrame[] = [];
  private lastSentUpto: number;
  private lastKey = '';
  private lastHashTick = 0;
  private lastHashAt = -1e9;
  private lastFlushAt = -1e9;

  constructor(
    readonly start: MatchStart,
    private readonly send: (msg: RoomClientMsg) => void,
    /** wall clock in ms (tests pass a fake one) */
    private readonly now: () => number = () => performance.now(),
  ) {
    this.you = start.you;
    this.minDelay = Math.max(1, start.delay);
    this.delay = this.minDelay;
    this.known = [this.minDelay - 1, this.minDelay - 1];
    this.lastSentUpto = this.minDelay - 1;
    this.battle = new Battle({
      seed: start.seed,
      teams: start.teams,
      names: [start.profiles[0].name, start.profiles[1].name],
      playerSide: start.you,
      humans: [0, 1],
      replays: [[], []],
      arenaEvents: start.events,
    });
  }

  /** Remote (or catch-up) frames for one side. */
  receive(side: Side, b: InputBatch) {
    if (side === this.you) return; // our own frames are applied locally when sampled
    const fresh = b.f.filter((fr) => fr[0] > this.known[side]);
    if (fresh.length) {
      this.battle.feed(side, fresh);
      for (const fr of fresh) this.logs[side].push(fr);
    }
    if (b.upto > this.known[side]) this.known[side] = b.upto;
  }

  /**
   * Reconnect / spectator catch-up: both full logs as the server has them. For our own side, anything we sent
   * that never reached the server (a batch lost with the dropped socket) is sent again.
   */
  catchup(logs: [InputFrame[], InputFrame[]], upto: [number, number]) {
    for (const side of [0, 1] as Side[]) {
      if (side === this.you) {
        this.resendSince(upto[side]);
        continue;
      }
      const fresh = logs[side].filter((fr) => fr[0] > this.known[side]);
      this.battle.feed(side, fresh);
      for (const fr of fresh) this.logs[side].push(fr);
      if (upto[side] > this.known[side]) this.known[side] = upto[side];
    }
  }

  private resendSince(serverUpto: number) {
    const side = this.you!;
    const known = this.known[side];
    if (serverUpto < known) {
      const frames = this.logs[side].filter((fr) => fr[0] > serverUpto);
      for (let from = serverUpto; from < known; from = Math.min(known, from + MAX_BATCH_SPAN)) {
        const to = Math.min(known, from + MAX_BATCH_SPAN);
        this.send({ t: 'in', b: { upto: to, f: frames.filter((fr) => fr[0] > from && fr[0] <= to) } });
      }
    }
    this.out = [];
    this.lastSentUpto = known;
    this.lastFlushAt = this.now();
  }

  /** Re-pick the local delay from the measured round trip (only ever schedules later than already promised). */
  setRtt(rttMs: number) {
    if (rttMs > 0) this.delay = delayFor(rttMs, this.minDelay);
  }

  canStep(): boolean {
    const t = this.battle.tick;
    return !this.battle.over && this.known[0] >= t && this.known[1] >= t;
  }

  /** Step one tick if allowed: samples + schedules local input first. Returns false when waiting on the other side. */
  step(dt: number): boolean {
    if (this.you !== null) this.sampleLocal();
    if (!this.canStep()) {
      // waiting on the other side: make sure everything we promised has gone out (or both sides wait forever)
      if (this.you !== null && this.known[this.you] > this.lastSentUpto) this.flush(false);
      return false;
    }
    this.battle.step(dt);
    const t = this.battle.tick;
    if (this.you !== null) {
      if (t - this.lastHashTick >= HASH_EVERY && t % HASH_EVERY === 0 && this.now() - this.lastHashAt >= MIN_HASH_MS) {
        this.lastHashTick = t;
        this.lastHashAt = this.now();
        this.send({ t: 'hash', tick: t, h: this.battle.stateHash() });
      }
      if (this.battle.over && !this.overSent && this.battle.winner !== null) {
        this.flush(true);
        this.overSent = true;
        this.send({ t: 'over', winner: this.battle.winner, tick: t, h: this.battle.stateHash() });
      }
    }
    return true;
  }

  /**
   * Quantise + schedule the local input for tick (current + delay). While we've already promised that far (stalled,
   * or the delay just shrank) nothing is consumed: the input waits until the sim catches up.
   */
  private sampleLocal() {
    const side = this.you!;
    const at = this.battle.tick + this.delay;
    if (at <= this.known[side]) return;
    const inp = this.local;
    const mx = Math.round(Math.max(-1, Math.min(1, inp.mx)) * 100) / 100;
    const my = Math.round(Math.max(-1, Math.min(1, inp.my)) * 100) / 100;
    const mv = inp.move ?? -1;
    const dg = inp.dodge ? 1 : 0;
    const sw = Math.sign(inp.switchDir);
    const key = `${mx},${my}`;
    const press = mv >= 0 || dg === 1 || sw !== 0;
    if (key !== this.lastKey || press) {
      const fr: InputFrame = [at, mx, my, mv, dg, sw];
      this.battle.feed(side, [fr]);
      this.logs[side].push(fr);
      this.out.push(fr);
      this.lastKey = key;
    }
    inp.move = null;
    inp.dodge = false;
    inp.switchDir = 0;
    this.known[side] = at;
    // a batch every few ticks, or at once for a button press (rate-capped either way)
    if (at - this.lastSentUpto >= SEND_EVERY || press) this.flush(false);
  }

  private flush(force: boolean) {
    const side = this.you;
    if (side === null) return;
    const upto = this.known[side];
    if (!force && upto <= this.lastSentUpto && !this.out.length) return;
    const t = this.now();
    if (!force && t - this.lastFlushAt < MIN_FLUSH_MS) return;
    this.lastFlushAt = t;
    this.send({ t: 'in', b: { upto, f: this.out } });
    this.out = [];
    this.lastSentUpto = upto;
  }
}
