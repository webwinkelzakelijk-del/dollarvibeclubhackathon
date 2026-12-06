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
import { storeSpec, type SpecRoom, type StoreSpec } from "./storefront/archetypes";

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

/**
 * C-2: a brand building's footprint + silhouette (pure; the blocks layer uses exactly this). Storefronts: every
 * building carries roof features (crown = the roof-feature band of CROWN_H), flagships (gold) are wider.
 */
export function buildingStyle(slug: string, gold: boolean, cell: number): { w: number; d: number; crown: boolean } {
  const s = seedOf(slug);
  const g = gold ? 1.12 : 1;
  return { w: cell * (0.6 + 0.16 * fracOf(s * 7.31)) * g, d: cell * (0.5 + 0.12 * fracOf(s * 13.7)) * g, crown: true };
}

/**
 * Storefronts stand toward the BACK (north) of their plot, leaving a sidewalk in front of the shopfront (street
 * furniture, awnings) and a clearer line of sight from the home camera to the next row's fascia signs. World z offset.
 */
export function frontYard(d: number, cell: number): number {
  return -Math.max(0, 0.66 * cell - d) / 2;
}

/** storefront spec per brand (cached by slug + the profile fields it reads) */
const specCache = new Map<string, { key: string; spec: StoreSpec }>();
export function brandSpec(room: SpecRoom, gold: boolean): StoreSpec {
  const p = room.profile;
  const key = `${gold ? 1 : 0}|${p.category}|${p.brand?.primary}|${p.brand?.accent}|${JSON.stringify(p.building ?? null)}`;
  const c = specCache.get(room.slug);
  if (c && c.key === key) return c.spec;
  const spec = storeSpec(room, gold);
  specCache.set(room.slug, { key, spec });
  return spec;
}

/** body height of a brand building: vote floors + the kit's base floors + flagship bonus (metres) */
export function brandHeight(room: SpecRoom & { netVotes: number }, gold: boolean, cell: number): number {
  return blockHeight(floorsFor(room.netVotes), cell) + brandSpec(room, gold).hBonus * cell;
}

/* ------------------------------------------------------------------------------------------------------------
 * C-2 BRAND LAYOUT (brief p.4: one contiguous cluster growing out from the plaza). The rooms fill the rings of
 * plots around the 2x2 Tribe Center plaza from the inside out, so every room shares an edge with the plaza or with
 * another room. Categories are SECTORS of that cluster: rooms are ordered by category and laid out by angle around
 * the plaza, so each category owns one direction (gently tinted ground + a sector label outside the cluster).
 * Pure + deterministic for a room list.
 * ------------------------------------------------------------------------------------------------------------ */
export type LayoutRoom = { slug: string; x: number; y: number; profile: { category: string } };
export type BrandSlot = { slug: string; gx: number; gy: number; x: number; z: number };
export type Sector = { category: string; a0: number; a1: number; count: number; slugs: string[] };

let lastLayout: { key: string; cell: number; map: Map<string, BrandSlot>; sectors: Sector[]; rings: number } | null = null;

/** cells of ring k (Chebyshev distance k from the plaza block [0,1]^2), corners flagged */
function ringCells(k: number): { gx: number; gy: number; corner: boolean }[] {
  const out: { gx: number; gy: number; corner: boolean }[] = [];
  for (let gy = -k; gy <= 1 + k; gy++)
    for (let gx = -k; gx <= 1 + k; gx++) {
      const edgeX = gx === -k || gx === 1 + k;
      const edgeY = gy === -k || gy === 1 + k;
      if (edgeX || edgeY) out.push({ gx, gy, corner: edgeX && edgeY });
    }
  return out;
}
const angleOf = (gx: number, gy: number) => Math.atan2(gy - 0.5, gx - 0.5);
/** angle measured from north (-z), clockwise, 0..2pi: sector order starts at the top of the screen */
const fromNorth = (a: number) => {
  let t = a + Math.PI / 2;
  while (t < 0) t += Math.PI * 2;
  while (t >= Math.PI * 2) t -= Math.PI * 2;
  return t;
};

