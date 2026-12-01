// Loads the PMD sprite manifest and draws animated frames.

import { isCrossOrigin, localTrainerArt } from '../data/trainer-art';
import type { AnimKey, AnimSheet, Dir8, SpriteEntry, SpriteManifest } from '../types';
import type { AnimState } from '../sim/battle';

const BASE = `${import.meta.env.BASE_URL}sprites/`;

let manifest: SpriteManifest | null = null;
const images = new Map<string, HTMLImageElement>();

export async function loadManifest(): Promise<SpriteManifest> {
  if (manifest) return manifest;
  try {
    const r = await fetch(`${BASE}manifest.json`);
    manifest = (await r.json()) as SpriteManifest;
  } catch {
    manifest = { version: 1, generated: '', species: {} };
  }
  return manifest;
}

export function spriteEntry(id: string, baseSpecies?: string): SpriteEntry | undefined {
  if (!manifest) return undefined;
  const s = manifest.species;
  if (s[id]) return s[id];
  if (baseSpecies) {
    const b = baseSpecies.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s[b]) return s[b];
  }
  // strip form suffixes progressively (e.g. "pikachuoriginal" -> "pikachu")
  for (let n = id.length - 1; n >= 3; n--) if (s[id.slice(0, n)]) return s[id.slice(0, n)];
  return undefined;
}

export function allSpriteIds(): string[] {
  return manifest ? Object.keys(manifest.species) : [];
}

/** Cached image for canvas drawing. Trainer art is served from our own origin; anything else cross-origin is
 *  requested with CORS, so it either loads clean or fails — it never taints the canvas (video recording). */
export function img(path: string): HTMLImageElement {
  let im = images.get(path);
  if (!im) {
    im = new Image();
    const url = localTrainerArt(path.startsWith('http') || path.startsWith('/') ? path : BASE + path);
    if (isCrossOrigin(url)) im.crossOrigin = 'anonymous';
    im.src = url;
    images.set(path, im);
  }
  return im;
}

export function portraitUrl(e: SpriteEntry | undefined): string | undefined {
  return e?.portrait ? BASE + e.portrait : undefined;
}

/** Preload every sheet for a set of species; resolves when all are decoded (or failed). */
export function preload(entries: SpriteEntry[]): Promise<void> {
  const ps: Promise<unknown>[] = [];
  for (const e of entries) {
    for (const k of Object.keys(e.anims) as AnimKey[]) {
      const im = img(e.anims[k].file);
      ps.push(im.decode().catch(() => undefined));
    }
    if (e.portrait) ps.push(img(e.portrait).decode().catch(() => undefined));
  }
  return Promise.all(ps).then(() => undefined);
}

const sheetTicks = (s: AnimSheet) => s.durations.reduce((a, b) => a + b, 0);

/** Which frame of a sheet to show for an anim state at sim time `now`. */
export function frameIndex(sheet: AnimSheet, anim: AnimState, now: number): number {
  const elapsed = Math.max(0, now - anim.start);
  const total = sheetTicks(sheet) / 60;
  let t: number;
  if (anim.dur) {
    // time-stretch so the sheet's hit frame lines up with the sim's hit moment
    const hitIdx = sheet.hit ?? Math.floor(sheet.frames / 2);
    const hitSheet = sheet.durations.slice(0, hitIdx).reduce((a, b) => a + b, 0) / 60;
    const hitAt = anim.hitAt ?? anim.dur * (hitSheet / total);
    if (elapsed <= hitAt) t = hitAt > 0 ? (elapsed / hitAt) * hitSheet : hitSheet;
    else t = hitSheet + ((elapsed - hitAt) / Math.max(0.001, anim.dur - hitAt)) * (total - hitSheet);
    t = Math.min(t, total - 0.0001);
  } else if (anim.loop) t = elapsed % total;
  else t = Math.min(elapsed, total - 0.0001);
  let acc = 0;
  for (let i = 0; i < sheet.durations.length; i++) {
    acc += sheet.durations[i] / 60;
    if (t < acc) return i;
  }
  return sheet.durations.length - 1;
}

export interface DrawOpts {
  scale: number;
  alpha?: number;
  /** 0..1 white flash */
  flash?: number;
  tint?: string;
  tintAmt?: number;
}

const tmp = document.createElement('canvas');
const tctx = tmp.getContext('2d')!;

/** Draws a frame with its centre at (x, y). Returns false if the image is not ready. */
export function drawFrame(
  ctx: CanvasRenderingContext2D, e: SpriteEntry, key: AnimKey, dir: Dir8, frame: number, x: number, y: number, o: DrawOpts,
): boolean {
  const sheet = e.anims[key] ?? e.anims.Idle;
  const im = img(sheet.file);
  if (!im.complete || !im.naturalWidth) return false;
  const row = sheet.rows >= 8 ? dir : 0;
  const sx = Math.min(frame, sheet.frames - 1) * sheet.fw;
  const sy = row * sheet.fh;
  const w = sheet.fw * o.scale;
  const h = sheet.fh * o.scale;
  const dx = Math.round(x - w / 2);
  const dy = Math.round(y - h / 2);
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  if ((o.flash ?? 0) > 0.01 || (o.tintAmt ?? 0) > 0.01) {
    tmp.width = sheet.fw;
    tmp.height = sheet.fh;
    tctx.clearRect(0, 0, sheet.fw, sheet.fh);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(im, sx, sy, sheet.fw, sheet.fh, 0, 0, sheet.fw, sheet.fh);
    tctx.globalCompositeOperation = 'source-atop';
    if ((o.tintAmt ?? 0) > 0.01) {
      tctx.globalAlpha = o.tintAmt!;
      tctx.fillStyle = o.tint ?? '#fff';
      tctx.fillRect(0, 0, sheet.fw, sheet.fh);
    }
    if ((o.flash ?? 0) > 0.01) {
      tctx.globalAlpha = o.flash!;
      tctx.fillStyle = '#fff';
      tctx.fillRect(0, 0, sheet.fw, sheet.fh);
    }
    tctx.globalAlpha = 1;
    ctx.drawImage(tmp, 0, 0, sheet.fw, sheet.fh, dx, dy, w, h);
  } else {
    ctx.drawImage(im, sx, sy, sheet.fw, sheet.fh, dx, dy, w, h);
  }
  ctx.restore();
  return true;
}
