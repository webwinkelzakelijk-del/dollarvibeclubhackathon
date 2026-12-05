/**
 * THE TERRACE MALL — layout contract (owner: T-1). Pure math, no three.js.
 * Used by the structure (T-1, src/features/city3d), the storefronts (T-2) and the host (T-3).
 * Binding reference: C:\Users\Kevin\vibe-tribe-concepts\out\21-kevin-terrace-mall.jpg
 *
 * The SERVER IS UNCHANGED: rooms are placed on grid cells (openSlots / approveVersion). Every
 * cell maps DETERMINISTICALLY to a storefront slot through a fixed global cell order (the same
 * order openSlots uses: distance to the plaza centre, then y, then x), so a cell's slot never changes.
 *
 * WORLD UNITS + CAMERA: same as the 3D city (src/lib/city3d.ts): Y up, ortho dimetric camera
 * looking from +X+Z toward −X−Z; overlays use `worldToStagePx` from city3d.ts unchanged.
 *
 * SHAPE (as the reference): large rectangular FLOOR PLATES stepping UP and BACK toward the far
 * corner (−X −Z).
 *   - Level 0 = the big ground plate [x0, front] × [z0, front]; Tribe Center (the main plaza) is
 *     its centre, with fenced activity zones (courts, arcade, lounge, café) around it.
 *   - Level L ≥ 1 = an L-shaped plate wrapping the back of level L−1, levelHeight higher:
 *     region [X_L, front] × [Z_L, front] minus the plate of level L−1. Arm depths vary per level
 *     (irregular plates).
 *   - Each level's TWO BACK WALLS are tall dark charcoal walls (the risers of the level behind):
 *       wall "A" at z = Z_L, running along X, facing +Z  (the far-right wall in the iso view)
 *       wall "B" at x = X_L, running along Z, facing +X  (the far-left wall in the iso view)
 *     Storefronts are recessed into those walls: an L-shaped shop street with a corner.
 *     The front edges (toward the camera) are open, with low glass railings on dark slab edges.
 *   - Shop widths vary (narrow / normal / wide anchor). Each row ends in an END BAY with a dark
 *     metal staircase up to the next level.
 *   - Growth: a level holds `levelCapacity(L)` storefronts; when the top level is full, the next
 *     level (behind and above) is built.
 */
import type { LiveRoom } from "./rooms";
import { plotTier, TIERS, type PlotTier } from "./business/plans";
import { towerTiles } from "./room-template";

/* ------------------------------------------------------------------ geometry */
export const TERRACE = {
  /** storefront depth (recess into the back wall) */
  unitDepth: 1.2,
  /** opening height for tier 1, extra per vote tier, fascia sign band above the opening */
  unitHeight: 0.72,
  tierHeight: 0.08,
  maxTier: 5,
  fasciaHeight: 0.3,
  /** floor-to-floor height between levels: shop row + a THICK dark slab band above it */
  levelHeight: 2.0,
  slab: 0.65,
  /** CLOSED TOPS (reference): every store tucks under the next terrace's slab, which overhangs the
   *  store row below by `overhang`. The slab underside sits at `ceiling` above the store floor
   *  (= the tallest tier-5 storefront). Stores on the top level get their own dark roof cap at their height. */
  ceiling: 1.35,
  overhang: 1.26,
  /** level 0's back walls and the shared front extent (toward the camera) */
  x0: -3,
  z0: -3,
  front: 6.0,
  /** end bay at the far end of every row (the staircase climbs from the walkway in front of it) */
  endBay: 0.7,
  /** ESCALATORS: wall A of every level ends in an escalator bay (no stores) holding an up + down pair that
   *  rises toward the outer end through an opening in the next slab; the bays stack, so from the default
   *  camera the escalators only ever have blank bay walls behind them (never a storefront) */
  escalatorBay: 4.2,
  /** ONLY STORES: every level is a shop street (store row + walkway); the plaza (Tribe Center) fills
   *  the ground floor in front of the level-0 walkway */
  plazaCentre: { x: 2.7, z: 2.7 },
  plazaHalf: 2.6,
  /** (compat) the plaza sits on the ground plate */
  plazaLevels: 1,
} as const;

