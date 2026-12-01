// Emissive/bloom layer. Additive effects are drawn into a half-res canvas with the same camera,
// then composited onto the main canvas twice: once as-is (soft emissive) and once blurred (bloom).

import { makeCanvas } from './util';

export class GlowLayer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  private small: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private tiny: HTMLCanvasElement;
  private tctx: CanvasRenderingContext2D;
  /** resolution relative to the main canvas */
  readonly scale = 0.5;
  private hasFilter: boolean;
  /** world→glow transform */
  z = 1;
  ox = 0;
  oy = 0;
  bloom = 0.55;
  /** was anything drawn this frame? (skip the composite when idle) */
  dirty = false;

  constructor() {
    [this.canvas, this.ctx] = makeCanvas(2, 2);
    [this.small, this.sctx] = makeCanvas(2, 2);
    [this.tiny, this.tctx] = makeCanvas(2, 2);
    this.hasFilter = typeof this.sctx.filter === 'string';
  }

  resize(w: number, h: number) {
    const gw = Math.max(2, Math.round(w * this.scale));
    const gh = Math.max(2, Math.round(h * this.scale));
    if (this.canvas.width !== gw || this.canvas.height !== gh) {
      this.canvas.width = gw;
      this.canvas.height = gh;
      this.small.width = Math.max(2, Math.round(gw / 4));
      this.small.height = Math.max(2, Math.round(gh / 4));
      this.tiny.width = Math.max(2, Math.round(gw / 8));
      this.tiny.height = Math.max(2, Math.round(gh / 8));
    }
  }

  /** Clear and set the world transform (main canvas transform scaled by `scale`). */
  begin(z: number, ox: number, oy: number) {
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.z = z * this.scale;
    this.ox = ox * this.scale;
    this.oy = oy * this.scale;
    g.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
    g.globalCompositeOperation = 'lighter';
    g.imageSmoothingEnabled = true;
    this.dirty = false;
  }

  /** Re-apply the world transform after code that changed it. */
  world() {
    this.ctx.setTransform(this.z, 0, 0, this.z, this.ox, this.oy);
  }

  composite(main: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.dirty) return;
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.imageSmoothingEnabled = true;
    main.globalCompositeOperation = 'lighter';
    main.globalAlpha = 0.9;
    main.drawImage(this.canvas, 0, 0, w, h);
    // bloom: downsample (bilinear) + blur, then upscale additively
    const s = this.sctx;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = 'copy';
    s.imageSmoothingEnabled = true;
    if (this.hasFilter) {
      s.filter = 'blur(3px)';
      s.drawImage(this.canvas, 0, 0, this.small.width, this.small.height);
      s.filter = 'none';
      main.globalAlpha = this.bloom;
      main.drawImage(this.small, 0, 0, w, h);
    } else {
      // no ctx.filter (old Safari): two-step box downsample gives a soft enough halo
      s.drawImage(this.canvas, 0, 0, this.small.width, this.small.height);
      const t = this.tctx;
      t.globalCompositeOperation = 'copy';
      t.imageSmoothingEnabled = true;
      t.drawImage(this.small, 0, 0, this.tiny.width, this.tiny.height);
      main.globalAlpha = this.bloom * 0.6;
      main.drawImage(this.small, 0, 0, w, h);
      main.globalAlpha = this.bloom * 0.8;
      main.drawImage(this.tiny, 0, 0, w, h);
    }
    // wide, faint second halo for really bright frames
    const t = this.tctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'copy';
    t.imageSmoothingEnabled = true;
    if (this.hasFilter) t.filter = 'blur(2px)';
    t.drawImage(this.small, 0, 0, this.tiny.width, this.tiny.height);
    if (this.hasFilter) t.filter = 'none';
    main.globalAlpha = this.bloom * 0.55;
    main.drawImage(this.tiny, 0, 0, w, h);
    main.restore();
  }
}
