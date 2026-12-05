/**
 * T-5 Tribe Center checks (Kevin: nothing through each other; nothing covers a storefront or an ad).
 *   npx tsx src/features/terrace/plaza/check.ts
 * 1. pair overlaps: plaza props against each other (5 cm clearance) and against the structure / ads
 *    (stores, lift cores, stairs, totems, stage wall, atrium banners) - scripts/terrace-overlap.ts rules
 * 2. store occlusion: every store front sample (opening + fascia, up to the slab underside) on every built
 *    level casts a ray toward the fixed dimetric camera; any plaza volume on the ray covers the store
 * 3. ad occlusion: T-6's checkAds (ads vs stores) plus the same rays from every ad face vs the plaza
 * Exit code 1 on any hit.
 */
import { SEED_BRANDS } from "../../../db/seed-data";
import { levelCount, PLAZA, TERRACE, terraceSlots } from "../../../lib/terraces";
import { adProps, liftProps, overlaps, stairProps, storeProps, type Prop } from "../../city3d/terrace-props";
import { anchorVolumes, TO_CAMERA } from "../ads/anchors";
import { checkAds, rayHits } from "../ads/overlap-check";
import { plazaProps, plazaVolumes } from "./layout";

const rooms = SEED_BRANDS.map((b) => ({ x: b.x, y: b.y, slug: b.slug }));
const levels = levelCount(rooms);
const vols = plazaVolumes(PLAZA);
const toObb = (v: (typeof vols)[number]) => ({ c: v.c, h: v.h, yaw: v.yaw });

// 1. pairs
const NESTED = new Set(["plaza-fountain plaza-arch", "plaza-stage plaza-stage-screen"]);
const mine = plazaProps(PLAZA) as Prop[];
const others: Prop[] = [...storeProps(rooms), ...liftProps(levels), ...stairProps(levels), ...adProps(levels).filter((a) => !a.name.startsWith("ad-fascia") && !a.name.startsWith("ad-column"))];
const pairHits: string[] = [];
for (let i = 0; i < mine.length; i++) {
  // by design: the arch stands in its fountain, the LED backdrop on its stage
  for (let j = i + 1; j < mine.length; j++) if (!NESTED.has(`${mine[i].name} ${mine[j].name}`) && mine[i].name !== mine[j].name && overlaps(mine[i], mine[j], 0.05)) pairHits.push(`${mine[i].name} x ${mine[j].name}`);
  for (const o of others) if (overlaps(mine[i], o, 0.05)) pairHits.push(`${mine[i].name} x ${o.name}`);
}
// the plaza stays on the plaza
const f = { x0: PLAZA.x0, x1: PLAZA.x1, z0: PLAZA.z0, z1: PLAZA.z1 };
for (const p of mine) {
  const c = Math.cos(p.rot),
    s = Math.sin(p.rot);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = p.cx + a * p.hx * c + b * p.hz * s;
    const z = p.cz - a * p.hx * s + b * p.hz * c;
    if (x < f.x0 - 1e-6 || x > f.x1 + 1e-6 || z < f.z0 - 1e-6 || z > f.z1 + 1e-6) {
      pairHits.push(`${p.name} leaves the plaza (${x.toFixed(2)}, ${z.toFixed(2)})`);
      break;
    }
  }
}

// 2. store fronts
const storeHits = new Map<string, number>();
let samples = 0;
for (const { slot } of terraceSlots(rooms)) {
  const { box, position } = slot;
  for (let k = 0.02; k <= 0.98; k += 0.04)
    for (let y = 0; y <= TERRACE.ceiling; y += 0.04) {
      const p = slot.facing === "+z" ? { x: box.x0 + (box.x1 - box.x0) * k, y: position.y + y, z: box.z1 + 0.001 } : { x: box.x1 + 0.001, y: position.y + y, z: box.z0 + (box.z1 - box.z0) * k };
      samples++;
      for (const v of vols)
        if (rayHits(p, TO_CAMERA, toObb(v))) {
          const key = `${v.name} covers L${slot.level}-${slot.wing}${slot.index}`;
          storeHits.set(key, (storeHits.get(key) ?? 0) + 1);
        }
    }
}

// 3. ads: T-6's own check + plaza vs every ad face
const ads = checkAds(rooms);
const adHits = new Map<string, number>();
let adSamples = 0;
for (const a of ads.anchors)
  for (const ob of anchorVolumes(a)) {
    const c = Math.cos(ob.yaw),
      s = Math.sin(ob.yaw);
    for (let u = -0.9; u <= 0.9; u += 0.15)
      for (let w = -0.9; w <= 0.9; w += 0.15) {
        // a point on the face (local x / y), world = c + R(yaw) * local
        const lx = u * ob.h.x,
          ly = w * ob.h.y;
        const p = { x: ob.c.x + lx * c, y: ob.c.y + ly, z: ob.c.z - lx * s };
        adSamples++;
        for (const v of vols)
          if (rayHits(p, TO_CAMERA, toObb(v))) {
            const key = `${v.name} covers ad ${a.id}`;
            adHits.set(key, (adHits.get(key) ?? 0) + 1);
          }
      }
  }

console.log(`plaza: ${vols.length} volumes, ${mine.length} props on ${levels} levels`);
console.log(`1. pair overlaps: ${pairHits.length}`);
for (const h of pairHits) console.log("   HIT", h);
console.log(`2. store-front samples: ${samples}; covered by the plaza: ${storeHits.size}`);
for (const [k, n] of storeHits) console.log("   HIT", k, `(${n})`);
console.log(`3. ads covering stores (T-6 check): ${ads.hits.size}; ad samples ${adSamples}; covered by the plaza: ${adHits.size}`);
for (const [k, n] of ads.hits) console.log("   HIT", k, `(${n})`);
for (const [k, n] of adHits) console.log("   HIT", k, `(${n})`);
const total = pairHits.length + storeHits.size + ads.hits.size + adHits.size;
console.log(total ? `FAIL: ${total} hits` : "OK: 0 hits");
process.exit(total ? 1 : 0);
