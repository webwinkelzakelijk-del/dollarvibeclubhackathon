/**
 * T-6 — AD LOCATIONS in the terrace mall: pure placement math (no three.js), from the layout contract
 * (src/lib/terraces.ts). Proposed to T-1 as `adAnchors(rooms)` for terraces.ts; until then it lives here.
 *
 * RULE (Kevin): an ad never covers a storefront. Every anchor below is placed so that, seen from the
 * fixed dimetric camera (elevation 30°, from +X+Z), nothing of it lies between the camera and any store
 * opening; `overlap-check.ts` ray-casts every store front against every ad volume (0 hits required).
 *
 *   fascia_led    long LED banners on the front face of every terrace slab (the band ABOVE the store row
 *                 below, under the railing), stopping before the end-bay staircase
 *   stage_wall    the Tribe Center stage media wall (in front of T-1's LED wall face)
 *   totem         freestanding digital totems at the walkway junction in front of every level's glass lift
 *                 (low enough that their sight line drops below the store fronts behind them)
 *   atrium_banner tall vertical LED banners hanging from the dome on both sides of the mall (outside the
 *                 mall's screen silhouette, so nothing is behind them)
 *   column_wrap   LED wraps on the dome's support columns beside the mall (same side zones)
 */
import type { LiveRoom } from "@/lib/rooms";
import { PLAZA, TERRACE, levelCount, levelX, levelY, levelZ, terraceDome } from "@/lib/terraces";
import type { AdKindT } from "@/features/launches/sponsor-types";

export type AdKind = AdKindT;
export type V3 = { x: number; y: number; z: number };

export type AdAnchor = {
  /** stable id, e.g. "fascia-2-A-1" */
  id: string;
  kind: AdKind;
  /** centre of the screen face (world units); column_wrap: centre of the wrap band on the column axis */
  center: V3;
  /** screen face size (column_wrap: band height; width = circumference shown) */
  width: number;
  height: number;
  /** rotation about +Y of the face normal: 0 faces +Z, π/2 faces +X, π/4 faces the camera */
  yaw: number;
  /** terrace level the anchor belongs to (atrium / columns: -1) */
  level: number;
  /** totem: floor Y; atrium_banner: Y of the dome above (cable top); column_wrap: column base + top Y */
  floorY?: number;
  hangY?: number;
  /** column_wrap: column radius, base and top */
  radius?: number;
  y0?: number;
  y1?: number;
};

/** 30° dimetric camera direction (toward the camera), as src/lib/city3d.ts orthoForDomCamera. */
export const TO_CAMERA: V3 = { x: Math.cos(Math.PI / 6) / Math.SQRT2, y: Math.sin(Math.PI / 6), z: Math.cos(Math.PI / 6) / Math.SQRT2 };

const FASCIA_H = 0.42;
const FASCIA_GAP = 0.14;
const FASCIA_LEN = 2.4;
export const TOTEM = { w: 0.26, h: 0.48, d: 0.07, screenW: 0.21, screenH: 0.33, inset: 0.8 };

