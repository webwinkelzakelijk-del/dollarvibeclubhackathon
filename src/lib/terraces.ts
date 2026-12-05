/**
 * THE TERRACE MALL — layout contract (owner: T-1). Pure math, no three.js.
 * Used by the structure (T-1, src/features/city3d), the storefronts (T-2) and the host (T-3).
 *
 * The SERVER IS UNCHANGED: rooms are placed on grid cells (openSlots / approveVersion). Every
 * cell maps DETERMINISTICALLY to a terrace slot through a fixed global cell order (the same order
 * openSlots uses: distance to the plaza centre, then y, then x), so a cell's slot never changes.
 *
 * WORLD UNITS + CAMERA: same as the 3D city (src/lib/city3d.ts): Y up, ortho dimetric camera
 * looking from +X+Z; overlays use `worldToStagePx` from city3d.ts unchanged.
 *
 * SHAPE ("giant staircase you look down into"):
 *   - Levels are wide terraces whose ROWS RUN ALONG X. Level 0 is in front (+Z) at ground height;
 *     every next level sits LEVEL_HEIGHT higher and LEVEL_DEPTH further back (−Z).
 *   - Each level: open front floor (activity zones, glass railing on its front edge) and, at the
 *     back, a row of STOREFRONTS facing +Z (the camera). One unit per brand, dividing walls.
 *   - TRIBE CENTER (Kevin's option b): a wide void/atrium IN THE MIDDLE of the stack. On levels
 *     0..PLAZA_LEVELS-1 each row is split into a LEFT and a RIGHT wing around the void; the plaza
 *     floor is at ground height under the void. From level PLAZA_LEVELS up the row is continuous and
 *     its middle holds two wide ANCHOR units overlooking the plaza.
 *   - Growth: a level holds `levelCapacity(L)` units; when the cells mapped to a level are all
 *     taken, the next level (behind and above) is shown with available units.
 */
import type { LiveRoom } from "./rooms";
import { plotTier, TIERS, type PlotTier } from "./business/plans";
import { towerTiles } from "./room-template";

/* ------------------------------------------------------------------ geometry */
export const TERRACE = {
  /** storefront width along the row (X) and depth (Z) */
  unitWidth: 2.0,
  unitDepth: 1.2,
  /** base storefront height (glass + fascia) and extra per vote tier */
  unitHeight: 0.72,
  tierHeight: 0.1,
  maxTier: 5,
  /** fascia sign band above the glass */
  fasciaHeight: 0.3,
  /** open floor in front of the storefronts (activity zones) */
  floorDepth: 1.1,
  /** vertical step between levels and slab thickness */
  levelHeight: 1.2,
  slab: 0.12,
  /** units per wing on the plaza levels (left + right) */
  wingUnits: 6,
  /** plaza void width along X (world units); also = total width of the 2 anchor units above it */
  plazaWidth: 6,
  /** number of levels the plaza void cuts through */
  plazaLevels: 2,
  /** plaza centre (matches the city's Tribe Center so camera defaults keep working) */
  plazaCentre: { x: 1, z: 1 },
} as const;

/** depth of one terrace level (open floor + storefront row) */
export const LEVEL_DEPTH = TERRACE.floorDepth + TERRACE.unitDepth;
/** X where the left wing ends / the right wing starts (the void edges) */
export const VOID_X0 = TERRACE.plazaCentre.x - TERRACE.plazaWidth / 2;
export const VOID_X1 = TERRACE.plazaCentre.x + TERRACE.plazaWidth / 2;
/** Z of level 0's front edge (the plaza spans plazaLevels levels deep, centred on plazaCentre.z) */
export const FRONT_Z = TERRACE.plazaCentre.z + (TERRACE.plazaLevels * LEVEL_DEPTH) / 2;