/** widths of consecutive storefronts along a wall (repeating; 2.6 = wide anchor) */
const WIDTHS = [2.0, 1.6, 2.6, 2.0, 1.6, 1.8];
const ANCHOR_W = 2.6;

/** arm depth of level L (≥1) along X and along Z: storefront row + open floor with zones (irregular) */
export function armDepth(L: number): { x: number; z: number } {
  // each level steps back by one walkway (the slab overhang covers the store row below)
  void L;
  return { x: 1.0, z: 1.0 };
}
/** back wall X of level L (wall B) */
export function levelX(L: number): number {
  let x = TERRACE.x0;
  for (let i = 1; i <= L; i++) x -= armDepth(i).x;
  return x;
}
/** back wall Z of level L (wall A) */
export function levelZ(L: number): number {
  let z = TERRACE.z0;
  for (let i = 1; i <= L; i++) z -= armDepth(i).z;
  return z;
}
export const levelY = (L: number) => L * TERRACE.levelHeight;

/** Floor plate of level L as rectangles (level 0: one; L ≥ 1: the two arms of the L). */
export function levelPlate(L: number): { x0: number; z0: number; x1: number; z1: number }[] {
  const F = TERRACE.front;
  if (L === 0) return [{ x0: TERRACE.x0, z0: TERRACE.z0, x1: F, z1: F }];
  const X = levelX(L),
    Z = levelZ(L),
    Xp = levelX(L - 1),
    Zp = levelZ(L - 1);
  const o = TERRACE.overhang; // the slab runs over level L−1's store row (closed tops)
  return [
    { x0: X, z0: Z, x1: F, z1: Zp + o }, // back arm (along X), over level L−1's wall-A stores
    { x0: X, z0: Zp + o, x1: Xp + o, z1: F }, // left arm (along Z), over level L−1's wall-B stores
  ];
}
/** The open front edges of level L (drop to level L−1), for railings: segments in world XZ. */
export function levelFrontEdges(L: number): { a: [number, number]; b: [number, number] }[] {
  const F = TERRACE.front;
  if (L === 0) return [];
  const o = TERRACE.overhang;
  const Xp = levelX(L - 1) + o,
    Zp = levelZ(L - 1) + o;
  return [
    { a: [Xp, Zp], b: [F, Zp] },
    { a: [Xp, Zp], b: [Xp, F] },
  ];
}

/** The plaza (Tribe Center): centre of level 0's ground plate. */
export const PLAZA = {
  x0: TERRACE.plazaCentre.x - TERRACE.plazaHalf,
  x1: TERRACE.plazaCentre.x + TERRACE.plazaHalf,
  z0: TERRACE.plazaCentre.z - TERRACE.plazaHalf,
  z1: TERRACE.plazaCentre.z + TERRACE.plazaHalf,
  y: 0,
} as const;

/* ---- compatibility shims for the first contract (T-2 harness); prefer levelPlate / levelX / levelZ ---- */
export const VOID_X0 = PLAZA.x0;
export const VOID_X1 = PLAZA.x1;
export const levelBackZ = (L: number) => levelZ(L);
export const levelFrontZ = (L: number) => (L === 0 ? TERRACE.front : levelZ(L - 1));
export const levelSpan = (L: number) => ({ x0: levelX(L), x1: TERRACE.front });

/* ------------------------------------------------------------------ slots */
export type Wing = "A" | "B";
export type TerraceKind = "shop" | "anchor" | "premium";
export type Premium = "sponsored" | "prime" | null;

export type TerraceSlot = {
  cell: [number, number];
  /** global order of the cell (stable): 0 = first brand slot */
  order: number;
  level: number;
  /** index within the level (alternating wall A / wall B, from the corner outward) */
  index: number;
  /** "A" = back wall along X (opening faces +Z); "B" = back wall along Z (opening faces +X) */
  wing: Wing;
  kind: TerraceKind;
  premium: Premium;
  anchor: boolean;
  plotTier: PlotTier;
  /** centre of the shop opening (the glass line) at floor level, world units */
  position: { x: number; y: number; z: number };
  /** direction the shopfront faces (toward the open floor / camera) */
  facing: "+z" | "+x";
  /** opening width along the wall */
  width: number;
  /** recess footprint: back of the shop at the wall side, glass on the facing side */
  box: { x0: number; z0: number; x1: number; z1: number };
};

