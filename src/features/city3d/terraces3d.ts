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
const WALK = "#7a838e"; // light grey walkways (reference)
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
  p.box(land.x0, -0.16, land.z0, land.x1 + 1, 0, land.z1 + 1, "#646d78", MATTE);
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
      railing(p, glass, a[0], a[1], b[0], b[1], y, 0.18);
    }
    // back-wall facade band (dark wall plane behind the storefront recesses, to the next level floor)
    const X = levelX(Lv),
      Z = levelZ(Lv);
    p.box(X, y, Z - 0.04, F, y + H, Z, CHARCOAL, MATTE);
    p.box(X - 0.04, y, Z, X, y + H, F, CHARCOAL, MATTE);
    // corner: glass lift core (dark frame, lit shaft, lift car) instead of a solid pier
    {
      const f = 0.06;
      for (const [px, pz] of [
        [X + D - f, Z + D - f],
        [X + D - f, Z],
        [X, Z + D - f],
      ])
        p.box(px, y, pz, px + f, y + H, pz + f, SLAB_EDGE, METAL);
      p.box(X, y + H - 0.12, Z, X + D, y + H, Z + D, SLAB_EDGE, METAL);
      p.box(X + 0.05, y, Z + 0.05, X + D - 0.05, y + 0.012, Z + D - 0.05, "#e9e6df", MATTE);
      p.box(X + 0.18, y + 0.06, Z + 0.18, X + D - 0.18, y + H - 0.25, Z + 0.24, "#cfd6dc", SATIN, emitOf("#eaf6ff", KIND.window, 0.6));
      p.box(X + 0.18, y + 0.06, Z + 0.18, X + 0.24, y + H - 0.25, Z + D - 0.18, "#cfd6dc", SATIN, emitOf("#eaf6ff", KIND.window, 0.6));
      const ly = y + 0.05 + ((Lv * 0.37) % 1) * (H - 0.9);
      p.box(X + 0.35, ly, Z + 0.35, X + D - 0.3, ly + 0.55, Z + D - 0.3, "#3a4352", METAL);
      p.box(X + 0.4, ly + 0.05, Z + D - 0.301, X + D - 0.35, ly + 0.5, Z + D - 0.295, "#fff3d2", SATIN, warm);
      glass.box(X + D - 0.02, y + 0.02, Z, X + D, y + H - 0.12, Z + D, "#cfe7ee", [0.05, 0.1]);
      glass.box(X, y + 0.02, Z + D - 0.02, X + D, y + H - 0.12, Z + D, "#cfe7ee", [0.05, 0.1]);
    }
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
    kitPlaza.scale.setScalar(1.25);
    kitPlaza.position.y = 0.1;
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

/** ~6 unique, densely dressed zones: level 0 arcade + gym around the plaza, one zone per arm above. */
function zonesFor(p: Parts, glass: Parts, Lv: number, y: number, warm: ReturnType<typeof emitOf>) {
  const F = TERRACE.front;
  const D = TERRACE.unitDepth;
  const out: Z[] = [];
  if (Lv === 0) {
    const lo = levelX(0) + D + 0.3;
    const loZ = levelZ(0) + D + 0.3;
    out.push({ x0: PLAZA.x0, z0: loZ, x1: F - 0.3, z1: PLAZA.z0 - 0.25, kind: "arcade" });
    out.push({ x0: lo, z0: PLAZA.z0, x1: PLAZA.x0 - 0.25, z1: F - 0.3, kind: "gym" });
  } else {
    const perLevel: [string, string][] = [
      ["court", "cafe"],
      ["lounge", "turf"],
      ["gym", "arcade"],
      ["cafe", "court"],
    ];
    const [ka, kb] = perLevel[(Lv - 1) % perLevel.length];
    const Zs = levelZ(Lv) + D + 0.3;
    const Zp = levelZ(Lv - 1) - 0.3;
    const Xs = levelX(Lv) + D + 0.3;
    const Xp = levelX(Lv - 1) - 0.3;
    const endA = F - TERRACE.endBay - 0.2;
    if (Zp - Zs > 0.6) out.push({ x0: Math.max(Xs, levelX(Lv - 1) + 0.3), z0: Zs, x1: endA, z1: Zp, kind: ka });
    if (Xp - Xs > 0.6) out.push({ x0: Xs, z0: Math.max(Zs, levelZ(Lv - 1) + 0.3), x1: Xp, z1: endA, kind: kb });
  }
  for (const z of out) zone(p, glass, z, y, warm);
}