export function adAnchors(rooms: Pick<LiveRoom, "x" | "y">[]): AdAnchor[] {
  const out: AdAnchor[] = [];
  const levels = levelCount(rooms);
  const o = TERRACE.overhang;
  const D = TERRACE.unitDepth;
  const endX = TERRACE.front - TERRACE.endBay - 0.06; // stop before the end-bay staircase

  // ---- fascia LED banners: level L's slab front faces (over level L-1's store row)
  for (let L = 1; L < levels; L++) {
    const y = levelY(L);
    const cy = y - TERRACE.slab / 2 - 0.005;
    const Xp = levelX(L - 1) + o;
    const Zp = levelZ(L - 1) + o;
    for (const wing of ["A", "B"] as const) {
      const u0 = (wing === "A" ? Xp : Zp) + 0.1;
      const len = endX - u0;
      const n = Math.max(1, Math.round(len / FASCIA_LEN));
      const w = (len - FASCIA_GAP * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const uc = u0 + i * (w + FASCIA_GAP) + w / 2;
        out.push({
          id: `fascia-${L}-${wing}-${i}`,
          kind: "fascia_led",
          level: L,
          width: w,
          height: FASCIA_H,
          center: wing === "A" ? { x: uc, y: cy, z: Zp + 0.032 } : { x: Xp + 0.032, y: cy, z: uc },
          yaw: wing === "A" ? 0 : Math.PI / 2,
        });
      }
    }
  }

  // ---- the Tribe Center stage media wall (T-1's led-wall prop: centre at stage - 0.16, rot π/4, y 0.22..1.22)
  {
    const sc = { x: PLAZA.x0 + 0.62 - 0.16, z: PLAZA.z0 + 0.62 - 0.16 };
    const off = 0.035 + 0.012;
    const n = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
    out.push({ id: "stage-wall", kind: "stage_wall", level: 0, width: 1.16, height: 0.66, yaw: Math.PI / 4, center: { x: sc.x + n.x * off, y: 0.1 + 0.12 + 0.5 + 0.08, z: sc.z + n.z * off } });
  }

  // ---- digital totems at the walkway junction in front of every level's glass lift
  for (let L = 0; L < levels; L++) {
    const fy = levelY(L) + 0.012;
    const c = TOTEM.inset;
    const x = levelX(L) + D + c;
    const z = levelZ(L) + D + c;
    out.push({ id: `totem-${L}`, kind: "totem", level: L, floorY: fy, width: TOTEM.screenW, height: TOTEM.screenH, yaw: Math.PI / 4, center: { x: x + Math.SQRT1_2 * (TOTEM.d / 2 + 0.002), y: fy + TOTEM.h - 0.05 - TOTEM.screenH / 2, z: z + Math.SQRT1_2 * (TOTEM.d / 2 + 0.002) } });
  }

  // ---- atrium: hanging banners + wrapped support columns on the left and right of the mall (screen sides)
  const d = terraceDome(rooms);
  const domeY = (r: number) => d.baseY + d.R * d.scaleY * Math.sqrt(Math.max(0, 1 - (r / d.R) ** 2));
  // the mall's right-most screen extent (x - z) over its footprint; anchors must clear it by `clear`
  const sMax = Math.max(d.x1 - d.z0, d.z1 - d.x0);
  const sides = [
    { name: "right", dir: { x: Math.SQRT1_2, z: -Math.SQRT1_2 }, s: 1 },
    { name: "left", dir: { x: -Math.SQRT1_2, z: Math.SQRT1_2 }, s: -1 },
  ];
  for (const side of sides) {
    // tangent along the ring (toward the camera side = +x+z)
    const tan = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
    // banner screen half-width 0.36 -> needs (x - z) - 0.36*√2 > sMax + clear along the side
    const bw = 0.62;
    const rBan = (sMax + 0.35 + bw) / Math.SQRT2 + 0.15;
    const sep = 0.85;
    for (let k = 0; k < 2; k++) {
      const t = (k === 0 ? -1 : 1) * sep;
      const x = d.cx + side.dir.x * rBan + tan.x * t;
      const z = d.cz + side.dir.z * rBan + tan.z * t;
      const r = Math.hypot(x - d.cx, z - d.cz);
      const top = Math.min(domeY(r) - 0.6, levelY(levels - 1) + 1.2);
      const h = 2.4;
      out.push({ id: `atrium-${side.name}-${k}`, kind: "atrium_banner", level: -1, width: bw, height: h, yaw: Math.PI / 4, hangY: domeY(r) - 0.05, center: { x, y: top - h / 2, z } });
    }
    // support column further out on the same diagonal, rising to the dome
    const rCol = Math.min(d.R - 0.55, rBan + 0.95);
    const x = d.cx + side.dir.x * rCol;
    const z = d.cz + side.dir.z * rCol;
    const y1 = domeY(rCol);
    out.push({ id: `column-${side.name}`, kind: "column_wrap", level: -1, radius: 0.2, y0: d.baseY - 0.05, y1, width: 2 * Math.PI * 0.2, height: 1.5, yaw: Math.PI / 4, center: { x, y: 1.35, z } });
  }
  return out;
}

/** Oriented boxes that an anchor's rendered object occupies (screen + body), for the overlap check. */
export type Obb = { c: V3; h: V3; yaw: number };
export function anchorVolumes(a: AdAnchor): Obb[] {
  switch (a.kind) {
    case "fascia_led":
    case "stage_wall":
      return [{ c: a.center, h: { x: a.width / 2 + 0.02, y: a.height / 2 + 0.02, z: 0.012 }, yaw: a.yaw }];
    case "totem": {
      const fy = a.floorY ?? 0;
      const c = { x: a.center.x - Math.SQRT1_2 * (TOTEM.d / 2 + 0.002), z: a.center.z - Math.SQRT1_2 * (TOTEM.d / 2 + 0.002) };
      return [{ c: { x: c.x, y: fy + TOTEM.h / 2, z: c.z }, h: { x: TOTEM.w / 2, y: TOTEM.h / 2, z: TOTEM.d / 2 + 0.01 }, yaw: a.yaw }, { c: { x: c.x, y: fy + 0.02, z: c.z }, h: { x: TOTEM.w / 2 + 0.03, y: 0.02, z: 0.09 }, yaw: a.yaw }];
    }
    case "atrium_banner": {
      const top = a.center.y + a.height / 2;
      return [
        { c: a.center, h: { x: a.width / 2 + 0.04, y: a.height / 2 + 0.05, z: 0.03 }, yaw: a.yaw },
        { c: { x: a.center.x, y: (top + (a.hangY ?? top)) / 2, z: a.center.z }, h: { x: a.width / 2, y: Math.max(0.01, ((a.hangY ?? top) - top) / 2), z: 0.01 }, yaw: a.yaw },
      ];
    }
    case "column_wrap": {
      const r = (a.radius ?? 0.2) + 0.03;
      const y0 = a.y0 ?? 0,
        y1 = a.y1 ?? 2;
      return [{ c: { x: a.center.x, y: (y0 + y1) / 2, z: a.center.z }, h: { x: r, y: (y1 - y0) / 2, z: r }, yaw: 0 }];
    }
  }
}
