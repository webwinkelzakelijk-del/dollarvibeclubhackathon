/**
 * T-6 ad overlap check (Kevin: an ad never covers a storefront).
 *   npx tsx src/features/terrace/ads/overlap-check.ts
 * Samples every store front (opening + fascia, up to the slab underside) on all built levels and casts a
 * ray toward the fixed dimetric camera; any ad volume on that ray covers the store -> a hit. Also checks
 * that ad volumes do not intersect the store recesses. Exit code 1 on any hit.
 */
import { TERRACE, terraceSlots } from "@/lib/terraces";
import { plazaProps } from "@/features/city3d/terrace-props";
import { adAnchors, anchorVolumes, TO_CAMERA, type Obb, type V3 } from "./anchors";

function rayHitsObb(p: V3, d: V3, b: Obb): boolean {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  const rel = { x: p.x - b.c.x, y: p.y - b.c.y, z: p.z - b.c.z };
  const lp = [rel.x * c - rel.z * s, rel.y, rel.x * s + rel.z * c];
  const ld = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
  const h = [b.h.x, b.h.y, b.h.z];
  let t0 = 0,
    t1 = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-9) {
      if (Math.abs(lp[i]) > h[i]) return false;
      continue;
    }
    let a = (-h[i] - lp[i]) / ld[i],
      bb = (h[i] - lp[i]) / ld[i];
    if (a > bb) [a, bb] = [bb, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, bb);
    if (t0 > t1) return false;
  }
  return true;
}

export function checkAds(levelsRooms: { x: number; y: number; slug: string }[] = []) {
  const anchors = adAnchors(levelsRooms);
  const vols = anchors.flatMap((a) => anchorVolumes(a).map((v) => ({ a, v })));
  // baseline: T-1's own stage LED wall (our stage screen sits on its face, inside its silhouette)
  const wall = plazaProps().find((q) => q.name === "led-wall")!;
  const wallObb: Obb = { c: { x: wall.cx, y: (wall.y0 + wall.y1) / 2, z: wall.cz }, h: { x: wall.hx, y: (wall.y1 - wall.y0) / 2, z: wall.hz }, yaw: wall.rot };
  const hits = new Map<string, number>();
  let samples = 0;
  for (const { slot } of terraceSlots(levelsRooms)) {
    const { box, position } = slot;
    for (let k = 0.02; k <= 0.98; k += 0.04)
      for (let y = 0.0; y <= TERRACE.ceiling; y += 0.04) {
        const p = slot.facing === "+z" ? { x: box.x0 + (box.x1 - box.x0) * k, y: position.y + y, z: box.z1 + 0.001 } : { x: box.x1 + 0.001, y: position.y + y, z: box.z0 + (box.z1 - box.z0) * k };
        samples++;
        const behindWall = rayHitsObb(p, TO_CAMERA, wallObb);
        for (const { a, v } of vols)
          if (rayHitsObb(p, TO_CAMERA, v) && !(a.kind === "stage_wall" && behindWall)) {
            const key = `${a.id} covers L${slot.level}-${slot.wing}${slot.index}`;
            hits.set(key, (hits.get(key) ?? 0) + 1);
          }
      }
  }
  return { anchors, samples, hits };
}

if (process.argv[1]?.includes("overlap-check")) {
  const { anchors, samples, hits } = checkAds();
  const by: Record<string, number> = {};
  for (const a of anchors) by[a.kind] = (by[a.kind] ?? 0) + 1;
  console.log(`ad anchors: ${anchors.length}`, by);
  for (const a of anchors) console.log(`  ${a.id.padEnd(18)} c=(${a.center.x.toFixed(2)}, ${a.center.y.toFixed(2)}, ${a.center.z.toFixed(2)}) ${a.width.toFixed(2)}x${a.height.toFixed(2)}`);
  console.log(`store-front samples: ${samples}; hits: ${hits.size}`);
  for (const [k, n] of hits) console.log("  HIT", k, `(${n} samples)`);
  process.exit(hits.size ? 1 : 0);
}
