/**
 * Overlap check for the terrace mall (Kevin: "nothing through each other").
 *   npx tsx scripts/terrace-overlap.ts
 * Tests every pair of fixed props (stores, lift cores, staircases, plaza stage / LED wall / arch /
 * benches / planters) for intersecting volumes, with the seed rooms, and exits 1 on any hit.
 */
import { SEED_BRANDS } from "../src/db/seed-data";
import { levelCount } from "../src/lib/terraces";
import { adProps, columnProps, escalatorProps, liftProps, overlaps, stairProps, storeProps, type Prop } from "../src/features/city3d/terrace-props";
import { plazaProps as tribeCenter } from "../src/features/terrace/plaza/layout";
import { PLAZA } from "../src/lib/terraces";

const rooms = SEED_BRANDS.map((b) => ({ x: b.x, y: b.y, slug: b.slug }));
const levels = levelCount(rooms);
const props: Prop[] = [...storeProps(rooms), ...liftProps(levels), ...stairProps(levels), ...escalatorProps(levels), ...columnProps(levels), ...(tribeCenter(PLAZA) as Prop[]), ...adProps(levels).filter((a) => !a.name.startsWith("ad-fascia") && !a.name.startsWith("ad-column"))];
const hits: string[] = [];
for (let i = 0; i < props.length; i++)
  for (let j = i + 1; j < props.length; j++) {
    // plaza props need 5 cm clearance; structure may touch (shared walls) but not intersect
    const plaza = !props[i].name.match(/^(store|lift|stairs)/) && !props[j].name.match(/^(store|lift|stairs)/);
    // T-5 Tribe Center: the arch stands in its fountain, the LED backdrop on its stage (by design)
    const nested = `${props[i].name} ${props[j].name}`;
    if (nested === "plaza-fountain plaza-arch" || nested === "plaza-stage plaza-stage-screen" || props[i].name === props[j].name) continue;
    if (props[i].name.split(":")[0] === props[j].name.split(":")[0]) continue;
    if (overlaps(props[i], props[j], plaza ? 0.05 : 0)) hits.push(`${props[i].name} x ${props[j].name}`);
  }
console.log(`${props.length} props on ${levels} levels, ${hits.length} overlaps`);
for (const h of hits) console.log("  HIT", h);
process.exit(hits.length ? 1 : 0);
