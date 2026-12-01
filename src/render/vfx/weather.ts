// Weather: full-screen intros (a sandstorm wall sweeping across the arena) and
// persistent ambience (sand streaks, rain + splashes, sun rays + heat shimmer, snowfall).

import { FLOOR, WORLD } from '../../sim/arena';
import { F, L, S, type Vfx, ramp } from './index';
import { TAU, bell, clamp, easeInOut, rnd, rr } from './util';

type W = 'sun' | 'rain' | 'sand' | 'snow' | null;

interface Intro {
  kind: Exclude<W, null>;
  t: number;
}

const DUR = 2.2;

export class WeatherFx {
  private intros: Intro[] = [];
  private amt = 0; // persistent weather fade-in 0..1
  private cur: W = null;
  private t = 0;
  private seeds: Float32Array;

  constructor(readonly v: Vfx) {
    this.seeds = new Float32Array(256);
    for (let i = 0; i < this.seeds.length; i++) this.seeds[i] = Math.random();
  }

  start(w: W | string | null) {
    if (w === 'sun' || w === 'rain' || w === 'sand' || w === 'snow') {
      this.intros.push({ kind: w, t: 0 });
      if (this.intros.length > 2) this.intros.shift();
      if (w === 'sun') this.v.screen.flash('#fff6c8', 0.45, 1.2);
      if (w === 'rain') this.v.screen.flash('#203050', 0.35, 1);
    }
  }

  update(w: W | string | null, dt: number) {
    this.t += dt;
    const ww = (w === 'sun' || w === 'rain' || w === 'sand' || w === 'snow' ? w : null) as W;
    if (ww !== this.cur) {
      this.amt = Math.max(0, this.amt - dt * 1.5);
      if (this.amt <= 0) this.cur = ww;
    } else this.amt = Math.min(1, this.amt + dt * 0.8);
    let k = 0;
    for (const i of this.intros) {
      i.t += dt;
      if (i.t < DUR) this.intros[k++] = i;
    }
    this.intros.length = k;
    const v = this.v;
    const a = this.amt;
    if (!this.cur || a <= 0 || !v.parts.room(0.6)) return;
    // world-space particles for depth
    if (this.cur === 'sand') {
      for (let i = 0; i < 2; i++)
        if (rnd() < dt * 30 * a) v.p({ x: rr(-100, WORLD.w), y: rr(FLOOR.y0 - 60, FLOOR.y1 + 60), vx: rr(380, 520), vy: rr(20, 60), life: 1.6, size: rr(8, 16), size1: 26, shape: S.SMOKE, ramp: ramp('#d9b77a'), layer: L.MAIN, alpha: 0.22 });
      if (rnd() < dt * 50 * a) v.p({ x: rr(-100, WORLD.w), y: rr(0, WORLD.h), vx: rr(500, 700), vy: rr(40, 90), life: 1.2, size: rr(1.5, 2.5), shape: S.DOT, ramp: ramp('#e8cc90'), layer: L.MAIN });
    } else if (this.cur === 'rain') {
      // splash ripples on the floor
      if (rnd() < dt * 40 * a) {
        const x = rr(FLOOR.x0, FLOOR.x1);
        const y = rr(FLOOR.y0, FLOOR.y1);
        v.p({ x, y, life: 0.45, size: 2, size1: 10, shape: S.RING, ramp: ramp('#bcd8ff'), layer: L.GROUND, alpha: 0.6, flags: 0 });
        v.p({ x, y, vx: rr(-30, 30), vy: -rr(30, 70), g: 500, life: 0.3, size: 1.5, shape: S.DROP, ramp: ramp('#cfe4ff'), layer: L.MAIN });
      }
    } else if (this.cur === 'snow') {
      if (rnd() < dt * 40 * a) v.p({ x: rr(0, WORLD.w + 200), y: -10, vx: rr(-70, -30), vy: rr(70, 130), life: 7, size: rr(1.5, 3.5), rot: rnd() * 6, vr: rr(-2, 2), shape: S.FLAKE, ramp: ramp('#ffffff'), layer: L.MAIN, flags: F.WOBBLE });
    } else if (this.cur === 'sun') {
      if (rnd() < dt * 8 * a) v.p({ x: rr(FLOOR.x0, FLOOR.x1), y: rr(FLOOR.y0, FLOOR.y1), vx: rr(-8, 8), vy: -rr(10, 25), life: 2, size: rr(2, 3), shape: S.MOTE, ramp: ramp('#fff0b0'), layer: L.GLOW, flags: F.FADEIN });
    }
  }

