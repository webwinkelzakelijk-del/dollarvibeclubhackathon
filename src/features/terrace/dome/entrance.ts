import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { boxUV, getMallMaterials, type MallMaterials } from "@/features/terrace/materials";
import { drawCrown, drawPlaceholder } from "./screen";
import { buildEntranceDetails, type EntranceDetails, type Poster } from "./details";

/**
 * T-5 — the MASSIVE ENTRANCE in the front of T-1's glass dome.
 *
 *   a monumental portal shaped like the Vibe Tribe golden arch (public/brand/vibe-tribe-mark.svg) at
 *   landmark scale, crowned by big LED channel letters (the mark + VIBE TRIBE, gold and teal); sliding
 *   glass doors under a glass curtain wall that glows warm at night; a glass vestibule through the dome
 *   ring and a low glass-railed bridge over the moat to the mall's front corner; a big freestanding
 *   16:9 LED screen beside the gate (the trailer, or an animated "Trailer coming soon"); a granite podium
 *   with grand steps down to a wide forecourt (the logo's Tribe Center diamond inlaid in teal), a tree
 *   grove, planters, lamp posts and teal bollards along a light-edged slab.
 *
 * Local frame: origin on the dome ring at the entrance angle (ground y = 0), +Z = outward (toward the
 * camera for the default 45°), +X = screen right. Merged per material (≈ 25 draw calls).
 * Materials: T-7's library (granite, cladding, brushed aluminium, powder-coated steel, glass, oak) when
 * `renderer` is passed; plain fallbacks otherwise.
 *
 *   const e = mountEntrance(scene, terraceDome(rooms), { renderer, quality, daylight });
 *   onFrame((dt, t) => e.update(dt, t, camera) && requestRender());
 *   if (e.pick(raycaster)) await e.openDoors();   // then glide the camera to e.anchor().inside
 *   e.setReveal(0);  // inside view: the tall parts fade out so they never cover the plaza / storefronts
 */

export type DomeInfo = { cx: number; cz: number; R: number; scaleY?: number; baseY?: number; x1?: number; z1?: number };
export type EntranceOptions = {
  /** enables T-7's shared mall materials (recommended) */
  renderer?: THREE.WebGLRenderer;
  quality?: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight?: number;
  /** direction of the entrance from the dome centre, degrees in the XZ plane (45 = +X+Z = toward the default camera) */
  angleDeg?: number;
  /** portal size multiplier (default 1.8 = arch 8.3 wide, 12.6 tall + the LED crown) */
  scale?: number;
  /** trailer video; default NEXT_PUBLIC_TRAILER_URL, then /media/trailer.mp4 */
  trailerUrl?: string;
  /** poster for the low tier (no video there); default /media/trailer-poster.jpg, else the placeholder frame */
  posterUrl?: string;
  /** 1 = full portal (arrival), 0 = only the low forecourt (inside view) */
  reveal?: number;
  /** called when an async texture (video / poster / materials) becomes ready */
  requestRender?: () => void;
};
export type EntranceAnchor = {
  /** centre of the doors (world), mid-height */
  door: THREE.Vector3;
  /** forecourt centre: the arrival camera target */
  outside: THREE.Vector3;
  /** where the glide ends: the mall's front corner just past the bridge */
  inside: THREE.Vector3;
  /** outward unit normal of the entrance (XZ) */
  normal: THREE.Vector3;
  /** world box of the whole entrance (portal + crown + screen + forecourt): fit the arrival camera to this */
  frame: { min: THREE.Vector3; max: THREE.Vector3 };
  /** the 8 corners of the entrance's own (rotated) bounding box in world space: tighter for fitting a camera */
  corners: THREE.Vector3[];
};
export type EntranceHandle = {
  group: THREE.Group;
  /** the "Enter" hit target (invisible box over the doors + arch opening); userData.action = "enter-mall" */
  hit: THREE.Mesh;
  /** true if the ray hits the doors (and the portal is revealed) */
  pick(ray: THREE.Raycaster): boolean;
  anchor(): EntranceAnchor;
  screen: { mesh: THREE.Mesh; readonly video: HTMLVideoElement | null; readonly mode: "placeholder" | "video" | "poster" };
  /** slide the doors open (needs update() each frame); resolves when fully open */
  openDoors(ms?: number): Promise<void>;
  closeDoors(ms?: number): Promise<void>;
  setDaylight(d: number): void;
  setReveal(r: number): void;
  /** hover feedback on the doors (gold outline, ENTER plaque steady + slightly larger) */
  setHover(on: boolean): void;
  /** brand posters in the display-window wing (up to 10) */
  setPosters(list: Poster[]): void;
  setQuality(q: "low" | "medium" | "high"): void;
  /** advance doors + screen; pauses the video off-screen. Returns true while it needs more frames. */
  update(dt: number, t: number, camera?: THREE.Camera): boolean;
  dispose(): void;
};

/* ------------------------------------------------------------------ palette */
const GOLD = "#f2c06b";
const TEAL = "#72c6bd";
const INK = "#10151d";
const STEEL = "#23272e";
const WARM = "#ffd9a0";

/* ------------------------------------------------------------------ merge bins */
const tmpC = new THREE.Color();
class Bin {
  list: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, color: THREE.ColorRepresentation) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (m) g.applyMatrix4(m);
    const n = g.getAttribute("position").count;
    tmpC.set(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.clearGroups();
    this.list.push(g);
    return this;
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: THREE.ColorRepresentation) {
    const g = new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, null, color);
  }
  /** a box of cross-section t×h laid along a segment (a→b) in XZ at height y0..y0+h */
  beam(ax: number, az: number, bx: number, bz: number, y0: number, h: number, t: number, color: THREE.ColorRepresentation) {
    const len = Math.hypot(bx - ax, bz - az);
    const g = new THREE.BoxGeometry(len, h, t);
    const m = new THREE.Matrix4().makeRotationY(-Math.atan2(bz - az, bx - ax));
    m.setPosition((ax + bx) / 2, y0 + h / 2, (az + bz) / 2);
    return this.add(g, m, color);
  }
  build(): THREE.BufferGeometry | null {
    if (!this.list.length) return null;
    const g = mergeGeometries(this.list, false);
    this.list.forEach((x) => x.dispose());
    this.list = [];
    return g;
  }
}
const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