/** floor height of level L */
export const levelY = (L: number) => L * TERRACE.levelHeight;
/** front edge Z of level L (open floor starts here, going −Z) */
export const levelFrontZ = (L: number) => FRONT_Z - L * LEVEL_DEPTH;
/** Z of the storefront glass line of level L (units sit behind it, facing +Z) */
export const shopfrontZ = (L: number) => levelFrontZ(L) - TERRACE.floorDepth;
/** back wall Z of level L (= riser of level L+1) */
export const levelBackZ = (L: number) => levelFrontZ(L) - LEVEL_DEPTH;
/** left/right extent of a level (X) */
export function levelSpan(L: number): { x0: number; x1: number } {
  void L;
  const half = TERRACE.plazaWidth / 2 + TERRACE.wingUnits * TERRACE.unitWidth;
  return { x0: TERRACE.plazaCentre.x - half, x1: TERRACE.plazaCentre.x + half };
}

/** The plaza (Tribe Center): ground floor under the void. */
export const PLAZA = {
  x0: VOID_X0,
  x1: VOID_X1,
  z0: levelBackZ(TERRACE.plazaLevels - 1),
  z1: FRONT_Z,
  y: 0,
} as const;

/* ------------------------------------------------------------------ slots */
export type Wing = "left" | "right" | "center";
export type TerraceKind = "shop" | "anchor" | "premium";
export type Premium = "sponsored" | "prime" | null;

export type TerraceSlot = {
  cell: [number, number];
  /** global order of the cell (stable): 0 = first brand slot */
  order: number;
  level: number;
  /** index within the level (0 = nearest the plaza, alternating left/right) */
  index: number;
  wing: Wing;
  kind: TerraceKind;
  premium: Premium;
  anchor: boolean;
  /** Lane D plot tier (pricing) of the underlying cell */
  plotTier: PlotTier;
  /** storefront centre at floor level, on the glass line (world units) */
  position: { x: number; y: number; z: number };
  /** storefronts always face +Z (toward the camera) */
  facing: "+z";
  /** width along X (anchors are wider) */
  width: number;
  /** unit box (floor rectangle) */
  box: { x0: number; z0: number; x1: number; z1: number };
};

/** units on level L */
export function levelCapacity(L: number): number {
  return L < TERRACE.plazaLevels ? TERRACE.wingUnits * 2 : TERRACE.wingUnits * 2 + 2;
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

/** Slot for (level, index) without a cell. */
export function slotAt(level: number, index: number, cell: [number, number] = [NaN, NaN], ord = levelStart(level) + index): TerraceSlot {
  const W = TERRACE.unitWidth;
  const y = levelY(level);
  const zGlass = shopfrontZ(level);
  const box = (x0: number, x1: number) => ({ x0, x1, z0: zGlass - TERRACE.unitDepth, z1: zGlass });
  const hasVoid = level < TERRACE.plazaLevels;
  let wing: Wing;
  let x0: number;
  let x1: number;
  let anchor = false;
  if (!hasVoid && index < 2) {
    // two wide anchors over the plaza
    wing = "center";
    anchor = true;
    const half = TERRACE.plazaWidth / 2;
    x0 = index === 0 ? VOID_X0 : VOID_X0 + half;
    x1 = x0 + half;
  } else {
    const k = hasVoid ? index : index - 2; // position among wing units
    const side = k % 2 === 0 ? "left" : "right";
    const step = Math.floor(k / 2); // 0 = next to the void / anchors
    wing = side;
    if (side === "left") {
      x1 = VOID_X0 - step * W;
      x0 = x1 - W;
    } else {
      x0 = VOID_X1 + step * W;
      x1 = x0 + W;
    }
  }
  const nearPlaza = hasVoid ? index < 2 : index < 4;
  const premium: Premium = anchor || (level <= TERRACE.plazaLevels && nearPlaza) ? "prime" : null;
  const tier = Number.isFinite(cell[0]) ? plotTier(cell[0], cell[1]) : "standard";
  return {
    cell,
    order: ord,
    level,
    index,
    wing,
    kind: anchor ? "anchor" : premium ? "premium" : "shop",
    premium,
    anchor,
    plotTier: tier,
    position: { x: (x0 + x1) / 2, y, z: zGlass },
    facing: "+z",
    width: x1 - x0,
    box: box(x0, x1),
  };
}

/** Cell -> terrace slot (deterministic, stable). */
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
/** storefront height (glass + fascia) for a vote tier; tier ≥3 adds a mezzanine band */
export function storefrontHeight(tier: number): number {
  const t = Math.max(1, Math.min(TERRACE.maxTier, tier));
  return TERRACE.unitHeight + (t - 1) * TERRACE.tierHeight + TERRACE.fasciaHeight;
}
/** world Y of a storefront's top (labels / pills) */
export function storefrontTopY(slot: TerraceSlot, tier: number): number {
  return slot.position.y + storefrontHeight(tier);
}

/* ------------------------------------------------------------------ the whole mall */
/** Number of levels to build: up to the highest occupied level, plus the next one when that is full. */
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
  // always at least the plaza levels + the anchor level, so the stack reads as terraces
  return Math.max(top + 1 + (full ? 1 : 0), TERRACE.plazaLevels + 1);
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
  const L = levelCount(rooms);
  const s = levelSpan(0);
  return { min: { x: s.x0, y: 0, z: levelBackZ(L - 1) }, max: { x: s.x1, y: levelY(L - 1) + storefrontHeight(TERRACE.maxTier), z: FRONT_Z } };
}

