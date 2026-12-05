import * as THREE from "three";
import { emitOf, KIND, Parts, T, type PBR } from "./parts";
import type { Kit } from "./kit";
import { KitInstances, kitClone } from "./kitprops";

/**
 * Lane K — the district's ground as ONE merged mesh (+ instanced trees & lamps + water):
 * streets around every block across the bounding box (+1 ring), sidewalks with glowing edges,
 * lane dashes, lots for lease ("available" glow), pocket parks, the 2x2 Tribe Center plaza with
 * a golden-arch monument + fountain, a quay, the waterfront ring, an elevated maglev track.
 */
const PLAZA: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const k = (x: number, y: number) => `${x},${y}`;

const ASPHALT = "#262c34"; // streets darker than blocks so blocks pop
const WALK = "#d9dde2";
const MATTE: PBR = [0.85, 0];
const SATIN: PBR = [0.45, 0.25];
const GOLD: PBR = [0.25, 1];
const TEAL = "#72c6bd";
const AMBER = "#f2c06b";

export type Layout = {
  rooms: Set<string>;
  lots: [number, number][];
  parks: [number, number][];
  land: { x0: number; z0: number; x1: number; z1: number }; // inclusive cell range
  water: { x0: number; z0: number; x1: number; z1: number };
  /** street centre lines (world units, y = 0) for traffic */
  lanes: { a: THREE.Vector3; b: THREE.Vector3 }[];
  /** maglev loop corners (y = track height) */
  loop: THREE.Vector3[];
  /** boat channels on the water */
  channels: { a: THREE.Vector3; b: THREE.Vector3 }[];
};

export function layout(cells: { x: number; y: number }[]): Layout {
  const rooms = new Set(cells.map((c) => k(c.x, c.y)));
  const occupied = new Set([...rooms, ...PLAZA.map(([x, y]) => k(x, y))]);
  const anchors: [number, number][] = [...PLAZA, ...cells.map((c) => [c.x, c.y] as [number, number])];
  const lotMap = new Map<string, [number, number]>();
  for (const [ax, ay] of anchors)
    for (const [dx, dy] of N4) {
      const c: [number, number] = [ax + dx, ay + dy];
      if (!occupied.has(k(...c))) lotMap.set(k(...c), c);
    }
  const lots = [...lotMap.values()];
  const all = [...anchors, ...lots];
  const xs = all.map((c) => c[0]);
  const zs = all.map((c) => c[1]);
  const land = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
  const water = { x0: land.x0 - 3, z0: land.z0 - 3, x1: land.x1 + 3, z1: land.z1 + 3 };
  const lotSet = new Set(lots.map(([x, y]) => k(x, y)));
  const plazaSet = new Set(PLAZA.map(([x, y]) => k(x, y)));
  const parks: [number, number][] = [];
  for (let x = land.x0; x <= land.x1; x++) for (let z = land.z0; z <= land.z1; z++) if (!rooms.has(k(x, z)) && !lotSet.has(k(x, z)) && !plazaSet.has(k(x, z))) parks.push([x, z]);

  const lanes: Layout["lanes"] = [];
  for (let gx = land.x0 + 1; gx <= land.x1; gx++) if (gx !== 1) lanes.push({ a: new THREE.Vector3(gx, 0, land.z0 + 0.1), b: new THREE.Vector3(gx, 0, land.z1 + 0.9) });
  for (let gz = land.z0 + 1; gz <= land.z1; gz++) if (gz !== 1) lanes.push({ a: new THREE.Vector3(land.x0 + 0.1, 0, gz), b: new THREE.Vector3(land.x1 + 0.9, 0, gz) });
  const o = 0.55;
  const TY = 0.42;
  const loop = [new THREE.Vector3(land.x0 - o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z1 + 1 + o), new THREE.Vector3(land.x0 - o, TY, land.z1 + 1 + o)];
  const channels = [
    { a: new THREE.Vector3(water.x0 + 0.5, -0.1, land.z1 + 2.2), b: new THREE.Vector3(water.x1 + 0.5, -0.1, land.z1 + 2.2) },
    { a: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z1 + 0.5), b: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z0 + 0.5) },
    { a: new THREE.Vector3(water.x1 + 0.5, -0.1, land.z0 - 1.9), b: new THREE.Vector3(water.x0 + 0.5, -0.1, land.z0 - 1.9) },
  ];
  return { rooms, lots, parks, land, water, lanes, loop, channels };
}

