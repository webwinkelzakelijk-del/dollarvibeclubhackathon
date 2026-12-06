/**
 * R-2 — grid helpers shared by the editor, the API and MCP (pure): occupancy, free-spot search, wall snapping,
 * id generation. Rugs / pendants / string lights don't block (they sit under, above or on a wall).
 */
import { catalogItem, footprint } from "./catalog";
import { dimsOf, type BrandSpaceSpec, type Item } from "./spec";

const NON_BLOCKING = new Set(["rug", "pendant", "string-lights", "poster", "frame", "neon"]);

export function occupancy(spec: BrandSpaceSpec, skipId?: string): Uint8Array {
  const { w, d } = dimsOf(spec);
  const g = new Uint8Array(w * d);
  for (const it of spec.items) {
    if (it.id === skipId || NON_BLOCKING.has(it.kind)) continue;
    const [fw, fd] = footprint(it.kind, it.r);
    for (let i = it.x; i < Math.min(w, it.x + fw); i++) for (let j = it.z; j < Math.min(d, it.z + fd); j++) g[j * w + i] = 1;
  }
  // keep the doorway walk-in path clear
  for (let i = w / 2 - 1; i <= w / 2; i++) for (let j = d - 2; j < d; j++) g[j * w + i] |= 2;
  return g;
}

export function fits(spec: BrandSpaceSpec, kind: string, x: number, z: number, r: number, skipId?: string, occ = occupancy(spec, skipId)): boolean {
  const { w, d } = dimsOf(spec);
  const [fw, fd] = footprint(kind, r);
  if (x < 0 || z < 0 || x + fw > w || z + fd > d) return false;
  if (NON_BLOCKING.has(kind)) return true;
  for (let i = x; i < x + fw; i++) for (let j = z; j < z + fd; j++) if (occ[j * w + i]) return false;
  return true;
}

/** rotation that puts a wall item's back against the nearest wall (0 back, 1 left, 2 front, 3 right) */
export function wallRotation(spec: BrandSpaceSpec, x: number, z: number): number {
  const { w, d } = dimsOf(spec);
  const dist = [z, x, d - 1 - z, w - 1 - x];
  let best = 0;
  for (let i = 1; i < 4; i++) if (dist[i] < dist[best]) best = i;
  return best;
}

/** snap a wall item flush against the wall its rotation faces away from */
export function snapToWall(spec: BrandSpaceSpec, kind: string, x: number, z: number, r: number): { x: number; z: number } {
  const { w, d } = dimsOf(spec);
  const [fw, fd] = footprint(kind, r);
  if (r === 0) return { x, z: 0 };
  if (r === 1) return { x: 0, z };
  if (r === 2) return { x, z: d - fd };
  return { x: w - fw, z };
}

/** first free spot (wall items scan along the walls), or null */
export function findSpot(spec: BrandSpaceSpec, kind: string, r = 0): { x: number; z: number; r: number } | null {
  const { w, d } = dimsOf(spec);
  const occ = occupancy(spec);
  if (catalogItem(kind)?.wall) {
    for (const rr of [0, 1, 3, 2]) {
      const [fw, fd] = footprint(kind, rr);
      const line = rr === 0 || rr === 2 ? w - fw : d - fd;
      for (let t = 0; t <= line; t++) {
        const p = rr === 0 ? { x: t, z: 0 } : rr === 2 ? { x: t, z: d - fd } : rr === 1 ? { x: 0, z: t } : { x: w - fw, z: t };
        if (fits(spec, kind, p.x, p.z, rr, undefined, occ)) return { ...p, r: rr };
      }
    }
    return null;
  }
  // spiral-ish: centre rows first so new items land where the camera looks
  const order: [number, number][] = [];
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) order.push([i, j]);
  order.sort((a, b) => Math.hypot(a[0] - w / 2, a[1] - d / 2.4) - Math.hypot(b[0] - w / 2, b[1] - d / 2.4));
  for (const [x, z] of order) if (fits(spec, kind, x, z, r, undefined, occ)) return { x, z, r };
  return null;
}

export function newItemId(spec: Pick<BrandSpaceSpec, "items">): string {
  const ids = new Set(spec.items.map((i) => i.id));
  let n = spec.items.length + 1;
  while (ids.has(`i${n}`)) n++;
  return `i${n}`;
}

export type ItemPatch = Partial<Omit<Item, "id">>;
