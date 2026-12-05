import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import {
  FRONT_Z,
  LEVEL_DEPTH,
  PLAZA,
  TERRACE,
  VOID_X0,
  VOID_X1,
  levelBackZ,
  levelCount,
  levelFrontZ,
  levelY,
  shopfrontZ,
} from "@/lib/terraces";
import type { Ground, Layout } from "./ground";
import type { Kit } from "./kit";
import { kitClone } from "./kitprops";
import { emitOf, KIND, Parts, T, type PBR } from "./parts";

/**
 * T-1 — the TERRACE MALL structure in the city's look (clean white/light-grey architecture, glass
 * railings, brand-free LED fascia in teal/gold, Windows-style warm emissives at night):
 *   terrace platforms stepping up and back, slab edges with LED fascia strips, glass railings,
 *   end-bay escalators + stairs, the Tribe Center plaza in the void (kit plaza__center gold arch,
 *   fountain, event stage + LED wall, seating, planters), activity zones in front of every row,
 *   a promenade + quay, the water ring and the maglev loop (boats + train run on them via CityLife).
 * One merged mesh on the shared city material + one glass mesh + the kit plaza clone.
 */
const MATTE: PBR = [0.85, 0];
const SATIN: PBR = [0.45, 0.2];
const TEAL = "#72c6bd";
const GOLD = "#f2c06b";
const SLAB = "#eef0f2";
const SLAB_EDGE = "#d7dbe0";
const FLOOR = "#e4e7ea";
const MASS = "#c9ced4";
const PROM = "#d9dde2";
/** end bay at each row end (stairs / escalators) */
export const END_BAY = 1.0;

export function terraceExtent() {
  const half = TERRACE.plazaWidth / 2 + TERRACE.wingUnits * TERRACE.unitWidth + END_BAY;
  return { x0: TERRACE.plazaCentre.x - half, x1: TERRACE.plazaCentre.x + half };
}

/** A Layout (cells) around the terrace mall, so CityLife's boats + maglev and the shadow fit work unchanged. */
export function terraceLayout(rooms: Pick<LiveRoom, "x" | "y">[]): Layout {
  const L = levelCount(rooms);
  const ex = terraceExtent();
  const land = { x0: Math.floor(ex.x0 - 0.6), z0: Math.floor(levelBackZ(L - 1) - 0.6), x1: Math.ceil(ex.x1 + 0.6) - 1, z1: Math.ceil(FRONT_Z + 0.9) - 1 };
  const water = { x0: land.x0 - 3, z0: land.z0 - 3, x1: land.x1 + 3, z1: land.z1 + 3 };
  const o = 0.55;
  const TY = 0.42;
  const loop = [new THREE.Vector3(land.x0 - o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z1 + 1 + o), new THREE.Vector3(land.x0 - o, TY, land.z1 + 1 + o)];
  const channels = [
    { a: new THREE.Vector3(water.x0 + 0.5, -0.1, land.z1 + 2.2), b: new THREE.Vector3(water.x1 + 0.5, -0.1, land.z1 + 2.2) },
    { a: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z1 + 0.5), b: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z0 + 0.5) },
    { a: new THREE.Vector3(water.x1 + 0.5, -0.1, land.z0 - 1.9), b: new THREE.Vector3(water.x0 + 0.5, -0.1, land.z0 - 1.9) },
  ];
  return { rooms: new Set(), lots: [], parks: [], land, water, lanes: [], loop, channels };
}