type RowUnit = { wing: Wing; u0: number; u1: number; width: number };

/** Storefronts along the two back walls of level L (wall A along X, wall B along Z). */
function levelRows(L: number): RowUnit[] {
  const X = levelX(L),
    Z = levelZ(L),
    D = TERRACE.unitDepth,
    endB = TERRACE.front - TERRACE.endBay,
    endA = TERRACE.front - TERRACE.escalatorBay;
  const runs: { wing: Wing; start: number }[] = [
    { wing: "A", start: X + D },
    { wing: "B", start: Z + D },
  ];
  const perWall: RowUnit[][] = runs.map(({ wing, start }) => {
    const end = wing === "A" ? endA : endB;
    const out: RowUnit[] = [];
    let u = start;
    let i = (L * 2 + (wing === "A" ? 0 : 3)) % WIDTHS.length; // vary the pattern per level / wall
    for (;;) {
      const w = WIDTHS[i % WIDTHS.length];
      if (u + w > end + 1e-6) break;
      out.push({ wing, u0: u, u1: u + w, width: w });
      u += w;
      i++;
    }
    return out;
  });
  // interleave A0, B0, A1, B1, ... (corner outward)
  const out: RowUnit[] = [];
  for (let k = 0; k < Math.max(perWall[0].length, perWall[1].length); k++) {
    if (perWall[0][k]) out.push(perWall[0][k]);
    if (perWall[1][k]) out.push(perWall[1][k]);
  }
  return out;
}
const rowsCache = new Map<number, RowUnit[]>();
function rows(L: number): RowUnit[] {
  let r = rowsCache.get(L);
  if (!r) rowsCache.set(L, (r = levelRows(L)));
  return r;
}

/** storefronts on level L */
export function levelCapacity(L: number): number {
  return rows(L).length;
}
function brandRows(L: number): RowUnit[] {
  return rows(L);
}
/** first global order on level L */
export function levelStart(L: number): number {
  let n = 0;
  for (let i = 0; i < L; i++) n += levelCapacity(i);
  return n;
}
/** global order -> level + index */
export function orderToLevel(order: number): { level: number; index: number } {
  let L = 0;
  let n = order;
  while (n >= levelCapacity(L)) {
    n -= levelCapacity(L);
    L++;
  }
  return { level: L, index: n };
}

/* ---------- fixed global cell order (identical to openSlots' sort) ---------- */
const PLAZA_CELLS = new Set(["0,0", "1,0", "0,1", "1,1"]);
const ORDER_RADIUS = 40;
let orderCache: Map<string, number> | null = null;
let cellsByOrder: [number, number][] = [];
function order(): Map<string, number> {
  if (orderCache) return orderCache;
  const cells: [number, number][] = [];
  for (let x = -ORDER_RADIUS; x <= ORDER_RADIUS + 1; x++)
    for (let y = -ORDER_RADIUS; y <= ORDER_RADIUS + 1; y++) if (!PLAZA_CELLS.has(`${x},${y}`)) cells.push([x, y]);
  const d = (c: [number, number]) => Math.hypot(c[0] - 0.5, c[1] - 0.5);
  cells.sort((a, b) => d(a) - d(b) || a[1] - b[1] || a[0] - b[0]);
  cellsByOrder = cells;
  orderCache = new Map(cells.map((c, i) => [`${c[0]},${c[1]}`, i]));
  return orderCache;
}
/** Stable global order of a grid cell (plaza cells: -1). */
export function cellOrder(x: number, y: number): number {
  if (PLAZA_CELLS.has(`${x},${y}`)) return -1;
  return order().get(`${x},${y}`) ?? 1e6 + Math.abs(x) * 1000 + Math.abs(y);
}
/** Grid cell for a global order (inverse of cellOrder). */
export function orderToCell(n: number): [number, number] | null {
  order();
  return cellsByOrder[n] ?? null;
}

