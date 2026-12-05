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
export const HUB_H = 1.05;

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
