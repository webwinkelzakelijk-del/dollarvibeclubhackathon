import * as THREE from "three";
import { ESCALATORS, MALL, floorOf, floorY, isBackHalf, ringOf, unitFootprint, cellToSlot, type mallBounds } from "@/lib/mall";
import { Builder } from "./builder";
import { TEXEL, type MallKit } from "./kit";

/**
 * The mall SHELL (all procedural): Tribe Center main plaza in the atrium (gold arch, fountain,
 * event stage + LED wall, seating islands, planters, kiosk ring), the terraced galleries (slabs,
 * terrace walls, columns, glass + steel railings on the walkway edges), escalators, the skylight
 * frame. Built as one merged group PER FLOOR so levels can be ghosted (float through levels).
 */
export type ShellFloors = Map<number, THREE.Group>;

const FH = MALL.floorHeight;

export function buildShell(kit: MallKit, b: ReturnType<typeof mallBounds>): { floors: ShellFloors; plazaSign: THREE.Mesh } {
  const per = new Map<number, Builder>();
  const B = (f: number) => {
    let x = per.get(f);
    if (!x) per.set(f, (x = new Builder()));
    return x;
  };
  const m = (n: string) => kit.material(n);

  // ---- ground slab over the whole mall + base edge
  B(0).box(b.x0, -0.08, b.z0, b.x1 + 1, 0, b.z1 + 1, m("floorDark"));
  B(0).box(b.x0 - 0.04, -0.3, b.z0 - 0.04, b.x1 + 1.04, -0.08, b.z1 + 1.04, m("navy"));

  // ---- terraced galleries: for every back-half cell with floor > 0
  for (let x = b.x0; x <= b.x1; x++)
    for (let z = b.z0; z <= b.z1; z++) {
      const f = floorOf(x, z);
      if (f <= 0) continue;
      const slot = cellToSlot(x, z);
      // terrace mass below this storey (back-of-house), faced in light wall material
      B(f - 1).box(x + 0.02, 0, z + 0.02, x + 0.98, floorY(f) - MALL.slab, z + 0.98, m("wallDark"));
      // the floor slab of this storey
      B(f).box(x, floorY(f) - MALL.slab, z, x + 1, floorY(f), z + 1, m("floor"));
      // walkway: lighter deck + glass railing on its atrium edge
      const fp = unitFootprint(slot);
      const w = fp.walkway;
      B(f).box(w.x0, floorY(f), w.z0, w.x1, floorY(f) + 0.008, w.z1, m("deck"));
      railing(B(f), kit, slot.facing, w, floorY(f), ringOf(x, z));
      // columns at the cell's atrium-side corners
      for (const [cx, cz] of edgeCorners(slot.facing, x, z)) B(Math.max(0, f - 1)).box(cx - 0.03, 0, cz - 0.03, cx + 0.03, floorY(f), cz + 0.03, m("steel"));
    }
  // ground-floor walkways around the plaza ring
  for (let x = b.x0; x <= b.x1; x++)
    for (let z = b.z0; z <= b.z1; z++) {
      if (floorOf(x, z) !== 0 || ringOf(x, z) === 0) continue;
      const fp = unitFootprint(cellToSlot(x, z));
      const w = fp.walkway;
      B(0).box(w.x0, 0, w.z0, w.x1, 0.006, w.z1, m("deck"));
    }

  // ---- escalators (inclined treads + glass sides + handrail)
  for (const e of ESCALATORS) {
    const a = new THREE.Vector3(e.from[0] + 0.5, floorY(e.floor - 1), e.from[1] + 0.5);
    const t = new THREE.Vector3(e.to[0] + 0.5, floorY(e.floor), e.to[1] + 0.5);
    if (!isBackHalf(e.to[0], e.to[1]) || floorOf(e.to[0], e.to[1]) < e.floor) continue;
    escalator(B(e.floor - 1), kit, a, t);
  }

  // ---- TRIBE CENTER: the main plaza (atrium 2x2)
  const P = B(0);
  const ax = MALL.atrium;
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const x0 = ax.x0 + i * 0.25;
      const z0 = ax.z0 + j * 0.25;
      P.box(x0, 0, z0, x0 + 0.25, 0.012, z0 + 0.25, m((i + j) % 2 ? "floor" : "tile"));
    }
  // gold edge inlay around the plaza
  P.box(ax.x0, 0.012, ax.z0, ax.x1, 0.02, ax.z0 + 0.03, m("goldGlow"));
  P.box(ax.x0, 0.012, ax.z1 - 0.03, ax.x1, 0.02, ax.z1, m("goldGlow"));
  P.box(ax.x0, 0.012, ax.z0, ax.x0 + 0.03, 0.02, ax.z1, m("goldGlow"));
  P.box(ax.x1 - 0.03, 0.012, ax.z0, ax.x1, 0.02, ax.z1, m("goldGlow"));
  // fountain
  P.cyl(1, 0.012, 1, 0.3, 0.07, m("slate"), 20);
  P.cyl(1, 0.06, 1, 0.26, 0.02, m("water"), 20);
  P.cyl(1, 0.012, 1, 0.05, 0.22, m("offwhite"), 8);
  P.cyl(1, 0.22, 1, 0.09, 0.03, m("tealGlow"), 10);
  // golden arch (the logo landmark): half torus over the fountain, along the X+Z diagonal
  const arch = new THREE.TorusGeometry(0.42, 0.05, 8, 24, Math.PI);
  arch.rotateY(Math.PI / 4);
  arch.translate(1, 0.08, 1);
  P.add(arch, m("goldGlow"));
  for (const s of [-1, 1]) P.box(1 + (s * 0.42) / Math.SQRT2 - 0.07, 0.012, 1 - (s * 0.42) / Math.SQRT2 - 0.07, 1 + (s * 0.42) / Math.SQRT2 + 0.07, 0.1, 1 - (s * 0.42) / Math.SQRT2 + 0.07, m("offwhite"));
  // event stage + LED wall at the back corner of the plaza (faces the camera)
  P.box(0.08, 0.012, 0.08, 0.62, 0.06, 0.62, m("navy"));
  const wall = new THREE.BoxGeometry(0.62, 0.36, 0.04);
  wall.rotateY(Math.PI / 4);
  wall.translate(0.24, 0.06 + 0.18, 0.24);
  P.add(wall, m("navy"));
  // seating islands + planters + kiosk ring
  for (const [x, z] of [
    [1.62, 0.45],
    [0.45, 1.62],
  ]) {
    P.box(x - 0.16, 0.012, z - 0.05, x + 0.16, 0.05, z + 0.05, m("wood"));
    P.cyl(x, 0.012, z + (x > 1 ? -0.16 : 0.16), 0.07, 0.06, m("offwhite"), 10);
    P.cyl(x, 0.07, z + (x > 1 ? -0.16 : 0.16), 0.06, 0.14, m("plant"), 6, 0.0);
  }
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 0.15 + (i / 6) * Math.PI * 0.7 + Math.PI;
    const kx = 1 + Math.cos(a) * -0.78;
    const kz = 1 + Math.sin(a) * -0.78;
    if (kx < 0.7 && kz < 0.7) continue; // keep the stage corner clear
    P.box(kx - 0.05, 0.012, kz - 0.05, kx + 0.05, 0.09, kz + 0.05, m("offwhite"));
    P.box(kx - 0.065, 0.09, kz - 0.065, kx + 0.065, 0.11, kz + 0.065, m(i % 2 ? "goldGlow" : "tealGlow"));
  }
  for (const [x, z] of [
    [0.12, 1.88],
    [1.88, 0.12],
    [1.88, 1.88],
  ]) {
    P.cyl(x, 0.012, z, 0.08, 0.07, m("offwhite"), 10);
    P.cyl(x, 0.08, z, 0.08, 0.22, m("plantDark"), 6, 0.0);
  }

  // ---- skylight frame above the atrium (beams only: cutaway)
  const top = floorY(Math.max(2, b.maxFloor)) + 0.75;
  const S = B(Math.max(2, b.maxFloor));
  for (let i = 0; i <= 4; i++) {
    S.box(ax.x0 - 0.2, top, ax.z0 - 0.2 + i * 0.6, ax.x1 + 0.2, top + 0.03, ax.z0 - 0.17 + i * 0.6, m("steel"));
  }
  S.box(ax.x0 - 0.2, top, ax.z0 - 0.2, ax.x0 - 0.17, top + 0.03, ax.z1 + 0.2, m("steel"));
  S.box(ax.x1 + 0.17, top, ax.z0 - 0.2, ax.x1 + 0.2, top + 0.03, ax.z1 + 0.2, m("steel"));

  const floors: ShellFloors = new Map();
  for (const [f, bld] of per) floors.set(f, bld.build(`shell-f${f}`));

  // LED wall text (pixel font), on the stage wall, facing the camera
  const txt = kit.pixelText("TRIBE CENTER", { fg: "#72C6BD", bg: "#10151D", px: 7 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(txt.width * TEXEL.x, txt.height * TEXEL.y), new THREE.MeshBasicMaterial({ map: txt.texture as THREE.Texture, toneMapped: false }));
  sign.position.set(0.24 + 0.025, 0.3, 0.24 + 0.025);
  sign.rotation.y = Math.PI / 4;
  sign.name = "plaza-led";
  floors.get(0)!.add(sign);
  return { floors, plazaSign: sign };
}

