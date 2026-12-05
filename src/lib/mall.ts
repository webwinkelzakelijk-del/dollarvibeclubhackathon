/**
 * THE VIBE TRIBE MALL — layout contract (owner: MALL-1). Pure math, no three.js at runtime.
 * Shared by the mall renderer (MALL-1, src/features/mall/render + pixel), the shop units
 * (MALL-2, src/features/mall/shops) and the host integration (MALL-3, ?engine=mall).
 *
 * The SERVER IS UNCHANGED: rooms are still placed on grid cells (openSlots / approveVersion).
 * This module maps every cell (x, y) deterministically to a mall SLOT.
 *
 * WORLD UNITS — same as src/lib/city3d.ts: 1 unit = 1 cell; cell (gx, gy) covers
 *   X ∈ [gx, gx+1], Z ∈ [gy, gy+1]; Y is up.
 * CAMERA — the mall's OWN projection (Kevin, ref 13.jpg): orthographic, yaw 45° (looking from
 *   +X+Z), pitch MALL_PITCH_DEG (35°, steeper than the city's 2:1) so you see deep into each
 *   floor. DOM overlays in mall mode MUST use `mallWorldToStagePx` (not iso.ts).
 *   Stage px: x = (X − Z)·128, y = (X + Z)·128·sin(pitch) − Y·128·√2·cos(pitch).
 *
 * LAYOUT ("terraced mega-mall around an atrium", cutaway view):
 *   ring r = Chebyshev distance of the cell from the 2x2 plaza (plaza = atrium, ring 0).
 *   - ring 1 (12 cells around the atrium)           -> "atrium"  ground-floor gallery, floor 0
 *   - back half (far side from the camera), ring ≥2 -> "gallery" floor = ring-1 (1, 2) and from
 *     ring ≥ TOWER_FROM_RING up: "tower" floors (offices / studios / agencies stack upward)
 *   - front half (camera side), ring ≥2             -> "street"  ground-level promenade (floor 0),
 *     so the camera always looks over low shops into the atrium and the stepped galleries behind.
 *   Units FACE the atrium (toward the plaza centre); their signs also face the camera.
 *   The front (camera-side) walls and the roofs are cut away (cutaway view).
 *
 * CENTRE = TRIBE CENTER, THE MAIN PLAZA (Kevin): the 2x2 atrium is an open premium plaza floor with
 *   the golden arch + fountain, the event stage / LED wall, seating islands, planters and a kiosk
 *   ring, under the skylight. Courts / gym / arcade are AMENITY units on the galleries or edges.
 *
 * PREMIUM SPOTS (tied to existing business data, not new rules):
 *   plotTier = Lane D's plotTier(x, y) (ring 1 = prime, ring 2 = central). slot.premium:
 *   - "prime": the front row facing the plaza (ring 1, ground floor), gallery corner units,
 *     units at the top of the escalators (ESCALATORS)
 *   - "sponsored": decided at runtime from Lane G's sponsor slots -> withSponsor(slot, true)
 *   slot.anchor: designated double-width anchor units (ANCHOR_PAIRS; Flagship plan / plot request).
 *
 * VOTES: every 10 net votes = +1 TIER (towerTiles): tier 2 adds a mezzanine, tier 3 a bigger
 * sign, tier ≥4 an extra storey of the unit. `unitHeight(tier)` gives the height.
 */
import type { LiveRoom } from "./rooms";
import { plotTier, TIERS, type PlotTier } from "./business/plans";
import { towerTiles } from "./room-template";
/* ------------------------------------------------------------------ camera */
export const MALL_PITCH_DEG = 35;
export const MALL_YAW_DEG = 45;
const PITCH = (MALL_PITCH_DEG * Math.PI) / 180;
/** screen px per world unit along the view plane at zoom 1 (same horizontal scale as the city) */
export const MALL_PPU = 128 * Math.SQRT2;
/** screen px per world unit of height at zoom 1 */
export const MALL_PPU_Y = MALL_PPU * Math.cos(PITCH);
/** screen px per unit of (X + Z) at zoom 1 */
const GROUND_Y = 128 * Math.sin(PITCH);

