/**
 * Where blocks stand and how tall they are. Pure functions (no three.js), safe anywhere.
 *
 * Rooms keep their district plot (room.x, room.y) from the live grid (src/lib/iso.ts / approveVersion
 * slots): the 2x2 Tribe Center plaza is cells (0,0)-(1,1), the 10 demo brands ring it at the
 * brief's p.10 square layout, and new rooms grow outward. The default mapping puts the plaza
 * centre at world (0, 0, 0), one cell = CELL world units, grid +x -> world +x, grid +y -> world +z.
 */
import { VOTES_PER_TILE, towerTiles } from "@/lib/room-template";
import type { P3 } from "./types";

export const CELL = 10;

/** pick id of the Tribe Center hub */
export const HUB_ID = "__hub";

/** Block footprint as a fraction of a cell (the rest is street / light pool). */
export const FOOT = 0.56;
/** Base block height (1 floor) and each extra vote floor, as fractions of a cell. */
export const BASE_H = 0.62;
export const FLOOR_H = 0.28;
/** Never draw taller than this many floors (a runaway vote count must not spear the camera). */
export const MAX_FLOORS = 24;

/** Tribe Center hub (spans the 2x2 plaza). */
export const HUB_FOOT = 1.18;
export const HUB_H = 0.78;

export { VOTES_PER_TILE };

/** Brief p.16: every 10 net votes = +1 floor; base is 1. */
export function floorsFor(netVotes: number): number {
  return Math.min(MAX_FLOORS, towerTiles(netVotes));
}

export function defaultCellToWorld(cell: number) {
  return (x: number, y: number): P3 => ({ x: (x - 0.5) * cell, y: 0, z: (y - 0.5) * cell });
}

export function blockHeight(floors: number, cell: number): number {
  return (BASE_H + (Math.max(1, floors) - 1) * FLOOR_H) * cell;
}

/** World height of one floor band for the shader's floor lines (base floor = BASE_H, others FLOOR_H). */
export function floorBand(cell: number): number {
  return FLOOR_H * cell;
}

/** Stable 0..1 per slug (scanline phase, so neighbours never pulse in lockstep). */
export function seedOf(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

/** Expo-out easing (GSAP's expo.out shape) and a clamp. */
export const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** C-2: default sponsored (gold / premium) slugs until Lane G data loads */
export const DEFAULT_SPONSORED = ["breezedeploy", "tommyyipxyz"];
/** setback crown height, fraction of a cell */
export const CROWN_H = 0.2;
const fracOf = (x: number) => x - Math.floor(x);

/** C-2: a brand building's footprint + silhouette (pure; the blocks layer uses exactly this) */
export function buildingStyle(slug: string, gold: boolean, cell: number): { w: number; d: number; crown: boolean } {
  const s = seedOf(slug);
  return { w: cell * (0.58 + 0.18 * fracOf(s * 7.31)), d: cell * (0.58 + 0.18 * fracOf(s * 13.7)), crown: gold || fracOf(s * 9.13) < 0.5 };
}

/**
 * C-2: the world box (metres, y up from the ground) of a brand building at the map's cell size (40 m) as drawn:
 * x/z centre, w/d footprint, h body incl. vote floors, top = h + crown (the rooftop sign stands on top).
 */
export function buildingBox(room: { slug: string; x: number; y: number; netVotes: number }, cell = 40, sponsored: readonly string[] = DEFAULT_SPONSORED) {
  const st = buildingStyle(room.slug, sponsored.includes(room.slug), cell);
  const h = blockHeight(floorsFor(room.netVotes), cell);
  return { x: (room.x - 0.5) * cell, z: (room.y - 0.5) * cell, w: st.w, d: st.d, h, top: h + (st.crown ? CROWN_H * cell : 0) };
}

/** C-2: the Tribe Center hub box (metres) at the map's cell size; top includes its crown tier */
export function hubBox(cell = 40) {
  const h = HUB_H * cell;
  return { x: 0, z: 0, w: HUB_FOOT * cell, d: HUB_FOOT * cell, h, top: h * 1.35 };
}