export function buildTerraces(rooms: Pick<LiveRoom, "x" | "y">[], L: Layout, cityMat: THREE.Material, kit: Kit | null): Ground {
  const group = new THREE.Group();
  group.name = "terrace-mall";
  const p = new Parts();
  const glass = new Parts();
  const levels = levelCount(rooms);
  const ex = terraceExtent();
  const { land, water } = L;
  const ledTeal = emitOf(TEAL, KIND.led, 1.3);
  const ledGold = emitOf(GOLD, KIND.led, 1.4);
  const warm = emitOf("#ffcf8a", KIND.window, 1.1);

  // ---- island base, promenade + quay with a teal light edge
  p.box(water.x0, -0.7, water.z0, water.x1 + 1, -0.22, water.z1 + 1, "#4a4036", MATTE);
  p.box(land.x0, -0.16, land.z0, land.x1 + 1, 0, land.z1 + 1, PROM, MATTE);
  const e = 0.012;
  const lx0 = land.x0,
    lx1 = land.x1 + 1,
    lz0 = land.z0,
    lz1 = land.z1 + 1;
  for (const [a, b, c, d] of [
    [lx0, lz1 - e, lx1, lz1 + e],
    [lx1 - e, lz0, lx1 + e, lz1],
    [lx0, lz0 - e, lx1, lz0 + e],
    [lx0 - e, lz0, lx0 + e, lz1],
  ])
    p.box(a, -0.004, b, c, 0.008, d, TEAL, SATIN, emitOf(TEAL, KIND.edge, 0.9));

  // ---- terrace levels
  for (let Lv = 0; Lv < levels; Lv++) {
    const y = levelY(Lv);
    const fz = levelFrontZ(Lv);
    const bz = levelBackZ(Lv);
    const hasVoid = Lv < TERRACE.plazaLevels;
    const spans: [number, number][] = hasVoid
      ? [
          [ex.x0, VOID_X0],
          [VOID_X1, ex.x1],
        ]
      : [[ex.x0, ex.x1]];
    for (const [x0, x1] of spans) {
      if (Lv > 0) {
        // solid terrace mass under this level (front face = the riser behind the row below)
        p.box(x0, 0, bz, x1, y - TERRACE.slab, fz, MASS, MATTE);
        // slab with a light top + an edge band carrying the LED fascia
        p.box(x0, y - TERRACE.slab, bz, x1, y, fz, SLAB_EDGE, SATIN);
        p.box(x0, y - TERRACE.slab * 0.62, fz, x1, y - TERRACE.slab * 0.42, fz + 0.012, TEAL, SATIN, ledTeal);
        // glass railing on the front edge (+ steel handrail)
        glass.box(x0, y, fz - 0.012, x1, y + 0.13, fz, "#cfe7ee", [0.05, 0.1]);
        p.box(x0, y + 0.13, fz - 0.016, x1, y + 0.142, fz + 0.004, "#bfc7cf", [0.3, 0.8]);
      }
      // walkable floor (pavers) on top
      p.box(x0, y, bz, x1, y + 0.012, fz, FLOOR, [0.6, 0.05]);
      // gold inlay line along the storefront row
      p.box(x0, y + 0.012, shopfrontZ(Lv) + 0.04, x1, y + 0.016, shopfrontZ(Lv) + 0.055, GOLD, SATIN, emitOf(GOLD, KIND.edge, 0.6));
    }
    if (hasVoid && Lv > 0) {
      // void edges: slab faces with gold LED + glass railings looking down onto the plaza
      for (const [vx, dir] of [
        [VOID_X0, 1],
        [VOID_X1, -1],
      ] as const) {
        const fx = vx + (dir === 1 ? 0 : 0);
        p.box(fx - (dir === 1 ? 0.012 : 0), y - TERRACE.slab * 0.62, bz, fx + (dir === 1 ? 0 : 0.012), y - TERRACE.slab * 0.42, fz, GOLD, SATIN, ledGold);
        glass.box(vx - (dir === 1 ? 0.012 : 0), y, bz, vx + (dir === 1 ? 0 : 0.012), y + 0.13, fz, "#cfe7ee", [0.05, 0.1]);
        p.box(vx - (dir === 1 ? 0.016 : -0.004), y + 0.13, bz, vx + (dir === 1 ? 0.004 : 0.016), y + 0.142, fz, "#bfc7cf", [0.3, 0.8]);
      }
    }
    // activity zones in front of each wing row
    zones(p, Lv, y, fz, warm);
    // end bays: escalator + stairs to the next level
    if (Lv < levels - 1) {
      for (const cx of [ex.x0 + END_BAY / 2, ex.x1 - END_BAY / 2]) {
        escalator(p, glass, cx - 0.2, y, shopfrontZ(Lv) + 0.25, levelY(Lv + 1), levelFrontZ(Lv + 1) - 0.12);
        stairs(p, cx + 0.22, y, shopfrontZ(Lv) + 0.25, levelY(Lv + 1), levelFrontZ(Lv + 1) - 0.12);
      }
    }
    // planters along the railings (every ~2 units, skipping the void)
    for (let x = ex.x0 + 0.5; x < ex.x1; x += 4.2) {
      if (hasVoid && x > VOID_X0 - 0.3 && x < VOID_X1 + 0.3) continue;
      planter(p, x, y, fz - 0.18);
    }
  }

  // back wall behind the top level
  const top = levels - 1;
  p.box(ex.x0, 0, levelBackZ(top) - 0.15, ex.x1, levelY(top) + 0.95, levelBackZ(top), MASS, MATTE);
  p.box(ex.x0, levelY(top) + 0.95, levelBackZ(top) - 0.15, ex.x1, levelY(top) + 1.0, levelBackZ(top) + 0.01, TEAL, SATIN, ledTeal);
  // side walls (terrace ends)
  for (let Lv = 1; Lv < levels; Lv++) {
    for (const x of [ex.x0, ex.x1]) p.box(x - 0.02, 0, levelBackZ(Lv), x + 0.02, levelY(Lv), levelFrontZ(Lv), SLAB_EDGE, SATIN);
  }

  // ---- TRIBE CENTER plaza in the void
  plaza(p, warm);
  const kitPlaza = kit ? kitClone(kit, "plaza__center", TERRACE.plazaCentre.x, 0.0, TERRACE.plazaCentre.z) : null;
  if (kitPlaza) {
    kitPlaza.scale.setScalar(1.35);
    group.add(kitPlaza);
  } else archFallback(p);

  // ---- maglev: elevated track + pylons over the water
  const loop = [...L.loop, L.loop[0]];
  for (let i = 0; i < 4; i++) {
    const a = loop[i];
    const b = loop[i + 1];
    const x0 = Math.min(a.x, b.x) - 0.04;
    const x1 = Math.max(a.x, b.x) + 0.04;
    const z0 = Math.min(a.z, b.z) - 0.04;
    const z1 = Math.max(a.z, b.z) + 0.04;
    p.box(x0, a.y - 0.03, z0, x1, a.y, z1, "#dfe5ea", SATIN);
    p.box(x0, a.y - 0.034, z0, x1, a.y - 0.028, z1, TEAL, SATIN, emitOf(TEAL, KIND.led, 1.1));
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
  mesh.name = "terraces";
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  const glassMat = new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const gmesh = new THREE.Mesh(glass.build(), glassMat);
  gmesh.name = "terrace-glass";
  gmesh.renderOrder = 3;
  group.add(gmesh);

  // water
  const waterMat = new THREE.MeshStandardMaterial({ color: "#1f5d77", roughness: 0.12, metalness: 0.35, emissive: "#0a2533", emissiveIntensity: 0.6 });
  const wgeo = new THREE.PlaneGeometry(water.x1 + 1 - water.x0, water.z1 + 1 - water.z0, 1, 1);
  wgeo.rotateX(-Math.PI / 2);
  const wmesh = new THREE.Mesh(wgeo, waterMat);
  wmesh.position.set((water.x0 + water.x1 + 1) / 2, -0.16, (water.z0 + water.z1 + 1) / 2);
  wmesh.receiveShadow = true;
  wmesh.name = "water";
  group.add(wmesh);

  return {
    group,
    waterMat,
    dispose: () => {
      mesh.geometry.dispose();
      gmesh.geometry.dispose();
      glassMat.dispose();
      wgeo.dispose();
      waterMat.dispose();
    },
  };
}

/* ------------------------------------------------------------------ pieces */
function plaza(p: Parts, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1 } = PLAZA;
  // polished plaza floor + gold border inlay
  p.box(x0, 0, z0, x1, 0.014, z1, "#f2f3f4", [0.25, 0.1]);
  const g = emitOf(GOLD, KIND.edge, 0.8);
  p.box(x0 + 0.08, 0.014, z0 + 0.08, x1 - 0.08, 0.018, z0 + 0.1, GOLD, SATIN, g);
  p.box(x0 + 0.08, 0.014, z1 - 0.1, x1 - 0.08, 0.018, z1 - 0.08, GOLD, SATIN, g);
  p.box(x0 + 0.08, 0.014, z0 + 0.08, x0 + 0.1, 0.018, z1 - 0.08, GOLD, SATIN, g);
  p.box(x1 - 0.1, 0.014, z0 + 0.08, x1 - 0.08, 0.018, z1 - 0.08, GOLD, SATIN, g);
  // event stage + LED wall against the riser at the back of the plaza
  const sx0 = x0 + 0.7;
  const sx1 = x1 - 0.7;
  p.box(sx0, 0, z0, sx1, 0.09, z0 + 0.55, "#2b313a", SATIN);
  p.box(sx0, 0.09, z0 + 0.52, sx1, 0.1, z0 + 0.55, GOLD, SATIN, emitOf(GOLD, KIND.led, 1.6));
  p.box(sx0 + 0.15, 0.1, z0 + 0.02, sx1 - 0.15, 1.15, z0 + 0.08, "#10151d", SATIN);
  p.box(sx0 + 0.2, 0.15, z0 + 0.081, sx1 - 0.2, 1.1, z0 + 0.085, "#1a3a4a", [0.2, 0.1], emitOf(TEAL, KIND.led, 0.9));
  // seating islands + planters around the fountain
  for (const [cx, cz] of [
    [x0 + 0.55, z1 - 0.7],
    [x1 - 0.55, z1 - 0.7],
    [x0 + 0.55, z0 + 1.3],
    [x1 - 0.55, z0 + 1.3],
  ]) {
    p.box(cx - 0.28, 0.014, cz - 0.08, cx + 0.28, 0.07, cz + 0.08, "#b48a63", MATTE);
    planter(p, cx, 0.014, cz + 0.22);
  }
  // warm uplights along the plaza front
  for (let x = x0 + 0.4; x < x1; x += 0.8) p.box(x - 0.03, 0.014, z1 - 0.12, x + 0.03, 0.05, z1 - 0.06, "#fff3d2", SATIN, warm);
}