  /** Arena ambience (theme.particles): gentle, budget-limited world particles. */
  ambient(kind: string | undefined, dt: number, suppressSnow: boolean) {
    const v = this.v;
    if (!kind || kind === 'none' || !v.parts.room(0.5)) return;
    const rate = dt * (kind === 'rain' ? 60 : kind === 'snow' || kind === 'ash' ? 10 : 6);
    if (rnd() > rate) return;
    const x = rr(0, WORLD.w);
    const y = rr(FLOOR.y0 - 80, FLOOR.y1 + 60);
    switch (kind) {
      case 'dust':
        v.p({ x, y, vx: rr(-8, 8), vy: -rr(4, 12), life: 5, size: rr(1, 2.2), shape: S.MOTE, ramp: ramp('#d6c8ff'), layer: L.GLOW, alpha: 0.5, flags: F.FADEIN });
        break;
      case 'spores':
        v.p({ x, y, vx: rr(-10, 10), vy: -rr(4, 10), life: 5, size: rr(1, 2), shape: S.MOTE, ramp: ramp('#fff7c2'), layer: L.GLOW, alpha: 0.6, flags: F.FADEIN | F.WOBBLE });
        break;
      case 'snow':
        if (!suppressSnow) v.p({ x: rr(0, WORLD.w + 200), y: -10, vx: rr(-40, -20), vy: rr(40, 70), life: 14, size: rr(1.5, 3), rot: rnd() * 6, vr: rr(-1, 1), shape: S.FLAKE, ramp: ramp('#ffffff'), layer: L.MAIN, alpha: 0.85, flags: F.WOBBLE });
        break;
      case 'embers':
        v.p({ x, y: WORLD.h + 10, vx: rr(-10, 10), vy: -rr(30, 70), life: 9, size: rr(1.5, 3), shape: S.MOTE, ramp: ramp(rnd() < 0.5 ? '#ff7a2f' : '#ffd27a'), layer: L.GLOW, flags: F.FLICKER | F.WOBBLE });
        break;
      case 'ash':
        v.p({ x: rr(0, WORLD.w + 100), y: -10, vx: rr(-25, -5), vy: rr(20, 45), life: 14, size: rr(1.2, 2.4), rot: rnd() * 6, vr: rr(-2, 2), shape: S.DOT, ramp: ramp(rnd() < 0.7 ? '#5a5250' : '#8a8078'), layer: L.MAIN, alpha: 0.8, flags: F.WOBBLE });
        break;
      case 'leaves':
        v.p({ x: rr(-40, WORLD.w), y: rr(-20, FLOOR.y0), vx: rr(20, 50), vy: rr(20, 45), life: 12, size: rr(3, 5), rot: rnd() * 6, vr: rr(-3, 3), shape: S.LEAF, ramp: ramp(rnd() < 0.5 ? '#6cc24a' : '#c8a040'), layer: L.MAIN, flags: F.WOBBLE });
        break;
      case 'petals':
        v.p({ x: rr(-40, WORLD.w), y: rr(-20, FLOOR.y0), vx: rr(20, 50), vy: rr(18, 40), life: 12, size: rr(2.5, 4), rot: rnd() * 6, vr: rr(-3, 3), shape: S.PETAL, ramp: ramp(rnd() < 0.6 ? '#ff9ec7' : '#ffffff'), layer: L.MAIN, flags: F.WOBBLE });
        break;
      case 'bubbles':
        v.p({ x, y: y + 40, vx: rr(-6, 6), vy: -rr(15, 35), life: 6, size: rr(2, 4.5), shape: S.BUBBLE, ramp: ramp('#9fe0ff'), layer: L.MAIN, alpha: 0.7, flags: F.FADEIN | F.WOBBLE });
        break;
      case 'sparks':
        v.p({ x, y, vx: rr(-10, 10), vy: -rr(8, 20), life: 3, size: rr(2, 4), shape: S.STAR4, ramp: ramp('#fff2c0'), layer: L.GLOW, alpha: 0.8, flags: F.FADEIN | F.FLICKER });
        break;
      case 'rain':
        v.p({ x: rr(-60, WORLD.w), y: -10, vx: rr(-60, -40), vy: rr(520, 640), life: 1.6, size: rr(1, 1.6), shape: S.DROP, ramp: ramp('#cfe6ff'), layer: L.MAIN, alpha: 0.55, flags: F.STRETCH });
        break;
      case 'stars':
        v.p({ x, y: rr(0, WORLD.h), life: 4, size: rr(2, 4.5), shape: S.STAR4, ramp: ramp(rnd() < 0.5 ? '#ffffff' : '#c8d8ff'), layer: L.GLOW, alpha: 0.7, flags: F.FADEIN | F.FLICKER });
        break;
    }
  }