/** World -> DOM stage px for the mall camera. */
export function mallWorldToStagePx(x: number, y: number, z: number): { x: number; y: number } {
  return { x: (x - z) * 128, y: (x + z) * GROUND_Y - y * MALL_PPU_Y };
}

/** Stage px -> world point on the horizontal plane at height y (e.g. a floor). */
export function mallStageToWorld(px: number, py: number, y = 0): { x: number; z: number } {
  const a = px / 128; // x - z
  const b = (py + y * MALL_PPU_Y) / GROUND_Y; // x + z
  return { x: (a + b) / 2, z: (b - a) / 2 };
}

/**
 * Orthographic frustum + pose for a DOM camera state (camX/camY = stage px at the viewport
 * centre, zoom, viewport w/h), so the three.js render lines up with the DOM stage exactly.
 * `lookY` = height of the plane the camera centre refers to (use levelY(level) when floating).
 */
export function mallOrthoForDomCamera(camX: number, camY: number, zoom: number, w: number, h: number, lookY = 0) {
  const g = mallStageToWorld(camX, camY, lookY);
  const target = { x: g.x, y: lookY, z: g.z };
  const halfW = w / 2 / (MALL_PPU * zoom);
  const halfH = h / 2 / (MALL_PPU * zoom);
  const dist = 60;
  const dir = { x: Math.cos(PITCH) / Math.SQRT2, y: Math.sin(PITCH), z: Math.cos(PITCH) / Math.SQRT2 };
  const position = { x: target.x + dir.x * dist, y: target.y + dir.y * dist, z: target.z + dir.z * dist };
  return { left: -halfW, right: halfW, top: halfH, bottom: -halfH, position, target, near: 0.1, far: 240 };
}

/* ------------------------------------------------------------------ levels (float through) */
export type MallLevel = { id: string; label: string; floor: number };
/** Level buttons: G, 1, 2, 3, Tower (tower = everything from floor 4 up). */
export const MALL_LEVELS: MallLevel[] = [
  { id: "g", label: "G", floor: 0 },
  { id: "1", label: "1", floor: 1 },
  { id: "2", label: "2", floor: 2 },
  { id: "3", label: "3", floor: 3 },
  { id: "tower", label: "Tower", floor: 4 },
];
/** World Y the camera looks at when a level is focused. */
export function levelY(floor: number): number {
  return floor * MALL_FLOOR_H + 0.2;
}
/** Stage-px vertical offset to glide the DOM camera to a level (add to camY; ~600 ms ease). */
export function levelCameraOffsetPx(floor: number): number {
  return -levelY(floor) * MALL_PPU_Y;
}
/** Level that contains a floor (floors ≥ 4 are the Tower level). */
export function levelOfFloor(floor: number): MallLevel {
  return MALL_LEVELS[Math.min(floor, MALL_LEVELS.length - 1)];
}
const MALL_FLOOR_H = 0.62;

import { worldToStagePx as cityWorldToStagePx, PPU, PPU_Y } from "./city3d";
export { PPU, PPU_Y };

/* ------------------------------------------------------------------ dimensions */
export const MALL = {
  /** plaza cells = the atrium (floor 0, open to the skylight) */
  atrium: { x0: 0, z0: 0, x1: 2, z1: 2 },
  /** storey height of the gallery floors (world units) */
  floorHeight: MALL_FLOOR_H,
  /** floor slab thickness */
  slab: 0.06,
  /** unit footprint inside its cell: width along the gallery, depth away from the walkway */
  unitWidth: 0.92,
  unitDepth: 0.72,
  /** walkway in front of every unit (on the atrium-facing side), railing on its edge */
  walkway: 0.24,
  /** base unit (shop box) height and the extra height per vote tier above 1 */
  unitHeight: 0.46,
  tierHeight: 0.12,
  /** max tiers that change the shape (more votes keep the max) */
  maxTier: 5,
  /** sign board above the shop front */
  signHeight: 0.13,
} as const;

/** Back-half rings 2..GALLERY_RINGS+1 are the stepped gallery floors 1..GALLERY_RINGS. */
export const GALLERY_RINGS = 3;
/** From this ring outward, back-half cells near the back diagonal are the TOWER (offices / studios). */
export const TOWER_FROM_RING = 5;
/** Front (camera-side) promenade depth: ground-floor shops up to this ring. */
export const STREET_RINGS = 2;

