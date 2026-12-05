import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { drawPlaceholder, drawWordmark } from "./screen";

/**
 * T-5 — the MASSIVE ENTRANCE in the front of T-1's glass dome.
 *
 *   a grand portal shaped like the Vibe Tribe golden arch (public/brand/vibe-tribe-mark.svg) at building
 *   scale, with the mark's teal "signal" dot + arc glowing on top; sliding glass doors under a glowing
 *   VIBE TRIBE wordmark band and a big 16:9 trailer screen in the arch opening; a glass vestibule through
 *   the dome ring and a low glass-railed bridge over the moat to the mall's front corner; a raised podium
 *   with steps down to a paved forecourt (the logo's Tribe Center diamond inlaid in teal), planters with
 *   trees, lamp posts and teal bollards along a light-edged slab.
 *
 * Local frame: origin on the dome ring at the entrance angle (ground y = 0), +Z = outward (toward the
 * camera for the default 45°), +X = screen right. Everything is merged per material (≈ 20 draw calls).
 *
 *   const e = mountEntrance(scene, terraceDome(rooms), { quality, daylight });
 *   onFrame((dt, t) => e.update(dt, t, camera) && requestRender());
 *   if (e.pick(raycaster)) await e.openDoors();   // then glide the camera to e.anchor().inside
 *   e.setReveal(0);  // inside view: the tall portal fades out so it never covers the plaza / storefronts
 */

