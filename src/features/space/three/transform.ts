import * as THREE from "three";
import type { Space } from "@/lib/profile";
import type { Anchor } from "../library";
import type { Dims } from "./screens";

/**
 * Lane N — placement <-> plot-local transforms (shared by the editor and the city exterior).
 * Local frame: origin at the plot's corner cell (gx, 0, gy), building centred at (plot/2, plot/2).
 */
type Placement = Space["placements"][number];

/** Sidewalk top: ground level for plot placements. */
export const G = 0.025;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));


export type PlotDims = Dims & { plot: number };

/** Placement -> cell-local transform (shared contract with Lane K's world renderer). */
export function placementTransform(p: Pick<Placement, "anchor" | "x" | "y" | "z" | "rotY">, d: PlotDims): { pos: THREE.Vector3; rotY: number } {
  const r = THREE.MathUtils.degToRad(p.rotY ?? 0);
  const y = p.y ?? 0;
  switch (p.anchor) {
    case "roof": {
      const hr = d.H * 0.9;
      return { pos: new THREE.Vector3(d.cx + (p.x - 0.5) * 2 * hr, G + d.top + y, d.cz + (p.z - 0.5) * 2 * hr), rotY: r };
    }
    case "facade-left":
      return { pos: new THREE.Vector3(d.cx + (p.x - 0.5) * 2 * d.H, G + y, d.cz + d.H + 0.004), rotY: r };
    case "facade-right":
      return { pos: new THREE.Vector3(d.cx + d.H + 0.004, G + y, d.cz + (0.5 - p.x) * 2 * d.H), rotY: Math.PI / 2 + r };
    default:
      return { pos: new THREE.Vector3(p.x * d.plot, G + y, p.z * d.plot), rotY: r };
  }
}

/** World point on an anchor's surface -> placement fields. */
export function surfaceToPlacement(anchor: Anchor, pt: THREE.Vector3, d: PlotDims): { x: number; z: number; y?: number } {
  switch (anchor) {
    case "roof": {
      const hr = d.H * 0.9;
      return { x: clamp01((pt.x - d.cx) / (2 * hr) + 0.5), z: clamp01((pt.z - d.cz) / (2 * hr) + 0.5) };
    }
    case "facade-left":
      return { x: clamp01((pt.x - d.cx) / (2 * d.H) + 0.5), z: 0.5, y: Math.min(3, Math.max(0, pt.y - G)) };
    case "facade-right":
      return { x: clamp01(0.5 - (pt.z - d.cz) / (2 * d.H)), z: 0.5, y: Math.min(3, Math.max(0, pt.y - G)) };
    default:
      return { x: clamp01(pt.x / d.plot), z: clamp01(pt.z / d.plot) };
  }
}