/**
 * Is (x, y) part of the mall? The structure is always complete (G, 1, 2, 3 + tower) so the
 * stepped levels read even with few rooms; occupied cells (and their neighbours) are always in.
 */
export function inMall(x: number, y: number, occupied?: Set<string>): boolean {
  const r = ringOf(x, y);
  if (r === 0) return false;
  if (occupied?.has(`${x},${y}`)) return true;
  if (r <= STREET_RINGS) return true;
  if (!isBackHalf(x, y)) return false;
  if (r <= GALLERY_RINGS + 1) return true;
  return r === TOWER_FROM_RING && isTowerBand(x, y);
}
/** Tower band: the back corner of the outer ring (rises behind the galleries). */
function isTowerBand(x: number, y: number): boolean {
  const cx = (MALL.atrium.x0 + MALL.atrium.x1) / 2 - 0.5;
  const cz = (MALL.atrium.z0 + MALL.atrium.z1) / 2 - 0.5;
  return Math.abs(x - cx - (y - cz)) <= 3;
}

/* ------------------------------------------------------------------ types */
export type Facing = "+x" | "-x" | "+z" | "-z";
export type Wing = "atrium" | "gallery" | "tower" | "street";
export type UnitKind = "shop" | "office";
export type Premium = "sponsored" | "prime" | null;

/** Escalators: from a ground-floor walkway up to a gallery landing (world cell coords + floors). */
export const ESCALATORS: { from: [number, number]; to: [number, number]; floor: number }[] = [
  { from: [-1, 0], to: [-2, -1], floor: 1 },
  { from: [0, -1], to: [-1, -2], floor: 1 },
  { from: [-2, -2], to: [-3, -2], floor: 2 },
  { from: [-3, -3], to: [-4, -3], floor: 3 },
  { from: [-3, 1], to: [-4, 0], floor: 3 },
];
/** Double-width anchor units: [cell, neighbour it may extend into]. */
export const ANCHOR_PAIRS: [[number, number], [number, number]][] = [
  [[-2, 0], [-2, 1]],
  [[0, -2], [1, -2]],
  [[2, 3], [3, 3]],
];

export type MallSlot = {
  cell: [number, number];
  ring: number;
  floor: number;
  wing: Wing;
  /** order around the ring (clockwise from the back corner), stable */
  index: number;
  facing: Facing;
  /** "shop" in atrium/gallery/street, "office" in the tower */
  kind: UnitKind;
  /** Lane D plot tier (pricing) */
  plotTier: PlotTier;
  /** premium spot ("sponsored" only at runtime via withSponsor) */
  premium: Premium;
  /** double-width anchor unit; anchorPair = the neighbour cell it extends into */
  anchor: boolean;
  anchorPair: [number, number] | null;
  /** world position of the unit's FLOOR centre (top of the slab it stands on) */
  position: { x: number; y: number; z: number };
};

/* ------------------------------------------------------------------ mapping */
export function ringOf(x: number, y: number): number {
  const dx = x < MALL.atrium.x0 ? MALL.atrium.x0 - x : x >= MALL.atrium.x1 ? x - MALL.atrium.x1 + 1 : 0;
  const dz = y < MALL.atrium.z0 ? MALL.atrium.z0 - y : y >= MALL.atrium.z1 ? y - MALL.atrium.z1 + 1 : 0;
  return Math.max(dx, dz);
}

/** Back half = farther from the camera (camera looks from +X+Z). */
export function isBackHalf(x: number, y: number): boolean {
  return x + 0.5 + (y + 0.5) < (MALL.atrium.x0 + MALL.atrium.x1 + MALL.atrium.z0 + MALL.atrium.z1) / 2;
}

export function floorOf(x: number, y: number): number {
  const r = ringOf(x, y);
  if (r <= 1 || !isBackHalf(x, y)) return 0;
  return Math.min(r - 1, GALLERY_RINGS + 1);
}

export function wingOf(x: number, y: number): Wing {
  const r = ringOf(x, y);
  if (r === 0) return "atrium";
  if (r === 1) return "atrium";
  if (!isBackHalf(x, y)) return "street";
  return r >= TOWER_FROM_RING ? "tower" : "gallery";
  // (floors: gallery 1..3, tower 4)
}

