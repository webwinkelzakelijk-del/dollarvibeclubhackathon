/**
 * World-renderer geometry helpers, built ONLY on the shared contract in src/lib/iso.ts
 * (TILE_W = 256, cellTop, roomArtBox, plazaArtBox, ...) so the host and every plugin agree to the pixel.
 *
 * Room art is authored on a 512x512 canvas; in world space it is drawn into roomArtBox() (TILE_W square),
 * i.e. canvas units * ART_SCALE = world units.
 */
import { cellCenter, cellTop, plazaArtBox, roomArtBox, TILE_H, TILE_W, worldToCell } from "@/lib/iso";

export { cellCenter, cellTop, plazaArtBox, roomArtBox, TILE_H, TILE_W, worldToCell };
export { roomCanvasToWorld, depth, type Pt } from "@/lib/iso";

/** World units per room-canvas pixel. */
export const ART_SCALE = TILE_W / 512;
/** Canvas-scale thickness of one slab / tower tile (mirrors SLAB_HEIGHT in room-template). */
export const SLAB_H = 28;
/** Every 10 net votes adds a tower tile; base is always 1 (mirrors towerTiles in room-template). */
export const VOTES_PER_TILE = 10;
export const towerTiles = (net: number) => 1 + Math.max(0, Math.floor(net / VOTES_PER_TILE));
/** How far (canvas px) a room's art is raised by its tower. */
export const towerRaise = (net: number) => (towerTiles(net) - 1) * SLAB_H;

export const PLAZA_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

/** Painter's order as an integer z-index (larger x+y in front; ties broken left-to-right). */
export function zIndexOf(x: number, y: number): number {
  return Math.round((x + y) * 100 + (x - y)) + 10000;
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

/** World-space bounding box of the city (plaza + rooms, art height included). */
export function worldBounds(cells: ReadonlyArray<{ x: number; y: number }>) {
  const p = plazaArtBox();
  let minX = p.left,
    minY = p.top + p.height * 0.25,
    maxX = p.left + p.width,
    maxY = p.top + p.height;
  for (const c of cells) {
    const b = roomArtBox(c.x, c.y);
    minX = Math.min(minX, b.left);
    maxX = Math.max(maxX, b.left + b.width);
    minY = Math.min(minY, b.top + 20 * ART_SCALE);
    maxY = Math.max(maxY, b.top + b.height + SLAB_H * ART_SCALE);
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
 * Hit silhouette of a room in 512-canvas coordinates: the floor diamond plus the space its
 * props usually occupy above it (a hexagon). The slab/tower below is added by the caller.
 */
export const ROOM_HIT_POLY: ReadonlyArray<readonly [number, number]> = [
  [0, 384],
  [28, 214],
  [256, 120],
  [484, 214],
  [512, 384],
  [256, 512],
];
