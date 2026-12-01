/** World-space layout shared by the sim and the renderer. 1 unit = 1 screen px at camera zoom 1. */
export const WORLD = { w: 1280, h: 760 } as const;

/** Walkable floor rectangle (Pokémon stay inside it). */
export const FLOOR = { x0: 120, y0: 190, x1: 1160, y1: 640 } as const;

/** Trainers stand just inside the left/right edges. */
export const TRAINER_POS = [
  { x: FLOOR.x0 + 30, y: (FLOOR.y0 + FLOOR.y1) / 2 },
  { x: FLOOR.x1 - 30, y: (FLOOR.y0 + FLOOR.y1) / 2 },
] as const;

export const SEND_OUT_POS = [
  { x: FLOOR.x0 + 260, y: (FLOOR.y0 + FLOOR.y1) / 2 },
  { x: FLOOR.x1 - 260, y: (FLOOR.y0 + FLOOR.y1) / 2 },
] as const;

/**
 * Where a Pokémon's feet may go: the FLOOR square inset so the whole sprite stays inside the arena lines.
 * The top inset is larger because sprites draw upward from their feet; the sides keep clear of the trainers.
 */
export const PLAY = { x0: FLOOR.x0 + 70, y0: FLOOR.y0 + 64, x1: FLOOR.x1 - 70, y1: FLOOR.y1 - 14 } as const;

export const clampToFloor = (p: { x: number; y: number }, r = 24) => {
  p.x = Math.min(PLAY.x1 - r, Math.max(PLAY.x0 + r, p.x));
  p.y = Math.min(PLAY.y1 - r, Math.max(PLAY.y0 + r, p.y));
};
