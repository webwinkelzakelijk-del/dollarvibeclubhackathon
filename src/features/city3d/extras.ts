import { SHOW_PEOPLE } from "@/lib/flags";
import * as THREE from "three";
import type { Layout } from "./ground";
import { mergeStatic, type Kit } from "./kit";
import type { Quality } from "./life";

/**
 * Lane K — static street life + skyline extras from Lane E's library, all MERGED per material
 * (draw calls ≈ number of shared palette materials, independent of how many props):
 *   sky bridges between neighbouring tall buildings, people silhouettes at entrances and on the
 *   plaza, street furniture on plaza edges and parks, park planting variety, plaza dressing
 *   (flags, kiosk, sculptures), a marina + piers on the waterfront with moored boats.
 */
export const EXTRA_PACKS = ["styles", "civic", "nature", "vehicles", "water"];

export type ExtraBuilding = { slug: string; x: number; z: number; top: number };

const UP = new THREE.Vector3(0, 1, 0);
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function buildExtras(kit: Kit, L: Layout, buildings: ExtraBuilding[], quality: Quality): THREE.Group {
  const items: { node: string; m: THREE.Matrix4 }[] = [];
  const pick = (prefix: string) => kit.variants(prefix);
  const put = (node: string | undefined, x: number, y: number, z: number, rotY = 0, s = 1) => {
    if (!node || !kit.part(node)) return;
    items.push({ node, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(s, s, s)) });
  };
  const dense = quality !== "low";

  // ---- sky bridges between neighbouring tall buildings (deck under the lower roof)
  const at = new Map(buildings.map((b) => [`${b.x},${b.z}`, b]));
  const span = kit.part("skybridge__span") ? "skybridge__span" : undefined;
  if (span) {
    for (const b of buildings) {
      for (const [dx, dz, rot] of [
        [1, 0, 0],
        [0, 1, Math.PI / 2],
      ] as const) {
        const n = at.get(`${b.x + dx},${b.z + dz}`);
        if (!n) continue;
        const deck = Math.min(b.top, n.top) - 0.22;
        if (deck < 0.75 || hash(b.slug + n.slug) % 3 !== 0) continue;
        put(span, b.x + 0.5 + dx * 0.5, deck, b.z + 0.5 + dz * 0.5, rot);
      }
    }
  }

  // ---- people at entrances (+Z sidewalk) and on the plaza
  const people = [...pick("people__silhouette"), ...pick("person__")];
  if (people.length && SHOW_PEOPLE) {
    for (const b of buildings) {
      const r = rng(hash(b.slug));
      const n = dense ? 2 + Math.floor(r() * 2) : 1;
      for (let i = 0; i < n; i++) put(people[Math.floor(r() * people.length)], b.x + 0.25 + r() * 0.5, 0.025, b.z + 0.905, r() * Math.PI * 2);
    }
    const r = rng(7);
    for (let i = 0; i < (dense ? 14 : 6); i++) {
      const a = r() * Math.PI * 2;
      const d = 0.55 + r() * 0.3;
      put(people[Math.floor(r() * people.length)], 1 + Math.cos(a) * d, 0.035, 1 + Math.sin(a) * d, r() * Math.PI * 2);
    }
  }

  // ---- plaza dressing: flags, kiosk, holo billboard, benches at the corners
  put("plaza__flags", 0.26, 0.035, 1.74, Math.PI / 4);
  put("plaza__info_kiosk", 1.74, 0.035, 0.26, -Math.PI / 4);
  put("street__holo_billboard", 1.78, 0.035, 1.78, Math.PI / 4);
  for (const [x, z, r] of [
    [0.3, 0.3, Math.PI / 4],
    [1.7, 1.45, -Math.PI / 4],
    [0.55, 1.75, 0],
  ] as const)
    put("street__bench", x, 0.035, z, r);

  // ---- parks: library trees, bushes, flowers, benches, picnic tables
  const trees = pick("tree__");
  const plants = [...pick("plant__plant_bush"), ...pick("plant__flower")];
  const furn = ["street__bench", "ph__wooden_picnic_table", "street__planter_big", "street__bollard_light", "street__smart_bin"].filter((n) => kit.part(n));
  for (const [x, z] of L.parks) {
    const r = rng(hash(`${x},${z}`));
    if (trees.length) for (let i = 0; i < (dense ? 3 : 1); i++) put(trees[Math.floor(r() * trees.length)], x + 0.2 + r() * 0.6, 0.04, z + 0.2 + r() * 0.6, r() * Math.PI * 2, 0.85 + r() * 0.3);
    if (dense && plants.length) for (let i = 0; i < 4; i++) put(plants[Math.floor(r() * plants.length)], x + 0.15 + r() * 0.7, 0.04, z + 0.15 + r() * 0.7, r() * Math.PI * 2);
    if (dense && furn.length && r() < 0.6) put(furn[Math.floor(r() * furn.length)], x + 0.5, 0.04, z + 0.85, 0);
  }

  // ---- street furniture next to buildings (corner of the block, street side)
  const street = ["street__ev_charger", "street__bus_stop", "street__bike_rack", "street__smart_bin", "street__wayfinding", "street__lamp_twin"].filter((n) => kit.part(n));
  if (dense && street.length)
    for (const b of buildings) {
      const h = hash(b.slug);
      put(street[h % street.length], b.x + 0.9, 0.025, b.z + 0.1 + ((h >> 4) % 3) * 0.05, -Math.PI / 2);
    }

  // ---- waterfront: marina + piers along the front (+Z) quay, moored boats
  const { land } = L;
  const qz = land.z1 + 1 + 0.02;
  const qx = land.x1 + 1 + 0.02;
  const boats = [...pick("boat__boat_speed"), ...pick("boat__boat_sail"), ...pick("water__yacht")];
  const r = rng(99);
  for (let gx = land.x0 + 1; gx <= land.x1 - 1; gx += 3) {
    put(r() < 0.5 ? "water__marina" : "water__pier", gx + 0.5, -0.02, qz + 0.3, Math.PI / 2);
    if (boats.length) put(boats[Math.floor(r() * boats.length)], gx + 0.75, -0.16, qz + 0.55, 0);
  }
  for (let gz = land.z0 + 1; gz <= land.z1 - 1; gz += 3) {
    put("water__boardwalk", qx + 0.3, -0.02, gz + 0.5, 0);
    if (boats.length) put(boats[Math.floor(r() * boats.length)], qx + 0.6, -0.16, gz + 0.9, Math.PI / 2);
  }
  put("boat__buoy_flag", land.x0 - 1.2, -0.16, land.z1 + 1.6);
  put("boat__buoy", land.x1 + 1.8, -0.16, land.z0 - 0.8);

  const g = mergeStatic(kit, items);
  g.name = "city-extras";
  // small props: no shadow pass (keeps draw calls in budget; buildings + trees still cast)
  g.traverse((o) => ((o as THREE.Mesh).castShadow = false));
  return g;
}