/* ------------------------------------------------------------------ mount */
export function mountEntrance(scene: THREE.Object3D, dome: DomeInfo, opts: EntranceOptions = {}): EntranceHandle {
  let quality = opts.quality ?? "medium";
  const lowQ = () => quality === "low";
  const R = dome.R;
  const a = ((opts.angleDeg ?? 45) * Math.PI) / 180;
  const S = opts.scale ?? 1.8;

  const group = new THREE.Group();
  group.name = "dome-entrance";
  group.position.set(dome.cx + R * Math.cos(a), 0, dome.cz + R * Math.sin(a));
  group.rotation.y = Math.PI / 2 - a;
  scene.add(group);
  const disposers: (() => void)[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (disposers.push(() => x.dispose()), x);

  // ring curve in local coords (dome centre at (0, -R)): z of the circle of radius r at local x
  const ringZ = (r: number, x: number) => Math.sqrt(Math.max(0, r * r - x * x)) - R;

  /* ---------------- dimensions (local units; 1 unit = 5 m) */
  const W = 4.6 * S; // outer arch width
  const s = W / 38; // svg px -> units (the mark's arch is 38 px wide)
  const legIn = 10 * s; // half opening
  const legOut = 19 * s;
  const Y0 = 0.22; // podium / vestibule / door floor
  const FY = -0.2; // forecourt top
  const archZ0 = 0.3;
  const archZ1 = archZ0 + 0.5 * S;
  const doorU = archZ0 + 0.55 * (archZ1 - archZ0);
  const doorH = 2.2;
  const doorTop = Y0 + doorH;
  const springY = Y0 + 36 * s;
  const archTop = Y0 + 57 * s;
  const podW = legOut + 1.0;
  const podFront = archZ1 + 0.9;
  const steps = 6;
  const tread = 0.2;
  const fcFront = podFront + tread * (steps - 1);
  // the big screen beside the gate (≥ 2/3 of the portal width)
  const scrW = Math.max(5.6, (W * 2) / 3);
  const scrH = (scrW * 9) / 16;
  const scrX0 = podW + 0.25;
  const scrX = scrX0 + scrW / 2;
  const scrZ = fcFront + 0.35;
  const scrY0 = FY + 1.45;
  // forecourt: wider on the screen side
  const FD = fcFront + 5.2;
  const xL = -(legOut + 3.2);
  const xR = scrX0 + scrW + 1.1;
  const backZ = -2.0; // where the forecourt's back edge leaves the ring (beyond the dome's side)

  /* ---------------- materials */
  const M: MallMaterials | null = opts.renderer ? getMallMaterials(opts.renderer, { quality }) : null;
  if (M) void M.ready.then(() => opts.requestRender?.());
  const vc = (o: THREE.MeshStandardMaterialParameters) => own(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  // low layer (always visible): forecourt, steps, trees, lamps, bridge
  const graniteMat: THREE.Material = M?.floorGranite ?? vc({ roughness: 0.5, metalness: 0.05 });
  const paveMat: THREE.Material = M?.floorStone ?? own(new THREE.MeshStandardMaterial({ color: "#9aa1a8", roughness: 0.6, metalness: 0.02 }));
  const claddingMat: THREE.Material = M?.wallCladding ?? own(new THREE.MeshStandardMaterial({ color: "#1c2027", roughness: 0.7, metalness: 0.1 }));
  const steelMat: THREE.Material = M?.steelPainted ?? vc({ roughness: 0.38, metalness: 0.65 });
  const woodMat: THREE.Material = M?.floorWood ?? vc({ roughness: 0.7, metalness: 0 });
  const concreteMat: THREE.Material = M?.concreteColumn ?? vc({ roughness: 0.85, metalness: 0 });
  const inkMat = vc({ roughness: 0.4, metalness: 0.2 });
  const plantMat = vc({ roughness: 0.85, metalness: 0, flatShading: true });
  const ledMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const glassMat: THREE.Material = M?.glass ?? own(new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false }));
  // tall layer (fades with setReveal): own instances / clones so fading never touches the shared library
  const tSteelMat = own(M ? M.steelPainted.clone() : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 }));
  const tAluMat = own(M ? M.metalBrushed.clone() : new THREE.MeshStandardMaterial({ color: "#b9bec4", roughness: 0.3, metalness: 0.9 }));
  const tLedMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const tGlassMat = own(M ? M.glass.clone() : new THREE.MeshStandardMaterial({ color: "#d9f0f4", transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.2, depthWrite: false }));
  tGlassMat.side = THREE.DoubleSide;
  const doorGlassMat = own(M ? M.glass.clone() : new THREE.MeshStandardMaterial({ color: "#cfeef0", transparent: true, opacity: 0.34, roughness: 0.03, metalness: 0.3, depthWrite: false }));
  doorGlassMat.opacity = Math.max(doorGlassMat.opacity, 0.3);
  const goldMat = own(
    new THREE.MeshPhysicalMaterial({
      color: "#ecb862",
      roughness: 0.32,
      metalness: 0.85,
      clearcoat: quality === "high" ? 0.5 : 0,
      clearcoatRoughness: 0.15,
      emissive: "#5a3a0c",
      emissiveIntensity: 0,
      normalMap: M?.maps.metalBrushed.normal ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
    }),
  );
  const bronzeMat = own(goldMat.clone());
  bronzeMat.color.set("#b88842");
  bronzeMat.roughness = 0.42;
  bronzeMat.clearcoat = 0;
  const warmMat = own(new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false }));

  // the forecourt's own paving (wet look at night: roughness drops after dark)
  const fcPave = own(paveMat.clone()) as THREE.MeshStandardMaterial;
  const fcRough = fcPave.roughness;

  const lowBins = { granite: new Bin(), steel: new Bin(), wood: new Bin(), concrete: new Bin(), ink: new Bin(), plant: new Bin(), led: new Bin(), glass: new Bin() };
  const tallBins = { steel: new Bin(), alu: new Bin(), led: new Bin(), glass: new Bin(), warm: new Bin() };

  /* ---------------- forecourt slab (curved back edge on the plinth, chamfered front) */
  const rb = R + 0.36;
  const backEdge = (x: number) => Math.max(ringZ(rb, x), backZ);
  {
    const shape = new THREE.Shape();
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const x = xL + ((xR - xL) * i) / N;
      if (i === 0) shape.moveTo(x, backEdge(x));
      else shape.lineTo(x, backEdge(x));
    }
    const ch = 0.9;
    shape.lineTo(xR, FD - ch);
    shape.lineTo(xR - ch, FD);
    shape.lineTo(xL + ch, FD);
    shape.lineTo(xL, FD - ch);
    shape.closePath();
    const g = own(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false, curveSegments: 1 }));
    g.rotateX(Math.PI / 2);
    g.translate(0, FY, 0);
    boxUV(g);
    const fc = new THREE.Mesh(g, [fcPave, claddingMat]);
    fc.name = "entrance-forecourt";
    fc.receiveShadow = true;
    group.add(fc);
    // teal light edge along the open sides + front (the logo's slab edge)
    const o = 0.012;
    const e = (ax: number, az: number, bx: number, bz: number) => lowBins.led.beam(ax, az, bx, bz, FY - 0.075, 0.05, 0.03, TEAL);
    const e2 = (ax: number, az: number, bx: number, bz: number) => lowBins.led.beam(ax, az, bx, bz, FY - 0.47, 0.02, 0.025, "#3d8f88");
    for (const f of [e, e2]) {
      f(xL - o, backEdge(xL) + 0.1, xL - o, FD - ch);
      f(xR + o, backEdge(xR) + 0.1, xR + o, FD - ch);
      f(xL - o * 0.7, FD - ch, xL + ch, FD + o * 0.7);
      f(xR + o * 0.7, FD - ch, xR - ch, FD + o * 0.7);
      f(xL + ch, FD + o, xR - ch, FD + o);
    }
  }

  /* ---------------- podium + grand steps */
  {
    const back = ringZ(R - 0.12, podW) - 0.05;
    lowBins.granite.box(-podW, -0.66, back, podW, Y0, podFront, "#5d646c");
    lowBins.led.box(-podW, Y0 - 0.012, podFront - 0.002, podW, Y0 + 0.004, podFront + 0.014, GOLD);
    for (let k = 1; k < steps; k++) {
      const top = Y0 - ((Y0 - FY) * k) / steps;
      const u0 = podFront + tread * (k - 1);
      lowBins.granite.box(-podW, FY - 0.05, u0, podW, top, u0 + tread, "#666d75");
    }
    // cheek walls with warm step lights
    for (const sx of [-1, 1]) {
      const x0 = sx * podW;
      lowBins.granite.box(Math.min(x0, x0 + sx * 0.35), FY - 0.05, back, Math.max(x0, x0 + sx * 0.35), Y0 + 0.12, fcFront, "#555c64");
      for (let k = 1; k < steps; k++) {
        const top = Y0 - ((Y0 - FY) * k) / steps;
        const u = podFront + tread * (k - 0.5);
        lowBins.led.box(x0 - 0.005 * sx - 0.004, top + 0.03, u - 0.04, x0 - 0.005 * sx + 0.004, top + 0.05, u + 0.04, WARM);
      }
    }
  }

  /* ---------------- the diamond inlay (Tribe Center tile of the logo; a world-axis square = a diamond on screen) */
  {
    const c = (fcFront + FD) / 2 + 0.1;
    const h = Math.min(2.1, (FD - fcFront) / 2 - 0.35);
    const y = FY + 0.004;
    const dia = new THREE.Shape();
    dia.moveTo(0, -(c - h));
    dia.lineTo(h, -c);
    dia.lineTo(0, -(c + h));
    dia.lineTo(-h, -c);
    dia.closePath();
    const dg = new THREE.ShapeGeometry(dia);
    dg.rotateX(-Math.PI / 2);
    dg.translate(0, y + 0.001, 0);
    lowBins.ink.add(dg, null, INK);
    const L = (ax: number, az: number, bx: number, bz: number, col: string, ww = 0.06) => lowBins.led.beam(ax, az, bx, bz, y, 0.006, ww, col);
    L(0, c - h, h, c, TEAL);
    L(h, c, 0, c + h, TEAL);
    L(0, c + h, -h, c, TEAL);
    L(-h, c, 0, c - h, TEAL);
    L(-h / 2, c - h / 2, h / 2, c + h / 2, "#3f7f7a", 0.03);
    L(h / 2, c - h / 2, -h / 2, c + h / 2, "#3f7f7a", 0.03);
  }

  /* ---------------- trees, planters, lamps, benches, bollards */
  {
    const tree = (x: number, z: number, big: number) => {
      const pr = 0.36 * big;
      lowBins.concrete.add(new THREE.CylinderGeometry(pr, pr * 0.86, 0.36, lowQ() ? 10 : 20), at(x, FY + 0.18, z), "#e9e6df");
      lowBins.plant.add(new THREE.CylinderGeometry(pr * 0.92, pr * 0.92, 0.02, lowQ() ? 10 : 20), at(x, FY + 0.35, z), "#3b2f25");
      lowBins.plant.add(new THREE.CylinderGeometry(0.035 * big, 0.05 * big, 0.9 * big, 6), at(x, FY + 0.36 + 0.45 * big, z), "#4a3a2c");
      const greens = ["#4f9a4b", "#5aa654", "#468c43", "#3f8a44"];
      const blobs: [number, number, number, number][] = [
        [0, 1.15, 0, 0.42],
        [0.2, 0.95, 0.1, 0.3],
        [-0.18, 0.98, -0.08, 0.32],
        [0.04, 1.4, -0.04, 0.28],
        [-0.05, 0.9, 0.2, 0.26],
      ];
      blobs.forEach(([bx, by, bz, br], i) => lowBins.plant.add(new THREE.IcosahedronGeometry(br * big, 1), at(x + bx * big, FY + 0.36 + by * big - 0.15, z + bz * big), greens[i % greens.length]));
    };
    const lamp = (x: number, z: number) => {
      lowBins.steel.add(new THREE.CylinderGeometry(0.07, 0.09, 0.1, 10), at(x, FY + 0.05, z), STEEL);
      lowBins.steel.add(new THREE.CylinderGeometry(0.025, 0.035, 1.8, 8), at(x, FY + 0.9, z), STEEL);
      lowBins.steel.box(x - 0.16, FY + 1.78, z - 0.045, x + 0.16, FY + 1.82, z + 0.045, STEEL);
      for (const sx of [-1, 1]) lowBins.led.box(x + sx * 0.16 - 0.045, FY + 1.72, z - 0.035, x + sx * 0.16 + 0.045, FY + 1.78, z + 0.035, WARM);
    };
    const bench = (x: number, z: number) => {
      lowBins.wood.box(x - 0.1, FY + 0.16, z - 0.5, x + 0.1, FY + 0.21, z + 0.5, "#b48a63");
      for (const dz of [-0.4, 0.4]) lowBins.steel.box(x - 0.08, FY, z + dz - 0.03, x + 0.08, FY + 0.16, z + dz + 0.03, STEEL);
    };
    // the grove on the left side
    const gx = xL + 0.75;
    for (const [z, b] of [
      [backEdge(gx) + 0.9, 1.2],
      [1.6, 1.1],
      [3.2, 1.25],
      [4.8, 1.05],
      [6.4, 1.15],
    ] as const)
      if (z < FD - 1.1) tree(gx, z, b);
    for (const z of [2.4, 5.6]) if (z < FD - 1.2) tree(gx + 1.3, z, 0.85);
    // trees right of the screen
    const rx = xR - 0.7;
    for (const z of [backEdge(rx) + 0.9, scrZ + 2.2, FD - 1.3]) tree(rx, z, 1.05);
    // lamps along the promenade
    for (const x of [-podW - 1.0, podW + 0.4]) for (const z of [fcFront + 1.3, FD - 0.9]) lamp(x, z);
    lamp(xR - 2.2, FD - 0.9);
    lamp(xL + 1.9, FD - 0.9);
    bench(-podW - 1.6, fcFront + 2.3);
    bench(-podW - 1.6, fcFront + 3.8);
    // a long planter under the screen
    lowBins.concrete.box(scrX - scrW / 2 + 0.35, FY, scrZ - 0.35, scrX + scrW / 2 - 0.35, FY + 0.32, scrZ + 0.35, "#e9e6df");
    let k = 0;
    for (let x = scrX - scrW / 2 + 0.6; x <= scrX + scrW / 2 - 0.55; x += 0.42, k++) lowBins.plant.add(new THREE.IcosahedronGeometry(0.22, 1), at(x, FY + 0.42, scrZ + (k % 2 ? 0.08 : -0.08)), ["#4f9a4b", "#5aa654", "#468c43"][k % 3]);
    // bollards with teal heads along the front edge
    for (let x = xL + 1.4; x <= xR - 1.39; x += 0.9) {
      lowBins.steel.add(new THREE.CylinderGeometry(0.05, 0.055, 0.3, 10), at(x, FY + 0.15, FD - 0.24), STEEL);
      lowBins.led.add(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 10), at(x, FY + 0.25, FD - 0.24), TEAL);
    }
  }

  /* ---------------- vestibule floor + bridge over the moat to the mall's front corner */
  const cornerU = dome.x1 !== undefined && dome.z1 !== undefined ? cornerLocal(dome, a) - R : -2.06;
  const vestBack = -1.0;
  const bridgeEnd = cornerU - 0.25;
  {
    lowBins.granite.box(-legIn, -0.05, vestBack, legIn, Y0, ringZ(R - 0.12, podW) - 0.03, "#5d646c");
    const bw = 0.85;
    const len = Math.hypot(vestBack - bridgeEnd, Y0 - 0.01);
    const tilt = Math.atan2(Y0 - 0.01, vestBack - bridgeEnd);
    const m = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, (Y0 + 0.01) / 2 - 0.04, (vestBack + bridgeEnd) / 2);
    lowBins.granite.add(new THREE.BoxGeometry(bw * 2, 0.08, len), m, "#6a7179");
    // glass railings on dark posts (low, under the maglev at 0.42)
    const railTop = 0.15;
    const yAt = (u: number) => Y0 + ((0.01 - Y0) * (u - vestBack)) / (bridgeEnd - vestBack);
    for (const sx of [-1, 1]) {
      const x = sx * (bw - 0.03);
      const u1 = cornerU + 0.05;
      for (let i = 0; i <= 4; i++) {
        const u = vestBack + ((u1 - vestBack) * i) / 4;
        lowBins.steel.box(x - 0.012, yAt(u) - 0.02, u - 0.012, x + 0.012, yAt(u) + railTop, u + 0.012, STEEL);
      }
      const gm = new THREE.Matrix4().makeRotationX(tilt).setPosition(x, (yAt(vestBack) + yAt(u1)) / 2 + railTop / 2, (vestBack + u1) / 2);
      lowBins.glass.add(new THREE.BoxGeometry(0.006, railTop - 0.03, Math.abs(u1 - vestBack)), gm, "#cfe7ee");
      const lm = new THREE.Matrix4().makeRotationX(tilt).setPosition(sx * (bw + 0.005), (Y0 + 0.01) / 2 - 0.03, (vestBack + bridgeEnd) / 2);
      lowBins.led.add(new THREE.BoxGeometry(0.02, 0.012, len), lm, TEAL);
    }
  }

  /* ---------------- THE ARCH (the logo's arch, extruded, brushed gold) */
  const archShape = new THREE.Shape();
  archShape.moveTo(-legOut, 0);
  archShape.lineTo(-legOut, 38 * s);
  archShape.absarc(0, 38 * s, legOut, Math.PI, 0, true);
  archShape.lineTo(legOut, 0);
  archShape.lineTo(legIn, 0);
  archShape.lineTo(legIn, 36 * s);
  archShape.absarc(0, 36 * s, legIn, 0, Math.PI, false);
  archShape.lineTo(-legIn, 0);
  archShape.closePath();
  const archGeo = own(new THREE.ExtrudeGeometry(archShape, { depth: archZ1 - archZ0 - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: lowQ() ? 1 : 3, curveSegments: lowQ() ? 24 : 72 }));
  archGeo.translate(0, Y0, archZ0 + 0.05);
  boxUV(archGeo);
  const arch = new THREE.Mesh(archGeo, bronzeMat);
  arch.name = "entrance-arch";
  arch.castShadow = true;
  group.add(arch);
  // polished gold face layer, inset from every edge (a moulded rim around it reads at any distance)
  const inset = 0.32;
  const faceShape = new THREE.Shape();
  faceShape.moveTo(-legOut + inset, 0.5);
  faceShape.lineTo(-legOut + inset, 38 * s);
  faceShape.absarc(0, 38 * s, legOut - inset, Math.PI, 0, true);
  faceShape.lineTo(legOut - inset, 0.5);
  faceShape.lineTo(legIn + inset, 0.5);
  faceShape.lineTo(legIn + inset, 36 * s);
  faceShape.absarc(0, 36 * s, legIn + inset, 0, Math.PI, false);
  faceShape.lineTo(-legIn - inset, 0.5);
  faceShape.closePath();
  const faceGeo = own(new THREE.ExtrudeGeometry(faceShape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: lowQ() ? 1 : 2, curveSegments: lowQ() ? 24 : 72 }));
  faceGeo.translate(0, Y0, archZ1 + 0.03);
  boxUV(faceGeo);
  const archFace = new THREE.Mesh(faceGeo, goldMat);
  archFace.name = "entrance-arch-face";
  group.add(archFace);
  // granite plinths under the legs with a gold band
  for (const sx of [-1, 1]) {
    const x0 = sx > 0 ? legIn - 0.08 : -legOut - 0.14;
    const x1 = sx > 0 ? legOut + 0.14 : -legIn + 0.08;
    tallBins.steel.box(x0, Y0, archZ0 - 0.1, x1, Y0 + 0.45, archZ1 + 0.1, "#2a2f37");
    tallBins.led.box(x0 - 0.004, Y0 + 0.45, archZ0 - 0.104, x1 + 0.004, Y0 + 0.48, archZ1 + 0.104, GOLD);
  }
  // LED outlines on the arch's front face (glowing at night)
  {
    const zf = archZ1 + 0.06;
    const outline = (r: number, legX: number, cy: number) => {
      const pts: THREE.Vector3[] = [];
      for (let y = Y0 + 0.5; y < cy; y += 0.5) pts.push(new THREE.Vector3(-legX, y, zf));
      for (let i = 0; i <= 40; i++) {
        const t = Math.PI - (Math.PI * i) / 40;
        pts.push(new THREE.Vector3(r * Math.cos(t), cy + r * Math.sin(t), zf));
      }
      for (let y = cy - 0.5; y > Y0 + 0.5; y -= 0.5) pts.push(new THREE.Vector3(legX, y, zf));
      pts.push(new THREE.Vector3(legX, Y0 + 0.5, zf));
      const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.05);
      tallBins.led.add(new THREE.TubeGeometry(curve, lowQ() ? 80 : 200, 0.03, 5, false), null, "#f2c06b");
    };
    outline(legOut - 0.16, legOut - 0.16, Y0 + 38 * s);
    outline(legIn + 0.16, legIn + 0.16, Y0 + 36 * s);
  }

  /* ---------------- the LED crown: the mark + VIBE TRIBE as channel letters on a rail over the apex */
  const crownW = W * 1.12;
  const crownCanvas = drawCrown(2048);
  const crownH = (crownW * crownCanvas.height) / crownCanvas.width;
  const crownY0 = archTop + 0.25;
  const crownZ = (archZ0 + archZ1) / 2 + 0.1;
  const crownTex = own(new THREE.CanvasTexture(crownCanvas));
  crownTex.colorSpace = THREE.SRGBColorSpace;
  crownTex.anisotropy = 8;
  const crownGeo = own(new THREE.PlaneGeometry(crownW, crownH));
  const crownMat = own(new THREE.MeshBasicMaterial({ map: crownTex, transparent: true, depthWrite: false, toneMapped: false }));
  const crownBackMat = own(new THREE.MeshBasicMaterial({ map: crownTex, transparent: true, depthWrite: false, toneMapped: false, color: "#3a2e1c" }));
  const crown = new THREE.Group();
  crown.name = "entrance-crown";
  // channel-letter depth: dark returns stacked behind the lit faces
  for (let i = 3; i >= 1; i--) {
    const back = new THREE.Mesh(crownGeo, crownBackMat);
    back.position.set(0, crownY0 + crownH / 2 - i * 0.012, crownZ - i * 0.035);
    back.renderOrder = 5;
    crown.add(back);
  }
  const face = new THREE.Mesh(crownGeo, crownMat);
  face.position.set(0, crownY0 + crownH / 2, crownZ);
  face.renderOrder = 6;
  crown.add(face);
  group.add(crown);
  {
    // the rail + masts down to the arch
    tallBins.steel.box(-crownW * 0.42, crownY0 - 0.06, crownZ - 0.2, crownW * 0.42, crownY0 + 0.02, crownZ - 0.1, STEEL);
    const archY = (x: number) => Y0 + 38 * s + Math.sqrt(Math.max(0, legOut * legOut - x * x));
    for (const x of [-crownW * 0.3, 0, crownW * 0.3]) {
      const yb = archY(x) - 0.1;
      tallBins.steel.box(x - 0.05, yb, crownZ - 0.19, x + 0.05, crownY0, crownZ - 0.11, STEEL);
    }
  }

  /* ---------------- vestibule (glass box through the dome ring) */
  {
    const vz1 = archZ0 + 0.02;
    const ix = legIn - 0.015;
    const vh = doorTop;
    tallBins.glass.box(-ix, Y0, vestBack, -ix + 0.008, vh, vz1, "#d9f0f4");
    tallBins.glass.box(ix - 0.008, Y0, vestBack, ix, vh, vz1, "#d9f0f4");
    tallBins.glass.box(-ix, vh - 0.008, vestBack, ix, vh, vz1, "#d9f0f4");
    for (const sx of [-1, 1]) {
      for (const u of [vestBack, (vestBack + vz1) / 2]) tallBins.alu.box(sx * ix - 0.03, Y0, u - 0.03, sx * ix + 0.03, vh + 0.03, u + 0.03, STEEL);
      tallBins.alu.box(sx * ix - 0.035, vh, vestBack - 0.035, sx * ix + 0.035, vh + 0.06, vz1, STEEL);
    }
    tallBins.alu.box(-ix - 0.035, vh, vestBack - 0.035, ix + 0.035, vh + 0.06, vestBack + 0.035, STEEL);
    tallBins.warm.box(-ix * 0.7, vh - 0.035, vestBack + 0.15, ix * 0.7, vh - 0.014, vz1 - 0.1, WARM);
  }

  /* ---------------- doors: fixed side lights + two sliding panels, a glass curtain wall above */
  const panelW = Math.min(0.95, legIn / 2.2);
  const doorPanels: THREE.Group[] = [];
  {
    tallBins.led.box(-legIn, doorTop, doorU - 0.07, legIn, doorTop + 0.09, doorU + 0.07, GOLD);
    tallBins.alu.box(-legIn, Y0, doorU - 0.07, legIn, Y0 + 0.014, doorU + 0.07, "#b98f4a");
    for (const sx of [-1, 1]) {
      const x0 = sx * panelW,
        x1 = sx * legIn;
      tallBins.glass.box(Math.min(x0, x1), Y0, doorU - 0.035, Math.max(x0, x1), doorTop, doorU - 0.027, "#d9f0f4");
      tallBins.alu.box(x0 - 0.025, Y0, doorU - 0.05, x0 + 0.025, doorTop, doorU - 0.01, STEEL);
      tallBins.alu.box(sx * (legIn - 0.03) - 0.03, Y0, doorU - 0.05, sx * (legIn - 0.03) + 0.03, doorTop, doorU - 0.01, STEEL);
    }
    const pg = own(new THREE.BoxGeometry(panelW - 0.05, doorH - 0.1, 0.014));
    const frame = new Bin();
    const fw = 0.035;
    frame.box(-panelW / 2, 0, -0.014, -panelW / 2 + fw, doorH, 0.014, STEEL);
    frame.box(panelW / 2 - fw, 0, -0.014, panelW / 2, doorH, 0.014, STEEL);
    frame.box(-panelW / 2, 0, -0.014, panelW / 2, fw * 1.6, 0.014, STEEL);
    frame.box(-panelW / 2, doorH - fw, -0.014, panelW / 2, doorH, 0.014, STEEL);
    const fg = own(frame.build()!);
    boxUV(fg);
    const pullGeo = own(new THREE.BoxGeometry(0.03, doorH * 0.4, 0.03));
    const pushGeo = own(new THREE.BoxGeometry(panelW * 0.72, 0.035, 0.035));
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.name = sx < 0 ? "door-left" : "door-right";
      const glass = new THREE.Mesh(pg, doorGlassMat);
      glass.position.y = doorH / 2;
      glass.renderOrder = 4;
      const fr = new THREE.Mesh(fg, tAluMat);
      const pull = new THREE.Mesh(pullGeo, goldMat);
      pull.position.set((-sx * panelW) / 2 + sx * 0.12, doorH * 0.5, 0.035);
      // brushed push bar across the panel
      const bar = new THREE.Mesh(pushGeo, tAluMat);
      bar.position.set(0, doorH * 0.42, 0.04);
      g.add(glass, fr, pull, bar);
      g.position.set((sx * panelW) / 2, Y0, doorU + 0.02);
      g.userData.closedX = (sx * panelW) / 2;
      g.userData.openX = (sx * panelW) / 2 + sx * (panelW - 0.03);
      doorPanels.push(g);
      group.add(g);
    }
    // curtain wall over the doors up into the arch: mullion grid + a radial fan in the crown
    const ix = legIn - 0.02;
    const cw = new THREE.Shape();
    cw.moveTo(-ix, doorTop + 0.09);
    cw.lineTo(ix, doorTop + 0.09);
    cw.lineTo(ix, springY);
    cw.absarc(0, springY, ix, 0, Math.PI, false);
    cw.lineTo(-ix, doorTop + 0.09);
    const cg = new THREE.ShapeGeometry(cw, lowQ() ? 16 : 48);
    cg.translate(0, 0, doorU - 0.03);
    tallBins.glass.add(cg, null, "#d9f0f4");
    const mz = doorU - 0.02;
    for (const x of [-ix * 0.5, 0, ix * 0.5]) tallBins.alu.box(x - 0.025, doorTop + 0.09, mz - 0.025, x + 0.025, springY, mz + 0.025, STEEL);
    for (let y = doorTop + 1.2; y < springY - 0.3; y += 1.2) tallBins.alu.box(-ix, y - 0.02, mz - 0.025, ix, y + 0.02, mz + 0.025, STEEL);
    tallBins.alu.box(-ix, springY - 0.025, mz - 0.03, ix, springY + 0.025, mz + 0.03, STEEL);
    for (let i = 1; i < 8; i++) {
      const t = (Math.PI * i) / 8;
      const m = new THREE.Matrix4().makeRotationZ(t).setPosition((Math.cos(t) * ix) / 2, springY + (Math.sin(t) * ix) / 2, mz);
      tallBins.alu.add(new THREE.BoxGeometry(ix, 0.035, 0.04), m, STEEL);
    }
    tallBins.alu.add(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20).rotateX(Math.PI / 2), at(0, springY, mz + 0.03), STEEL);
  }
  // warm atrium glow behind the curtain wall (reads as a lit hall at night)
  const glowTex = own(glowTexture());
  const glowMat = own(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: WARM }));
  const glowGeo = own(new THREE.PlaneGeometry(legIn * 2 - 0.1, springY + legIn - Y0));
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(0, (springY + legIn + Y0) / 2, archZ0 + 0.06);
  glow.renderOrder = 3;
  group.add(glow);

  /* ---------------- the big LED screen beside the gate */
  {
    const bz0 = scrZ - 0.16,
      bz1 = scrZ - 0.02;
    tallBins.steel.box(scrX - scrW / 2 - 0.14, scrY0 - 0.14, bz0, scrX + scrW / 2 + 0.14, scrY0 + scrH + 0.14, bz1, "#0b0f15");
    tallBins.led.box(scrX - scrW / 2 - 0.14, scrY0 + scrH + 0.14, bz0, scrX + scrW / 2 + 0.14, scrY0 + scrH + 0.18, bz1 + 0.004, GOLD);
    tallBins.led.box(scrX - scrW / 2 - 0.14, scrY0 - 0.18, bz0, scrX + scrW / 2 + 0.14, scrY0 - 0.14, bz1 + 0.004, TEAL);
    for (const x of [scrX - scrW * 0.32, scrX + scrW * 0.32]) {
      tallBins.steel.box(x - 0.16, FY, bz0 - 0.12, x + 0.16, scrY0 - 0.14, bz0, STEEL);
      tallBins.alu.box(x - 0.24, FY, bz0 - 0.2, x + 0.24, FY + 0.12, bz0 + 0.08, STEEL);
    }
  }
  const phCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (phCanvas) {
    phCanvas.width = quality === "high" ? 1280 : 960;
    phCanvas.height = (phCanvas.width * 9) / 16;
    drawPlaceholder(phCanvas, 0);
  }
  const phTex = own(phCanvas ? new THREE.CanvasTexture(phCanvas) : new THREE.Texture());
  phTex.colorSpace = THREE.SRGBColorSpace;
  phTex.anisotropy = 4;
  const scrMat = own(new THREE.MeshBasicMaterial({ map: phTex, toneMapped: false }));
  const scrGeo = own(new THREE.PlaneGeometry(scrW, scrH));
  const scr = new THREE.Mesh(scrGeo, scrMat);
  scr.position.set(scrX, scrY0 + scrH / 2, scrZ);
  scr.name = "entrance-screen";
  group.add(scr);

  /* ---------------- build the merged meshes */
  const meshes: THREE.Mesh[] = [];
  const addBin = (bin: Bin, mat: THREE.Material, name: string, order = 0, shadow = false) => {
    const g = bin.build();
    if (!g) return;
    own(g);
    boxUV(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.renderOrder = order;
    m.receiveShadow = shadow;
    m.castShadow = shadow;
    meshes.push(m);
    group.add(m);
  };
  addBin(lowBins.granite, graniteMat, "entrance-granite", 0, true);
  addBin(lowBins.steel, steelMat, "entrance-steel", 0, true);
  addBin(lowBins.wood, woodMat, "entrance-wood", 0, true);
  addBin(lowBins.concrete, concreteMat, "entrance-planters", 0, true);
  addBin(lowBins.ink, inkMat, "entrance-inlay");
  addBin(lowBins.plant, plantMat, "entrance-plants", 0, true);
  addBin(lowBins.led, ledMat, "entrance-lights");
  addBin(lowBins.glass, glassMat, "entrance-bridge-glass", 3);
  addBin(tallBins.steel, tSteelMat, "entrance-portal-steel", 0, true);
  addBin(tallBins.alu, tAluMat, "entrance-portal-alu", 0, true);
  addBin(tallBins.led, tLedMat, "entrance-portal-led");
  addBin(tallBins.glass, tGlassMat, "entrance-portal-glass", 4);
  addBin(tallBins.warm, warmMat, "entrance-vestibule-light");

  /* ---------------- details (T-6: canopy, ENTER plaque, light path, flags, pylon, plaques, posters, ...) */
  const details: EntranceDetails = buildEntranceDetails(
    group,
    { legIn, legOut, Y0, FY, archZ1, doorU, doorH, doorTop, podW, podFront, fcFront, FD, xL, xR, panelW, diamond: { c: (fcFront + FD) / 2 + 0.1, h: 2.1 } },
    { alu: tAluMat, steel: steelMat, gold: goldMat, concrete: concreteMat, granite: graniteMat, wood: woodMat, plant: plantMat, glass: glassMat },
    quality,
  );
  disposers.push(() => details.dispose());
  // low tier (no blur pass): the curtain wall + doors read as frosted glass, the mall behind stays soft
  const frostMat = own(new THREE.MeshBasicMaterial({ color: "#dfe8ee", transparent: true, opacity: 0.5, depthWrite: false }));
  const frost = new THREE.Mesh(own(new THREE.PlaneGeometry(legIn * 2, springY + legIn - Y0)), frostMat);
  frost.position.set(0, (springY + legIn + Y0) / 2, doorU - 0.06);
  frost.renderOrder = 3;
  frost.name = "entrance-frost";
  group.add(frost);

  /* ---------------- hit target */
  const hitGeo = own(new THREE.BoxGeometry(legIn * 2 + 0.3, springY - Y0 + 0.3, archZ1 - archZ0 + 1.2));
  const hitMat = own(new THREE.MeshBasicMaterial({ visible: false }));
  const hit = new THREE.Mesh(hitGeo, hitMat);
  hit.position.set(0, (Y0 + springY) / 2, (archZ0 + archZ1) / 2 + 0.4);
  hit.name = "entrance-enter";
  hit.userData.action = "enter-mall";
  group.add(hit);

  /* ---------------- reveal (fade the tall portal for the inside view) */
  const tallMats: THREE.Material[] = [goldMat, bronzeMat, tSteelMat, tAluMat, tLedMat, tGlassMat, doorGlassMat, warmMat, crownMat, crownBackMat, scrMat, glowMat];
  tallMats.push(...details.tallMats);
  const base = new Map(tallMats.map((m) => [m, { o: m.opacity, t: m.transparent, d: m.depthWrite }]));
  const tallObjs: THREE.Object3D[] = [...details.tall, arch, archFace, crown, scr, glow, ...doorPanels, ...meshes.filter((m) => m.name.startsWith("entrance-portal") || m.name === "entrance-vestibule-light")];
  let reveal = 1;
  const setReveal = (r: number) => {
    reveal = Math.max(0, Math.min(1, r));
    for (const m of tallMats) {
      const b = base.get(m)!;
      const fading = reveal < 0.999;
      const wantT = b.t || fading;
      if (m.transparent !== wantT) {
        m.transparent = wantT;
        m.needsUpdate = true;
      }
      m.opacity = b.o * reveal;
      m.depthWrite = fading ? false : b.d;
    }
    for (const o of tallObjs) o.visible = reveal > 0.01;
    frost.visible = lowQ() && reveal > 0.01;
    frostMat.opacity = 0.5 * reveal;
  };

  /* ---------------- daylight */
  let daylight = opts.daylight ?? 1;
  const setDaylight = (d: number) => {
    daylight = Math.max(0, Math.min(1, d));
    const night = 1 - daylight;
    // Kevin: "the glow is too bright". LEDs stay at their own colour (no HDR boost -> no white clipping,
    // only the brightest pixels touch the bloom threshold); the arch is lit gold metal, barely emissive;
    // the atrium glow behind the curtain wall is a faint warm tint, never a milky veil over the glass
    ledMat.color.setScalar(0.92 + 0.12 * night);
    tLedMat.color.setScalar(0.9 + 0.15 * night);
    warmMat.color.set(WARM).multiplyScalar(0.75 + 0.25 * night);
    glowMat.color.set(WARM).multiplyScalar(0.03 + 0.09 * night);
    crownMat.color.setScalar(0.92 + 0.12 * night);
    goldMat.emissiveIntensity = 0.12 * night;
    bronzeMat.emissiveIntensity = 0.06 * night;
    scrMat.color.setScalar(1.0);
    details.setNight(night);
    fcPave.roughness = fcRough * (1 - 0.6 * night);
  };

  /* ---------------- trailer: video when the file exists, else the animated placeholder */
  let mode: "placeholder" | "video" | "poster" = "placeholder";
  let video: HTMLVideoElement | null = null;
  let vTex: THREE.VideoTexture | null = null;
  let posterTex: THREE.Texture | null = null;
  let disposed = false;
  const url = opts.trailerUrl ?? (process.env.NEXT_PUBLIC_TRAILER_URL || "/media/trailer.mp4");
  const startVideo = () => {
    if (typeof document === "undefined" || video || lowQ()) return;
    const v = document.createElement("video");
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.crossOrigin = "anonymous";
    v.preload = "auto";
    v.addEventListener("loadeddata", () => {
      if (disposed || lowQ() || video !== v) return;
      vTex = new THREE.VideoTexture(v);
      vTex.colorSpace = THREE.SRGBColorSpace;
      scrMat.map = vTex;
      scrMat.needsUpdate = true;
      mode = "video";
      opts.requestRender?.();
    });
    v.addEventListener("error", () => {
      if (video === v) video = null;
    });
    v.src = url;
    video = v;
  };
  const startPoster = () => {
    if (typeof document === "undefined" || posterTex) return;
    new THREE.TextureLoader().load(
      opts.posterUrl ?? "/media/trailer-poster.jpg",
      (t) => {
        if (disposed || !lowQ()) return t.dispose();
        t.colorSpace = THREE.SRGBColorSpace;
        posterTex = t;
        scrMat.map = t;
        scrMat.needsUpdate = true;
        mode = "poster";
        opts.requestRender?.();
      },
      undefined,
      () => {},
    );
  };
  const applyQuality = () => {
    if (lowQ()) {
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        video = null;
      }
      vTex?.dispose();
      vTex = null;
      scrMat.map = posterTex ?? phTex;
      mode = posterTex ? "poster" : "placeholder";
      scrMat.needsUpdate = true;
      startPoster();
    } else {
      if (mode !== "video") {
        scrMat.map = phTex;
        mode = "placeholder";
        scrMat.needsUpdate = true;
      }
      startVideo();
    }
  };
  applyQuality();

  /* ---------------- doors animation */
  let doorT = 0; // 0 closed .. 1 open
  let doorTarget = 0;
  let doorSpeed = 1 / 1.2;
  let doorResolve: (() => void)[] = [];
  const placeDoors = () => {
    const e = doorT < 0.5 ? 2 * doorT * doorT : 1 - Math.pow(-2 * doorT + 2, 2) / 2;
    for (const p of doorPanels) p.position.x = p.userData.closedX + (p.userData.openX - p.userData.closedX) * e;
  };
  const moveDoors = (target: number, ms = 1200) =>
    new Promise<void>((res) => {
      doorTarget = target;
      doorSpeed = 1000 / Math.max(1, ms);
      if (doorT === target) return res();
      doorResolve.push(res);
      opts.requestRender?.();
    });

  /* ---------------- per-frame */
  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  let phAcc = 1;
  let onScreen = true;
  const update = (dt: number, t: number, camera?: THREE.Camera) => {
    let busy = false;
    if (doorT !== doorTarget) {
      const d = Math.sign(doorTarget - doorT) * dt * doorSpeed;
      doorT = Math.abs(doorTarget - doorT) <= Math.abs(d) ? doorTarget : doorT + d;
      placeDoors();
      busy = true;
      if (doorT === doorTarget) {
        const rs = doorResolve;
        doorResolve = [];
        rs.forEach((r) => r());
      }
    }
    if (camera) {
      scr.updateWorldMatrix(true, false);
      sphere.set(new THREE.Vector3(), scrW * 0.6).applyMatrix4(scr.matrixWorld);
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
      onScreen = frustum.intersectsSphere(sphere);
    }
    const visible = onScreen && reveal > 0.05 && !(typeof document !== "undefined" && document.hidden);
    if (mode === "video" && video) {
      if (visible && video.paused) void video.play().catch(() => {});
      else if (!visible && !video.paused) video.pause();
      if (visible) busy = true;
    } else if (mode === "placeholder" && phCanvas && !lowQ() && visible) {
      phAcc += dt;
      if (phAcc >= 1 / 20) {
        phAcc = 0;
        drawPlaceholder(phCanvas, t);
        phTex.needsUpdate = true;
      }
      busy = true;
    }
    if (details.update(dt, t, doorT, reveal)) busy = true;
    return busy;
  };

  setDaylight(daylight);
  setReveal(opts.reveal ?? 1);
  placeDoors();

  const anchor = (): EntranceAnchor => {
    group.updateWorldMatrix(true, true);
    const w = (x: number, y: number, z: number) => group.localToWorld(new THREE.Vector3(x, y, z));
    const box = new THREE.Box3();
    for (const m of [...meshes, arch, crown, scr, group.getObjectByName("entrance-forecourt")!]) box.expandByObject(m);
    const corners: THREE.Vector3[] = [];
    for (const x of [xL, xR]) for (const y of [FY - 0.5, crownY0 + crownH]) for (const z of [-1.0, FD]) corners.push(w(x, y, z));
    return {
      door: w(0, Y0 + doorH / 2, doorU),
      outside: w((xL + xR) / 2, FY, (fcFront + FD) / 2),
      inside: w(0, 0, cornerU - 1.2),
      normal: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      frame: { min: box.min.clone(), max: box.max.clone() },
      corners,
    };
  };

  return {
    group,
    hit,
    pick: (ray) => reveal > 0.5 && ray.intersectObject(hit, false).length > 0,
    anchor,
    screen: {
      mesh: scr,
      get video() {
        return video;
      },
      get mode() {
        return mode;
      },
    },
    openDoors: (ms) => moveDoors(1, ms),
    closeDoors: (ms) => moveDoors(0, ms),
    setDaylight,
    setReveal,
    setHover: (on: boolean) => details.setHover(on),
    setPosters: (list: Poster[]) => details.setPosters(list),
    setQuality: (q) => {
      if (q === quality) return;
      quality = q;
      applyQuality();
      frost.visible = lowQ() && reveal > 0.01;
    },
    update,
    dispose: () => {
      disposed = true;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      vTex?.dispose();
      posterTex?.dispose();
      disposers.forEach((d) => d());
      group.removeFromParent();
    },
  };
}

/* ------------------------------------------------------------------ helpers */
/** distance from the dome centre to the mall's front corner, along the entrance direction */
function cornerLocal(d: DomeInfo, a: number) {
  return ((d.x1 ?? 0) - d.cx) * Math.cos(a) + ((d.z1 ?? 0) - d.cz) * Math.sin(a);
}

/** vertical warm gradient (bright at the floor, fading up into the arch) for the atrium glow */
function glowTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 256, 0, 0);
  gr.addColorStop(0, "rgba(255,255,255,0.95)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.55)");
  gr.addColorStop(1, "rgba(255,255,255,0.08)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 256);
  const side = g.createLinearGradient(0, 0, 64, 0);
  side.addColorStop(0, "rgba(0,0,0,0.5)");
  side.addColorStop(0.2, "rgba(0,0,0,0)");
  side.addColorStop(0.8, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,0.5)");
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = side;
  g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