export type DomeInfo = { cx: number; cz: number; R: number; scaleY?: number; baseY?: number; x1?: number; z1?: number };
export type EntranceOptions = {
  quality?: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight?: number;
  /** direction of the entrance from the dome centre, degrees in the XZ plane (45 = +X+Z = toward the default camera) */
  angleDeg?: number;
  /** overall portal size multiplier (default 1.35 = arch 6.2 wide, 9.3 tall) */
  scale?: number;
  /** trailer video; default NEXT_PUBLIC_TRAILER_URL, then /media/trailer.mp4 */
  trailerUrl?: string;
  /** poster for the low tier (no video there); default /media/trailer-poster.jpg, falls back to the placeholder frame */
  posterUrl?: string;
  /** 1 = full portal (arrival), 0 = only the low forecourt (inside view) */
  reveal?: number;
  /** called when an async texture (video / poster) becomes ready */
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
  /** world box of the whole entrance (portal + forecourt): fit the arrival camera to this */
  frame: { min: THREE.Vector3; max: THREE.Vector3 };
};
export type EntranceHandle = {
  group: THREE.Group;
  /** the "Enter" hit target (invisible box over the doors + arch opening); userData.action = "enter-mall" */
  hit: THREE.Mesh;
  /** true if the ray hits the doors (and the portal is revealed) */
  pick(ray: THREE.Raycaster): boolean;
  anchor(): EntranceAnchor;
  screen: { mesh: THREE.Mesh; video: HTMLVideoElement | null; readonly mode: "placeholder" | "video" | "poster" };
  /** slide the doors open (needs update() each frame); resolves when fully open */
  openDoors(ms?: number): Promise<void>;
  closeDoors(ms?: number): Promise<void>;
  setDaylight(d: number): void;
  setReveal(r: number): void;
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
  const S = opts.scale ?? 1.35;

  const group = new THREE.Group();
  group.name = "dome-entrance";
  group.position.set(dome.cx + R * Math.cos(a), 0, dome.cz + R * Math.sin(a));
  group.rotation.y = Math.PI / 2 - a;
  scene.add(group);
  const disposers: (() => void)[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (disposers.push(() => x.dispose()), x);

  // ring curve in local coords (dome centre at (0, -R)): z of the circle of radius r at local x
  const ringZ = (r: number, x: number) => Math.sqrt(Math.max(0, r * r - x * x)) - R;

  /* ---------------- dimensions (local units) */
  const W = 4.6 * S; // outer arch width
  const s = W / 38; // svg px -> units (the mark's arch is 38 px wide)
  const legIn = 10 * s; // half opening
  const legOut = 19 * s;
  const Y0 = 0.12; // podium / vestibule / door floor
  const FY = -0.2; // forecourt top
  const archZ0 = 0.45,
    archZ1 = 1.15;
  const doorU = 1.0;
  const doorTop = Y0 + 1.55 * S;
  const FW = Math.max(4.3, legOut + 2.0); // forecourt half width
  const FD = 5.0 * Math.max(1, S * 0.9); // forecourt depth
  const podW = legOut + 0.45;
  const podFront = 1.55;
  const steps = 4;
  const tread = 0.14;
  const fcFront = podFront + tread * (steps - 1);

  /* ---------------- materials */
  // low layer (always visible): forecourt, steps, planters, lamps, bridge
  const stoneMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }));
  const metalMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 }));
  const plantMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true }));
  const ledMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const glassMat = own(new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false }));
  const paveTex = own(paving());
  const paveMat = own(new THREE.MeshStandardMaterial({ map: paveTex, roughness: 0.78, metalness: 0.02 }));
  const slabSideMat = own(new THREE.MeshStandardMaterial({ color: "#1c2027", roughness: 0.7, metalness: 0.1 }));
  // tall layer (fades with setReveal): the portal
  const goldMat = own(new THREE.MeshStandardMaterial({ color: "#e0aa55", roughness: 0.26, metalness: 0.92, emissive: "#3a2508", emissiveIntensity: 0 }));
  const tMetalMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 }));
  const tLedMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const tGlassMat = own(new THREE.MeshStandardMaterial({ color: "#d9f0f4", transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }));
  const doorGlassMat = own(new THREE.MeshStandardMaterial({ color: "#cfeef0", transparent: true, opacity: 0.34, roughness: 0.03, metalness: 0.3, depthWrite: false }));
  const warmMat = own(new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false }));

  const lowBins = { stone: new Bin(), metal: new Bin(), plant: new Bin(), led: new Bin(), glass: new Bin() };
  const tallBins = { metal: new Bin(), led: new Bin(), glass: new Bin(), warm: new Bin() };

  /* ---------------- forecourt slab (curved back edge on the plinth, chamfered front) */
  {
    const rb = R + 0.36;
    const shape = new THREE.Shape();
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const x = -FW + (2 * FW * i) / N;
      if (i === 0) shape.moveTo(x, ringZ(rb, x));
      else shape.lineTo(x, ringZ(rb, x));
    }
    const ch = 0.7;
    shape.lineTo(FW, FD - ch);
    shape.lineTo(FW - ch, FD);
    shape.lineTo(-FW + ch, FD);
    shape.lineTo(-FW, FD - ch);
    shape.closePath();
    const g = own(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false, curveSegments: 1 }));
    g.rotateX(Math.PI / 2);
    g.translate(0, FY, 0);
    const fc = new THREE.Mesh(g, [paveMat, slabSideMat]);
    fc.name = "entrance-forecourt";
    fc.receiveShadow = true;
    group.add(fc);
    // teal light edge along the open sides + front (the logo's slab edge)
    const e = (ax: number, az: number, bx: number, bz: number) => lowBins.led.beam(ax, az, bx, bz, FY - 0.075, 0.05, 0.03, TEAL);
    const o = 0.012;
    e(-FW - o, ringZ(rb, FW) + 0.1, -FW - o, FD - ch);
    e(FW + o, ringZ(rb, FW) + 0.1, FW + o, FD - ch);
    e(-FW - o * 0.7, FD - ch, -FW + ch, FD + o * 0.7);
    e(FW + o * 0.7, FD - ch, FW - ch, FD + o * 0.7);
    e(-FW + ch, FD + o, FW - ch, FD + o);
    // a soft teal under-glow band lower on the slab side
    const e2 = (ax: number, az: number, bx: number, bz: number) => lowBins.led.beam(ax, az, bx, bz, FY - 0.47, 0.02, 0.025, "#3d8f88");
    e2(-FW + ch, FD + o, FW - ch, FD + o);
    e2(-FW - o, ringZ(rb, FW) + 0.1, -FW - o, FD - ch);
    e2(FW + o, ringZ(rb, FW) + 0.1, FW + o, FD - ch);
  }

  /* ---------------- podium + steps */
  {
    const back = ringZ(R - 0.12, podW) - 0.05;
    lowBins.stone.box(-podW, -0.66, back, podW, Y0, podFront, "#5d646c");
    // gold nosing on the podium edge
    lowBins.led.box(-podW, Y0 - 0.012, podFront - 0.002, podW, Y0 + 0.004, podFront + 0.012, GOLD);
    for (let k = 1; k < steps; k++) {
      const top = Y0 - ((Y0 - FY) * k) / steps;
      const u0 = podFront + tread * (k - 1);
      lowBins.stone.box(-podW + 0.02 * k, FY - 0.05, u0, podW - 0.02 * k, top, u0 + tread, k % 2 ? "#6c737b" : "#666d75");
    }
    // step lights at both ends
    for (const sx of [-1, 1]) lowBins.led.box(sx * (podW - 0.12) - 0.05, FY + 0.01, fcFront + 0.01, sx * (podW - 0.12) + 0.05, FY + 0.04, fcFront + 0.03, WARM);
  }

  /* ---------------- the diamond inlay (Tribe Center tile of the logo; a world-axis square = a diamond on screen) */
  {
    const c = (fcFront + FD) / 2 + 0.1;
    const h = Math.min(1.35, (FD - fcFront) / 2 - 0.25);
    const y = FY + 0.004;
    // a world-axis square in local coords: corners at (0,c±h), (±h,c)
    // shape in (x, -u), rotated -90° about X so it lies in XZ facing up
    const dia = new THREE.Shape();
    dia.moveTo(0, -(c - h));
    dia.lineTo(h, -c);
    dia.lineTo(0, -(c + h));
    dia.lineTo(-h, -c);
    dia.closePath();
    const dg = new THREE.ShapeGeometry(dia);
    dg.rotateX(-Math.PI / 2);
    dg.translate(0, y + 0.001, 0);
    lowBins.stone.add(dg, null, INK);
    const w = 0.045;
    const L = (ax: number, az: number, bx: number, bz: number, col: string, ww = w) => lowBins.led.beam(ax, az, bx, bz, y, 0.006, ww, col);
    L(0, c - h, h, c, TEAL);
    L(h, c, 0, c + h, TEAL);
    L(0, c + h, -h, c, TEAL);
    L(-h, c, 0, c - h, TEAL);
    // the two cross lines (2x2 plaza)
    L(-h / 2, c - h / 2, h / 2, c + h / 2, "#3f7f7a", 0.025);
    L(h / 2, c - h / 2, -h / 2, c + h / 2, "#3f7f7a", 0.025);
  }

  /* ---------------- planters, trees, lamps, benches, bollards */
  {
    const tree = (x: number, z: number, big: number) => {
      const pr = 0.34 * big;
      lowBins.stone.add(new THREE.CylinderGeometry(pr, pr * 0.86, 0.34, lowQ() ? 10 : 20), at(x, FY + 0.17, z), "#e9e6df");
      lowBins.plant.add(new THREE.CylinderGeometry(pr * 0.92, pr * 0.92, 0.02, lowQ() ? 10 : 20), at(x, FY + 0.33, z), "#3b2f25");
      lowBins.metal.add(new THREE.CylinderGeometry(0.03, 0.045, 0.7 * big, 6), at(x, FY + 0.34 + 0.35 * big, z), "#4a3a2c");
      const greens = ["#4f9a4b", "#5aa654", "#468c43"];
      const blobs: [number, number, number, number][] = [
        [0, 0.95, 0, 0.36],
        [0.16, 0.8, 0.08, 0.27],
        [-0.14, 0.82, -0.06, 0.28],
        [0.02, 1.13, -0.03, 0.24],
      ];
      blobs.forEach(([bx, by, bz, br], i) => lowBins.plant.add(new THREE.IcosahedronGeometry(br * big, 1), at(x + bx * big, FY + 0.34 + by * big - 0.2, z + bz * big), greens[i % 3]));
    };
    const lamp = (x: number, z: number) => {
      lowBins.metal.add(new THREE.CylinderGeometry(0.06, 0.08, 0.08, 10), at(x, FY + 0.04, z), STEEL);
      lowBins.metal.add(new THREE.CylinderGeometry(0.022, 0.03, 1.3, 8), at(x, FY + 0.65, z), STEEL);
      lowBins.metal.box(x - 0.11, FY + 1.28, z - 0.04, x + 0.11, FY + 1.31, z + 0.04, STEEL);
      for (const sx of [-1, 1]) lowBins.led.box(x + sx * 0.11 - 0.035, FY + 1.235, z - 0.03, x + sx * 0.11 + 0.035, FY + 1.28, z + 0.03, WARM);
    };
    const bench = (x: number, z: number) => {
      lowBins.stone.box(x - 0.09, FY + 0.15, z - 0.42, x + 0.09, FY + 0.2, z + 0.42, "#b48a63");
      for (const dz of [-0.33, 0.33]) lowBins.metal.box(x - 0.07, FY, z + dz - 0.025, x + 0.07, FY + 0.15, z + dz + 0.025, STEEL);
    };
    const px = FW - 0.55;
    for (const sx of [-1, 1]) {
      tree(sx * px, 0.9, 1.15);
      tree(sx * px, 2.5, 1);
      tree(sx * px, 4.0 * (FD / 5), 0.9);
      lamp(sx * (px - 0.95), 2.3);
      lamp(sx * (px - 0.95), FD - 0.75);
      bench(sx * (px - 0.95), 3.45);
    }
    // bollards with teal heads along the front edge
    for (let x = -FW + 1.2; x <= FW - 1.19; x += 0.85) {
      lowBins.metal.add(new THREE.CylinderGeometry(0.045, 0.05, 0.26, 10), at(x, FY + 0.13, FD - 0.22), STEEL);
      lowBins.led.add(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 10), at(x, FY + 0.22, FD - 0.22), TEAL);
    }
  }

  /* ---------------- vestibule floor + bridge over the moat to the mall's front corner */
  const cornerU = dome.x1 !== undefined && dome.z1 !== undefined ? cornerLocal(dome, a) - R : -2.06;
  const bridgeEnd = cornerU - 0.25;
  const vestBack = -1.0;
  {
    lowBins.stone.box(-legIn, -0.05, vestBack, legIn, Y0, ringZ(R - 0.12, podW) - 0.05 + 0.02, "#5d646c");
    // the ramp: from the vestibule (Y0) down to the mall floor (0.01)
    const bw = 0.85;
    const len = Math.hypot(vestBack - bridgeEnd, Y0 - 0.01);
    const tilt = Math.atan2(Y0 - 0.01, vestBack - bridgeEnd);
    const rg = new THREE.BoxGeometry(bw * 2, 0.08, len);
    const m = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, (Y0 + 0.01) / 2 - 0.04, (vestBack + bridgeEnd) / 2);
    lowBins.stone.add(rg, m, "#6a7179");
    // glass railings on dark posts (low, under the maglev at 0.42)
    const railTop = 0.15;
    for (const sx of [-1, 1]) {
      const x = sx * (bw - 0.03);
      const n = 4;
      for (let i = 0; i <= n; i++) {
        const u = vestBack + ((cornerU + 0.05 - vestBack) * i) / n;
        const y = Y0 + ((0.01 - Y0) * (u - vestBack)) / (bridgeEnd - vestBack);
        lowBins.metal.box(x - 0.012, y - 0.02, u - 0.012, x + 0.012, y + railTop, u + 0.012, STEEL);
      }
      const ga = new THREE.BoxGeometry(0.006, railTop - 0.03, Math.abs(cornerU + 0.05 - vestBack));
      const gm = new THREE.Matrix4().makeRotationX(tilt).setPosition(x, (Y0 + 0.01) / 2 + railTop / 2 - 0.005, (vestBack + cornerU + 0.05) / 2);
      lowBins.glass.add(ga, gm, "#cfe7ee");
      // a teal light line along the deck edge
      const la = new THREE.BoxGeometry(0.02, 0.012, len);
      const lm = new THREE.Matrix4().makeRotationX(tilt).setPosition(sx * (bw + 0.005), (Y0 + 0.01) / 2 - 0.03, (vestBack + bridgeEnd) / 2);
      lowBins.led.add(la, lm, TEAL);
    }
  }

  /* ---------------- THE ARCH (the logo's arch, extruded, gold) */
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
  const archGeo = own(new THREE.ExtrudeGeometry(archShape, { depth: archZ1 - archZ0 - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: lowQ() ? 1 : 3, curveSegments: lowQ() ? 24 : 64 }));
  archGeo.translate(0, Y0, archZ0 + 0.04);
  const arch = new THREE.Mesh(archGeo, goldMat);
  arch.name = "entrance-arch";
  arch.castShadow = true;
  group.add(arch);
  const archTop = Y0 + 57 * s;
  // plinths under the legs (dark stone, gold band)
  for (const sx of [-1, 1]) {
    tallBins.metal.box(sx > 0 ? legIn - 0.06 : -legOut - 0.1, Y0, archZ0 - 0.06, sx > 0 ? legOut + 0.1 : -legIn + 0.06, Y0 + 0.22, archZ1 + 0.06, "#2a2f37");
  }

  // LED outlines on the arch's front face (the mark's highlight, glowing at night)
  {
    const zf = archZ1 + 0.02;
    const outline = (r: number, legX: number, cy: number) => {
      const pts: THREE.Vector3[] = [];
      for (let y = Y0 + 0.24; y < cy; y += 0.4) pts.push(new THREE.Vector3(-legX, y, zf));
      for (let i = 0; i <= 32; i++) {
        const t = Math.PI - (Math.PI * i) / 32;
        pts.push(new THREE.Vector3(r * Math.cos(t), cy + r * Math.sin(t), zf));
      }
      for (let y = cy - 0.4; y > Y0 + 0.24; y -= 0.4) pts.push(new THREE.Vector3(legX, y, zf));
      pts.push(new THREE.Vector3(legX, Y0 + 0.24, zf));
      const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.05);
      tallBins.led.add(new THREE.TubeGeometry(curve, lowQ() ? 60 : 160, 0.022 * S, 5, false), null, "#ffe7b0");
    };
    outline(legOut - 0.09, legOut - 0.09, Y0 + 38 * s);
    outline(legIn + 0.09, legIn + 0.09, Y0 + 36 * s);
  }

  // the signal on top: teal dot + arc (the mark's "new neighbour arriving"), on thin masts
  {
    const dotY = Y0 + 66 * s;
    const dotR = 3.4 * s * 1.1;
    const zc = (archZ0 + archZ1) / 2;
    tallBins.led.add(new THREE.SphereGeometry(dotR, lowQ() ? 12 : 24, lowQ() ? 8 : 16), at(0, dotY, zc), TEAL);
    tallBins.metal.add(new THREE.CylinderGeometry(0.03 * S, 0.04 * S, dotY - dotR - archTop + 0.1, 8), at(0, (archTop + dotY - dotR) / 2, zc), STEEL);
    const acy = Y0 + (90 - 27.94) * s;
    const ar = 12 * s;
    const a0 = Math.asin(((90 - 20) * s + Y0 - acy) / ar);
    const torus = new THREE.TorusGeometry(ar, 0.9 * s, lowQ() ? 6 : 10, lowQ() ? 24 : 48, Math.PI - 2 * a0);
    torus.rotateZ(a0);
    tallBins.led.add(torus, at(0, acy, zc), "#8fd8cf");
    for (const sx of [-1, 1]) {
      const ex = sx * ar * Math.cos(a0);
      const ey = acy + ar * Math.sin(a0);
      const baseY = Y0 + 38 * s + Math.sqrt(legOut * legOut - ex * ex);
      tallBins.metal.add(new THREE.CylinderGeometry(0.018 * S, 0.025 * S, ey - baseY + 0.05, 6), at(ex, (ey + baseY) / 2, zc), STEEL);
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
    // frame: corner posts, roof edges
    for (const sx of [-1, 1]) {
      for (const u of [vestBack, (vestBack + vz1) / 2]) tallBins.metal.box(sx * ix - 0.025, Y0, u - 0.025, sx * ix + 0.025, vh + 0.03, u + 0.025, STEEL);
      tallBins.metal.box(sx * ix - 0.03, vh, vestBack - 0.03, sx * ix + 0.03, vh + 0.05, vz1, STEEL);
    }
    tallBins.metal.box(-ix - 0.03, vh, vestBack - 0.03, ix + 0.03, vh + 0.05, vestBack + 0.03, STEEL);
    // warm ceiling light strip + a lit inner door frame (the inside glows through the glass)
    tallBins.warm.box(-ix * 0.7, vh - 0.03, vestBack + 0.15, ix * 0.7, vh - 0.012, vz1 - 0.1, WARM);
  }

  /* ---------------- doors: fixed side lights + two sliding panels */
  const panelW = Math.min(0.58 * S, legIn / 2);
  const doorH = doorTop - Y0;
  const doorPanels: THREE.Group[] = [];
  const doorGeos: THREE.BufferGeometry[] = [];
  {
    // transom + threshold (gold)
    tallBins.led.box(-legIn, doorTop, doorU - 0.06, legIn, doorTop + 0.06, doorU + 0.06, GOLD);
    tallBins.metal.box(-legIn, Y0, doorU - 0.06, legIn, Y0 + 0.012, doorU + 0.06, "#b98f4a");
    // fixed side lights
    for (const sx of [-1, 1]) {
      const x0 = sx * panelW,
        x1 = sx * legIn;
      tallBins.glass.box(Math.min(x0, x1), Y0, doorU - 0.03, Math.max(x0, x1), doorTop, doorU - 0.022, "#d9f0f4");
      tallBins.metal.box(x0 - 0.02, Y0, doorU - 0.045, x0 + 0.02, doorTop, doorU - 0.005, STEEL);
    }
    // sliding panels (own groups, animated)
    const pg = new THREE.BoxGeometry(panelW - 0.04, doorH - 0.08, 0.012);
    const frame = new Bin();
    const fw = 0.03;
    frame.box(-panelW / 2, 0, -0.012, -panelW / 2 + fw, doorH, 0.012, STEEL);
    frame.box(panelW / 2 - fw, 0, -0.012, panelW / 2, doorH, 0.012, STEEL);
    frame.box(-panelW / 2, 0, -0.012, panelW / 2, fw * 1.6, 0.012, STEEL);
    frame.box(-panelW / 2, doorH - fw, -0.012, panelW / 2, doorH, 0.012, STEEL);
    // gold pull bars
    frame.box(-0.012, doorH * 0.32, 0.012, 0.012, doorH * 0.68, 0.03, "#e0aa55");
    const fg = frame.build()!;
    doorGeos.push(pg, fg);
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.name = sx < 0 ? "door-left" : "door-right";
      const glass = new THREE.Mesh(pg, doorGlassMat);
      glass.position.y = doorH / 2;
      glass.renderOrder = 4;
      const fr = new THREE.Mesh(fg, tMetalMat);
      g.add(glass, fr);
      g.position.set((sx * panelW) / 2, Y0, doorU + 0.02);
      g.userData.closedX = (sx * panelW) / 2;
      g.userData.openX = (sx * panelW) / 2 + sx * (panelW - 0.02);
      doorPanels.push(g);
      group.add(g);
    }
  }

  /* ---------------- wordmark band + trailer screen in the arch opening */
  const bandY0 = doorTop + 0.1;
  const bandH = 0.48 * S;
  const scrW = legIn * 2 - 0.22;
  const scrH = (scrW * 9) / 16;
  const scrY0 = bandY0 + bandH + 0.12;
  const springY = Y0 + 36 * s;
  {
    // dark bezels (one box behind band + screen)
    tallBins.metal.box(-legIn + 0.01, bandY0 - 0.04, doorU - 0.1, legIn - 0.01, bandY0 + bandH + 0.04, doorU + 0.02, INK);
    tallBins.metal.box(-legIn + 0.01, scrY0 - 0.06, doorU - 0.1, legIn - 0.01, scrY0 + scrH + 0.06, doorU + 0.02, "#0b0f15");
    // gold trim lines on the bezel edges
    tallBins.led.box(-legIn + 0.01, scrY0 + scrH + 0.06, doorU - 0.1, legIn - 0.01, scrY0 + scrH + 0.08, doorU + 0.03, GOLD);
  }
  const bandTex = own(new THREE.CanvasTexture(drawWordmark(1024, Math.round((1024 * bandH) / (legIn * 2 - 0.06)))));
  bandTex.colorSpace = THREE.SRGBColorSpace;
  bandTex.anisotropy = 4;
  const bandMat = own(new THREE.MeshBasicMaterial({ map: bandTex, toneMapped: false }));
  const bandGeo = own(new THREE.PlaneGeometry(legIn * 2 - 0.06, bandH));
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.set(0, bandY0 + bandH / 2, doorU + 0.024);
  band.name = "entrance-wordmark";
  group.add(band);

  const phCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (phCanvas) {
    phCanvas.width = 960;
    phCanvas.height = 540;
    drawPlaceholder(phCanvas, 0, true);
  }
  const phTex = own(phCanvas ? new THREE.CanvasTexture(phCanvas) : new THREE.Texture());
  phTex.colorSpace = THREE.SRGBColorSpace;
  const scrMat = own(new THREE.MeshBasicMaterial({ map: phTex, toneMapped: false }));
  const scrGeo = own(new THREE.PlaneGeometry(scrW, scrH));
  const scr = new THREE.Mesh(scrGeo, scrMat);
  scr.position.set(0, scrY0 + scrH / 2, doorU + 0.024);
  scr.name = "entrance-screen";
  group.add(scr);

  // glass fan above the screen, up into the arch crown (gold radial mullions)
  {
    const fanY0 = scrY0 + scrH + 0.08;
    {
      const fan = new THREE.Shape();
      const ix = legIn - 0.02;
      fan.moveTo(-ix, fanY0);
      fan.lineTo(ix, fanY0);
      fan.lineTo(ix, springY);
      fan.absarc(0, springY, ix, 0, Math.PI, false);
      fan.lineTo(-ix, fanY0);
      const fg = new THREE.ShapeGeometry(fan, lowQ() ? 16 : 40);
      fg.translate(0, 0, doorU - 0.05);
      tallBins.glass.add(fg, null, "#d9f0f4");
      const n = 7;
      for (let i = 1; i < n; i++) {
        const t = (Math.PI * i) / n;
        const len = ix;
        const g = new THREE.BoxGeometry(len, 0.025, 0.03);
        const m = new THREE.Matrix4().makeRotationZ(t).setPosition((Math.cos(t) * len) / 2, springY + (Math.sin(t) * len) / 2, doorU - 0.04);
        tallBins.led.add(g, m, "#e8b865");
      }
      tallBins.led.box(-ix, springY - 0.012, doorU - 0.055, ix, springY + 0.012, doorU - 0.025, "#e8b865");
      tallBins.led.add(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16).rotateX(Math.PI / 2), at(0, springY, doorU - 0.035), GOLD);
    }
  }

  /* ---------------- build the merged meshes */
  const meshes: THREE.Mesh[] = [];
  const addBin = (bin: Bin, mat: THREE.Material, name: string, order = 0, shadow = false) => {
    const g = bin.build();
    if (!g) return;
    own(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.renderOrder = order;
    m.receiveShadow = shadow;
    m.castShadow = shadow;
    meshes.push(m);
    group.add(m);
  };
  addBin(lowBins.stone, stoneMat, "entrance-stone", 0, true);
  addBin(lowBins.metal, metalMat, "entrance-metal", 0, true);
  addBin(lowBins.plant, plantMat, "entrance-plants", 0, true);
  addBin(lowBins.led, ledMat, "entrance-lights");
  addBin(lowBins.glass, glassMat, "entrance-bridge-glass", 3);
  addBin(tallBins.metal, tMetalMat, "entrance-portal-metal", 0, true);
  addBin(tallBins.led, tLedMat, "entrance-portal-led");
  addBin(tallBins.glass, tGlassMat, "entrance-portal-glass", 4);
  addBin(tallBins.warm, warmMat, "entrance-vestibule-light");
  doorGeos.forEach((g) => own(g));

  /* ---------------- hit target */
  const hitGeo = own(new THREE.BoxGeometry(legIn * 2 + 0.2, springY - Y0 + 0.2, archZ1 - archZ0 + 1.0));
  const hitMat = own(new THREE.MeshBasicMaterial({ visible: false }));
  const hit = new THREE.Mesh(hitGeo, hitMat);
  hit.position.set(0, (Y0 + springY) / 2, (archZ0 + archZ1) / 2 + 0.3);
  hit.name = "entrance-enter";
  hit.userData.action = "enter-mall";
  group.add(hit);

  /* ---------------- reveal (fade the tall portal for the inside view) */
  const tallMats: THREE.Material[] = [goldMat, tMetalMat, tLedMat, tGlassMat, doorGlassMat, warmMat, bandMat, scrMat];
  const base = new Map(tallMats.map((m) => [m, { o: m.opacity, t: m.transparent, d: m.depthWrite }]));
  const tallObjs: THREE.Object3D[] = [arch, band, scr, ...doorPanels, ...meshes.filter((m) => m.name.startsWith("entrance-portal") || m.name === "entrance-vestibule-light")];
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
  };

  /* ---------------- daylight */
  let daylight = opts.daylight ?? 1;
  const setDaylight = (d: number) => {
    daylight = Math.max(0, Math.min(1, d));
    const night = 1 - daylight;
    ledMat.color.setScalar(1.0 + 1.1 * night);
    tLedMat.color.setScalar(1.0 + 1.3 * night);
    warmMat.color.set(WARM).multiplyScalar(0.8 + 1.0 * night);
    goldMat.emissiveIntensity = 0.6 * night;
    goldMat.roughness = 0.26 + 0.1 * night;
    bandMat.color.setScalar(0.95 + 0.6 * night);
    scrMat.color.setScalar(1.0);
    tGlassMat.color.set(night > 0.5 ? "#7fb6bd" : "#d9f0f4");
    glassMat.color.set(night > 0.5 ? "#7fb6bd" : "#d6eef2");
    doorGlassMat.color.set(night > 0.5 ? "#ffe2b8" : "#cfeef0");
    doorGlassMat.opacity = (night > 0.5 ? 0.42 : 0.34) * reveal;
    base.get(doorGlassMat)!.o = night > 0.5 ? 0.42 : 0.34;
    paveMat.color.set(night > 0.5 ? "#9aa3ad" : "#ffffff");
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
      if (disposed || lowQ()) return;
      vTex = new THREE.VideoTexture(v);
      vTex.colorSpace = THREE.SRGBColorSpace;
      scrMat.map = vTex;
      scrMat.needsUpdate = true;
      mode = "video";
      opts.requestRender?.();
    });
    v.addEventListener("error", () => {
      video = null;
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
        drawPlaceholder(phCanvas, t, false);
        phTex.needsUpdate = true;
      }
      busy = true;
    }
    return busy;
  };

  setDaylight(daylight);
  setReveal(opts.reveal ?? 1);
  placeDoors();

  const anchor = (): EntranceAnchor => {
    group.updateWorldMatrix(true, true);
    const w = (x: number, y: number, z: number) => group.localToWorld(new THREE.Vector3(x, y, z));
    const box = new THREE.Box3();
    for (const m of [...meshes, arch, group.getObjectByName("entrance-forecourt")!]) box.expandByObject(m);
    return {
      door: w(0, Y0 + doorH / 2, doorU),
      outside: w(0, FY, (fcFront + FD) / 2),
      inside: w(0, 0, cornerU - 1.2),
      normal: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      frame: { min: box.min.clone(), max: box.max.clone() },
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
    setQuality: (q) => {
      if (q === quality) return;
      quality = q;
      applyQuality();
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
/** diagonal distance from the dome centre to the mall's front corner, along the entrance direction */
function cornerLocal(d: DomeInfo, a: number) {
  const dx = (d.x1 ?? 0) - d.cx;
  const dz = (d.z1 ?? 0) - d.cz;
  return dx * Math.cos(a) + dz * Math.sin(a);
}

/** light stone paving (2x2 slabs per unit) as a repeating canvas texture */
function paving(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#7b828a";
  g.fillRect(0, 0, 256, 256);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const v = 118 + Math.round(rnd() * 14);
      g.fillStyle = `rgb(${v},${v + 6},${v + 13})`;
      g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
      for (let k = 0; k < 220; k++) {
        const s = 100 + Math.round(rnd() * 40);
        g.fillStyle = `rgba(${s},${s + 5},${s + 10},0.25)`;
        g.fillRect(i * 128 + 3 + rnd() * 120, j * 128 + 3 + rnd() * 120, 2, 2);
      }
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1.25, 1.25);
  t.anisotropy = 4;
  return t;
}