function archFallback(p: Parts) {
  const c = TERRACE.plazaCentre;
  const arch = new THREE.TorusGeometry(0.6, 0.06, 12, 48, Math.PI);
  arch.rotateY(Math.PI / 4);
  p.geo(arch, T(c.x, 0.05, c.z), "#e2b25a", [0.25, 1], emitOf(GOLD, KIND.edge, 0.6));
  p.geo(new THREE.CylinderGeometry(0.42, 0.45, 0.07, 40), T(c.x, 0.05, c.z), "#d9d4c9", MATTE);
  p.geo(new THREE.CylinderGeometry(0.38, 0.38, 0.02, 40), T(c.x, 0.08, c.z), "#3b7f8f", [0.1, 0.3], emitOf(TEAL, KIND.edge, 0.5));
}

function planter(p: Parts, x: number, y: number, z: number) {
  p.geo(new THREE.CylinderGeometry(0.075, 0.065, 0.08, 12), T(x, y + 0.04, z), "#f4f5f6", MATTE);
  p.geo(new THREE.IcosahedronGeometry(0.09, 1), T(x, y + 0.15, z), "#5fae58", [0.8, 0]);
}

/** Activity zones on the open floor in front of a row (deterministic per level/wing). */
function zones(p: Parts, Lv: number, y: number, fz: number, warm: ReturnType<typeof emitOf>) {
  const z1 = fz - 0.3;
  const z0 = shopfrontZ(Lv) + 0.25;
  if (z1 - z0 < 0.3) return;
  const ex = terraceExtent();
  const wings: [number, number][] =
    Lv < TERRACE.plazaLevels
      ? [
          [ex.x0 + END_BAY + 0.2, VOID_X0 - 0.2],
          [VOID_X1 + 0.2, ex.x1 - END_BAY - 0.2],
        ]
      : [
          [ex.x0 + END_BAY + 0.2, VOID_X0 - 0.2],
          [VOID_X0 + 0.2, VOID_X1 - 0.2],
          [VOID_X1 + 0.2, ex.x1 - END_BAY - 0.2],
        ];
  const kinds = ["lounge", "court", "food", "gym", "display", "turf"] as const;
  wings.forEach(([x0, x1], wi) => {
    // two zones per wing
    const mid = (x0 + x1) / 2;
    for (const [a, b, k] of [
      [x0, mid - 0.1, kinds[(Lv * 3 + wi * 2) % kinds.length]],
      [mid + 0.1, x1, kinds[(Lv * 3 + wi * 2 + 1) % kinds.length]],
    ] as const)
      zone(p, k, a, b, y, z0, z1, warm);
  });
}