/** Units face the atrium centre along the dominant axis. */
export function facingOf(x: number, y: number): Facing {
  const cx = (MALL.atrium.x0 + MALL.atrium.x1) / 2;
  const cz = (MALL.atrium.z0 + MALL.atrium.z1) / 2;
  const dx = cx - (x + 0.5);
  const dz = cz - (y + 0.5);
  if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? "+x" : "-x";
  return dz > 0 ? "+z" : "-z";
}

/** Stable order around the ring, clockwise starting at the back (-X-Z) corner. */
export function indexOf(x: number, y: number): number {
  const cx = (MALL.atrium.x0 + MALL.atrium.x1) / 2;
  const cz = (MALL.atrium.z0 + MALL.atrium.z1) / 2;
  const a = Math.atan2(y + 0.5 - cz, x + 0.5 - cx); // -PI..PI
  const start = Math.atan2(-1, -1); // back corner
  let t = a - start;
  while (t < 0) t += Math.PI * 2;
  const r = ringOf(x, y);
  return Math.round((t / (Math.PI * 2)) * (8 * r)) % Math.max(1, 8 * r);
}

export function cellToSlot(x: number, y: number): MallSlot {
  const ring = ringOf(x, y);
  const floor = floorOf(x, y);
  const wing = wingOf(x, y);
  return {
    cell: [x, y],
    ring,
    floor,
    wing,
    index: indexOf(x, y),
    facing: facingOf(x, y),
    kind: wing === "tower" ? "office" : "shop",
    plotTier: plotTier(x, y),
    premium: premiumOf(x, y, ring, floor, wing),
    anchor: !!anchorOf(x, y),
    anchorPair: anchorOf(x, y),
    position: { x: x + 0.5, y: floorY(floor), z: y + 0.5 },
  };
}

function premiumOf(x: number, y: number, ring: number, floor: number, wing: Wing): Premium {
  if (ring === 1 && floor === 0) return "prime"; // front row on the plaza
  const dx = x < MALL.atrium.x0 ? MALL.atrium.x0 - x : x >= MALL.atrium.x1 ? x - MALL.atrium.x1 + 1 : 0;
  const dz = y < MALL.atrium.z0 ? MALL.atrium.z0 - y : y >= MALL.atrium.z1 ? y - MALL.atrium.z1 + 1 : 0;
  if (wing === "gallery" && dx === dz) return "prime"; // gallery corner
  if (ESCALATORS.some((e) => e.to[0] === x && e.to[1] === y)) return "prime"; // top of an escalator
  return null;
}
function anchorOf(x: number, y: number): [number, number] | null {
  const hit = ANCHOR_PAIRS.find(([a]) => a[0] === x && a[1] === y);
  return hit ? hit[1] : null;
}
/** Mark a slot as sponsored (Lane G sponsor slots / Flagship) — honest "SPONSORED" badge. */
export function withSponsor(slot: MallSlot, sponsored: boolean): MallSlot {
  return sponsored ? { ...slot, premium: "sponsored" } : slot;
}

/** Top of the floor slab of storey `floor`. */
export function floorY(floor: number): number {
  return floor * MALL.floorHeight;
}

export function tierOf(netVotes: number): number {
  return Math.min(MALL.maxTier, towerTiles(netVotes));
}

/** Height of a unit (shop box) above its floor for a vote tier. */
export function unitHeight(tier: number): number {
  const t = Math.max(1, Math.min(MALL.maxTier, tier));
  return MALL.unitHeight + (t >= 4 ? MALL.floorHeight * 0.75 : 0) + (t - 1) * MALL.tierHeight * (t >= 4 ? 0.5 : 1);
}

/** World Y of the top of a unit (sign included) — used for name pills / labels. */
export function unitTopY(slot: MallSlot, tier: number): number {
  return slot.position.y + unitHeight(tier) + MALL.signHeight;
}

/**
 * Unit footprint in world space: the unit box and the walkway strip in front of it
 * (between the unit and the atrium). `front` = the facing edge of the box.
 */