  /** world space, before actors */
  drawGround(w: W | string | null) {
    const ctx = this.v.main;
    if (this.cur === 'sun' && this.amt > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,190,90,${0.07 * this.amt})`;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
      ctx.restore();
    }
    if (this.cur === 'rain' && this.amt > 0) {
      ctx.fillStyle = `rgba(20,40,80,${0.12 * this.amt})`;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    }
    void w;
  }

  /** screen space (CSS px) */
  drawSky(_w: W | string | null, ctx: CanvasRenderingContext2D, vw: number, vh: number, time: number) {
    const a = this.amt;
    const W = this.cur;
    const s = this.seeds;
    if (W && a > 0) {
      if (W === 'sand') {
        ctx.fillStyle = `rgba(190,150,90,${0.2 * a})`;
        ctx.fillRect(0, 0, vw, vh);
        // horizontal streaks
        ctx.strokeStyle = `rgba(240,215,160,${0.35 * a})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 90; i++) {
          const sp = 900 + s[i] * 700;
          const x = ((s[i + 90] * (vw + 300) + time * sp) % (vw + 300)) - 150;
          const y = s[i + 30] * vh;
          const L2 = 30 + s[i + 60] * 60;
          ctx.moveTo(x, y);
          ctx.lineTo(x + L2, y + L2 * 0.12);
        }
        ctx.stroke();
      } else if (W === 'rain') {
        ctx.fillStyle = `rgba(30,50,110,${0.16 * a})`;
        ctx.fillRect(0, 0, vw, vh);
        ctx.strokeStyle = `rgba(190,215,255,${0.55 * a})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < 160; i++) {
          const sp = 1300 + s[i] * 600;
          const x = ((s[i + 50] * (vw + 200) + time * sp * 0.35) % (vw + 200)) - 100;
          const y = ((s[i + 100] * (vh + 100) + time * sp) % (vh + 100)) - 50;
          ctx.moveTo(x, y);
          ctx.lineTo(x - 7, y + 20 + s[i] * 10);
        }
        ctx.stroke();
      } else if (W === 'sun') {
        const g = ctx.createRadialGradient(vw * 0.85, -40, 10, vw * 0.85, -40, vh * 1.1);
        g.addColorStop(0, `rgba(255,230,140,${0.45 * a})`);
        g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, vw, vh);
        // slowly turning god rays
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(vw * 0.85, -40);
        for (let i = 0; i < 7; i++) {
          const an = Math.PI * 0.5 + (i - 3) * 0.16 + Math.sin(time * 0.3 + i) * 0.05;
          ctx.rotate(0);
          ctx.fillStyle = `rgba(255,240,180,${(0.05 + 0.04 * Math.sin(time * 0.8 + i * 2)) * a})`;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          const L2 = vh * 1.6;
          ctx.lineTo(Math.cos(an - 0.035) * L2, Math.sin(an - 0.035) * L2);
          ctx.lineTo(Math.cos(an + 0.035) * L2, Math.sin(an + 0.035) * L2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (W === 'snow') {
        ctx.fillStyle = `rgba(200,225,255,${0.14 * a})`;
        ctx.fillRect(0, 0, vw, vh);
        const g = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.hypot(vw, vh) * 0.6);
        g.addColorStop(0, 'rgba(230,245,255,0)');
        g.addColorStop(1, `rgba(230,245,255,${0.35 * a})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, vw, vh);
      }
    }
    for (const it of this.intros) this.drawIntro(ctx, it, vw, vh, time);
  }

  /** Big sweep: a wall of weather rolling across the whole screen. */
  private drawIntro(ctx: CanvasRenderingContext2D, it: Intro, vw: number, vh: number, time: number) {
    const k = clamp(it.t / DUR, 0, 1);
    const s = this.seeds;
    const front = -vw * 0.4 + easeInOut(k) * vw * 1.8; // sweeps left → right
    const alpha = bell(k);
    ctx.save();
    if (it.kind === 'sand' || it.kind === 'snow') {
      const col = it.kind === 'sand' ? [214, 176, 112] : [236, 246, 255];
      const band = vw * 0.55;
      // dense billowing wall
      const lg = ctx.createLinearGradient(front - band, 0, front + 60, 0);
      lg.addColorStop(0, `rgba(${col},0)`);
      lg.addColorStop(0.75, `rgba(${col},${0.55 * alpha})`);
      lg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = lg;
      ctx.fillRect(front - band, 0, band + 60, vh);
      for (let i = 0; i < 26; i++) {
        const y = (i / 26) * vh * 1.1 - 20;
        const x = front - s[i] * band * 0.8 + Math.sin(time * 3 + i) * 20;
        const r = 60 + s[i + 40] * 90 + k * 40;
        const g = ctx.createRadialGradient(x, y, 4, x, y, r);
        g.addColorStop(0, `rgba(${col},${0.75 * alpha})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      // speed streaks in front of the wall
      ctx.strokeStyle = `rgba(${col},${0.6 * alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 60; i++) {
        const y = s[i + 120] * vh;
        const x = front - s[i + 180] * band + ((time * 1400 + s[i] * 400) % 300);
        ctx.moveTo(x, y);
        ctx.lineTo(x + 50 + s[i] * 60, y + 4);
      }
      ctx.stroke();
      if (it.kind === 'snow') {
        ctx.fillStyle = `rgba(255,255,255,${0.9 * alpha})`;
        for (let i = 0; i < 80; i++) {
          const y = s[i + 60] * vh;
          const x = front - s[i + 140] * band * 1.2 + Math.sin(time * 4 + i) * 10;
          ctx.fillRect(x, y, 3, 3);
        }
      }
    } else if (it.kind === 'rain') {
      // storm clouds roll in from the top, lightning flickers
      const drop = Math.min(1, k * 2.5) * (1 - Math.max(0, (k - 0.7) / 0.3));
      for (let i = 0; i < 16; i++) {
        const x = (i / 15) * vw + Math.sin(i * 2.1 + time) * 30;
        const y = -80 + drop * (60 + s[i] * 60);
        const r = 90 + s[i + 20] * 70;
        const g = ctx.createRadialGradient(x, y, 4, x, y, r);
        g.addColorStop(0, `rgba(40,50,80,${0.85 * drop})`);
        g.addColorStop(1, 'rgba(40,50,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      if (k > 0.25 && k < 0.6 && Math.sin(time * 37) > 0.85) {
        ctx.fillStyle = `rgba(220,230,255,${0.25 * alpha})`;
        ctx.fillRect(0, 0, vw, vh);
      }
    } else if (it.kind === 'sun') {
      // lens flare burst + sweeping rays from the corner
      ctx.globalCompositeOperation = 'lighter';
      const cx = vw * 0.85;
      const cy = vh * 0.05;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, vh * (0.4 + k * 0.8));
      g.addColorStop(0, `rgba(255,250,220,${0.8 * alpha})`);
      g.addColorStop(0.3, `rgba(255,210,120,${0.35 * alpha})`);
      g.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh);
      for (let i = 0; i < 10; i++) {
        const an = Math.PI * 0.55 + (i - 5) * 0.14 + k * 0.5;
        ctx.fillStyle = `rgba(255,236,170,${0.12 * alpha})`;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(an - 0.04) * vw * 2, cy + Math.sin(an - 0.04) * vw * 2);
        ctx.lineTo(cx + Math.cos(an + 0.04) * vw * 2, cy + Math.sin(an + 0.04) * vw * 2);
        ctx.closePath();
        ctx.fill();
      }
      // flare ghosts along the diagonal
      for (let i = 1; i <= 4; i++) {
        const fx = cx + (vw * 0.5 - cx) * i * 0.45;
        const fy = cy + (vh * 0.5 - cy) * i * 0.45;
        ctx.fillStyle = `rgba(255,${200 + i * 10},150,${0.12 * alpha})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 14 + i * 12, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