function zone(p: Parts, k: string, x0: number, x1: number, y: number, z0: number, z1: number, warm: ReturnType<typeof emitOf>) {
  const top = y + 0.014;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  switch (k) {
    case "court": {
      p.box(x0, y + 0.012, z0, x1, top + 0.004, z1, "#3b7bf5", [0.7, 0]);
      const lw = 0.012;
      for (const [a, b, c, d] of [
        [x0 + 0.05, z0 + 0.05, x1 - 0.05, z0 + 0.05 + lw],
        [x0 + 0.05, z1 - 0.05 - lw, x1 - 0.05, z1 - 0.05],
        [x0 + 0.05, z0 + 0.05, x0 + 0.05 + lw, z1 - 0.05],
        [x1 - 0.05 - lw, z0 + 0.05, x1 - 0.05, z1 - 0.05],
        [cx - lw / 2, z0 + 0.05, cx + lw / 2, z1 - 0.05],
      ])
        p.box(a, top + 0.004, b, c, top + 0.007, d, "#ffffff", MATTE);
      p.box(cx - 0.006, top, z0 + 0.05, cx + 0.006, top + 0.09, z1 - 0.05, "#f4f5f6", SATIN);
      break;
    }
    case "turf": {
      p.box(x0, y + 0.012, z0, x1, top + 0.004, z1, "#4fb05a", [0.9, 0]);
      p.box(cx - 0.006, top + 0.004, z0 + 0.05, cx + 0.006, top + 0.007, z1 - 0.05, "#ffffff", MATTE);
      for (const gx of [x0 + 0.06, x1 - 0.06]) p.box(gx - 0.01, top, cz - 0.12, gx + 0.01, top + 0.09, cz + 0.12, "#f4f5f6", SATIN);
      break;
    }
    case "lounge": {
      p.box(x0, y + 0.012, z0, x1, top + 0.003, z1, "#c9a27a", [0.8, 0]);
      for (let x = x0 + 0.25; x < x1 - 0.15; x += 0.6) {
        p.box(x - 0.18, top, cz - 0.05, x + 0.18, top + 0.05, cz + 0.05, "#3a4352", MATTE);
        p.box(x - 0.18, top + 0.05, cz - 0.05, x + 0.18, top + 0.1, cz - 0.03, "#3a4352", MATTE);
        p.box(x - 0.06, top, cz + 0.12, x + 0.06, top + 0.04, cz + 0.2, "#f4f5f6", SATIN);
      }
      break;
    }
    case "food": {
      p.box(x0, y + 0.012, z0, x1, top + 0.003, z1, "#e9e3d6", [0.8, 0]);
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.35)
        for (const z of [cz - 0.12, cz + 0.12]) {
          p.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 12), T(x, top + 0.06, z), "#f4f5f6", SATIN);
          p.geo(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6), T(x, top + 0.03, z), "#9aa3ad", SATIN);
        }
      p.box(x0 + 0.05, top, z0 + 0.04, x0 + 0.08, top + 0.18, z0 + 0.07, "#fff3d2", SATIN, warm);
      break;
    }
    case "gym": {
      p.box(x0, y + 0.012, z0, x1, top + 0.004, z1, "#2b313a", [0.9, 0]);
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.32) {
        p.box(x - 0.05, top, cz - 0.1, x + 0.05, top + 0.05, cz + 0.1, "#1d2229", SATIN);
        p.box(x - 0.04, top + 0.05, cz - 0.1, x + 0.04, top + 0.14, cz - 0.08, "#9aa3ad", [0.3, 0.8]);
      }
      break;
    }
    default: {
      // product display plinths
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.4) {
        p.box(x - 0.07, top, cz - 0.07, x + 0.07, top + 0.12, cz + 0.07, "#f4f5f6", SATIN);
        p.box(x - 0.05, top + 0.12, cz - 0.05, x + 0.05, top + 0.13, cz + 0.05, "#fff3d2", SATIN, warm);
      }
    }
  }
}