function compute(rooms: readonly LayoutRoom[], cell: number) {
  const sorted = [...rooms].sort((a, b) => {
    const ca = a.profile.category.trim().toLowerCase();
    const cb = b.profile.category.trim().toLowerCase();
    return ca < cb ? -1 : ca > cb ? 1 : a.y - b.y || a.x - b.x || (a.slug < b.slug ? -1 : 1);
  });
  const n = sorted.length;
  // pick the plots: full inner rings, then the open edge cells of the next ring (corners last: they only touch
  // their ring neighbours), spread evenly around it
  const cells: { gx: number; gy: number }[] = [];
  let k = 1;
  while (cells.length < n) {
    const ring = ringCells(k);
    const need = n - cells.length;
    if (need >= ring.length) cells.push(...ring);
    else {
      const edges = ring.filter((c) => !c.corner).sort((p, q) => fromNorth(angleOf(p.gx, p.gy)) - fromNorth(angleOf(q.gx, q.gy)));
      const corners = ring.filter((c) => c.corner);
      if (need <= edges.length) for (let i = 0; i < need; i++) cells.push(edges[Math.floor((i * edges.length) / need)]);
      else cells.push(...edges, ...corners.slice(0, need - edges.length));
    }
    k++;
  }
  const rings = k - 1;
  // assign by angle: category order = clockwise from north, so each category gets one contiguous direction
  cells.sort((p, q) => fromNorth(angleOf(p.gx, p.gy)) - fromNorth(angleOf(q.gx, q.gy)) || Math.max(Math.abs(p.gx - 0.5), Math.abs(p.gy - 0.5)) - Math.max(Math.abs(q.gx - 0.5), Math.abs(q.gy - 0.5)));
  const map = new Map<string, BrandSlot>();
  const sectors: Sector[] = [];
  sorted.forEach((r, i) => {
    const c = cells[i];
    map.set(r.slug, { slug: r.slug, gx: c.gx, gy: c.gy, x: (c.gx - 0.5) * cell, z: (c.gy - 0.5) * cell });
    const cat = r.profile.category.trim() || "Other";
    const a = fromNorth(angleOf(c.gx, c.gy));
    const last = sectors[sectors.length - 1];
    if (last && last.category.toLowerCase() === cat.toLowerCase()) {
      last.a1 = a;
      last.count++;
      last.slugs.push(r.slug);
    } else sectors.push({ category: cat, a0: a, a1: a, count: 1, slugs: [r.slug] });
  });
  // many categories: merge neighbouring sectors (smallest pair first) down to MAX_SECTORS; the label keeps the
  // biggest category's name + how many more ("WEB DESIGN +2")
  type Acc = Sector & { names: { c: string; n: number }[] };
  const acc: Acc[] = sectors.map((x) => ({ ...x, names: [{ c: x.category, n: x.count }] }));
  while (acc.length > MAX_SECTORS) {
    let bi = 0;
    let bn = Infinity;
    for (let i = 0; i < acc.length - 1; i++) {
      const c = acc[i].count + acc[i + 1].count;
      if (c < bn) {
        bn = c;
        bi = i;
      }
    }
    const a = acc[bi];
    const b = acc[bi + 1];
    acc.splice(bi, 2, { category: "", a0: a.a0, a1: b.a1, count: a.count + b.count, slugs: [...a.slugs, ...b.slugs], names: [...a.names, ...b.names] });
  }
  const merged: Sector[] = acc.map((x) => {
    const top = [...x.names].sort((p, q) => q.n - p.n)[0];
    return { category: x.names.length > 1 ? `${top.c} +${x.names.length - 1}` : top.c, a0: x.a0, a1: x.a1, count: x.count, slugs: x.slugs };
  });
  return { map, sectors: merged, rings };
}
/** at most this many category sectors around the cluster (more categories merge with their neighbours) */
const MAX_SECTORS = 8;

