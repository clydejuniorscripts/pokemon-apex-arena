// Sprite helpers for the menus: manifest loading, animated idle previews, static thumbnails,
// arena thumbnails. One shared requestAnimationFrame loop drives every animated canvas.

import type { AnimKey, AnimSheet, Dir8, SpriteEntry } from '../types';
import { allSpriteIds, drawFrame, img, loadManifest, portraitUrl, spriteEntry } from '../render/sprites';
import { ARENAS, loadArenaLayers, paintArena, type ArenaTheme } from '../render/arena';
import { arenaEra, type Era } from '../data/era';
import { getSpecies } from '../data/dex';

const SPRITE_BASE = `${import.meta.env.BASE_URL}sprites/`;

let manifestReady = false;
let manifestPromise: Promise<void> | null = null;

/** Loads the manifest once. Never rejects (sprites.ts falls back to an empty manifest). */
export function ensureManifest(): Promise<void> {
  if (!manifestPromise) {
    manifestPromise = loadManifest()
      .catch(() => undefined)
      .then(() => {
        manifestReady = true;
      });
  }
  return manifestPromise;
}

export function isManifestReady(): boolean {
  return manifestReady;
}

export function hasAnySprites(): boolean {
  return allSpriteIds().length > 0;
}

/** Sprite entry for a species id, resolving formes through baseSpecies. */
export function entryFor(speciesId: string): SpriteEntry | undefined {
  const sp = getSpecies(speciesId);
  return spriteEntry(sp?.id ?? speciesId, sp?.baseSpecies) ?? (sp?.battleOnlyBase ? spriteEntry(sp.battleOnlyBase) : undefined);
}

export function sheetUrl(sheet: AnimSheet): string {
  return SPRITE_BASE + sheet.file;
}

export function portraitFor(speciesId: string): string | undefined {
  return portraitUrl(entryFor(speciesId));
}

// ───────────────────────── animated canvases ─────────────────────────

interface Animated {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  entry: SpriteEntry | undefined;
  anim: AnimKey;
  dir: Dir8;
  start: number;
  connected: boolean;
  created: number;
  lastFrame: number;
  dirty: boolean;
}

const live = new Set<Animated>();
let rafId = 0;
let paused = false;

function tick(now: number): void {
  rafId = 0;
  if (paused) return;
  for (const a of live) {
    if (!a.canvas.isConnected) {
      // Detached after being shown, or never attached within 10 s: stop animating it.
      if (a.connected || now - a.created > 10000) live.delete(a);
      continue;
    }
    a.connected = true;
    draw(a, now);
  }
  if (live.size) rafId = requestAnimationFrame(tick);
}

function ensureLoop(): void {
  if (!rafId && !paused && live.size) rafId = requestAnimationFrame(tick);
}

/** Pause/resume every menu animation (Menu.hide/show). */
export function setAnimationsPaused(p: boolean): void {
  paused = p;
  if (p && rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  } else ensureLoop();
}

function frameAt(sheet: AnimSheet, ms: number): number {
  const ticks = (ms * 60) / 1000;
  const total = sheet.durations.reduce((s, d) => s + d, 0) || 1;
  let t = ticks % total;
  for (let i = 0; i < sheet.durations.length; i++) {
    t -= sheet.durations[i];
    if (t < 0) return i;
  }
  return 0;
}

// ───────────────────────── visible-bounds measurement ─────────────────────────
// PMD frames carry lots of transparent padding, so we measure the opaque bounds of frame 0 (row 0)
// once per sheet and use them to size and ground every preview consistently.

interface Bounds {
  l: number;
  t: number;
  r: number; // exclusive
  b: number; // exclusive
}

const bounds = new Map<string, Bounds | null>();
let scratch: CanvasRenderingContext2D | null = null;

/** Bounds of the first frame, `null` if unmeasurable, `undefined` while the image is still loading. */
function measure(sheet: AnimSheet): Bounds | null | undefined {
  if (bounds.has(sheet.file)) return bounds.get(sheet.file);
  const im = img(sheet.file);
  if (!im.complete) return undefined;
  let out: Bounds | null = null;
  if (im.naturalWidth) {
    try {
      if (!scratch) scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const c = scratch!;
      c.canvas.width = sheet.fw;
      c.canvas.height = sheet.fh;
      c.clearRect(0, 0, sheet.fw, sheet.fh);
      c.drawImage(im, 0, 0, sheet.fw, sheet.fh, 0, 0, sheet.fw, sheet.fh);
      const d = c.getImageData(0, 0, sheet.fw, sheet.fh).data;
      let l = sheet.fw, t = sheet.fh, r = 0, b = 0;
      for (let y = 0; y < sheet.fh; y++) {
        for (let x = 0; x < sheet.fw; x++) {
          if (d[(y * sheet.fw + x) * 4 + 3] > 16) {
            if (x < l) l = x;
            if (x >= r) r = x + 1;
            if (y < t) t = y;
            if (y >= b) b = y + 1;
          }
        }
      }
      out = r > l && b > t ? { l, t, r, b } : null;
    } catch {
      out = null; // tainted canvas etc.
    }
  }
  bounds.set(sheet.file, out);
  return out;
}

