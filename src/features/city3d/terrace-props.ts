import { PLAZA, TERRACE, levelX, levelY, levelZ, terraceSlots } from "@/lib/terraces";
import type { LiveRoom } from "@/lib/rooms";

/**
 * Pure placement data for the terrace mall's fixed props (no three.js): the plaza grid (stage, LED wall,
 * arch, benches, planters), the staircases and the lift cores. terraces3d.ts draws from it and
 * scripts/terrace-overlap.ts checks every pair for intersections (Kevin: "nothing through each other").
 *
 * Footprints are oriented boxes in XZ (centre, half sizes, rotation about Y) plus a Y range.
 */
export type Prop = { name: string; cx: number; cz: number; hx: number; hz: number; rot: number; y0: number; y1: number };

const DAIS = 0.1; // plaza dais top

/** Tribe Center on a grid with clearance: stage + LED wall in the back corner facing the camera, the arch
 *  (kit plaza centre with its fountain basin) in the middle, two benches facing it, three corner planters. */
export function plazaProps(): Prop[] {
  const { x0, x1, z0, z1 } = PLAZA;
  const c = TERRACE.plazaCentre;
  const q = Math.PI / 4;
  const sc = { x: x0 + 0.62, z: z0 + 0.62 };
  return [
    // a low stage platform only: a tall LED wall here would hide the ground-floor corner stores (the main
    // media wall hangs above the top level instead: adAnchors "stage-wall")
    { name: "stage", cx: sc.x, cz: sc.z, hx: 0.66, hz: 0.28, rot: q, y0: DAIS, y1: DAIS + 0.12 },
    { name: "arch", cx: c.x, cz: c.z, hx: 1.0, hz: 1.0, rot: 0, y0: DAIS, y1: DAIS + 1.02 }, // measured: kit plaza__center at scale 1
    { name: "bench-front-a", cx: c.x, cz: z1 - 0.42, hx: 0.38, hz: 0.09, rot: 0, y0: DAIS, y1: DAIS + 0.09 },
    { name: "bench-front-b", cx: x1 - 0.42, cz: c.z, hx: 0.09, hz: 0.38, rot: 0, y0: DAIS, y1: DAIS + 0.09 },
    { name: "planter-right", cx: x1 - 0.32, cz: z0 + 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
    { name: "planter-left", cx: x0 + 0.32, cz: z1 - 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
    { name: "planter-front", cx: x1 - 0.32, cz: z1 - 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
  ];
}

/** (compat) staircases were replaced by escalators: see escalators() */
export const STAIR = { run: 0, half: 0 };
export function stairProps(levels: number): (Prop & { axis: "x" | "z"; u0: number; u1: number; w: number })[] {
  void levels;
  return [];
}

/** Glass lift core in the corner of every level (where the two store rows meet). */
export function liftProps(levels: number): Prop[] {
  const D = TERRACE.unitDepth;
  const out: Prop[] = [];
  for (let L = 0; L < levels; L++) out.push({ name: `lift-${L}`, cx: levelX(L) + D / 2, cz: levelZ(L) + D / 2, hx: D / 2, hz: D / 2, rot: 0, y0: levelY(L), y1: levelY(L) + TERRACE.ceiling });
  return out;
}

/** Store recesses as props (for the overlap check). */
export function storeProps(rooms: Pick<LiveRoom, "x" | "y" | "slug">[]): Prop[] {
  return terraceSlots(rooms).map(({ slot, slug }) => ({
    name: `store-${slug ?? `avail-${slot.level}-${slot.index}`}`,
    cx: (slot.box.x0 + slot.box.x1) / 2,
    cz: (slot.box.z0 + slot.box.z1) / 2,
    hx: (slot.box.x1 - slot.box.x0) / 2,
    hz: (slot.box.z1 - slot.box.z0) / 2,
    rot: 0,
    y0: slot.position.y,
    y1: slot.position.y + TERRACE.ceiling,
  }));
}

/** Separating-axis test for two oriented boxes in XZ plus their Y ranges; `gap` = required clearance. */
export function overlaps(a: Prop, b: Prop, gap = 0): boolean {
  if (a.y1 <= b.y0 + 1e-6 || b.y1 <= a.y0 + 1e-6) return false;
  const axes = (p: Prop) => [
    [Math.cos(p.rot), -Math.sin(p.rot)],
    [Math.sin(p.rot), Math.cos(p.rot)],
  ];
  const proj = (p: Prop, ax: number[]) => {
    const [u, v] = axes(p);
    const c = p.cx * ax[0] + p.cz * ax[1];
    const r = Math.abs(u[0] * ax[0] + u[1] * ax[1]) * p.hx + Math.abs(v[0] * ax[0] + v[1] * ax[1]) * p.hz;
    return [c - r, c + r];
  };
  for (const ax of [...axes(a), ...axes(b)]) {
    const [a0, a1] = proj(a, ax);
    const [b0, b1] = proj(b, ax);
    if (a1 + gap <= b0 + 1e-6 || b1 + gap <= a0 + 1e-6) return false;
  }
  return true;
}

/** Columns: none for now. On the default diagonal a column anywhere on a corner or walkway projects onto
 *  the ends of the corner stores' signs (checked: Kevin's rule wins), so the slabs read as cantilevers. */
export function columnProps(levels: number): Prop[] {
  void levels;
  return [];
}

/* ------------------------------------------------------------------ ad locations (T-6: mountAds) */
export type AdKind = "fascia_led" | "atrium_banner" | "totem" | "stage_wall" | "column_wrap";
export type AdAnchor = {
  id: string;
  kind: AdKind;
  /** centre of the screen face, world units */
  center: { x: number; y: number; z: number };
  /** screen size (for column_wrap: arc length x height, wrapped on `radius`) */
  width: number;
  height: number;
  /** unit normal the screen faces (toward the camera side) */
  normal: { x: number; y: number; z: number };
  level: number;
  radius?: number;
};
const DIAG = { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 };

/**
 * Every ad location in the mall. None of them covers a storefront's sign or glass from the default
 * camera: fascia banners sit on the slab bands ABOVE the store rows, the stage wall hangs above the top
 * level, atrium banners hang outside the side walls, totems stand on the corner walkways in front of the
 * lift cores; column wraps follow columnProps (none yet).
 */
/** Ad screens as thin props (8 cm deep) for the overlap check. */
export function adProps(levels: number): Prop[] {
  return adAnchors([], levels).map((a) => ({
    name: `ad-${a.id}`,
    cx: a.center.x,
    cz: a.center.z,
    hx: a.kind === "column_wrap" ? 0.01 : a.width / 2,
    hz: 0.04,
    rot: Math.atan2(a.normal.x, a.normal.z),
    y0: a.kind === "totem" ? levelY(a.level) : a.center.y - a.height / 2,
    y1: a.center.y + a.height / 2,
  }));
}

export function adAnchors(rooms: Pick<LiveRoom, "x" | "y">[], levels: number): AdAnchor[] {
  void rooms;
  const out: AdAnchor[] = [];
  const F = TERRACE.front;
  const o = TERRACE.overhang;
  const top = levels - 1;
  // fascia LED banners: on the front face of every upper slab band, both arms (clear of the corner and end bay)
  for (let L = 1; L < levels; L++) {
    const y = levelY(L) - TERRACE.slab / 2;
    const Zf = levelZ(L - 1) + o + 0.012;
    const Xf = levelX(L - 1) + o + 0.012;
    const a0 = Xf + 0.45,
      a1 = F - TERRACE.escalatorBay - 0.1; // arm A: the banner stops at the escalator bay
    if (a1 - a0 > 0.8) out.push({ id: `fascia-A-${L}`, kind: "fascia_led", center: { x: (a0 + a1) / 2, y, z: Zf }, width: a1 - a0, height: 0.32, normal: { x: 0, y: 0, z: 1 }, level: L });
    const b0 = Zf + 0.45,
      b1 = F - TERRACE.endBay - 0.1;
    if (b1 - b0 > 0.8) out.push({ id: `fascia-B-${L}`, kind: "fascia_led", center: { x: Xf, y, z: (b0 + b1) / 2 }, width: b1 - b0, height: 0.32, normal: { x: 1, y: 0, z: 0 }, level: L });
  }
  // the main sponsored slot: a hanging media wall (16:9) above the top level's corner, facing the camera
  // over the lift corner: behind every store front plane, so it never covers a top-level corner store (T-6 check)
  const cx = levelX(top) + 1.2;
  const cz = levelZ(top) + 1.2;
  out.push({ id: "stage-wall", kind: "stage_wall", center: { x: cx, y: levelY(top) + TERRACE.ceiling + 1.35, z: cz }, width: 2.8, height: 1.575, normal: DIAG, level: top });
  // atrium banners: vertical LED drops hanging outside the two side walls (over the moat)
  const bz = levelZ(1) + 0.6;
  const bx = levelX(1) + 0.6;
  out.push({ id: "atrium-A", kind: "atrium_banner", center: { x: F + 0.55, y: levelY(1) + 0.4, z: bz }, width: 0.55, height: 1.9, normal: DIAG, level: 1 });
  out.push({ id: "atrium-B", kind: "atrium_banner", center: { x: bx, y: levelY(1) + 0.4, z: F + 0.55 }, width: 0.55, height: 1.9, normal: DIAG, level: 1 });
  // digital totems: one per level on the corner walkway, on the lift core's diagonal (in front of the lift,
  // never in front of a store), portrait, facing the camera
  for (let L = 0; L < levels; L++) {
    // k / y from T-6's screen-space check: further out and lower, so its sight line drops below the corner stores
    const k = 2.05;
    out.push({ id: `totem-${L}`, kind: "totem", center: { x: levelX(L) + k, y: levelY(L) + 0.3, z: levelZ(L) + k }, width: 0.24, height: 0.42, normal: DIAG, level: L });
  }
  // column wraps: on the camera side of each column (none placed yet, see columnProps)
  for (const c of columnProps(levels)) {
    const L = Number(c.name.split("-")[1]);
    out.push({ id: `column-${L}`, kind: "column_wrap", center: { x: c.cx, y: c.y0 + 0.75, z: c.cz }, width: 0.3, height: 0.55, normal: DIAG, level: L - 1, radius: c.hx + 0.01 });
  }
  return out;
}

/* ------------------------------------------------------------------ escalators */
export type Escalator = {
  name: string;
  /** the level it starts on (it lands on level + 1) */
  level: number;
  /** runs along +X (wall A's escalator bay): bottom comb at x0 (floor of `level`), top comb at x1 (next floor) */
  x0: number;
  x1: number;
  /** centre line (z) and tread width */
  z: number;
  width: number;
  y0: number;
  y1: number;
  /** +1 = up (steps move toward x1), -1 = down */
  dir: 1 | -1;
};
/** Up + down pair in wall A's escalator bay of every level but the top one. */
export function escalators(levels: number): Escalator[] {
  const out: Escalator[] = [];
  const F = TERRACE.front;
  for (let L = 0; L < levels - 1; L++) {
    const Z = levelZ(L);
    const y0 = levelY(L);
    const x0 = F - TERRACE.escalatorBay + 0.55;
    const x1 = F - 0.75;
    out.push({ name: `escalator-up-${L}`, level: L, x0, x1, z: Z + 0.36, width: 0.5, y0, y1: y0 + TERRACE.levelHeight, dir: 1 });
    out.push({ name: `escalator-down-${L}`, level: L, x0, x1, z: Z + 0.92, width: 0.5, y0, y1: y0 + TERRACE.levelHeight, dir: -1 });
  }
  return out;
}
/** The opening an escalator pair needs in the slab of the level above (arm A), world XZ. */
export function escalatorOpening(L: number): { x0: number; x1: number; z0: number; z1: number } {
  const F = TERRACE.front;
  const Z = levelZ(L);
  return { x0: F - TERRACE.escalatorBay + 0.75, x1: F - 0.75, z0: Z + 0.06, z1: Z + 1.2 };
}
/** Escalator volumes for the overlap check (the inclined body as its bounding box minus the landings). */
export function escalatorProps(levels: number): Prop[] {
  // the inclined body as 6 sloped segments: truss 0.35 under the treads, balustrade 0.95 above them
  const out: Prop[] = [];
  for (const e of escalators(levels)) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const xa = e.x0 + ((e.x1 - e.x0) * i) / n;
      const xb = e.x0 + ((e.x1 - e.x0) * (i + 1)) / n;
      const ya = e.y0 + ((e.y1 - e.y0) * i) / n;
      const yb = e.y0 + ((e.y1 - e.y0) * (i + 1)) / n;
      out.push({ name: `${e.name}:${i}`, cx: (xa + xb) / 2, cz: e.z, hx: (xb - xa) / 2, hz: e.width / 2, rot: 0, y0: Math.max(e.y0, ya - 0.35), y1: yb + 0.95 });
    }
  }
  return out;
}
