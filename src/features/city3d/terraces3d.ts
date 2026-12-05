import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { PLAZA, TERRACE, levelCount, levelFrontEdges, levelPlate, levelX, levelY, levelZ } from "@/lib/terraces";
import type { Ground, Layout } from "./ground";
import type { Kit } from "./kit";
import { kitClone } from "./kitprops";
import { emitOf, KIND, Parts, T, type PBR } from "./parts";

/**
 * T-1 — the TERRACE MALL structure, blocked out to match Kevin's reference
 * (C:\Users\Kevin\vibe-tribe-concepts\out\21-kevin-terrace-mall.jpg):
 *   large floor plates stepping up and back toward the far corner, every level's two back walls
 *   dark charcoal (storefronts are recessed into them by T-2), open front edges with low glass
 *   railings on dark slab edges, dark metal staircases in the end bays, light-grey walkways, and
 *   strongly coloured activity zones fenced by low glass (courts, gym on dark red, arcade on red,
 *   lounge on wood, café on white). Tribe Center (gold arch, fountain, stage + LED wall, seating)
 *   is the big zone in the middle of the ground plate. Water ring + maglev outside.
 * One merged mesh on the shared city material + one glass mesh + the kit plaza clone.
 */
const MATTE: PBR = [0.85, 0];
const SATIN: PBR = [0.45, 0.2];
const METAL: PBR = [0.35, 0.7];
const CHARCOAL = "#262a31";
const SLAB_EDGE = "#1b1e24";
const WALK = "#4b5058"; // dark grey walkways like the reference
const TEAL = "#72c6bd";
const GOLD = "#f2c06b";

/** A Layout (cells) around the terrace mall, so CityLife's boats + maglev and the shadow fit work unchanged. */
export function terraceLayout(rooms: Pick<LiveRoom, "x" | "y">[]): Layout {
  const L = levelCount(rooms);
  const land = { x0: Math.floor(levelX(L - 1) - 0.8), z0: Math.floor(levelZ(L - 1) - 0.8), x1: Math.ceil(TERRACE.front + 1.2) - 1, z1: Math.ceil(TERRACE.front + 1.2) - 1 };
  const water = { x0: land.x0 - 3, z0: land.z0 - 3, x1: land.x1 + 3, z1: land.z1 + 3 };
  const o = 0.55;
  const TY = 0.42;
  const loop = [new THREE.Vector3(land.x0 - o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z0 - o), new THREE.Vector3(land.x1 + 1 + o, TY, land.z1 + 1 + o), new THREE.Vector3(land.x0 - o, TY, land.z1 + 1 + o)];
  const channels = [
    { a: new THREE.Vector3(water.x0 + 0.5, -0.1, land.z1 + 2.2), b: new THREE.Vector3(water.x1 + 0.5, -0.1, land.z1 + 2.2) },
    { a: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z1 + 0.5), b: new THREE.Vector3(land.x1 + 2.2, -0.1, water.z0 + 0.5) },
  ];
  return { rooms: new Set(), lots: [], parks: [], land, water, lanes: [], loop, channels };
}