function escalator(p: Parts, glass: Parts, x: number, y0: number, z0: number, y1: number, z1: number) {
  const len = Math.hypot(z0 - z1, y1 - y0);
  const ang = Math.atan2(y1 - y0, z0 - z1);
  const mid = new THREE.Vector3(x, (y0 + y1) / 2, (z0 + z1) / 2);
  const m = (off: number) => new THREE.Matrix4().makeTranslation(mid.x, mid.y + off, mid.z).multiply(new THREE.Matrix4().makeRotationX(ang));
  p.geo(new THREE.BoxGeometry(0.2, 0.05, len), m(-0.02), "#c9ced4", SATIN);
  p.geo(new THREE.BoxGeometry(0.15, 0.012, len), m(0.01), "#2b313a", SATIN);
  glass.geo(new THREE.BoxGeometry(0.21, 0.12, len), m(0.08), "#cfe7ee", [0.05, 0.1]);
  p.geo(new THREE.BoxGeometry(0.22, 0.012, len), m(0.14), "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 1.1));
}

function stairs(p: Parts, x: number, y0: number, z0: number, y1: number, z1: number) {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    p.box(x - 0.1, y0, z0 + (z1 - z0) * t0, x + 0.1, y0 + (y1 - y0) * t1, z0 + (z1 - z0) * t1, "#eef0f2", SATIN);
  }
  p.box(x + 0.1, y0, Math.min(z0, z1), x + 0.112, y1 + 0.13, Math.max(z0, z1), "#bfc7cf", [0.3, 0.8]);
}

export { LEVEL_DEPTH };
