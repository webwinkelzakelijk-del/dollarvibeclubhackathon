/**
 * T-6 — AD LOCATIONS: helpers around T-1's anchor contract (src/features/city3d/terrace-props.ts adAnchors,
 * exposed as city.adAnchors()). RULE (Kevin): an ad never covers a storefront; overlap-check.ts ray-casts
 * every store front toward the fixed dimetric camera against every ad volume (0 hits required).
 *
 * `domeColumnAnchors(rooms)`: column_wrap locations T-6 proposes (T-1 has no columns: any column on a walkway
 * projects onto a corner store): two dome support columns over the moat on the left and right of the mall,
 * outside the mall's screen silhouette, so nothing is behind them.
 */
import type { LiveRoom } from "@/lib/rooms";
import { levelX, levelY, levelZ, terraceDome } from "@/lib/terraces";
import type { AdAnchor, AdKind } from "@/features/city3d/terrace-props";

export type { AdAnchor, AdKind };
export type V3 = { x: number; y: number; z: number };

/** 30° dimetric camera direction (toward the camera), as src/lib/city3d.ts orthoForDomCamera. */
export const TO_CAMERA: V3 = { x: Math.cos(Math.PI / 6) / Math.SQRT2, y: Math.sin(Math.PI / 6), z: Math.cos(Math.PI / 6) / Math.SQRT2 };

/** yaw about +Y of an anchor's normal (0 faces +Z, π/2 faces +X) */
export const yawOf = (a: Pick<AdAnchor, "normal">) => Math.atan2(a.normal.x, a.normal.z);

/** totem body (the screen = anchor width x height sits on its camera face, near the top) */
export const TOTEM = { pad: 0.035, d: 0.07, base: 0.05 };
export function totemBody(a: AdAnchor) {
  const top = a.center.y + a.height / 2 + TOTEM.pad;
  const floor = levelY(a.level) + 0.012;
  return { w: a.width + 2 * TOTEM.pad, h: top - floor, floor, top };
}

/**
 * Kevin's rule, enforced on whatever anchors the host passes: totems far enough out on the corner walkway
 * and low enough that their sight line drops below the corner stores; the stage wall over the lift corner
 * (behind every store front plane). No-op for anchors that already satisfy it (verified by overlap-check.ts).
 */
export function safeAnchors(list: AdAnchor[]): AdAnchor[] {
  return list.map((a) => {
    if (a.kind === "totem") {
      const k = Math.max(2.05, a.center.x - levelX(a.level));
      const cy = Math.min(a.center.y, levelY(a.level) + 0.3);
      return { ...a, center: { x: levelX(a.level) + k, y: cy, z: levelZ(a.level) + k } };
    }
    if (a.kind === "stage_wall") {
      const k = Math.min(1.2, a.center.x - levelX(a.level));
      return { ...a, center: { x: levelX(a.level) + k, y: Math.max(a.center.y, levelY(a.level) + 2.7), z: levelZ(a.level) + k } };
    }
    return a;
  });
}

/** column_wrap: a dome support column (y0..y1, radius) with an LED band (anchor centre / height) */
export type ColumnAnchor = AdAnchor & { y0: number; y1: number };

export function domeColumnAnchors(rooms: Pick<LiveRoom, "x" | "y">[]): ColumnAnchor[] {
  const d = terraceDome(rooms);
  const domeY = (r: number) => d.baseY + d.R * d.scaleY * Math.sqrt(Math.max(0, 1 - (r / d.R) ** 2));
  const out: ColumnAnchor[] = [];
  for (const side of [
    { name: "right", x: Math.SQRT1_2, z: -Math.SQRT1_2 },
    { name: "left", x: -Math.SQRT1_2, z: Math.SQRT1_2 },
  ]) {
    const r = d.R - 0.7;
    const radius = 0.2;
    out.push({ id: `column-${side.name}`, kind: "column_wrap", level: 0, radius, width: Math.PI * radius, height: 1.2, normal: { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 }, center: { x: d.cx + side.x * r, y: 1.0, z: d.cz + side.z * r }, y0: d.baseY - 0.05, y1: domeY(r) });
  }
  return out;
}

/** Oriented boxes an anchor's rendered object occupies (screen + body), for the overlap check. */
export type Obb = { c: V3; h: V3; yaw: number };
export function anchorVolumes(a: AdAnchor | ColumnAnchor): Obb[] {
  const yaw = yawOf(a);
  switch (a.kind) {
    case "fascia_led":
      return [{ c: { x: a.center.x + a.normal.x * 0.016, y: a.center.y, z: a.center.z + a.normal.z * 0.016 }, h: { x: a.width / 2 + 0.02, y: a.height / 2 + 0.02, z: 0.012 }, yaw }];
    case "stage_wall":
      return [{ c: a.center, h: { x: a.width / 2 + 0.02, y: a.height / 2 + 0.02, z: 0.012 }, yaw }];
    case "totem": {
      const b = totemBody(a);
      return [{ c: { x: a.center.x, y: (b.floor + b.top) / 2, z: a.center.z }, h: { x: b.w / 2 + 0.03, y: (b.top - b.floor) / 2, z: TOTEM.d / 2 + 0.03 }, yaw }];
    }
    case "atrium_banner":
      return [{ c: a.center, h: { x: a.width / 2 + 0.04, y: a.height / 2 + 0.05, z: 0.03 }, yaw }];
    case "column_wrap": {
      const r = (a.radius ?? 0.2) + 0.03;
      const c = a as ColumnAnchor;
      const y0 = c.y0 ?? a.center.y - a.height / 2,
        y1 = c.y1 ?? a.center.y + a.height / 2;
      return [{ c: { x: a.center.x, y: (y0 + y1) / 2, z: a.center.z }, h: { x: r, y: (y1 - y0) / 2, z: r }, yaw: 0 }];
    }
  }
}