function edgeCorners(facing: string, x: number, z: number): [number, number][] {
  switch (facing) {
    case "+x":
      return [
        [x + 1, z],
        [x + 1, z + 1],
      ];
    case "-x":
      return [
        [x, z],
        [x, z + 1],
      ];
    case "+z":
      return [
        [x, z + 1],
        [x + 1, z + 1],
      ];
    default:
      return [
        [x, z],
        [x + 1, z],
      ];
  }
}

function railing(B: Builder, kit: MallKit, facing: string, w: { x0: number; z0: number; x1: number; z1: number }, y: number, ring: number) {
  void ring;
  const h = 0.11;
  const t = 0.012;
  let x0 = w.x0,
    x1 = w.x1,
    z0 = w.z0,
    z1 = w.z1;
  if (facing === "+x") x0 = x1 - t;
  else if (facing === "-x") x1 = x0 + t;
  else if (facing === "+z") z0 = z1 - t;
  else z1 = z0 + t;
  B.box(x0, y, z0, x1, y + h, z1, kit.material("glass"));
  B.box(x0, y + h, z0, x1, y + h + 0.012, z1, kit.material("steel"));
}

function escalator(B: Builder, kit: MallKit, a: THREE.Vector3, b: THREE.Vector3) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
  const pitch = Math.asin(d.y / len);
  const mk = (w: number, h: number, off: number, mat: THREE.Material) => {
    const g = new THREE.BoxGeometry(len, h, w);
    const m = new THREE.Matrix4().makeTranslation(mid.x, mid.y + off, mid.z).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationZ(pitch));
    B.add(g, mat, m);
  };
  mk(0.16, 0.04, 0, kit.material("steel"));
  mk(0.12, 0.012, 0.025, kit.material("navy"));
  mk(0.17, 0.1, 0.07, kit.material("glass"));
}