/* ------------------------------------------------------------------ admin helpers */
/** Human label: "Level 2 · left wing · unit 5 · Prime $49 · ★ premium spot". */
export function terraceLabel(slot: TerraceSlot): string {
  const wing = slot.wing === "center" ? "centre (anchor, double width)" : `${slot.wing} wing`;
  const t = TIERS[slot.plotTier];
  const prem = slot.premium === "sponsored" ? " · sponsored" : slot.premium === "prime" ? " · ★ premium spot" : "";
  return `Level ${slot.level === 0 ? "G" : slot.level} · ${wing} · unit ${slot.index + 1} · ${t.label} ${t.price}${prem}`;
}

/**
 * Rank the server's open cells (openSlots()) for the admin slot picker / "next open slot":
 * lowest level first, premium spots flagged, then the stable order. Returns cells + labels.
 */
export function rankOpenCells(open: [number, number][]): { cell: [number, number]; slot: TerraceSlot; label: string }[] {
  return open
    .map((c) => ({ cell: c, slot: cellToTerrace(c[0], c[1]) }))
    .sort((a, b) => a.slot.level - b.slot.level || Number(!!b.slot.premium) - Number(!!a.slot.premium) || a.slot.order - b.slot.order)
    .map((x) => ({ ...x, label: terraceLabel(x.slot) }));
}

/* ------------------------------------------------------------------ storefront renderer contract (T-2) */
/**
 * T-2 exports `renderStorefront(kit, input): StorefrontOutput` from src/features/city3d/storefront.ts
 * (or src/features/terrace/shops). T-1's structure calls it once per slot (rooms AND available units)
 * and again when the room's profile / votes / sponsorship change. Objects are in WORLD space
 * (use slot.box / slot.position). The unit's back wall sits at slot.box.z0; glass at slot.box.z1.
 */
export type StorefrontInput = {
  slot: TerraceSlot;
  /** null = available unit (hoarding; premium -> "PREMIUM SPOT AVAILABLE" -> /pricing) */
  room: LiveRoom | null;
  tier: number;
  quality: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight: number;
};
export type StorefrontOutput = {
  /** THREE.Object3D in world space */
  object: unknown;
  /** world Y of the top of the fascia sign (pills) */
  topY: number;
  /** meshes to raycast for pick() (default: object) */
  pickables?: unknown[];
  /** per-frame animation while the scene animates */
  update?: (dt: number, t: number) => void;
  /** called by the structure on daylight changes (lit windows / signs) */
  setDaylight?: (d: number) => void;
  dispose: () => void;
};