function whenMeasured(sheet: AnimSheet, cb: (b: Bounds | null) => void): void {
  const m = measure(sheet);
  if (m !== undefined) {
    cb(m);
    return;
  }
  const im = img(sheet.file);
  const done = () => cb(measure(sheet) ?? null);
  im.addEventListener('load', done, { once: true });
  im.addEventListener('error', () => cb(null), { once: true });
}

/** Integer scales where possible (crisp pixels); 1.5x between 1 and 2 so big sprites don't shrink too far. */
function fitScale(raw: number): number {
  if (raw >= 2) return Math.floor(raw);
  if (raw >= 1.5) return 1.5;
  return raw >= 1 ? 1 : raw;
}

function draw(a: Animated, now: number): void {
  const { ctx, canvas, entry } = a;
  if (!entry) return;
  const sheet = entry.anims[a.anim] ?? entry.anims.Idle;
  if (!sheet) return;
  const frame = frameAt(sheet, now - a.start);
  if (frame === a.lastFrame && !a.dirty) return;
  const W = canvas.width;
  const H = canvas.height;
  const idle = entry.anims.Idle ?? sheet;
  const bx = measure(idle);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  let scale: number;
  let x: number;
  let y: number;
  let footY: number;
  let shadowR: number;
  if (bx) {
    const vw = bx.r - bx.l;
    const vh = bx.b - bx.t;
    scale = fitScale(Math.min((H * 0.7) / vh, (W * 0.8) / vw));
    footY = H * 0.86;
    // drawFrame centres the frame at (x, y); shift so the measured body is centred and grounded.
    x = W / 2 - ((bx.l + bx.r) / 2 - idle.fw / 2) * scale;
    y = footY - (bx.b - idle.fh / 2) * scale;
    shadowR = Math.max(8, vw * scale * 0.36);
  } else {
    const visible = Math.max(entry.bodyH || 0, idle.fh * 0.45);
    scale = fitScale(Math.min((H * 0.7) / visible, (W * 1.1) / idle.fw));
    x = W / 2;
    y = H * 0.5;
    footY = y + visible * scale * 0.45;
    shadowR = (6 + entry.shadowSize * 4) * scale;
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(W / 2, footY, shadowR, shadowR * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  const ok = drawFrame(ctx, entry, a.anim, a.dir, frame, Math.round(x), Math.round(y), { scale });
  a.lastFrame = ok && bx !== undefined ? frame : -1;
  a.dirty = !ok || bx === undefined;
}

export interface SpriteView {
  el: HTMLCanvasElement;
  set(speciesId: string | null): void;
  setAnim(anim: AnimKey): void;
  setDir(dir: Dir8): void;
  entry(): SpriteEntry | undefined;
}

/**
 * An animated sprite on a canvas of `size` CSS px (square unless h given).
 * Falls back to an empty canvas (the CSS shows a silhouette) when there is no sprite.
 */
export function spriteView(speciesId: string | null, size: number, h = size): SpriteView {
  const dpr = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  const canvas = document.createElement('canvas');
  canvas.className = 'sprite-canvas pixelated';
  canvas.width = size * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d')!;
  const a: Animated = {
    canvas, ctx, entry: undefined, anim: 'Idle', dir: 0, start: performance.now() - Math.random() * 2000,
    connected: false, created: performance.now(), lastFrame: -1, dirty: true,
  };
  const set = (id: string | null) => {
    a.entry = id ? entryFor(id) : undefined;
    a.lastFrame = -1;
    a.dirty = true;
    canvas.classList.toggle('is-empty', !a.entry);
    if (!a.entry) ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (a.entry) {
      a.created = performance.now();
      live.add(a);
      ensureLoop();
    } else live.delete(a);
  };
  set(speciesId);
  if (!manifestReady && speciesId) void ensureManifest().then(() => set(speciesId));
  return {
    el: canvas,
    set,
    setAnim(anim) {
      a.anim = anim;
      a.start = performance.now();
      a.dirty = true;
    },
    setDir(dir) {
      a.dir = dir;
      a.dirty = true;
    },
    entry: () => a.entry,
  };
}

// ───────────────────────── static thumbnails ─────────────────────────

/**
 * Static first Idle frame (down-facing) as a CSS background crop of the sheet — no canvas, lazy by
 * nature (background images only load for rendered elements). Falls back to the portrait, then to a
 * dex-number placeholder.
 */
export function spriteThumb(speciesId: string, box: number, label?: string): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'sprite-thumb';
  wrap.style.width = `${box}px`;
  wrap.style.height = `${box}px`;
  const e = entryFor(speciesId);
  const sheet = e?.anims.Idle;
  if (e && sheet) {
    const inner = document.createElement('span');
    inner.className = 'sprite-thumb-frame pixelated';
    inner.style.backgroundImage = `url("${sheetUrl(sheet)}")`;
    const layout = (b: Bounds | null) => {
      let s: number;
      let left: number;
      let top: number;
      if (b) {
        s = fitScale(Math.min((box * 0.84) / (b.b - b.t), (box * 0.9) / (b.r - b.l)));
        left = box / 2 - ((b.l + b.r) / 2) * s;
        top = box / 2 - ((b.t + b.b) / 2) * s;
      } else {
        s = fitScale(Math.min((box * 1.2) / sheet.fw, (box * 1.2) / sheet.fh));
        left = (box - sheet.fw * s) / 2;
        top = (box - sheet.fh * s) / 2;
      }
      inner.style.width = `${sheet.fw * s}px`;
      inner.style.height = `${sheet.fh * s}px`;
      inner.style.left = `${Math.round(left)}px`;
      inner.style.top = `${Math.round(top)}px`;
      inner.style.backgroundSize = `${sheet.frames * sheet.fw * s}px ${sheet.rows * sheet.fh * s}px`;
      inner.classList.add('is-ready');
    };
    whenMeasured(sheet, layout);
    wrap.appendChild(inner);
    return wrap;
  }
  const p = portraitUrl(e);
  if (p) {
    const im = document.createElement('img');
    im.className = 'pixelated';
    im.src = p;
    im.alt = '';
    im.loading = 'lazy';
    im.decoding = 'async';
    wrap.appendChild(im);
    return wrap;
  }
  wrap.classList.add('is-missing');
  wrap.textContent = label ?? '?';
  return wrap;
}

/** 40x40 PMD portrait (face) with fallbacks to the idle thumb / placeholder. */
export function portraitEl(speciesId: string, box: number, label?: string): HTMLElement {
  const url = portraitFor(speciesId);
  if (!url) return spriteThumb(speciesId, box, label);
  const wrap = document.createElement('span');
  wrap.className = 'portrait';
  wrap.style.width = `${box}px`;
  wrap.style.height = `${box}px`;
  const im = document.createElement('img');
  im.className = 'pixelated';
  im.src = url;
  im.alt = '';
  im.loading = 'lazy';
  im.decoding = 'async';
  im.onerror = () => wrap.replaceWith(spriteThumb(speciesId, box, label));
  wrap.appendChild(im);
  return wrap;
}

// ───────────────────────── arenas ─────────────────────────

const arenaThumbs = new Map<string, Promise<string>>();

/**
 * Data URL of a painted arena, including its generated backdrop/floor art when present
 * (public/arenas/<id>-*.png). Painted once per theme id and cached; new ids are painted on demand.
 */
export function arenaThumb(theme: ArenaTheme): Promise<string> {
  let p = arenaThumbs.get(theme.id);
  if (!p) {
    p = loadArenaLayers(theme)
      .catch(() => ({}) as Awaited<ReturnType<typeof loadArenaLayers>>)
      .then((layers) => {
        // A generated backdrop (public/arenas/<id>-backdrop.png) is the best thumbnail as-is.
        if (layers.backdrop?.naturalWidth) return layers.backdrop.src;
        try {
          return paintArena(theme, 7, layers).toDataURL('image/png');
        } catch {
          try {
            return paintArena(theme).toDataURL('image/png');
          } catch {
            return '';
          }
        }
      });
    arenaThumbs.set(theme.id, p);
  }
  return p;
}

/** Arenas on a side. Read live from ARENAS so arenas registered later show up. Falls back to all. */
export function arenasForEra(era: Era): ArenaTheme[] {
  const list = ARENAS.filter((a) => arenaEra(a.id) === era);
  return list.length ? list : ARENAS.slice();
}

export function arenaById(id: string): ArenaTheme {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

export function hasArena(id: string | undefined): id is string {
  return !!id && ARENAS.some((a) => a.id === id);
}

export { ARENAS };
export type { ArenaTheme };