export function buildTerraces(rooms: Pick<LiveRoom, "x" | "y">[], L: Layout, cityMat: THREE.Material, kit: Kit | null): Ground {
  const group = new THREE.Group();
  group.name = "terrace-mall";
  const p = new Parts();
  const glass = new Parts();
  const levels = levelCount(rooms);
  const { land, water } = L;
  const F = TERRACE.front;
  const D = TERRACE.unitDepth;
  const H = TERRACE.levelHeight;
  const warm = emitOf("#ffcf8a", KIND.window, 1.1);

  // ---- island base + promenade with a teal light edge
  p.box(water.x0, -0.7, water.z0, water.x1 + 1, -0.22, water.z1 + 1, "#4a4036", MATTE);
  p.box(land.x0, -0.16, land.z0, land.x1 + 1, 0, land.z1 + 1, "#3a3f47", MATTE);
  const e = 0.012;
  for (const [a, b, c, d] of [
    [land.x0, land.z1 + 1 - e, land.x1 + 1, land.z1 + 1 + e],
    [land.x1 + 1 - e, land.z0, land.x1 + 1 + e, land.z1 + 1],
  ])
    p.box(a, -0.004, b, c, 0.008, d, TEAL, SATIN, emitOf(TEAL, KIND.edge, 0.9));

  // ---- levels
  for (let Lv = 0; Lv < levels; Lv++) {
    const y = levelY(Lv);
    for (const r of levelPlate(Lv)) {
      // solid dark mass under the plate (its front faces are the back walls of the level below)
      if (Lv > 0) p.box(r.x0, 0, r.z0, r.x1, y - TERRACE.slab, r.z1, CHARCOAL, MATTE);
      // dark slab + light-grey walkway on top
      if (Lv > 0) p.box(r.x0, y - TERRACE.slab, r.z0, r.x1, y, r.z1, SLAB_EDGE, SATIN);
      p.box(r.x0, y, r.z0, r.x1, y + 0.012, r.z1, WALK, [0.6, 0.05]);
    }
    // front edges: teal LED strip on the dark slab edge + low glass railing + handrail
    for (const { a, b } of levelFrontEdges(Lv)) {
      const alongX = a[1] === b[1];
      const [x0, z0, x1, z1] = alongX ? [a[0], a[1], b[0], a[1] + 0.02] : [a[0], a[1], a[0] + 0.02, b[1]];
      p.box(x0, y - TERRACE.slab * 0.6, z0, x1, y - TERRACE.slab * 0.45, z1, TEAL, SATIN, emitOf(TEAL, KIND.led, 1.2));
      glass.box(x0, y, z0, x1, y + 0.16, z1, "#cfe7ee", [0.05, 0.1]);
      p.box(x0, y + 0.16, z0 - 0.004, x1, y + 0.175, z1 + 0.004, "#3a3f47", METAL);
    }
    // back-wall facade band (dark wall plane behind the storefront recesses, to the next level floor)
    const X = levelX(Lv),
      Z = levelZ(Lv);
    p.box(X, y, Z - 0.04, F, y + H, Z, CHARCOAL, MATTE);
    p.box(X - 0.04, y, Z, X, y + H, F, CHARCOAL, MATTE);
    // corner pier + end-bay piers (full facade depth)
    p.box(X, y, Z, X + D, y + H, Z + D, CHARCOAL, MATTE);
    // end bays: dark metal staircases up to the next level, against the back walls
    if (Lv < levels - 1) {
      stairsAlong(p, "x", F - TERRACE.endBay + 0.1, F - 0.25, Z + 0.32, y, y + H);
      stairsAlong(p, "z", F - TERRACE.endBay + 0.1, F - 0.25, X + 0.32, y, y + H);
    }
    // activity zones on the open floor of this level
    zonesFor(p, glass, Lv, y, warm);
  }
  // top level's outer back walls a bit taller (the mall's outer wall)
  const top = levels - 1;
  p.box(levelX(top), levelY(top) + H, levelZ(top) - 0.04, F, levelY(top) + H + 0.25, levelZ(top), CHARCOAL, MATTE);
  p.box(levelX(top) - 0.04, levelY(top) + H, levelZ(top), levelX(top), levelY(top) + H + 0.25, F, CHARCOAL, MATTE);
  p.box(levelX(top), levelY(top) + H + 0.18, levelZ(top), F, levelY(top) + H + 0.2, levelZ(top) + 0.02, TEAL, SATIN, emitOf(TEAL, KIND.led, 1.2));

  // ---- TRIBE CENTER: the main plaza in the middle of the ground plate
  plaza(p, glass, warm);
  const kitPlaza = kit ? kitClone(kit, "plaza__center", TERRACE.plazaCentre.x, 0.0, TERRACE.plazaCentre.z) : null;
  if (kitPlaza) {
    kitPlaza.scale.setScalar(1.6);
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
      p.box(a.x + (b.x - a.x) * t - 0.025, -0.16, a.z + (b.z - a.z) * t - 0.025, a.x + (b.x - a.x) * t + 0.025, a.y - 0.03, a.z + (b.z - a.z) * t + 0.025, "#cfd6dc", SATIN);
    }
  }

  const mesh = new THREE.Mesh(p.build(), cityMat);
  mesh.name = "terraces";
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  const glassMat = new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const gmesh = new THREE.Mesh(glass.build(), glassMat);
  gmesh.name = "terrace-glass";
  gmesh.renderOrder = 3;
  group.add(gmesh);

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

/* ------------------------------------------------------------------ zones */
type Z = { x0: number; z0: number; x1: number; z1: number; kind: string };

