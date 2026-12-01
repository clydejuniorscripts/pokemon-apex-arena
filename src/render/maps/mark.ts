// Battlefield centre markings: plain white painted lines — a half-way line from the top
// to the bottom edge of the FLOOR rect, a large centre circle (r = 25% of the floor height) and a small inner
// circle (r = 10%). Drawn per pixel at the map's half-res pixel scale (2 map px wide ≈ 3–4 world px), slightly
// worn, then composited at ~0.8 alpha onto the background (procedural map or generated backdrop).
// On bright floors (snow, ice, pale tiles) white would vanish, so the lines take a deeper tone of the floor's
// own hue with a 1px lighter edge.

import { F, H, W } from './core';
import { hash, mix, tone, vnoise, type RGB } from './px';

export type CenterMark = 'lines' | 'none';

const FH = F.y1 - F.y0;
/** Half-res geometry, scaled off the FLOOR rect. */
export const MARK = { big: FH * 0.25, small: FH * 0.1, w: 2 } as const;

const lum = (c: RGB) => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;

/**
 * Composite the centre markings onto a painted background (half-res procedural or native backdrop).
 * Line colour adapts to the floor right under each stroke (local 7x7 map-px average): white on normal floors;
 * where the floor is bright (L > 0.7: snow, ice, marble, pale tiles) a deeper tone of that floor's own hue
 * with a 1px lighter edge, so it still reads as paint.
 */
export function paintCenterMark(bg: HTMLCanvasElement, style: CenterMark, alpha = 0.8) {
  if (style === 'none') return;
  const g = bg.getContext('2d')!;
  const kx = bg.width / W, ky = bg.height / H;
  const src = g.getImageData(0, 0, bg.width, bg.height).data;
  const at = (mx: number, my: number): RGB => {
    let r = 0, gg = 0, b = 0;
    for (const oy of [-3, 0, 3]) for (const ox of [-3, 0, 3]) {
      const px = Math.min(bg.width - 1, Math.max(0, Math.floor((mx + ox + 0.5) * kx)));
      const py = Math.min(bg.height - 1, Math.max(0, Math.floor((my + oy + 0.5) * ky)));
      const i = (py * bg.width + px) * 4;
      r += src[i]; gg += src[i + 1]; b += src[i + 2];
    }
    return (Math.round(r / 9) << 16) | (Math.round(gg / 9) << 8) | Math.round(b / 9);
  };
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const cg = c.getContext('2d')!;
  const img = cg.createImageData(W, H);
  const d = new Uint32Array(img.data.buffer);
  const cx = F.cx, cy = F.cy, w = MARK.w;
  const x0 = Math.floor(F.x0), x1 = Math.ceil(F.x1), y0 = Math.floor(F.y0), y1 = Math.ceil(F.y1);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const r = Math.sqrt(dx * dx + dy * dy);
      // 2px-wide strokes (+1px edge band used on bright floors)
      const dl = Math.min(Math.abs(dx), Math.abs(r - MARK.big), Math.abs(r - MARK.small));
      if (dl >= w / 2 + 1) continue;
      const on = dl < w / 2;
      const floor = at(x, y);
      const bright = lum(floor) > 0.7;
      if (!on && !bright) continue;
      // worn paint: a few missing pixels and some faded patches
      const wear = vnoise(x, y, 9, 31);
      if (hash(x, y, 77) < 0.035 + Math.max(0, wear - 0.68) * 0.9) continue;
      let a = wear > 0.62 ? 0.72 : 1;
      let col: RGB;
      if (on) {
        col = bright ? tone(floor, -0.36) : 0xffffff;
        if (hash(x, y, 78) < 0.2) col = mix(col, bright ? 0x000000 : 0xc8c8c8, 0.1); // slight speckle in the paint
      } else {
        col = mix(floor, 0xffffff, 0.65);
        a *= 0.55;
      }
      d[y * W + x] = ((Math.round(a * 255) & 255) << 24) | ((col & 255) << 16) | (col & 0xff00) | ((col >> 16) & 255);
    }
  cg.putImageData(img, 0, 0);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = alpha;
  g.drawImage(c, 0, 0, bg.width, bg.height);
  g.restore();
}