const FLOOR: Record<string, string> = { court: "#2a5bd7", turf: "#2e8b3e", gym: "#5e1a25", arcade: "#b3262d", lounge: "#8a5a3c", cafe: "#b48a63" };
const DARK = "#1b1e24";

/** Low glass railing on dark posts along a segment (x0,z0)-(x1,z1) at floor height y. */
function railing(p: Parts, glass: Parts, x0: number, z0: number, x1: number, z1: number, y: number, h = 0.14) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 0.45));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    p.box(x - 0.012, y, z - 0.012, x + 0.012, y + h + 0.015, z + 0.012, DARK, METAL);
  }
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  glass.box(Math.min(x0, x1), y + 0.02, Math.min(z0, z1) - (alongX ? 0.004 : 0), Math.max(x0, x1) + (alongX ? 0 : 0.004), y + h, Math.max(z0, z1) + (alongX ? 0.004 : 0), "#cfe7ee", [0.05, 0.1]);
  p.box(Math.min(x0, x1) - 0.006, y + h, Math.min(z0, z1) - 0.006, Math.max(x0, x1) + 0.006, y + h + 0.014, Math.max(z0, z1) + 0.006, DARK, METAL);
}

function zone(p: Parts, glass: Parts, z: Z, y: number, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1, kind } = z;
  if (x1 - x0 < 0.5 || z1 - z0 < 0.5) return;
  const top = y + 0.022;
  p.box(x0, y + 0.012, z0, x1, top, z1, FLOOR[kind] ?? "#cccccc", [0.75, 0]);
  // glass railings on dark posts on the two far sides (never between the camera and a storefront)
  railing(p, glass, x0, z0, x1, z0, top);
  railing(p, glass, x0, z0, x0, z1, top);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const alongX = x1 - x0 >= z1 - z0;
  const line = (a: number, b: number, c: number, d: number) => p.box(a, top, b, c, top + 0.003, d, "#ffffff", MATTE);
  switch (kind) {
    case "court":
    case "turf": {
      const m = 0.14;
      line(x0 + m, z0 + m, x1 - m, z0 + m + 0.018);
      line(x0 + m, z1 - m - 0.018, x1 - m, z1 - m);
      line(x0 + m, z0 + m, x0 + m + 0.018, z1 - m);
      line(x1 - m - 0.018, z0 + m, x1 - m, z1 - m);
      if (alongX) line(cx - 0.009, z0 + m, cx + 0.009, z1 - m);
      else line(x0 + m, cz - 0.009, x1 - m, cz + 0.009);
      // net with posts
      if (alongX) {
        p.box(cx - 0.008, top, z0 + m, cx + 0.008, top + 0.16, z1 - m, "#e9ecef", SATIN);
        for (const zz of [z0 + m, z1 - m]) p.box(cx - 0.02, top, zz - 0.02, cx + 0.02, top + 0.2, zz + 0.02, DARK, METAL);
      } else {
        p.box(x0 + m, top, cz - 0.008, x1 - m, top + 0.16, cz + 0.008, "#e9ecef", SATIN);
        for (const xx of [x0 + m, x1 - m]) p.box(xx - 0.02, top, cz - 0.02, xx + 0.02, top + 0.2, cz + 0.02, DARK, METAL);
      }
      if (kind === "court") {
        // hoops at both ends (backboards)
        const ends = alongX ? [[x0 + 0.12, cz], [x1 - 0.12, cz]] : [[cx, z0 + 0.12], [cx, z1 - 0.12]];
        for (const [hx, hz] of ends) {
          p.box(hx - 0.02, top, hz - 0.02, hx + 0.02, top + 0.62, hz + 0.02, DARK, METAL);
          if (alongX) p.box(hx - 0.012, top + 0.5, hz - 0.15, hx + 0.012, top + 0.7, hz + 0.15, "#f4f5f6", SATIN);
          else p.box(hx - 0.15, top + 0.5, hz - 0.012, hx + 0.15, top + 0.7, hz + 0.012, "#f4f5f6", SATIN);
          p.box(hx - 0.05, top + 0.52, hz - 0.05, hx + 0.05, top + 0.53, hz + 0.05, "#f2852a", SATIN);
        }
      } else {
        // goals at both ends
        const ends = alongX ? [[x0 + 0.1, cz], [x1 - 0.1, cz]] : [[cx, z0 + 0.1], [cx, z1 - 0.1]];
        for (const [gx, gz] of ends) {
          if (alongX) {
            p.box(gx - 0.012, top, gz - 0.25, gx + 0.012, top + 0.22, gz - 0.22, "#f4f5f6", SATIN);
            p.box(gx - 0.012, top, gz + 0.22, gx + 0.012, top + 0.22, gz + 0.25, "#f4f5f6", SATIN);
            p.box(gx - 0.012, top + 0.2, gz - 0.25, gx + 0.012, top + 0.23, gz + 0.25, "#f4f5f6", SATIN);
          } else {
            p.box(gx - 0.25, top, gz - 0.012, gx - 0.22, top + 0.22, gz + 0.012, "#f4f5f6", SATIN);
            p.box(gx + 0.22, top, gz - 0.012, gx + 0.25, top + 0.22, gz + 0.012, "#f4f5f6", SATIN);
            p.box(gx - 0.25, top + 0.2, gz - 0.012, gx + 0.25, top + 0.23, gz + 0.012, "#f4f5f6", SATIN);
          }
        }
      }
      break;
    }
    case "gym": {
      // racks along the far edge + rows of machines (treadmills / benches) on dark red
      const n = Math.floor(((alongX ? x1 - x0 : z1 - z0) - 0.2) / 0.32);
      for (let i = 0; i < n; i++) {
        const u = (alongX ? x0 : z0) + 0.2 + i * 0.32;
        // treadmill: deck + console
        const [ax, az] = alongX ? [u, z0 + 0.35] : [x0 + 0.35, u];
        p.box(ax - 0.07, top, az - 0.13, ax + 0.07, top + 0.05, az + 0.13, DARK, SATIN);
        if (alongX) p.box(ax - 0.06, top + 0.05, az - 0.15, ax + 0.06, top + 0.25, az - 0.12, "#8a939e", METAL);
        else p.box(ax - 0.15, top + 0.05, az - 0.06, ax - 0.12, top + 0.25, az + 0.06, "#8a939e", METAL);
        // bench + barbell row
        const [bx, bz] = alongX ? [u, z1 - 0.35] : [x1 - 0.35, u];
        p.box(bx - 0.05, top, bz - 0.1, bx + 0.05, top + 0.07, bz + 0.1, "#2b2f36", SATIN);
        if (alongX) p.box(bx - 0.13, top + 0.16, bz - 0.005, bx + 0.13, top + 0.17, bz + 0.005, "#c9ced4", METAL);
        else p.box(bx - 0.005, top + 0.16, bz - 0.13, bx + 0.005, top + 0.17, bz + 0.13, "#c9ced4", METAL);
      }
      // dumbbell rack + mirror strip on the far side
      if (alongX) p.box(x0 + 0.1, top, z0 + 0.04, x1 - 0.1, top + 0.18, z0 + 0.1, "#2b2f36", METAL);
      else p.box(x0 + 0.04, top, z0 + 0.1, x0 + 0.1, top + 0.18, z1 - 0.1, "#2b2f36", METAL);
      break;
    }
    case "arcade": {
      // a line of cabinets along the far edge (lit screens) + vending machines at one end + air-hockey tables
      const L0 = alongX ? x0 + 0.15 : z0 + 0.15;
      const L1 = alongX ? x1 - 0.6 : z1 - 0.6;
      const cols = ["#2a5bd7", "#b3262d", "#f2c06b", "#7c5cff", "#3dba63"];
      let i = 0;
      for (let u = L0; u < L1; u += 0.24, i++) {
        const col = cols[i % cols.length];
        if (alongX) {
          p.box(u, top, z0 + 0.06, u + 0.2, top + 0.42, z0 + 0.24, col, SATIN);
          p.box(u + 0.02, top + 0.22, z0 + 0.241, u + 0.18, top + 0.36, z0 + 0.246, "#ffffff", SATIN, emitOf(col, KIND.led, 1.4));
        } else {
          p.box(x0 + 0.06, top, u, x0 + 0.24, top + 0.42, u + 0.2, col, SATIN);
          p.box(x0 + 0.241, top + 0.22, u + 0.02, x0 + 0.246, top + 0.36, u + 0.18, "#ffffff", SATIN, emitOf(col, KIND.led, 1.4));
        }
      }
      // vending machines (dark bodies, lit fronts)
      for (let k = 0; k < 2; k++) {
        const u = L1 + 0.05 + k * 0.26;
        if (alongX) {
          p.box(u, top, z0 + 0.06, u + 0.22, top + 0.5, z0 + 0.26, "#262a31", SATIN);
          p.box(u + 0.02, top + 0.06, z0 + 0.261, u + 0.2, top + 0.46, z0 + 0.266, "#ffe8c2", SATIN, emitOf("#ffe8c2", KIND.window, 1.2));
        } else {
          p.box(x0 + 0.06, top, u, x0 + 0.26, top + 0.5, u + 0.22, "#262a31", SATIN);
          p.box(x0 + 0.261, top + 0.06, u + 0.02, x0 + 0.266, top + 0.46, u + 0.2, "#ffe8c2", SATIN, emitOf("#ffe8c2", KIND.window, 1.2));
        }
      }
      // air hockey / pinball tables in the middle
      for (let u = (alongX ? x0 : z0) + 0.4; u < (alongX ? x1 : z1) - 0.3; u += 0.6) {
        const [tx, tz] = alongX ? [u, cz + 0.12] : [cx + 0.12, u];
        p.box(tx - 0.16, top, tz - 0.09, tx + 0.16, top + 0.16, tz + 0.09, "#1d2229", SATIN);
        p.box(tx - 0.15, top + 0.16, tz - 0.08, tx + 0.15, top + 0.165, tz + 0.08, "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 0.8));
      }
      break;
    }
    case "lounge": {
      // rugs with sofa pairs + coffee tables + plants
      for (let u = (alongX ? x0 : z0) + 0.5; u < (alongX ? x1 : z1) - 0.3; u += 1.0) {
        const [rx, rz] = alongX ? [u, cz] : [cx, u];
        p.box(rx - 0.34, top, rz - 0.3, rx + 0.34, top + 0.006, rz + 0.3, "#e9e3d6", MATTE);
        for (const s of [-1, 1]) {
          const [sx, sz] = alongX ? [rx, rz + s * 0.22] : [rx + s * 0.22, rz];
          if (alongX) {
            p.box(sx - 0.26, top, sz - 0.07, sx + 0.26, top + 0.09, sz + 0.07, "#3a4352", MATTE);
            p.box(sx - 0.26, top + 0.09, sz + s * 0.05 - 0.02, sx + 0.26, top + 0.18, sz + s * 0.05 + 0.02, "#3a4352", MATTE);
          } else {
            p.box(sx - 0.07, top, sz - 0.26, sx + 0.07, top + 0.09, sz + 0.26, "#3a4352", MATTE);
            p.box(sx + s * 0.05 - 0.02, top + 0.09, sz - 0.26, sx + s * 0.05 + 0.02, top + 0.18, sz + 0.26, "#3a4352", MATTE);
          }
        }
        p.box(rx - 0.1, top, rz - 0.07, rx + 0.1, top + 0.06, rz + 0.07, "#f4f5f6", SATIN);
        p.geo(new THREE.CylinderGeometry(0.06, 0.05, 0.08, 10), T(rx + (alongX ? 0.38 : 0), top + 0.04, rz + (alongX ? 0 : 0.38)), "#f4f5f6", MATTE);
        p.geo(new THREE.IcosahedronGeometry(0.1, 1), T(rx + (alongX ? 0.38 : 0), top + 0.18, rz + (alongX ? 0 : 0.38)), "#5fae58", [0.8, 0]);
      }
      break;
    }
    case "cafe": {
      // counter along the far edge + tables with chairs
      if (alongX) p.box(x0 + 0.15, top, z0 + 0.08, x0 + 1.1, top + 0.2, z0 + 0.28, "#262a31", SATIN);
      else p.box(x0 + 0.08, top, z0 + 0.15, x0 + 0.28, top + 0.2, z0 + 1.1, "#262a31", SATIN);
      p.box(x0 + 0.17, top + 0.2, z0 + 0.1, x0 + 0.3, top + 0.24, z0 + 0.3, "#fff3d2", SATIN, warm);
      for (let a = (alongX ? x0 : z0) + 1.35; a < (alongX ? x1 : z1) - 0.2; a += 0.75)
        for (let b = (alongX ? z0 : x0) + 0.4; b < (alongX ? z1 : x1) - 0.2; b += 0.7) {
          const [tx, tz] = alongX ? [a, b] : [b, a];
          p.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14), T(tx, top + 0.11, tz), "#f4f5f6", SATIN);
          p.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6), T(tx, top + 0.055, tz), "#2b2f36", METAL);
          for (const [dx, dz] of [
            [0.14, 0],
            [-0.14, 0],
          ]) {
            p.box(tx + dx - 0.04, top, tz + dz - 0.04, tx + dx + 0.04, top + 0.07, tz + dz + 0.04, "#b3262d", MATTE);
            p.box(tx + dx + Math.sign(dx) * 0.03 - 0.01, top + 0.07, tz - 0.04, tx + dx + Math.sign(dx) * 0.03 + 0.01, top + 0.14, tz + 0.04, "#b3262d", MATTE);
          }
        }
      break;
    }
  }
}