function cached(rooms: readonly LayoutRoom[], cell: number) {
  const key = rooms.map((r) => `${r.slug}:${r.profile.category}`).sort().join("|");
  if (!lastLayout || lastLayout.key !== key || lastLayout.cell !== cell) lastLayout = { key, cell, ...compute(rooms, cell) };
  return lastLayout;
}

export function brandLayout(rooms: readonly LayoutRoom[], cell = 40): Map<string, BrandSlot> {
  return cached(rooms, cell).map;
}

/** category sectors of the cluster (angles clockwise from north, radians) + how many plot rings the cluster uses */
export function brandSectors(rooms: readonly LayoutRoom[], cell = 40): { sectors: Sector[]; rings: number } {
  const c = cached(rooms, cell);
  return { sectors: c.sectors, rings: c.rings };
}

/** sector boundaries (clockwise from north, radians): [start, end, mid] per sector; start may be < 0 */
export function sectorBounds(sectors: readonly Sector[]): { start: number; end: number; mid: number }[] {
  const n = sectors.length;
  if (!n) return [];
  if (n === 1) return [{ start: 0, end: Math.PI * 2, mid: (sectors[0].a0 + sectors[0].a1) / 2 }];
  const out: { start: number; end: number; mid: number }[] = [];
  for (let i = 0; i < n; i++) {
    const prev = sectors[(i - 1 + n) % n];
    const next = sectors[(i + 1) % n];
    const prevEnd = i === 0 ? prev.a1 - Math.PI * 2 : prev.a1;
    const nextStart = i === n - 1 ? next.a0 + Math.PI * 2 : next.a0;
    const start = (prevEnd + sectors[i].a0) / 2;
    const end = (sectors[i].a1 + nextStart) / 2;
    out.push({ start, end, mid: (start + end) / 2 });
  }
  return out;
}

/** world position of one brand (layout of the given room list; falls back to the last layout, then its grid cell) */
export function brandPosition(room: LayoutRoom, rooms?: readonly LayoutRoom[], cell = 40): { x: number; z: number; gx: number; gy: number } {
  const m = rooms ? brandLayout(rooms, cell) : lastLayout?.cell === cell ? lastLayout.map : null;
  const s = m?.get(room.slug);
  return s ?? { x: (room.x - 0.5) * cell, z: (room.y - 0.5) * cell, gx: room.x, gy: room.y };
}

/**
 * C-2: the world box (metres, y up from the ground) of a brand building at the map's cell size (40 m) as drawn:
 * x/z centre, w/d footprint, h body incl. vote floors, top = h + crown (the rooftop sign stands on top).
 * Pass `rooms` (the whole live list) to get the brand layout position; without it the last computed layout is used.
 */
export function buildingBox(
  room: LayoutRoom & SpecRoom & { netVotes: number },
  cell = 40,
  sponsored: readonly string[] = DEFAULT_SPONSORED,
  rooms?: readonly LayoutRoom[],
) {
  const gold = sponsored.includes(room.slug);
  const st = buildingStyle(room.slug, gold, cell);
  const h = brandHeight(room, gold, cell);
  const p = brandPosition(room, rooms, cell);
  return { x: p.x, z: p.z + frontYard(st.d, cell), w: st.w, d: st.d, h, top: h + (st.crown ? CROWN_H * cell : 0) };
}

/** the Tribe Center ARCH, in cells: span (outer width), pillar width, height, lintel thickness, depth */
export const ARCH = { span: 1.5, pillar: 0.26, h: 1.0, lintel: 0.24, depth: 0.32 } as const;

/** C-2: the Tribe Center arch's bounding box (metres) at the map's cell size (two pillars + lintel, open in the middle) */
export function hubBox(cell = 40) {
  const h = ARCH.h * cell;
  return { x: 0, z: 0, w: ARCH.span * cell, d: ARCH.depth * cell, h, top: h, pillar: ARCH.pillar * cell, lintel: ARCH.lintel * cell };
}
