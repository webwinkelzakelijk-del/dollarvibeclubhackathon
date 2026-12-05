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
    { name: "stage", cx: sc.x, cz: sc.z, hx: 0.66, hz: 0.28, rot: q, y0: DAIS, y1: DAIS + 0.12 },
    // the LED wall stands on the back edge of the stage (inside its footprint, above its top)
    { name: "led-wall", cx: sc.x - 0.16, cz: sc.z - 0.16, hx: 0.64, hz: 0.035, rot: q, y0: DAIS + 0.12, y1: DAIS + 1.12 },
    { name: "arch", cx: c.x, cz: c.z, hx: 1.0, hz: 1.0, rot: 0, y0: DAIS, y1: DAIS + 1.02 }, // measured: kit plaza__center at scale 1
    { name: "bench-front-a", cx: c.x, cz: z1 - 0.42, hx: 0.38, hz: 0.09, rot: 0, y0: DAIS, y1: DAIS + 0.09 },
    { name: "bench-front-b", cx: x1 - 0.42, cz: c.z, hx: 0.09, hz: 0.38, rot: 0, y0: DAIS, y1: DAIS + 0.09 },
    { name: "planter-right", cx: x1 - 0.32, cz: z0 + 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
    { name: "planter-left", cx: x0 + 0.32, cz: z1 - 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
    { name: "planter-front", cx: x1 - 0.32, cz: z1 - 0.32, hx: 0.17, hz: 0.17, rot: 0, y0: DAIS, y1: DAIS + 0.5 },
  ];
}

/** Staircase run (from the walkway up to the next terrace's front edge) in the end bay of each wall. */
export const STAIR = { run: 0.95, half: 0.2 };
export function stairProps(levels: number): (Prop & { axis: "x" | "z"; u0: number; u1: number; w: number })[] {
  const out: (Prop & { axis: "x" | "z"; u0: number; u1: number; w: number })[] = [];
  const F = TERRACE.front;
  const o = TERRACE.overhang;
  const mid = F - TERRACE.endBay / 2;
  for (let L = 0; L < levels - 1; L++) {
    const y = levelY(L);
    const Z = levelZ(L);
    const X = levelX(L);
    // wall A end bay: climbs along -Z (toward the back) at x = mid; wall B end bay: along -X at z = mid
    const a = { u0: Z + o + STAIR.run, u1: Z + o };
    const b = { u0: X + o + STAIR.run, u1: X + o };
    out.push({ name: `stairs-A-${L}`, axis: "z", ...a, w: mid, cx: mid, cz: (a.u0 + a.u1) / 2, hx: STAIR.half, hz: STAIR.run / 2, rot: 0, y0: y, y1: y + TERRACE.levelHeight });
    out.push({ name: `stairs-B-${L}`, axis: "x", ...b, w: mid, cx: (b.u0 + b.u1) / 2, cz: mid, hx: STAIR.run / 2, hz: STAIR.half, rot: 0, y0: y, y1: y + TERRACE.levelHeight });
  }
  return out;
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