/** Slot for (level, index). */
export function slotAt(level: number, index: number, cell: [number, number] = [NaN, NaN], ord = levelStart(level) + index): TerraceSlot {
  const list = brandRows(level);
  const u = list[index] ?? list[list.length - 1];
  const y = levelY(level);
  const D = TERRACE.unitDepth;
  const X = levelX(level),
    Z = levelZ(level);
  const anchor = u.width >= ANCHOR_W - 1e-6;
  let box: TerraceSlot["box"];
  let position: TerraceSlot["position"];
  let facing: TerraceSlot["facing"];
  if (u.wing === "A") {
    box = { x0: u.u0, x1: u.u1, z0: Z, z1: Z + D };
    position = { x: (u.u0 + u.u1) / 2, y, z: Z + D };
    facing = "+z";
  } else {
    box = { x0: X, x1: X + D, z0: u.u0, z1: u.u1 };
    position = { x: X + D, y, z: (u.u0 + u.u1) / 2 };
    facing = "+x";
  }
  // premium: every ground-floor unit (they face the main plaza) + wide anchors
  const premium: Premium = level === 0 || anchor ? "prime" : null;
  const tier = Number.isFinite(cell[0]) ? plotTier(cell[0], cell[1]) : "standard";
  return { cell, order: ord, level, index, wing: u.wing, kind: anchor ? "anchor" : premium ? "premium" : "shop", premium, anchor, plotTier: tier, position, facing, width: u.width, box };
}

/** Cell -> storefront slot (deterministic, stable). */
export function cellToTerrace(x: number, y: number): TerraceSlot {
  const n = cellOrder(x, y);
  const { level, index } = orderToLevel(Math.max(0, n));
  return slotAt(level, index, [x, y], n);
}

/** Mark a slot as sponsored (Lane G sponsor slots / Flagship): honest SPONSORED badge. */
export function withSponsor(slot: TerraceSlot, sponsored: boolean): TerraceSlot {
  return sponsored ? { ...slot, premium: "sponsored" } : slot;
}

/* ------------------------------------------------------------------ votes */
export function terraceTier(netVotes: number): number {
  return Math.min(TERRACE.maxTier, towerTiles(netVotes));
}
/** storefront height (opening + fascia) for a vote tier */
export function storefrontHeight(tier: number): number {
  const t = Math.max(1, Math.min(TERRACE.maxTier, tier));
  return TERRACE.unitHeight + (t - 1) * TERRACE.tierHeight + TERRACE.fasciaHeight;
}
/** world Y of a storefront's top (labels / pills) */
export function storefrontTopY(slot: TerraceSlot, tier: number): number {
  return slot.position.y + storefrontHeight(tier);
}

/* ------------------------------------------------------------------ the whole mall */
/** Number of levels to build: up to the highest occupied level, plus the next one when that is full (min 3). */
export function levelCount(rooms: Pick<LiveRoom, "x" | "y">[]): number {
  let top = 0;
  const taken = new Set<number>();
  for (const r of rooms) {
    const s = cellToTerrace(r.x, r.y);
    top = Math.max(top, s.level);
    taken.add(s.order);
  }
  let full = true;
  for (let i = levelStart(top); i < levelStart(top + 1); i++) if (!taken.has(i)) full = false;
  return Math.max(top + 1 + (full ? 1 : 0), 3);
}

/** Every storefront to draw: occupied units + available units on all built levels. */
export function terraceSlots(rooms: Pick<LiveRoom, "x" | "y" | "slug">[]): { slot: TerraceSlot; slug: string | null }[] {
  const L = levelCount(rooms);
  const byOrder = new Map<number, { slug: string; cell: [number, number] }>();
  for (const r of rooms) byOrder.set(cellOrder(r.x, r.y), { slug: r.slug, cell: [r.x, r.y] });
  const out: { slot: TerraceSlot; slug: string | null }[] = [];
  for (let level = 0; level < L; level++)
    for (let i = 0; i < levelCapacity(level); i++) {
      const n = levelStart(level) + i;
      const hit = byOrder.get(n);
      const cell = hit?.cell ?? orderToCell(n) ?? ([NaN, NaN] as [number, number]);
      out.push({ slot: slotAt(level, i, cell, n), slug: hit?.slug ?? null });
    }
  return out;
}

/** World bounds of the built mall (fit-to-screen, pan limits). */
export function terraceBounds(rooms: Pick<LiveRoom, "x" | "y">[]): { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } {
  // pan / zoom-out limits: the dome
  const d = terraceDome(rooms);
  return { min: { x: d.cx - d.R, y: d.baseY, z: d.cz - d.R }, max: { x: d.cx + d.R, y: d.baseY + d.R * d.scaleY, z: d.cz + d.R } };
}

