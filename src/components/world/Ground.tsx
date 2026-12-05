import { SHOW_PEOPLE } from "@/lib/flags";
import { memo, useMemo } from "react";
import { cellKey, cellTop, PLAZA_CELLS, TILE_H, TILE_W, zIndexOf } from "./iso";
import type { DecorSheet } from "./types";

type Cell = { x: number; y: number };

/** Deterministic 0..1 hash of a grid position (stable on server and client). */
function hash(x: number, y: number, salt = 0): number {
  let t = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(salt + 7, 83492791)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 2246822519) >>> 0;
  t = Math.imul(t ^ (t >>> 13), 3266489917) >>> 0;
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

/**
 * Seamless promenade under the whole district (Lane E ground tiles), fading into the horizon.
 * One element per variant; the 2:1 diamond tiling is two offset background layers.
 */
export const GroundPlane = memo(function GroundPlane({
  bounds,
  night,
  day,
}: {
  bounds: { minX: number; minY: number; w: number; h: number };
  night: string | null;
  day: string | null;
}) {
  if (!night || !day) return null;
  const pad = TILE_W * 4;
  const x = Math.floor((bounds.minX - pad) / TILE_W) * TILE_W;
  const y = Math.floor((bounds.minY - pad) / TILE_H) * TILE_H;
  const w = Math.ceil((bounds.w + pad * 2) / TILE_W + 1) * TILE_W;
  const h = Math.ceil((bounds.h + pad * 2) / TILE_H + 1) * TILE_H;
  // cells with x+y even have their diamond box at (k*256 - 128, m*128); odd ones at (k*256, m*128 + 64)
  const layer = (src: string, cls: string) => (
    <div
      className={`vt-ground ${cls}`}
      style={{
        left: x,
        top: y,
        width: w,
        height: h,
        backgroundImage: `url(${src}), url(${src})`,
        backgroundSize: `${TILE_W}px ${TILE_H}px, ${TILE_W}px ${TILE_H}px`,
        backgroundPosition: `${TILE_W / 2}px 0px, 0px ${TILE_H / 2}px`,
      }}
    />
  );
  return (
    <>
      {layer(night, "vt-night-img")}
      {layer(day, "vt-day-img")}
    </>
  );
});

type Item = { key: string; name: string; gx: number; gy: number; z: number; variant?: "night" | "day" };

/**
 * Street furniture scattered deterministically (seeded by grid coordinates) in the promenade between
 * plots and around the district edge. Sprites are CSS backgrounds from one sheet; depth-sorted with the rooms.
 */
export const Decor = memo(function Decor({ rooms, lots, sheet, quality = "medium" }: { rooms: Cell[]; lots: Cell[]; sheet: DecorSheet | null; quality?: "low" | "medium" | "high" }) {
  const items = useMemo(() => {
    if (!sheet) return [] as Item[];
    const occ = new Set<string>([...PLAZA_CELLS.map(([x, y]) => cellKey(x, y)), ...rooms.map((r) => cellKey(r.x, r.y))]);
    const lotSet = new Set(lots.map((l) => cellKey(l.x, l.y)));
    const isOcc = (x: number, y: number) => occ.has(cellKey(x, y));
    const out: Item[] = [];
    const corners = new Map<string, [number, number]>();
    for (const k of occ) {
      const [x, y] = k.split(",").map(Number);
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        corners.set(cellKey(x + dx, y + dy), [x + dx, y + dy]);
    }
    // lamps where the promenade crosses (corner shared by >= 2 plots), never inside the plaza
    for (const [gx, gy] of corners.values()) {
      if (gx === 1 && gy === 1) continue;
      const n = +isOcc(gx - 1, gy - 1) + +isOcc(gx, gy - 1) + +isOcc(gx - 1, gy) + +isOcc(gx, gy);
      if (n < 2 || hash(gx, gy, 1) > 0.62) continue;
      const z = zIndexOf(gx - 0.5, gy - 0.5) + 1;
      out.push({ key: `l${gx},${gy}`, name: "lamp", gx, gy, z, variant: "day" }, { key: `L${gx},${gy}`, name: "lamp-lit", gx, gy, z, variant: "night" });
    }
    // people strolling on edge midpoints between neighbouring plots
    for (const k of occ) {
      const [x, y] = k.split(",").map(Number);
      for (const [dx, dy, gx, gy] of [
        [1, 0, x + 1, y + 0.5],
        [0, 1, x + 0.5, y + 1],
      ] as const) {
        if (!SHOW_PEOPLE || quality === "low" || !isOcc(x + dx, y + dy) || hash(x, y, 2 + dx) > (quality === "high" ? 0.34 : 0.16)) continue;
        const names = ["person-1", "person-2", "person-walk-1", "person-walk-2"];
        const name = names[Math.floor(hash(x, y, 9 + dy) * names.length)];
        const jitter = (hash(x, y, 5) - 0.5) * 0.3;
        const fx = dx ? gx : gx + jitter;
        const fy = dx ? gy + jitter : gy;
        out.push({ key: `p${x},${y},${dx}`, name, gx: fx, gy: fy, z: zIndexOf(fx - 0.5, fy - 0.5) + 2 });
      }
    }
    // trees, planters and benches on the empty ring around the district
    const ring = new Map<string, [number, number]>();
    for (const k of [...occ, ...lotSet]) {
      const [x, y] = k.split(",").map(Number);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const c = cellKey(x + dx, y + dy);
          if (!occ.has(c) && !lotSet.has(c)) ring.set(c, [x + dx, y + dy]);
        }
    }
    const kinds = ["tree-a", "tree-b", "tree-a", "flower-bed", "bench", "tree-b"];
    for (const [x, y] of ring.values()) {
      const r = hash(x, y, 3);
      if (r > (quality === "low" ? 0.4 : 0.72)) continue;
      const name = kinds[Math.floor(hash(x, y, 4) * kinds.length)];
      const ox = 0.25 + hash(x, y, 6) * 0.5;
      const oy = 0.25 + hash(x, y, 7) * 0.5;
      out.push({ key: `t${x},${y}`, name, gx: x + ox, gy: y + oy, z: zIndexOf(x, y) + 1 });
      if (r < 0.25 && quality !== "low") {
        const n2 = kinds[Math.floor(hash(x, y, 8) * kinds.length)];
        const ox2 = (ox + 0.45) % 1;
        out.push({ key: `u${x},${y}`, name: n2, gx: x + ox2, gy: y + oy * 0.6 + 0.2, z: zIndexOf(x, y) + 2 });
      }
    }
    return out;
  }, [rooms, lots, sheet, quality]);

  if (!sheet) return null;
  const s = 0.42; // sprites are drawn a touch smaller than room art so pavilions read as the hero
  return (
    <>
      {items.map((it) => {
        const sp = sheet.sprites[it.name];
        if (!sp) return null;
        const p = cellTop(it.gx, it.gy);
        return (
          <i
            key={it.key}
            className={`vt-decor${it.variant === "night" ? " vt-night-img" : it.variant === "day" ? " vt-day-img" : ""}`}
            style={{
              left: p.x - sp.ax * s,
              top: p.y - sp.ay * s,
              width: sp.w * s,
              height: sp.h * s,
              zIndex: it.z,
              backgroundPosition: `${-sp.x * s}px ${-sp.y * s}px`,
              backgroundSize: `${sheet.width * s}px ${sheet.height * s}px`,
            }}
          />
        );
      })}
    </>
  );
});
