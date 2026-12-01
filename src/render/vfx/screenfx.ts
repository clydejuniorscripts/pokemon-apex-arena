// Screen-space post effects: flashes, anime "impact frames" (negative + chromatic split),
// radial speed lines, vignette pulses. All in CSS-pixel space (caller sets the dpr transform).

import { TAU, hexA, makeCanvas, rnd } from './util';

interface Flash {
  color: string;
  a: number;
  decay: number;
}

export class ScreenFx {
  private flashes: Flash[] = [];
  impact = 0; // seconds left of impact frame
  private impactLen = 0;
  private impactStrength = 1;
  speed = 0; // seconds left of speed lines
  private speedLen = 0;
  private sx = 0;
  private sy = 0;
  private speedCol = '#ffffff';
  vignette = 0;
  private vigCol = '#000000';
  private tmpR: HTMLCanvasElement;
  private tmpRc: CanvasRenderingContext2D;
  private vigGrad: CanvasGradient | null = null;
  private vigKey = '';

  constructor() {
    [this.tmpR, this.tmpRc] = makeCanvas(2, 2);
  }

  clear() {
    this.flashes.length = 0;
    this.impact = this.speed = this.vignette = 0;
  }

  flash(color: string, a = 0.6, decay = 2.5) {
    this.flashes.push({ color, a, decay });
    if (this.flashes.length > 6) this.flashes.shift();
  }

  impactFrame(len = 0.18, strength = 1) {
    this.impact = Math.max(this.impact, len);
    this.impactLen = Math.max(len, this.impact);
    this.impactStrength = strength;
  }

  /** focus in CSS px */
  speedLines(x: number, y: number, len = 0.45, color = '#ffffff') {
    this.speed = len;
    this.speedLen = len;
    this.sx = x;
    this.sy = y;
    this.speedCol = color;
  }

  pulse(color: string, amt = 1) {
    this.vigCol = color;
    this.vignette = Math.max(this.vignette, amt);
  }

  get busy() {
    return this.flashes.length > 0 || this.impact > 0 || this.speed > 0 || this.vignette > 0.01;
  }

  update(dt: number) {
    let w = 0;
    for (const f of this.flashes) {
      f.a -= dt * f.decay;
      if (f.a > 0.005) this.flashes[w++] = f;
    }
    this.flashes.length = w;
    this.impact = Math.max(0, this.impact - dt);
    this.speed = Math.max(0, this.speed - dt);
    this.vignette = Math.max(0, this.vignette - dt * 1.6);
  }

  /**
   * ctx: main canvas with a CSS-px transform (scale dpr). canvas: the main canvas itself (for impact frames).
   * vw/vh: CSS size; dpr: device pixel ratio.
   */
  draw(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, vw: number, vh: number, dpr: number, shakeOn: boolean) {
    // speed lines
    if (this.speed > 0) {
      const k = this.speed / this.speedLen;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.6) * 0.8;
      ctx.fillStyle = this.speedCol;
      const R = Math.hypot(vw, vh);
      const inner = Math.min(vw, vh) * (0.22 + 0.08 * (1 - k));
      ctx.beginPath();
      for (let i = 0; i < 64; i++) {
        const a = rnd() * TAU;
        const wdt = 0.004 + rnd() * 0.012;
        const r0 = inner + rnd() * inner * 0.8;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(this.sx + c * r0, this.sy + s * r0);
        ctx.lineTo(this.sx + Math.cos(a - wdt) * R, this.sy + Math.sin(a - wdt) * R);
        ctx.lineTo(this.sx + Math.cos(a + wdt) * R, this.sy + Math.sin(a + wdt) * R);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
    // impact frame: a couple of negative frames, then a chromatic split that settles
    if (this.impact > 0) {
      const el = this.impactLen - this.impact;
      if (el < 0.045 * this.impactStrength) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
      } else {
        const k = this.impact / this.impactLen;
        const d = Math.round((shakeOn ? 10 : 5) * k * dpr * this.impactStrength);
        if (d >= 1) this.chromatic(ctx, canvas, d, 0.55 * k + 0.15);
      }
    }
    // flashes
    for (const f of this.flashes) {
      ctx.globalAlpha = Math.min(1, f.a);
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, vw, vh);
    }
    ctx.globalAlpha = 1;
    // vignette (always a faint one, pulses on big moments)
    const key = `${vw}x${vh}`;
    if (!this.vigGrad || key !== this.vigKey) {
      const g = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.hypot(vw, vh) * 0.6);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
      this.vigGrad = g;
      this.vigKey = key;
    }
    ctx.fillStyle = this.vigGrad;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(0, 0, vw, vh);
    if (this.vignette > 0.01) {
      ctx.globalAlpha = Math.min(1, this.vignette) * 0.7;
      ctx.globalCompositeOperation = this.vigCol === '#000000' ? 'source-over' : 'lighter';
      if (this.vigCol !== '#000000') {
        const g = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.3, vw / 2, vh / 2, Math.hypot(vw, vh) * 0.6);
        g.addColorStop(0, hexA(this.vigCol, 0));
        g.addColorStop(1, hexA(this.vigCol, 0.9));
        ctx.fillStyle = g;
      }
      ctx.fillRect(0, 0, vw, vh);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  private chromatic(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, d: number, a: number) {
    const W = canvas.width;
    const H = canvas.height;
    if (this.tmpR.width !== W || this.tmpR.height !== H) {
      this.tmpR.width = W;
      this.tmpR.height = H;
    }
    const t = this.tmpRc;
    // red channel copy
    t.globalCompositeOperation = 'copy';
    t.drawImage(canvas, 0, 0);
    t.globalCompositeOperation = 'multiply';
    t.fillStyle = '#ff2020';
    t.fillRect(0, 0, W, H);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(this.tmpR, d, 0);
    // cyan channel copy
    t.globalCompositeOperation = 'copy';
    t.drawImage(canvas, 0, 0);
    t.globalCompositeOperation = 'multiply';
    t.fillStyle = '#20ffff';
    t.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = a * 0.6;
    ctx.drawImage(this.tmpR, -d, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.5;
    ctx.drawImage(this.tmpR, -d, 0);
    ctx.restore();
  }
}
