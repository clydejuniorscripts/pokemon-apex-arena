// World-space labels (damage numbers, name tags, shout-outs, bubbles) are drawn in arena units, so they shrink when the
// camera zooms out on small screens. The renderer sets `textScale` each frame so labels keep a readable on-screen size.

/** ≥ 1; grows as the camera zooms out (phones). */
export let textScale = 1;

export function setTextScale(v: number) {
  textScale = v;
}

/** Scale a world-space font size in px. */
export const tpx = (n: number) => Math.max(1, Math.round(n * textScale));
