/**
 * T-7 mall life check (Kevin: nothing may cover a storefront; nothing through each other).
 *   npx tsx src/features/terrace/life/check.ts
 * 1) occlusion: every life volume (mote drift boxes, the whole drone arc, mobiles, turntables, decals, facade
 *    panels) against the store-front rays toward the fixed default camera (same sampling as T-6's ad check);
 * 2) overlap: the solid volumes against T-1's stores / lifts / stairs, T-5's plaza props and T-6's ads.
 * Exit code 1 on any hit.
 */
import { SEED_BRANDS } from "@/db/seed-data";
import { adProps, liftProps, overlaps, stairProps, storeProps, type Prop } from "@/features/city3d/terrace-props";
import { plazaProps } from "@/features/terrace/plaza/layout";
import { levelCount, PLAZA } from "@/lib/terraces";
import { covers, lifeLayout, lifeVolumes, storeSamples, type Vol } from "./layout";

const rooms = SEED_BRANDS.map((b) => ({ x: b.x, y: b.y, slug: b.slug }));
const l = lifeLayout(rooms);
const vols = lifeVolumes(l);
const samples = storeSamples(rooms, 0.04);
const occl: string[] = [];
for (const v of vols) if (covers(samples, v)) occl.push(`${v.name} @(${v.c.x.toFixed(2)}, ${v.c.y.toFixed(2)}, ${v.c.z.toFixed(2)})`);

const asProp = (v: Vol): Prop => ({ name: v.name, cx: v.c.x, cz: v.c.z, hx: v.h.x, hz: v.h.z, rot: v.yaw, y0: v.c.y - v.h.y, y1: v.c.y + v.h.y });
const levels = levelCount(rooms);
const others: Prop[] = [...storeProps(rooms), ...liftProps(levels), ...stairProps(levels), ...(plazaProps(PLAZA) as Prop[]), ...adProps(levels)];
const solid = vols.filter((v) => /turntable|mobile|drone|board|rain/.test(v.name)).map(asProp);
const over: string[] = [];
for (const a of solid) for (const b of others) if (overlaps(a, b, 0.03)) over.push(`${a.name} x ${b.name}`);

const by: Record<string, number> = {};
for (const v of vols) by[v.name.replace(/-\d+$/, "")] = (by[v.name.replace(/-\d+$/, "")] ?? 0) + 1;
console.log(`life volumes: ${vols.length}`, by);
console.log(`drone arc: ${((l.drones.a0 * 180) / Math.PI).toFixed(0)}..${((l.drones.a1 * 180) / Math.PI).toFixed(0)} deg at r=${l.drones.r.toFixed(2)} y=${l.drones.y.toFixed(2)}`);
console.log(`store-front samples: ${samples.length}; occlusion hits: ${occl.length}; overlaps: ${over.length}`);
for (const h of occl.slice(0, 30)) console.log("  COVERS", h);
for (const h of over) console.log("  OVERLAP", h);
process.exit(occl.length || over.length ? 1 : 0);