/* ------------------------------------------------------------------ plaza */
function plaza(p: Parts, glass: Parts, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1 } = PLAZA;
  const c = TERRACE.plazaCentre;
  // raised, light-floored dais with a gold edge
  p.box(x0, 0.012, z0, x1, 0.1, z1, "#b4bac2", [0.25, 0.1]);
  const g = emitOf(GOLD, KIND.edge, 1.0);
  p.box(x0, 0.1, z1 - 0.05, x1, 0.104, z1, GOLD, SATIN, g);
  p.box(x1 - 0.05, 0.1, z0, x1, 0.104, z1, GOLD, SATIN, g);
  p.box(x0, 0.1, z0, x1, 0.104, z0 + 0.05, GOLD, SATIN, g);
  p.box(x0, 0.1, z0, x0 + 0.05, 0.104, z1, GOLD, SATIN, g);
  // event stage at the back corner, LED wall turned to face the camera
  const sc = { x: x0 + 0.75, z: z0 + 0.75 };
  const stage = new THREE.BoxGeometry(1.7, 0.12, 0.7);
  stage.rotateY(Math.PI / 4);
  p.geo(stage, T(sc.x, 0.16, sc.z), "#2b313a", SATIN);
  const wall = new THREE.BoxGeometry(1.7, 1.25, 0.07);
  wall.rotateY(Math.PI / 4);
  p.geo(wall, T(sc.x - 0.2, 0.84, sc.z - 0.2), "#10151d", SATIN);
  const scr = new THREE.PlaneGeometry(1.56, 0.86);
  scr.rotateY(Math.PI / 4);
  p.geo(scr, T(sc.x - 0.16, 1.0, sc.z - 0.16), "#123040", [0.2, 0.1], emitOf("#2f7f8a", KIND.led, 0.4));
  // planters + seating around the dais
  for (const [px, pz] of [
    [x1 - 0.35, z0 + 0.35],
    [x0 + 0.35, z1 - 0.35],
    [x1 - 0.35, z1 - 0.35],
  ]) {
    p.geo(new THREE.CylinderGeometry(0.16, 0.14, 0.16, 16), T(px, 0.18, pz), "#f4f5f6", MATTE);
    p.geo(new THREE.IcosahedronGeometry(0.2, 1), T(px, 0.42, pz), "#5fae58", [0.8, 0]);
  }
  for (const [bx, bz, along] of [
    [c.x, z1 - 0.35, true],
    [x1 - 0.35, c.z, false],
  ] as const) {
    if (along) p.box(bx - 0.4, 0.1, bz - 0.08, bx + 0.4, 0.17, bz + 0.08, "#b48a63", MATTE);
    else p.box(bx - 0.08, 0.1, bz - 0.4, bx + 0.08, 0.17, bz + 0.4, "#b48a63", MATTE);
  }
  for (let t = 0.3; t < x1 - x0; t += 0.6) {
    p.box(x0 + t - 0.025, 0.1, z1 - 0.12, x0 + t + 0.025, 0.14, z1 - 0.08, "#fff3d2", SATIN, warm);
    p.box(x1 - 0.12, 0.1, z0 + t - 0.025, x1 - 0.08, 0.14, z0 + t + 0.025, "#fff3d2", SATIN, warm);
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