/** Activity zones per level: level 0 around the plaza; upper levels along each arm's open floor. */
function zonesFor(p: Parts, glass: Parts, Lv: number, y: number, warm: ReturnType<typeof emitOf>) {
  const F = TERRACE.front;
  const D = TERRACE.unitDepth;
  const out: Z[] = [];
  const kinds = ["court", "gym", "arcade", "lounge", "cafe", "turf"];
  if (Lv === 0) {
    // tile the open ground floor around the plaza with zones (walkway gaps of 0.3), like the reference
    const lo = levelX(0) + D + 0.35;
    const loZ = levelZ(0) + D + 0.35;
    const hi = F - 0.35;
    const g = 0.3;
    const fill = (x0: number, z0: number, x1: number, z1: number, n: number, k0: number) => {
      const alongX = x1 - x0 >= z1 - z0;
      const len = (alongX ? x1 - x0 : z1 - z0) - g * (n - 1);
      for (let i = 0; i < n; i++) {
        const s = (alongX ? x0 : z0) + i * (len / n + g);
        const e = s + len / n;
        out.push(alongX ? { x0: s, z0, x1: e, z1, kind: kinds[(k0 + i) % kinds.length] } : { x0, z0: s, x1, z1: e, kind: kinds[(k0 + i) % kinds.length] });
      }
    };
    fill(lo, loZ, PLAZA.x1, PLAZA.z0 - g, 3, 0); // behind the plaza
    fill(lo, PLAZA.z0, PLAZA.x0 - g, hi, 3, 2); // left of the plaza
    fill(PLAZA.x1 + g, loZ, hi, PLAZA.z1, 3, 4); // right of the plaza
    fill(PLAZA.x0, PLAZA.z1 + g, hi, hi, 3, 1); // in front of the plaza
  } else {
    // arm A (along X): open floor between the storefront line (Z + D) and the front edge (Zp)
    const Zs = levelZ(Lv) + D + 0.35;
    const Zp = levelZ(Lv - 1) - 0.3;
    const Xs = levelX(Lv) + D + 0.35;
    const Xp = levelX(Lv - 1) - 0.3;
    const segs = (u0: number, u1: number) => {
      const n = Math.max(1, Math.round((u1 - u0) / 3.2));
      const w = (u1 - u0) / n;
      return Array.from({ length: n }, (_, i) => [u0 + i * w + 0.2, u0 + (i + 1) * w - 0.2] as const);
    };
    if (Zp - Zs > 0.5) segs(Xs, F - TERRACE.endBay).forEach(([a, b], i) => out.push({ x0: a, z0: Zs, x1: b, z1: Zp, kind: kinds[(Lv * 2 + i) % kinds.length] }));
    if (Xp - Xs > 0.5) segs(Zp + 0.6, F - TERRACE.endBay).forEach(([a, b], i) => out.push({ x0: Xs, z0: a, x1: Xp, z1: b, kind: kinds[(Lv * 2 + i + 3) % kinds.length] }));
  }
  for (const z of out) zone(p, glass, z, y, warm);
}

const FLOOR: Record<string, string> = { court: "#2a5bd7", turf: "#2e8b3e", gym: "#5e1a25", arcade: "#b3262d", lounge: "#a87a4d", cafe: "#e9e6df" };