export function unitFootprint(slot: MallSlot): { box: { x0: number; z0: number; x1: number; z1: number }; walkway: { x0: number; z0: number; x1: number; z1: number } } {
  const [gx, gz] = slot.cell;
  const w = MALL.unitWidth;
  const inset = (1 - w) / 2;
  const d = MALL.unitDepth;
  const wk = MALL.walkway;
  switch (slot.facing) {
    case "+x": // walkway on the +X edge
      return { box: { x0: gx + 1 - wk - d, z0: gz + inset, x1: gx + 1 - wk, z1: gz + 1 - inset }, walkway: { x0: gx + 1 - wk, z0: gz, x1: gx + 1, z1: gz + 1 } };
    case "-x":
      return { box: { x0: gx + wk, z0: gz + inset, x1: gx + wk + d, z1: gz + 1 - inset }, walkway: { x0: gx, z0: gz, x1: gx + wk, z1: gz + 1 } };
    case "+z":
      return { box: { x0: gx + inset, z0: gz + 1 - wk - d, x1: gx + 1 - inset, z1: gz + 1 - wk }, walkway: { x0: gx, z0: gz + 1 - wk, x1: gx + 1, z1: gz + 1 } };
    default:
      return { box: { x0: gx + inset, z0: gz + wk, x1: gx + 1 - inset, z1: gz + wk + d }, walkway: { x0: gx, z0: gz, x1: gx + 1, z1: gz + wk } };
  }
}

/** World point of a slot (floor centre + offsets). */
export function slotToWorld(slot: MallSlot, dx = 0, dy = 0, dz = 0): { x: number; y: number; z: number } {
  return { x: slot.position.x + dx, y: slot.position.y + dy, z: slot.position.z + dz };
}

/** Alias of mallWorldToStagePx (mall mode overlays). The city's projection stays in city3d.ts. */
export function worldToStagePx(x: number, y: number, z: number): { x: number; y: number } {
  return mallWorldToStagePx(x, y, z);
}
/** The 3D city's projection, for code that must compare both engines. */
export const cityToStagePx = cityWorldToStagePx;

/** Stage px of a unit's sign (for name pills / TileOverlays in mall mode). */
export function slotLabelStagePx(slot: MallSlot, tier: number): { x: number; y: number } {
  return worldToStagePx(slot.position.x, unitTopY(slot, tier) + 0.04, slot.position.z);
}

/* ------------------------------------------------------------------ placement helpers */
const SHOP_CATS = /(retail|shop|store|food|coffee|cafe|restaurant|bakery|beauty|fashion|fitness|gym|health|wellness|sport|florist|game|toy)/i;

/** Which wing suits a business category (used to RANK open cells, never to move rooms). */
export function preferredWing(category = ""): Wing[] {
  return SHOP_CATS.test(category) ? ["atrium", "street", "gallery", "tower"] : ["tower", "gallery", "atrium", "street"];
}

/**
 * Rank the server's open cells for a category ("next open slot" / admin slot picker in the mall):
 * preferred wing first, then nearest to the atrium, then stable order. Input = openSlots().
 */
export function rankOpenCells(open: [number, number][], category = ""): [number, number][] {
  const pref = preferredWing(category);
  return [...open].sort((a, b) => {
    const sa = cellToSlot(a[0], a[1]);
    const sb = cellToSlot(b[0], b[1]);
    return pref.indexOf(sa.wing) - pref.indexOf(sb.wing) || sa.ring - sb.ring || Number(!!sb.premium) - Number(!!sa.premium) || sa.floor - sb.floor || sa.index - sb.index;
  });
}

/** Human label for admin UIs: "Atrium · ground floor · unit 3 · Prime $49 · ★ premium". */
export function slotLabel(slot: MallSlot): string {
  const wing = { atrium: "Atrium", gallery: "Gallery", tower: "Tower", street: "Promenade" }[slot.wing];
  const tier = TIERS[slot.plotTier];
  const prem = slot.premium === "sponsored" ? " · sponsored" : slot.premium === "prime" ? " · ★ premium spot" : "";
  return `${wing} · ${slot.floor === 0 ? "ground floor" : `floor ${slot.floor}`} · unit ${slot.index + 1} · ${tier.label} ${tier.price}${slot.anchor ? " · anchor (double width)" : ""}${prem}`;
}

