/**
 * Isometric world geometry — shared by the world renderer (Lane C) and every extension.
 * Pure functions, safe on server and client.
 *
 * World space: the stage's own pixel space before camera transform.
 * A cell (x, y) is a 2:1 diamond TILE_W wide and TILE_H tall.
 * cellTop(x, y) is the diamond's TOP vertex; the plaza's 2x2 block starts at cell (0,0).
 */
export const TILE_W = 256;
export const TILE_H = TILE_W / 2;

export type Pt = { x: number; y: number };

/** Top vertex of cell (x, y) in world space. */
export function cellTop(x: number, y: number): Pt {
  return { x: ((x - y) * TILE_W) / 2, y: ((x + y) * TILE_H) / 2 };
}

/** Centre of cell (x, y)'s floor diamond in world space. Accepts fractional cells (for walking). */
export function cellCenter(x: number, y: number): Pt {
  const t = cellTop(x, y);
  return { x: t.x, y: t.y + TILE_H / 2 };
}

/** Continuous cell coordinates for a world-space point (inverse projection). floor() them for the cell. */
export function worldToCell(px: number, py: number): Pt {
  const a = px / (TILE_W / 2);
  const b = py / (TILE_H / 2);
  return { x: (b + a) / 2, y: (b - a) / 2 };
}

/**
 * Box where a 512x512 room-art image must be drawn so its floor diamond
 * (top 256,256 / right 512,384 / bottom 256,512 / left 0,384) lands exactly on the cell.
 */
export function roomArtBox(x: number, y: number): { left: number; top: number; width: number; height: number } {
  const t = cellTop(x, y);
  return { left: t.x - TILE_W / 2, top: t.y - TILE_W / 2, width: TILE_W, height: TILE_W };
}

/** Map a point in 512-canvas room coordinates (e.g. the mainframe box) to world space. */
export function roomCanvasToWorld(x: number, y: number, cx: number, cy: number): Pt {
  const box = roomArtBox(x, y);
  const s = TILE_W / 512;
  return { x: box.left + cx * s, y: box.top + cy * s };
}

/** Painter's-order depth: larger draws later (in front). */
export function depth(x: number, y: number): number {
  return x + y;
}

/** The 2x2 plaza occupies cells (0,0)-(1,1). Its art box for a 1024x1024 plaza canvas. */
export function plazaArtBox(): { left: number; top: number; width: number; height: number } {
  const t = cellTop(0, 0);
  return { left: t.x - TILE_W, top: t.y - TILE_W, width: TILE_W * 2, height: TILE_W * 2 };
}
