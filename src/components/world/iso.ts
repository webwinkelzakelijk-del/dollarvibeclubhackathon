/**
 * Pure isometric helpers for the world map (no React, no DOM) — shared with the game layer.
 *
 * World units = room-art pixels. One cell's floor diamond is TILE_W x TILE_H = 512 x 256,
 * exactly the floor diamond of the 512x512 room canvas (src/lib/room-template.ts).
 *
 * Grid point (gx, gy) projects to   screenX = (gx - gy) * TILE_W/2,  screenY = (gx + gy) * TILE_H/2.
 * Cell (x, y) covers grid [x, x+1] x [y, y+1]; its floor diamond's TOP vertex is grid point (x, y).
 */
export const TILE_W = 512;
export const TILE_H = TILE_W / 2;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;
/** Canvas-scale thickness of one slab / tower tile (mirrors SLAB_HEIGHT in room-template). */
export const SLAB_H = 28;
/** Every 10 net votes adds a tower tile; base is always 1 (mirrors towerTiles in room-template). */
export const VOTES_PER_TILE = 10;
export const towerTiles = (net: number) => 1 + Math.max(0, Math.floor(net / VOTES_PER_TILE));

export const PLAZA_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
export const isPlazaCell = (x: number, y: number) => (x === 0 || x === 1) && (y === 0 || y === 1);

export type Pt = { x: number; y: number };

/** Grid point -> world (screen-space at zoom 1) coordinates. */
export function gridToWorld(gx: number, gy: number): Pt {
  return { x: (gx - gy) * HALF_W, y: (gx + gy) * HALF_H };
}

/** World -> fractional grid point (inverse projection on the ground plane). */
export function worldToGrid(px: number, py: number): Pt {
  const a = px / HALF_W;
  const b = py / HALF_H;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** Centre of cell (x, y)'s floor diamond in world coordinates. */
export function cellToScreen(x: number, y: number): Pt {
  return gridToWorld(x + 0.5, y + 0.5);
}

/** World point on the ground plane -> the integer cell under it. */
export function screenToCell(px: number, py: number): { x: number; y: number } {
  const g = worldToGrid(px, py);
  return { x: Math.floor(g.x), y: Math.floor(g.y) };
}

/** Top-left of the 512x512 room canvas for cell (x, y), so its floor diamond lands exactly on the cell. */
export function cellArtOrigin(x: number, y: number): Pt {
  const top = gridToWorld(x, y);
  return { x: top.x - HALF_W, y: top.y - TILE_H };
}

/** Painter's order: larger x+y is closer to the viewer. Use as z-index for anything on the ground. */
export function depthOf(x: number, y: number): number {
  return Math.round((x + y) * 100 + (x - y) + 10000);
}

/** Depth for a fractional grid position (e.g. an avatar walking between cells). */
export function depthAt(gx: number, gy: number): number {
  return depthOf(Math.floor(gx), Math.floor(gy)) + Math.round((gx - Math.floor(gx) + (gy - Math.floor(gy))) * 40);
}

export const cellKey = (x: number, y: number) => `${x},${y}`;

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Open lots = empty cells sharing an edge with the plaza or a placed room (same rule as openSlots()). */
export function openLots(occupied: ReadonlyArray<{ x: number; y: number }>): { x: number; y: number }[] {
  const taken = new Set<string>(PLAZA_CELLS.map(([x, y]) => cellKey(x, y)));
  for (const o of occupied) taken.add(cellKey(o.x, o.y));
  const anchors = [...PLAZA_CELLS.map(([x, y]) => ({ x, y })), ...occupied];
  const out = new Map<string, { x: number; y: number }>();
  for (const a of anchors)
    for (const [dx, dy] of NEIGHBOURS) {
      const c = { x: a.x + dx, y: a.y + dy };
      const k = cellKey(c.x, c.y);
      if (!taken.has(k)) out.set(k, c);
    }
  return [...out.values()];
}

/** Bounding box (world units) of a set of cells, including the plaza and room art height. */
export function worldBounds(cells: ReadonlyArray<{ x: number; y: number }>) {
  const all = [...PLAZA_CELLS.map(([x, y]) => ({ x, y })), ...cells];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const c of all) {
    const o = cellArtOrigin(c.x, c.y);
    minX = Math.min(minX, o.x);
    maxX = Math.max(maxX, o.x + TILE_W);
    minY = Math.min(minY, o.y + 40);
    maxY = Math.max(maxY, o.y + TILE_W + SLAB_H);
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

/** Point-in-polygon (even-odd). */
export function inPolygon(px: number, py: number, poly: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Hit silhouette of a room in its own 512-canvas coordinates: the floor diamond plus
 * the space its props usually occupy above it (a hexagon). Slabs below are added by the caller.
 */
export const ROOM_HIT_POLY: ReadonlyArray<readonly [number, number]> = [
  [0, 384],
  [28, 214],
  [256, 120],
  [484, 214],
  [512, 384],
  [256, 512],
];