export type Ground = {
  group: THREE.Group;
  waterMat: THREE.MeshStandardMaterial;
  /** something in the ground moves every frame (terrace mall escalators) */
  animated?: boolean;
  dispose: () => void;
};

export function buildGround(L: Layout, cityMat: THREE.Material, quality: "low" | "medium" | "high", kit: Kit | null = null): Ground {
  const kitParts: KitInstances[] = [];
  const group = new THREE.Group();
  group.name = "city-ground";
  const p = new Parts();
  const { land, water } = L;
  const lx0 = land.x0;
  const lz0 = land.z0;
  const lx1 = land.x1 + 1;
  const lz1 = land.z1 + 1;

  // island base under everything + quay (land slab)
  p.box(water.x0, -0.7, water.z0, water.x1 + 1, -0.16, water.z1 + 1, "#4a4036", MATTE);
  p.box(lx0, -0.16, lz0, lx1, 0, lz1, ASPHALT, [0.9, 0]);
  // quay edge glow
  const e = 0.01;
  const edge = emitOf(TEAL, KIND.edge, 0.9);
  p.box(lx0 - e, -0.005, lz1 - e, lx1 + e, 0.006, lz1 + e, TEAL, SATIN, edge);
  p.box(lx1 - e, -0.005, lz0 - e, lx1 + e, 0.006, lz1 + e, TEAL, SATIN, edge);
  p.box(lx0 - e, -0.005, lz0 - e, lx1 + e, 0.006, lz0 + e, TEAL, SATIN, edge);
  p.box(lx0 - e, -0.005, lz0 - e, lx0 + e, 0.006, lz1 + e, TEAL, SATIN, edge);

  const lotSet = new Set(L.lots.map(([x, z]) => k(x, z)));
  const parkSet = new Set(L.parks.map(([x, z]) => k(x, z)));
  const SW = 0.09; // street half-width
  const curbEmit = emitOf(TEAL, KIND.edge, 0.55);
  const block = (x: number, z: number, x1 = x + 1, z1 = z + 1) => {
    const a = x + SW;
    const b = z + SW;
    const c = x1 - SW;
    const d = z1 - SW;
    p.box(a, 0, b, c, 0.025, d, WALK, MATTE);
    // glowing curb on the visible edges (+X and +Z sides) and the far ones (thin)
    p.box(a, 0.024, d - 0.006, c, 0.03, d, TEAL, SATIN, curbEmit);
    p.box(c - 0.006, 0.024, b, c, 0.03, d, TEAL, SATIN, curbEmit);
    p.box(a, 0.024, b, c, 0.028, b + 0.004, TEAL, SATIN, curbEmit);
    p.box(a, 0.024, b, a + 0.004, 0.028, d, TEAL, SATIN, curbEmit);
  };
  for (let x = land.x0; x <= land.x1; x++)
    for (let z = land.z0; z <= land.z1; z++) {
      const key = k(x, z);
      if ((x === 0 || x === 1) && (z === 0 || z === 1)) continue;
      if (!(lotSet.has(key) && kit?.part("lot__for_lease"))) block(x, z);
      if (lotSet.has(key) && kit?.part("lot__for_lease")) {
        // kit lot piece is instanced below
      } else if (lotSet.has(key)) {
        // available plot: soft amber inset + glowing frame
        p.box(x + 0.16, 0.025, z + 0.16, x + 0.84, 0.03, z + 0.84, "#b9b4a8", MATTE);
        const ae = emitOf(AMBER, KIND.led, 0.9);
        p.box(x + 0.16, 0.03, z + 0.83, x + 0.84, 0.036, z + 0.84, AMBER, SATIN, ae);
        p.box(x + 0.83, 0.03, z + 0.16, x + 0.84, 0.036, z + 0.84, AMBER, SATIN, ae);
        p.box(x + 0.16, 0.03, z + 0.16, x + 0.84, 0.036, z + 0.17, AMBER, SATIN, ae);
        p.box(x + 0.16, 0.03, z + 0.16, x + 0.17, 0.036, z + 0.84, AMBER, SATIN, ae);
      } else if (parkSet.has(key)) {
        p.box(x + 0.13, 0.025, z + 0.13, x + 0.87, 0.04, z + 0.87, "#5fb04f", MATTE);
        p.box(x + 0.45, 0.04, z + 0.13, x + 0.55, 0.042, z + 0.87, "#d7d1c5", MATTE);
      }
    }
  // plaza: one 2x2 paved square (+ monument) — or Lane E's plaza__center (gold arch = the Vibe Tribe mark)
  const kitPlaza = kit ? kitClone(kit, "plaza__center", 1, 0.0, 1) : null;
  if (!kitPlaza) {
  block(0, 0, 2, 2);
  p.box(0.2, 0.025, 0.2, 1.8, 0.035, 1.8, "#e6e1d6", [0.6, 0.05]);
  // fountain
  p.geo(new THREE.CylinderGeometry(0.34, 0.36, 0.06, 48), T(1, 0.065, 1), "#d9d4c9", MATTE);
  p.geo(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 48), T(1, 0.09, 1), "#3b7f8f", [0.1, 0.3], emitOf(TEAL, KIND.edge, 0.5));
  const ring = new THREE.TorusGeometry(0.35, 0.008, 6, 64);
  ring.rotateX(Math.PI / 2);
  p.geo(ring, T(1, 0.1, 1), TEAL, SATIN, emitOf(TEAL, KIND.led, 1.4));
  // golden arch monument (Vibe Tribe mark: plaza tile + golden arch + signal)
  const arch = new THREE.TorusGeometry(0.42, 0.045, 14, 64, Math.PI);
  arch.rotateY(Math.PI / 4);
  p.geo(arch, T(1, 0.1, 1), "#e2b25a", GOLD, emitOf(AMBER, KIND.edge, 0.35));
  const archEdge = new THREE.TorusGeometry(0.42, 0.012, 6, 64, Math.PI);
  archEdge.rotateY(Math.PI / 4);
  p.geo(archEdge, T(1, 0.1 + 0.0, 1).multiply(new THREE.Matrix4().makeScale(1.0, 1.0, 1.0)), "#fff3d6", SATIN, emitOf(AMBER, KIND.led, 1.2));
  for (const s of [-1, 1]) {
    const px = 1 + (s * 0.42) / Math.SQRT2;
    const pz = 1 - (s * 0.42) / Math.SQRT2;
    p.box(px - 0.07, 0.035, pz - 0.07, px + 0.07, 0.12, pz + 0.07, "#efe9dc", MATTE);
  }
  // signal beacon above the arch
  p.geo(new THREE.SphereGeometry(0.045, 16, 10), T(1, 0.62, 1), "#fff3d6", SATIN, emitOf(AMBER, KIND.led, 2.2));
  }

  // lane dashes along every interior street line (except through the plaza)
  const dash = emitOf("#f4f1e9", KIND.edge, 0.35);
  for (let gx = land.x0 + 1; gx <= land.x1; gx++)
    for (let z = land.z0; z <= land.z1; z++) {
      if (gx === 1 && (z === 0 || z === 1)) continue;
      for (let s = 0; s < 3; s++) p.box(gx - 0.006, 0.001, z + 0.12 + s * 0.3, gx + 0.006, 0.004, z + 0.27 + s * 0.3, "#e8e4da", MATTE, dash);
    }
  for (let gz = land.z0 + 1; gz <= land.z1; gz++)
    for (let x = land.x0; x <= land.x1; x++) {
      if (gz === 1 && (x === 0 || x === 1)) continue;
      for (let s = 0; s < 3; s++) p.box(x + 0.12 + s * 0.3, 0.001, gz - 0.006, x + 0.27 + s * 0.3, 0.004, gz + 0.006, "#e8e4da", MATTE, dash);
    }

  // maglev: elevated track + pylons over the water
  const loop = [...L.loop, L.loop[0]];
  const railE = emitOf(TEAL, KIND.led, 1.1);
  for (let i = 0; i < 4; i++) {
    const a = loop[i];
    const b = loop[i + 1];
    const x0 = Math.min(a.x, b.x) - 0.04;
    const x1 = Math.max(a.x, b.x) + 0.04;
    const z0 = Math.min(a.z, b.z) - 0.04;
    const z1 = Math.max(a.z, b.z) + 0.04;
    p.box(x0, a.y - 0.03, z0, x1, a.y, z1, "#dfe5ea", SATIN);
    p.box(x0, a.y - 0.034, z0, x1, a.y - 0.028, z1, TEAL, SATIN, railE);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.round(len / 1.4));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      p.box(x - 0.025, -0.16, z - 0.025, x + 0.025, a.y - 0.03, z + 0.025, "#cfd6dc", SATIN);
    }
  }

  const mesh = new THREE.Mesh(p.build(), cityMat);
  mesh.receiveShadow = true;
  mesh.name = "ground";
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  group.add(mesh);

  // water
  const waterMat = new THREE.MeshStandardMaterial({ color: "#1f5d77", roughness: 0.12, metalness: 0.35, emissive: "#0a2533", emissiveIntensity: 0.6 });
  const wgeo = new THREE.PlaneGeometry(water.x1 + 1 - water.x0, water.z1 + 1 - water.z0, 1, 1);
  wgeo.rotateX(-Math.PI / 2);
  const wmesh = new THREE.Mesh(wgeo, waterMat);
  wmesh.position.set((water.x0 + water.x1 + 1) / 2, -0.16, (water.z0 + water.z1 + 1) / 2);
  wmesh.receiveShadow = true;
  wmesh.name = "water";
  group.add(wmesh);

  if (kitPlaza) group.add(kitPlaza);
  if (kit?.part("lot__for_lease") && L.lots.length) {
    const lots = new KitInstances(kit, "lot__for_lease", L.lots.length);
    const mm = new THREE.Matrix4();
    L.lots.forEach(([x, z], i) => lots.setMatrixAt(i, mm.makeTranslation(x + 0.5, 0, z + 0.5)));
    lots.commit();
    kitParts.push(lots);
    group.add(lots.group);
  }

  // instanced trees (parks + street trees + plaza) and lamps
  const trees: [number, number, number][] = [];
  for (const [x, z] of L.parks) {
    for (let i = 0; i < 5; i++) {
      const h = Math.abs(Math.sin(x * 12.9 + z * 78.2 + i * 3.1) * 43758.5) % 1;
      const h2 = Math.abs(Math.sin(x * 4.1 + z * 9.7 + i * 7.3) * 12345.6) % 1;
      trees.push([x + 0.2 + h * 0.6, z + 0.2 + h2 * 0.6, 0.8 + h * 0.5]);
    }
  }
  for (const key of L.rooms) {
    const [x, z] = key.split(",").map(Number);
    trees.push([x + 0.07, z + 0.95, 0.6], [x + 0.95, z + 0.07, 0.6]);
  }
  for (const [x, z] of [
    [0.35, 0.35],
    [1.65, 0.35],
    [0.35, 1.65],
    [1.65, 1.65],
  ])
    trees.push([x, z, 0.9]);
  const n = quality === "low" ? Math.min(trees.length, 160) : trees.length;
  // tree variants by category (kit + library): instances spread across every variant
  const treeNames = kit ? kit.variants("prop__tree") : [];
  const kitTrees = treeNames.map((name, vi) => new KitInstances(kit!, name, Math.ceil((n - vi) / treeNames.length))).filter((k) => k.ok);
  const kitTree = kitTrees.length ? kitTrees : null;
  const trunkG = new Parts().geo(new THREE.CylinderGeometry(0.012, 0.016, 0.12, 6), T(0, 0.06, 0), "#5b4636", MATTE).build();
  const crownG = new Parts().geo(new THREE.IcosahedronGeometry(0.075, 1), T(0, 0.17, 0), "#ffffff", [0.8, 0]).build();
  const trunks = new THREE.InstancedMesh(trunkG, cityMat, n);
  const crowns = new THREE.InstancedMesh(crownG, cityMat, n);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [x, z, s] = trees[i];
    m.compose(new THREE.Vector3(x, 0.025, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
    crowns.setColorAt(i, col.setHSL(0.3 + ((i * 37) % 10) / 100, 0.42, 0.34 + ((i * 13) % 10) / 100));
  }
  trunks.castShadow = crowns.castShadow = true;
  if (kitTree) {
    for (let i = 0; i < n; i++) {
      const [x, z, s] = trees[i];
      const k = kitTree[i % kitTree.length];
      k.setMatrixAt(Math.floor(i / kitTree.length), m.compose(new THREE.Vector3(x, 0.025, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(s, s, s)));
    }
    for (const k of kitTree) {
      k.commit();
      kitParts.push(k);
      group.add(k.group);
    }
    trunks.geometry.dispose();
    crowns.geometry.dispose();
  } else group.add(trunks, crowns);

  // street lamps at block corners (instanced post + glowing head)
  const lamps: [number, number][] = [];
  for (let x = land.x0 + 1; x <= land.x1; x += 1) for (let z = land.z0 + 1; z <= land.z1; z += 1) if (!(x === 1 && z === 1)) lamps.push([x + 0.11, z + 0.11]);
  const postG = new Parts().box(-0.006, 0, -0.006, 0.006, 0.16, 0.006, "#c9cfd6", SATIN).box(-0.02, 0.155, -0.006, 0.006, 0.165, 0.006, "#c9cfd6", SATIN).build();
  const headG = new Parts().box(-0.022, 0.148, -0.008, -0.004, 0.156, 0.008, "#fff2cf", SATIN, emitOf("#ffd9a0", KIND.window, 2.4)).build();
  const posts = new THREE.InstancedMesh(postG, cityMat, lamps.length);
  const heads = new THREE.InstancedMesh(headG, cityMat, lamps.length);
  lamps.forEach(([x, z], i) => {
    m.makeTranslation(x, 0.025, z);
    posts.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
  });
  const kitLamp = kit?.part("prop__lamp") ? new KitInstances(kit, "prop__lamp", lamps.length) : null;
  if (kitLamp?.ok) {
    lamps.forEach(([x, z], i) => kitLamp.setMatrixAt(i, m.makeTranslation(x, 0.025, z)));
    kitLamp.commit();
    kitParts.push(kitLamp);
    group.add(kitLamp.group);
    postG.dispose();
    headG.dispose();
  } else group.add(posts, heads);

  return {
    group,
    waterMat,
    dispose: () => {
      group.traverse((o) => {
        if (o.userData.kitShared || (o as THREE.InstancedMesh).isInstancedMesh) return;
        const g = (o as THREE.Mesh).geometry;
        if (g) g.dispose();
      });
      waterMat.dispose();
      kitParts.forEach((k) => k.dispose());
    },
  };
}