function zone(p: Parts, glass: Parts, z: Z, y: number, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1, kind } = z;
  if (x1 - x0 < 0.4 || z1 - z0 < 0.4) return;
  const top = y + 0.02;
  p.box(x0, y + 0.012, z0, x1, top, z1, FLOOR[kind] ?? "#cccccc", [0.75, 0]);
  // low glass fence on the sides away from the camera only (never in front of a storefront)
  glass.box(x0, top, z0, x1, top + 0.1, z0 + 0.012, "#cfe7ee", [0.05, 0.1]);
  glass.box(x0, top, z0, x0 + 0.012, top + 0.1, z1, "#cfe7ee", [0.05, 0.1]);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const line = (a: number, b: number, c: number, d: number) => p.box(a, top, b, c, top + 0.003, d, "#ffffff", MATTE);
  switch (kind) {
    case "court":
    case "turf": {
      const m = 0.12;
      line(x0 + m, z0 + m, x1 - m, z0 + m + 0.015);
      line(x0 + m, z1 - m - 0.015, x1 - m, z1 - m);
      line(x0 + m, z0 + m, x0 + m + 0.015, z1 - m);
      line(x1 - m - 0.015, z0 + m, x1 - m, z1 - m);
      if (x1 - x0 > z1 - z0) {
        line(cx - 0.008, z0 + m, cx + 0.008, z1 - m);
        p.box(cx - 0.006, top, z0 + m, cx + 0.006, top + 0.11, z1 - m, "#e9ecef", SATIN); // net
      } else {
        line(x0 + m, cz - 0.008, x1 - m, cz + 0.008);
        p.box(x0 + m, top, cz - 0.006, x1 - m, top + 0.11, cz + 0.006, "#e9ecef", SATIN);
      }
      if (kind === "court") {
        // hoops at both ends
        for (const hx of [x0 + 0.2, x1 - 0.2]) {
          p.box(hx - 0.012, top, cz - 0.012, hx + 0.012, top + 0.4, cz + 0.012, "#1d2229", METAL);
          p.box(hx - 0.01, top + 0.34, cz - 0.1, hx + 0.01, top + 0.46, cz + 0.1, "#f4f5f6", SATIN);
        }
      }
      break;
    }
    case "gym": {
      for (let x = x0 + 0.3; x < x1 - 0.15; x += 0.55)
        for (let zz = z0 + 0.35; zz < z1 - 0.2; zz += 0.7) {
          p.box(x - 0.08, top, zz - 0.14, x + 0.08, top + 0.06, zz + 0.14, "#1a1d23", SATIN);
          p.box(x - 0.06, top + 0.06, zz - 0.14, x + 0.06, top + 0.24, zz - 0.11, "#8a939e", METAL);
          p.box(x - 0.07, top + 0.22, zz - 0.16, x + 0.07, top + 0.24, zz - 0.09, "#1a1d23", SATIN);
        }
      break;
    }
    case "arcade": {
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.3) {
        const col = ["#2f6fd6", "#c23b3b", "#f2c06b", "#7c5cff"][Math.round(x * 3.3) & 3];
        p.box(x - 0.1, top, z0 + 0.08, x + 0.1, top + 0.36, z0 + 0.26, "#15171c", SATIN);
        p.box(x - 0.085, top + 0.18, z0 + 0.262, x + 0.085, top + 0.31, z0 + 0.268, col, SATIN, emitOf(col, KIND.led, 1.2));
      }
      for (let zz = z0 + 0.5; zz < z1 - 0.2; zz += 0.34) p.box(x0 + 0.08, top, zz - 0.11, x0 + 0.26, top + 0.42, zz + 0.11, "#e9ecef", SATIN, emitOf("#ffffff", KIND.window, 0.4)); // vending
      break;
    }
    case "lounge": {
      for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.75) {
        p.box(x - 0.22, top, cz - 0.08, x + 0.22, top + 0.08, cz + 0.08, "#3a4352", MATTE);
        p.box(x - 0.22, top + 0.08, cz - 0.08, x + 0.22, top + 0.16, cz - 0.05, "#3a4352", MATTE);
        p.box(x - 0.08, top, cz + 0.16, x + 0.08, top + 0.05, cz + 0.26, "#f4f5f6", SATIN);
      }
      break;
    }
    case "cafe": {
      for (let x = x0 + 0.3; x < x1 - 0.1; x += 0.65)
        for (let zz = z0 + 0.3; zz < z1 - 0.15; zz += 0.65) {
          p.geo(new THREE.CylinderGeometry(0.08, 0.08, 0.012, 14), T(x, top + 0.09, zz), "#1d2229", SATIN);
          p.geo(new THREE.CylinderGeometry(0.01, 0.01, 0.09, 6), T(x, top + 0.045, zz), "#9aa3ad", METAL);
          p.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 10), T(x + 0.11, top + 0.025, zz), "#c23b3b", MATTE);
          p.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 10), T(x - 0.11, top + 0.025, zz), "#c23b3b", MATTE);
        }
      p.box(x0 + 0.05, top, z0 + 0.05, x0 + 0.1, top + 0.22, z0 + 0.1, "#fff3d2", SATIN, warm);
      break;
    }
  }
}

