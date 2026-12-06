/**
 * R-2 — the tiny part DSL every item builder uses. An item is a list of primitive parts in ITEM-LOCAL space:
 * the footprint is centred on the origin (x in [-fw/2, fw/2], z in [-fd/2, fd/2]), y up from the floor, front +z.
 * Parts carry a colour ROLE (resolved per theme / tint at merge time) and are merged into ONE toon mesh, ONE glow
 * mesh and ONE edge-lines mesh for the whole space (./merge.ts), so 120 items still cost 3 draw calls.
 */

export type Shape = "box" | "cyl" | "sph" | "cone";
export type Role =
  | "body" // theme furniture
  | "dark"
  | "light"
  | "tint" // the item's tint (neutral -> body)
  | "tintDark"
  | "wood"
  | "metal"
  | "fabric"
  | "leaf"
  | "leaf2"
  | "paper"
  | "pot"
  | "gold"
  | "glass"
  // glow roles go to the unlit glow mesh
  | "glow" // the space's strip colour
  | "glowTint" // the item's tint as light
  | "glowGold"
  | "glowCream"
  | "screen" // a dark lit screen face
  | "glowDoor" // door frame: teal open, gold ring, dim locked
  // shell-only toon roles
  | "trim";

export const GLOW_ROLES = new Set<Role>(["glow", "glowTint", "glowGold", "glowCream", "screen", "glowDoor"]);

export type Part = {
  s: Shape;
  /** centre */
  p: [number, number, number];
  /** size: box w/h/d; cyl / cone / sph: diameter x, height, diameter z */
  d: [number, number, number];
  c: Role;
  rx?: number;
  ry?: number;
  rz?: number;
  /** false = no crease lines for this part */
  e?: boolean;
  /** cutaway: inward normal (x, z) of the wall this part belongs to (shell trim, signs); overrides the item's */
  n?: [number, number];
};

/** a media plane (front faces +z in item space), centre + size */
export type Slot = { p: [number, number, number]; w: number; h: number; ry?: number; rx?: number };

export type ItemDef = { parts: Part[]; slot?: Slot };
export type Builder = (variant: number, fw: number, fd: number) => ItemDef;

type O = { rx?: number; ry?: number; rz?: number; e?: boolean };
/** box with its BOTTOM at y */
export const B = (x: number, y: number, z: number, w: number, h: number, d: number, c: Role, o: O = {}): Part => ({ s: "box", p: [x, y + h / 2, z], d: [w, h, d], c, ...o });
/** cylinder (diameter dx, dz) with its bottom at y */
export const C = (x: number, y: number, z: number, dia: number, h: number, c: Role, o: O = {}): Part => ({ s: "cyl", p: [x, y + h / 2, z], d: [dia, h, dia], c, ...o });
/** cone (base diameter) with its bottom at y */
export const K = (x: number, y: number, z: number, dia: number, h: number, c: Role, o: O = {}): Part => ({ s: "cone", p: [x, y + h / 2, z], d: [dia, h, dia], c, ...o });
/** sphere centred at y */
export const S = (x: number, y: number, z: number, dia: number, c: Role, o: O = {}): Part => ({ s: "sph", p: [x, y, z], d: [dia, dia, dia], c, ...o });
/** ellipsoid / squashed sphere centred at y */
export const E = (x: number, y: number, z: number, w: number, h: number, d: number, c: Role, o: O = {}): Part => ({ s: "sph", p: [x, y, z], d: [w, h, d], c, ...o });

/** four legs under a w x d top at height h */
export function legs(w: number, d: number, h: number, c: Role, t = 0.05, inset = 0.06): Part[] {
  const x = w / 2 - inset - t / 2;
  const z = d / 2 - inset - t / 2;
  return [B(-x, 0, -z, t, h, t, c, { e: false }), B(x, 0, -z, t, h, t, c, { e: false }), B(-x, 0, z, t, h, t, c, { e: false }), B(x, 0, z, t, h, t, c, { e: false })];
}

/** a chair at (x, z) facing ry (radians, 0 = +z) */
export function chairAt(x: number, z: number, ry: number, seat: Role = "tint", frame: Role = "dark"): Part[] {
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const at = (lx: number, lz: number): [number, number] => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const parts: Part[] = [];
  const [sx, sz] = at(0, 0);
  parts.push(B(sx, 0.42, sz, 0.44, 0.07, 0.44, seat, { ry }));
  const [bx, bz] = at(0, -0.2);
  parts.push(B(bx, 0.49, bz, 0.44, 0.42, 0.06, seat, { ry }));
  for (const [lx, lz] of [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ]) {
    const [px, pz] = at(lx, lz);
    parts.push(B(px, 0, pz, 0.04, 0.42, 0.04, frame, { e: false }));
  }
  return parts;
}