/* ------------------------------------------------------------------ mall bounds */
/** Cell bounds of everything to draw (rooms + one ring of available units around them). */
export function mallBounds(cells: { x: number; y: number }[]): { x0: number; z0: number; x1: number; z1: number; maxFloor: number } {
  const all = mallCells(cells);
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, maxFloor: 0 };
  for (const [x, z] of all) {
    b.x0 = Math.min(b.x0, x);
    b.z0 = Math.min(b.z0, z);
    b.x1 = Math.max(b.x1, x);
    b.z1 = Math.max(b.z1, z);
    b.maxFloor = Math.max(b.maxFloor, floorOf(x, z));
  }
  return b;
}

/** Every mall cell (excluding the atrium): the full stepped structure + occupied cells and their neighbours. */
export function mallCells(cells: { x: number; y: number }[]): [number, number][] {
  const occ = new Set(cells.map((c) => `${c.x},${c.y}`));
  const near = new Set(occ);
  for (const c of cells) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) near.add(`${c.x + dx},${c.y + dz}`);
  const R = TOWER_FROM_RING + 1;
  const xs = cells.map((c) => c.x);
  const zs = cells.map((c) => c.y);
  const x0 = Math.min(-R, ...xs) - 1;
  const x1 = Math.max(R + 1, ...xs) + 1;
  const z0 = Math.min(-R, ...zs) - 1;
  const z1 = Math.max(R + 1, ...zs) + 1;
  const out: [number, number][] = [];
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (inMall(x, z, near)) out.push([x, z]);
  return out;
}

/* ------------------------------------------------------------------ unit renderer contract (MALL-2) */
/**
 * MALL-2 implements `renderUnit` in src/features/mall/shops/index.ts with this signature.
 * MALL-1's mountMall() calls it once per slot (rooms AND available units) and re-calls it when
 * the room's profile / votes change. Objects are positioned in WORLD space by the unit itself
 * (use unitFootprint(slot) / slot.position). Use the shared materials from `kit` where possible
 * (one material per palette colour => the whole mall merges into few draw calls).
 */
export type UnitInput = {
  slot: MallSlot;
  /** null = "available unit" (dashed coming-soon hoarding) */
  room: LiveRoom | null;
  tier: number;
  quality: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight: number;
};

export type UnitOutput = {
  /** THREE.Object3D in world space (meshes may be merged later by the renderer per material) */
  object: unknown;
  /** world Y of the unit's top incl. sign (labels / pills / camera) */
  topY: number;
  /** meshes the renderer should raycast for pick() (defaults to object) */
  pickables?: unknown[];
  /** optional per-frame animation (only called while the scene animates) */
  update?: (dt: number, t: number) => void;
  dispose: () => void;
};

/** Shared rendering context MALL-1 passes to every unit (three + palette materials + pixel font). */
export type UnitKit = {
  THREE: typeof import("three");
  /** palette material by name (e.g. "wall", "glass", "floor", "steel", "navy", "gold") */
  material: (name: string) => unknown;
  /** brand-coloured standard material (cached per hex) */
  brandMaterial: (hex: string, opts?: { emissive?: boolean }) => unknown;
  /** canvas texture with crisp pixel-font text at the hi-bit target resolution (cached) */
  pixelText: (text: string, opts: { fg: string; bg?: string; px?: number; maxWidth?: number }) => { texture: unknown; width: number; height: number };
  /** texture from an image URL / data URI (cached); NearestFilter */
  image: (src: string) => unknown;
};

export type RenderUnit = (kit: UnitKit, input: UnitInput) => UnitOutput;

/** Convenience: every slot to draw for a room list (rooms + available units around them). */
export function mallSlots(rooms: Pick<LiveRoom, "x" | "y" | "slug">[]): { slot: MallSlot; slug: string | null }[] {
  const taken = new Map(rooms.map((r) => [`${r.x},${r.y}`, r.slug]));
  return mallCells(rooms.map((r) => ({ x: r.x, y: r.y }))).map(([x, z]) => ({ slot: cellToSlot(x, z), slug: taken.get(`${x},${z}`) ?? null }));
}