/** The compact mall footprint (all levels) and the glass dome around it (ring base radius R, centre). */
export function terraceDome(rooms: Pick<LiveRoom, "x" | "y">[]) {
  const top = levelCount(rooms) - 1;
  const pad = 0.25;
  const x0 = levelX(top) - pad;
  const z0 = levelZ(top) - pad;
  const x1 = TERRACE.front + pad;
  const z1 = TERRACE.front + pad;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const half = Math.max(x1 - x0, z1 - z0) / 2;
  // the ring base clears the maglev loop (0.5 outside the footprint) at the corners
  const R = Math.hypot(half + 0.75, half + 0.75) + 1.0;
  // the dome is a vertically scaled hemisphere: tall enough to clear the outer back walls at the
  // back corner (the farthest, tallest point of the mall) with 0.6 headroom
  const baseY = -0.22;
  const wallTop = levelY(top) + TERRACE.levelHeight + 0.25 - baseY;
  const rc = Math.hypot(x0 - cx, z0 - cz);
  const scaleY = Math.max(1, (wallTop + 0.6) / Math.sqrt(Math.max(0.01, R * R - rc * rc)));
  return { x0, z0, x1, z1, cx, cz, R, scaleY, baseY };
}

/** Default camera frame: the mall itself fills the screen (dome edge just off-screen; zoom out for the whole dome). */
export function terraceFrame(rooms: Pick<LiveRoom, "x" | "y">[]): { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } {
  const d = terraceDome(rooms);
  const top = levelCount(rooms) - 1;
  return { min: { x: d.x0 + 0.6, y: 0, z: d.z0 + 0.6 }, max: { x: d.x1 - 0.3, y: levelY(top) + TERRACE.ceiling, z: d.z1 - 0.3 } };
}

/* ------------------------------------------------------------------ admin helpers */
/** Human label: "Level 2 · right wall · unit 5 · Prime $49 · ★ premium spot". */
export function terraceLabel(slot: TerraceSlot): string {
  const wing = slot.wing === "A" ? "right wall" : "left wall";
  const t = TIERS[slot.plotTier];
  const prem = slot.premium === "sponsored" ? " · sponsored" : slot.premium === "prime" ? " · ★ premium spot" : "";
  return `Level ${slot.level === 0 ? "G" : slot.level} · ${wing} · unit ${slot.index + 1}${slot.anchor ? " · anchor (wide)" : ""} · ${t.label} ${t.price}${prem}`;
}

/** Rank the server's open cells (openSlots()) for the admin slot picker / "next open slot". */
export function rankOpenCells(open: [number, number][]): { cell: [number, number]; slot: TerraceSlot; label: string }[] {
  return open
    .map((c) => ({ cell: c, slot: cellToTerrace(c[0], c[1]) }))
    .sort((a, b) => a.slot.level - b.slot.level || Number(!!b.slot.premium) - Number(!!a.slot.premium) || a.slot.order - b.slot.order)
    .map((x) => ({ ...x, label: terraceLabel(x.slot) }));
}

/* ------------------------------------------------------------------ storefront renderer contract (T-2) */
/**
 * T-2 registers `fn(kit, input): StorefrontOutput` with registerStorefrontRenderer
 * (src/features/city3d/storefronts.ts). Objects in WORLD space. The unit is a recess in a dark
 * back wall: `slot.box` is the recess footprint; the opening/glass line is at `slot.position`;
 * `slot.facing` is "+z" (wall A, opening at box.z1) or "+x" (wall B, opening at box.x1).
 */
export type StorefrontInput = {
  slot: TerraceSlot;
  /** null = available unit (dark shutter; premium -> gold "PREMIUM SPOT AVAILABLE" -> /pricing) */
  room: LiveRoom | null;
  tier: number;
  quality: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight: number;
};
export type StorefrontOutput = {
  object: unknown;
  /** world Y of the top of the fascia sign (pills) */
  topY: number;
  pickables?: unknown[];
  update?: (dt: number, t: number) => void;
  setDaylight?: (d: number) => void;
  dispose: () => void;
};