/* ------------------------------------------------------------------ plaza */
function plaza(p: Parts, glass: Parts, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1 } = PLAZA;
  const c = TERRACE.plazaCentre;
  p.box(x0, 0.012, z0, x1, 0.026, z1, "#d9dcdf", [0.25, 0.1]);
  const g = emitOf(GOLD, KIND.edge, 0.9);
  p.box(x0, 0.026, z0, x1, 0.03, z0 + 0.04, GOLD, SATIN, g);
  p.box(x0, 0.026, z1 - 0.04, x1, 0.03, z1, GOLD, SATIN, g);
  p.box(x0, 0.026, z0, x0 + 0.04, 0.03, z1, GOLD, SATIN, g);
  p.box(x1 - 0.04, 0.026, z0, x1, 0.03, z1, GOLD, SATIN, g);
  // event stage + LED wall at the back corner of the plaza, facing the camera diagonal
  // stage on the left side of the plaza (faces +X), so it never hides the arch
  const sx = x0 + 0.45;
  const sz = z0 + 1.7;
  p.box(sx - 0.4, 0.026, sz - 1.1, sx + 0.4, 0.14, sz + 1.1, "#2b313a", SATIN);
  p.box(sx + 0.38, 0.14, sz - 1.1, sx + 0.4, 0.15, sz + 1.1, GOLD, SATIN, emitOf(GOLD, KIND.led, 1.6));
  p.box(sx - 0.42, 0.14, sz - 1.0, sx - 0.34, 0.95, sz + 1.0, "#10151d", SATIN);
  p.box(sx - 0.339, 0.2, sz - 0.92, sx - 0.333, 0.9, sz + 0.92, "#1a3a4a", [0.2, 0.1], emitOf(TEAL, KIND.led, 0.9));
  // seating islands + planters
  for (const [cx, cz] of [
    [x1 - 0.7, c.z],
    [c.x, z1 - 0.7],
    [x1 - 0.8, z1 - 0.8],
  ]) {
    p.box(cx - 0.32, 0.026, cz - 0.09, cx + 0.32, 0.09, cz + 0.09, "#b48a63", MATTE);
    p.geo(new THREE.CylinderGeometry(0.11, 0.1, 0.12, 14), T(cx, 0.09, cz + 0.26), "#f4f5f6", MATTE);
    p.geo(new THREE.IcosahedronGeometry(0.14, 1), T(cx, 0.26, cz + 0.26), "#5fae58", [0.8, 0]);
  }
  // warm uplights around the plaza edge
  for (let t = 0.4; t < x1 - x0; t += 0.9) {
    p.box(x0 + t - 0.03, 0.026, z1 - 0.1, x0 + t + 0.03, 0.06, z1 - 0.05, "#fff3d2", SATIN, warm);
    p.box(x1 - 0.1, 0.026, z0 + t - 0.03, x1 - 0.05, 0.06, z0 + t + 0.03, "#fff3d2", SATIN, warm);
  }
  void glass;
}

function archFallback(p: Parts) {
  const c = TERRACE.plazaCentre;
  const arch = new THREE.TorusGeometry(0.9, 0.08, 12, 48, Math.PI);
  arch.rotateY(Math.PI / 4);
  p.geo(arch, T(c.x, 0.05, c.z), "#e2b25a", [0.25, 1], emitOf(GOLD, KIND.edge, 0.6));
  p.geo(new THREE.CylinderGeometry(0.6, 0.64, 0.08, 40), T(c.x, 0.05, c.z), "#d9d4c9", MATTE);
  p.geo(new THREE.CylinderGeometry(0.55, 0.55, 0.02, 40), T(c.x, 0.09, c.z), "#3b7f8f", [0.1, 0.3], emitOf(TEAL, KIND.edge, 0.5));
}

/** Dark metal straight flight against a back wall: runs along X (or Z) from u0 to u1, rising y0 -> y1. */
function stairsAlong(p: Parts, axis: "x" | "z", u0: number, u1: number, w: number, y0: number, y1: number) {
  const n = 12;
  const half = 0.18;
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n;
    const b = u0 + ((u1 - u0) * (i + 1)) / n;
    const top = y0 + ((y1 - y0) * (i + 1)) / n;
    if (axis === "x") p.box(a, top - 0.03, w - half, b, top, w + half, "#2a2e35", METAL);
    else p.box(w - half, top - 0.03, a, w + half, top, b, "#2a2e35", METAL);
  }
  // stringers + handrail
  const len = Math.hypot(u1 - u0, y1 - y0);
  const ang = Math.atan2(y1 - y0, u1 - u0);
  for (const off of [-half, half]) {
    const g = new THREE.BoxGeometry(len, 0.05, 0.02);
    g.rotateZ(ang);
    if (axis === "z") g.rotateY(-Math.PI / 2);
    const mx = axis === "x" ? (u0 + u1) / 2 : w + off;
    const mz = axis === "x" ? w + off : (u0 + u1) / 2;
    p.geo(g, T(mx, (y0 + y1) / 2 - 0.03, mz), "#1d2026", METAL);
    const r = new THREE.BoxGeometry(len, 0.015, 0.015);
    r.rotateZ(ang);
    if (axis === "z") r.rotateY(-Math.PI / 2);
    p.geo(r, T(mx, (y0 + y1) / 2 + 0.2, mz), "#1d2026", METAL);
  }
  // top landing
  if (axis === "x") p.box(u1, y1 - 0.03, w - half, u1 + 0.25, y1, w + half, "#2a2e35", METAL);
  else p.box(w - half, y1 - 0.03, u1, w + half, y1, u1 + 0.25, "#2a2e35", METAL);
}
