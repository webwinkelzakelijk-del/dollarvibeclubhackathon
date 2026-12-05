import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { boxUV, getMallMaterials, type MallMaterials } from "@/features/terrace/materials";
import { drawGlow, drawSigns, drawStage } from "./canvas";
import { DAIS_Y, festoonAt, festoonSpans, plazaSpec, type PlazaBounds } from "./layout";

/**
 * T-5 — TRIBE CENTER, the plaza in the middle of the terrace mall.
 *
 *   the golden Vibe Tribe arch on a stepped granite plinth inside a fountain (water ring with jets, cheap
 *   shaders), warm uplights on the arch; a light terrazzo rotunda with brass rings and the Vibe Tribe mark
 *   inlaid in brass; a low launch stage with a panoramic LED backdrop (setStageMessage); two curved seating
 *   islands, planters with trees, a coffee cart and an info desk; flush floor lights and festoon strings
 *   radiating from the teal "signal" dot above the arch. Night: warm and gold; day: bright and clean.
 *
 *   const plaza = mountPlaza(root, PLAZA, { renderer, quality, daylight, requestRender });
 *   onFrame((dt, t) => plaza.update(dt, t) && keepAnimating());
 *
 * It draws the whole plaza INCLUDING the dais (replaces T-1's plaza() props + the kit plaza centre).
 * Layout + checks: layout.ts, check.ts (0 overlaps, 0 store / ad occlusion from the default camera).
 */
export type PlazaOptions = {
  renderer?: THREE.WebGLRenderer;
  quality?: "low" | "medium" | "high";
  /** 0 night .. 1 day */
  daylight?: number;
  requestRender?: () => void;
};
export type PlazaHandle = {
  group: THREE.Group;
  /** fountain animation; returns true while it wants frames (medium / high) */
  update(dt: number, t: number): boolean;
  setDaylight(d: number): void;
  setQuality(q: "low" | "medium" | "high"): void;
  /** the launch stage's LED backdrop, e.g. ("Welcome Lumen Labs", "New neighbor moved in") */
  setStageMessage(title: string, sub?: string): void;
  /** world centre of the stage backdrop (for overlays) */
  stageAnchor(): THREE.Vector3;
  dispose(): void;
};
export { plazaVolumes, plazaProps, plazaSpec } from "./layout";
export type { PlazaBounds } from "./layout";

const GOLD = "#f2c06b";
const TEAL = "#72c6bd";
const WARM = "#ffd29a";
const STEEL = "#23272e";

/* ------------------------------------------------------------------ merge bins */
const tmpC = new THREE.Color();
class Bin {
  list: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, color: THREE.ColorRepresentation = "#ffffff") {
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
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color?: THREE.ColorRepresentation, m?: THREE.Matrix4) {
    const g = new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, m ?? null, color);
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
const rotY = (a: number, x: number, y: number, z: number) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
/** flat annulus sector in the XZ plane (angles from +z toward +x), as a ShapeGeometry facing up at y */
function flatRing(r0: number, r1: number, y: number, a0 = 0, a1 = Math.PI * 2, seg = 96) {
  const sh = new THREE.Shape();
  const P = (r: number, a: number) => [r * Math.sin(a), -r * Math.cos(a)] as const; // shape y = -z (rotateX -90)
  const n = Math.max(8, Math.round((seg * (a1 - a0)) / (Math.PI * 2)));
  sh.moveTo(...P(r1, a0));
  for (let i = 1; i <= n; i++) sh.lineTo(...P(r1, a0 + ((a1 - a0) * i) / n));
  for (let i = n; i >= 0; i--) sh.lineTo(...P(r0, a0 + ((a1 - a0) * i) / n));
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}
/** solid annulus sector extruded from y0 to y1 */
function ringSolid(r0: number, r1: number, y0: number, y1: number, a0 = 0, a1 = Math.PI * 2, seg = 96) {
  const sh = new THREE.Shape();
  const P = (r: number, a: number) => [r * Math.sin(a), r * Math.cos(a)] as const; // shape y = +z (rotateX +90)
  const full = a1 - a0 >= Math.PI * 2 - 1e-6;
  const n = Math.max(8, Math.round((seg * (a1 - a0)) / (Math.PI * 2)));
  if (full) {
    sh.absarc(0, 0, r1, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, r0, 0, Math.PI * 2, true);
    sh.holes.push(hole);
  } else {
    sh.moveTo(...P(r1, a0));
    for (let i = 1; i <= n; i++) sh.lineTo(...P(r1, a0 + ((a1 - a0) * i) / n));
    for (let i = n; i >= 0; i--) sh.lineTo(...P(r0, a0 + ((a1 - a0) * i) / n));
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: full ? seg : 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y1, 0);
  return g;
}

/* ------------------------------------------------------------------ mount */
export function mountPlaza(scene: THREE.Object3D, bounds: PlazaBounds, opts: PlazaOptions = {}): PlazaHandle {
  let quality = opts.quality ?? "medium";
  const lowQ = () => quality === "low";
  const S = plazaSpec(bounds);
  const { f } = S;
  const Y = DAIS_Y;
  const disposers: (() => void)[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (disposers.push(() => x.dispose()), x);

  const group = new THREE.Group();
  group.name = "tribe-center";
  scene.add(group);
  const local = new THREE.Group();
  local.name = "tribe-center-local";
  local.position.set(f.cx, 0, f.cz);
  local.rotation.y = Math.PI / 4; // +z = toward the camera, +x = screen right
  group.add(local);

  /* ---------------- materials (T-7 library when a renderer is given) */
  const M: MallMaterials | null = opts.renderer ? getMallMaterials(opts.renderer, { quality }) : null;
  if (M) void M.ready.then(() => opts.requestRender?.());
  const vc = (o: THREE.MeshStandardMaterialParameters) => own(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const graniteMat: THREE.Material = M?.floorGranite ?? vc({ roughness: 0.35, metalness: 0.05 });
  const terrazzoMat: THREE.Material = M?.floorStone ?? vc({ roughness: 0.4, metalness: 0.02 });
  const steelMat: THREE.Material = M?.steelPainted ?? vc({ roughness: 0.4, metalness: 0.6 });
  const woodMat: THREE.Material = M?.floorWood ?? vc({ roughness: 0.7, metalness: 0 });
  const concreteMat: THREE.Material = M?.concreteColumn ?? vc({ roughness: 0.85, metalness: 0 });
  const paintMat = vc({ roughness: 0.55, metalness: 0.05 });
  const plantMat = vc({ roughness: 0.85, metalness: 0, flatShading: true });
  const ledMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const brassMat = own(
    new THREE.MeshPhysicalMaterial({
      color: "#e8b45e",
      roughness: 0.3,
      metalness: 0.9,
      clearcoat: quality === "high" ? 0.4 : 0,
      emissive: "#6a4410",
      emissiveIntensity: 0,
      normalMap: M?.maps.metalBrushed.normal ?? null,
      normalScale: new THREE.Vector2(0.3, 0.3),
    }),
  );
  const inkMat = vc({ roughness: 0.25, metalness: 0.3 });

  const B = { granite: new Bin(), terrazzo: new Bin(), brass: new Bin(), steel: new Bin(), wood: new Bin(), concrete: new Bin(), paint: new Bin(), plant: new Bin(), led: new Bin(), ink: new Bin() };
  const Wd = { granite: new Bin(), brass: new Bin(), led: new Bin() }; // world-aligned parts (the dais)

  /* ---------------- the dais (world square) with a brass edge and flush lights */
  {
    const { x0, x1, z0, z1 } = bounds;
    Wd.granite.box(x0, 0.012, z0, x1, Y, z1, "#3a3f46");
    const e = 0.045;
    for (const [a, b, c, d] of [
      [x0, z1 - e, x1, z1],
      [x1 - e, z0, x1, z1],
      [x0, z0, x1, z0 + e],
      [x0, z0, x0 + e, z1],
    ])
      Wd.brass.box(a, Y, b, c, Y + 0.004, d, GOLD);
    // flush warm lights along the two front edges
    for (let t = 0.3; t < x1 - x0 - 0.1; t += 0.48) {
      Wd.led.box(x0 + t - 0.025, Y, z1 - 0.11, x0 + t + 0.025, Y + 0.005, z1 - 0.075, WARM);
      Wd.led.box(x1 - 0.11, Y, z0 + t - 0.025, x1 - 0.075, Y + 0.005, z0 + t + 0.025, WARM);
    }
  }

  /* ---------------- the rotunda: light terrazzo disc, brass rings, compass lines, floor lights */
  const r = S.rotunda.r;
  B.terrazzo.add(new THREE.CylinderGeometry(r, r, 0.004, 128), at(0, Y + 0.002, 0), "#e8e4dc");
  B.brass.add(flatRing(S.rotunda.ring[0], S.rotunda.ring[1], Y + 0.0045), null, GOLD);
  B.brass.add(flatRing(0.95 * S.k, 0.985 * S.k, Y + 0.0045), null, GOLD);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const r0 = 1.0 * S.k,
      r1 = S.rotunda.ring[0];
    const m = rotY(a, ((r0 + r1) / 2) * Math.sin(a), Y + 0.0045, ((r0 + r1) / 2) * Math.cos(a));
    B.brass.add(new THREE.BoxGeometry(0.014, 0.001, r1 - r0), m, GOLD);
  }
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI * 2) / 32;
    const rr = (S.rotunda.ring[0] + S.rotunda.ring[1]) / 2;
    B.led.add(new THREE.CylinderGeometry(0.016, 0.016, 0.002, 10), at(rr * Math.sin(a), Y + 0.0052, rr * Math.cos(a)), WARM);
  }

  /* ---------------- the inlaid mark (brass on terrazzo): Tribe Center diamond + cross + arch + signal */
  {
    const { z: iz, half: h } = S.inlay;
    const y = Y + 0.0048;
    // a world-axis square = local diamond: corners at (0, iz±d), (±d, iz)
    const d = h * Math.SQRT2;
    const dia = (dd: number, yy: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(0, -(iz - dd));
      sh.lineTo(dd, -iz);
      sh.lineTo(0, -(iz + dd));
      sh.lineTo(-dd, -iz);
      sh.closePath();
      const g = new THREE.ShapeGeometry(sh);
      g.rotateX(-Math.PI / 2);
      g.translate(0, yy, 0);
      return g;
    };
    B.ink.add(dia(d, y - 0.0003), null, "#151b24");
    const edge = (ax: number, az: number, bx: number, bz: number, w: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const m = rotY(-Math.atan2(bz - az, bx - ax), (ax + bx) / 2, y + 0.0004, (az + bz) / 2);
      B.brass.add(new THREE.BoxGeometry(len + w, 0.0012, w), m, GOLD);
    };
    edge(0, iz - d, d, iz, 0.03);
    edge(d, iz, 0, iz + d, 0.03);
    edge(0, iz + d, -d, iz, 0.03);
    edge(-d, iz, 0, iz - d, 0.03);
    edge(-d / 2, iz - d / 2, d / 2, iz + d / 2, 0.012);
    edge(d / 2, iz - d / 2, -d / 2, iz + d / 2, 0.012);
    // the arch, lying flat in the floor, its top toward the back (the fountain)
    const s = (d * 0.6) / 38; // fits inside the diamond
    const arch = new THREE.Shape();
    arch.moveTo(-19 * s, 0);
    arch.lineTo(-19 * s, 38 * s);
    arch.absarc(0, 38 * s, 19 * s, Math.PI, 0, true);
    arch.lineTo(19 * s, 0);
    arch.lineTo(10 * s, 0);
    arch.lineTo(10 * s, 36 * s);
    arch.absarc(0, 36 * s, 10 * s, 0, Math.PI, false);
    arch.lineTo(-10 * s, 0);
    arch.closePath();
    const ag = new THREE.ShapeGeometry(arch, 32);
    // shape +y -> local -z (toward the fountain): rotateX(-90) maps (x, y) -> (x, 0, -y)
    ag.rotateX(-Math.PI / 2);
    ag.translate(0, y + 0.0009, iz + 28.5 * s);
    B.brass.add(ag, null, GOLD);
    // the signal dot (teal glass) behind the arch
    B.led.add(new THREE.CylinderGeometry(3.4 * s * 1.3, 3.4 * s * 1.3, 0.002, 20), at(0, y + 0.0009, iz + 28.5 * s - 66 * s), TEAL);
  }

  /* ---------------- the fountain: granite curb, water ring, plinth steps, jets */
  const fo = S.fountain;
  B.granite.add(ringSolid(fo.curb[0], fo.curb[1], Y, fo.curbTop), null, "#4a5058");
  B.brass.add(flatRing(fo.curb[0] - 0.004, fo.curb[1] + 0.004, fo.curbTop + 0.001), null, GOLD);
  B.ink.add(new THREE.CylinderGeometry(fo.curb[0], fo.curb[0], 0.01, 64), at(0, Y + 0.01, 0), "#0c2a33");
  {
    let y = Y;
    for (const [i, sr] of fo.steps.entries()) {
      B.granite.add(new THREE.CylinderGeometry(sr, sr, fo.stepH, 64), at(0, y + fo.stepH / 2, 0), i % 2 ? "#3f454d" : "#474d55");
      B.brass.add(new THREE.CylinderGeometry(sr + 0.003, sr + 0.003, 0.012, 64, 1, true), at(0, y + fo.stepH - 0.006, 0), GOLD);
      y += fo.stepH;
    }
    // teal glow ring at the waterline + nozzles on the curb
    B.led.add(new THREE.CylinderGeometry(fo.steps[0] + 0.004, fo.steps[0] + 0.004, 0.008, 64, 1, true), at(0, fo.water + 0.003, 0), TEAL);
  }
  const JETS = 14;
  for (let i = 0; i < JETS; i++) {
    const a = (i / JETS) * Math.PI * 2 + 0.11;
    B.brass.add(new THREE.CylinderGeometry(0.012, 0.016, 0.02, 8), at((fo.curb[0] + 0.012) * Math.sin(a), fo.curbTop + 0.01, (fo.curb[0] + 0.012) * Math.cos(a)), GOLD);
  }
  // water (ripples) + jets (pulses running along each arc): two tiny shaders
  const uni = { uTime: { value: 0 }, uNight: { value: 1 - (opts.daylight ?? 1) } };
  const waterGeo = own(new THREE.RingGeometry(fo.steps[0], fo.curb[0], 64, 3));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = own(
    new THREE.ShaderMaterial({
      uniforms: uni,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uNight; varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float rip = 0.5 + 0.5 * sin(r * 90.0 - uTime * 3.2 + sin(a * 7.0 + uTime) * 0.6);
          float spark = pow(rip, 14.0);
          vec3 day = mix(vec3(0.16, 0.56, 0.66), vec3(0.55, 0.86, 0.9), rip * 0.35);
          vec3 night = mix(vec3(0.03, 0.2, 0.26), vec3(0.3, 0.78, 0.74), rip * 0.4);
          vec3 col = mix(day, night, uNight) + spark * mix(vec3(0.6), vec3(1.2, 1.0, 0.6), uNight);
          gl_FragColor = vec4(col, 0.88);
        }`,
    }),
  );
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = fo.water;
  water.renderOrder = 2;
  water.name = "tribe-center-water";
  local.add(water);
  const jetGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < JETS; i++) {
    const a = (i / JETS) * Math.PI * 2 + 0.11;
    const r0 = fo.curb[0] + 0.005,
      r1 = fo.steps[0] + 0.06;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const rr = r0 + (r1 - r0) * t;
      const yy = fo.curbTop + 0.012 + (fo.water - fo.curbTop - 0.012) * t + 4 * (fo.jetTop - fo.curbTop) * t * (1 - t);
      pts.push(new THREE.Vector3(rr * Math.sin(a), yy, rr * Math.cos(a)));
    }
    jetGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0075, 5, false));
  }
  const jetGeo = own(mergeGeometries(jetGeos, false));
  jetGeos.forEach((g) => g.dispose());
  const jetMat = own(
    new THREE.ShaderMaterial({
      uniforms: uni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying float vT;
        void main() { vT = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uNight; varying float vT;
        void main() {
          float pulse = smoothstep(0.55, 1.0, fract(vT * 3.0 - uTime * 1.7));
          float a = (0.28 + 0.6 * pulse) * smoothstep(0.0, 0.06, vT) * (1.0 - smoothstep(0.9, 1.0, vT));
          vec3 col = mix(vec3(0.8, 0.93, 1.0), vec3(1.4, 1.25, 0.9), uNight);
          gl_FragColor = vec4(col * a, a);
        }`,
    }),
  );
  const jets = new THREE.Mesh(jetGeo, jetMat);
  jets.renderOrder = 3;
  jets.name = "tribe-center-jets";
  local.add(jets);

  /* ---------------- the golden arch (the logo's arch) + uplights + the signal hub */
  const A = S.arch;
  const sA = A.w / 38;
  const archTop = A.y0 + 57 * sA;
  {
    const sh = new THREE.Shape();
    sh.moveTo(-19 * sA, 0);
    sh.lineTo(-19 * sA, 38 * sA);
    sh.absarc(0, 38 * sA, 19 * sA, Math.PI, 0, true);
    sh.lineTo(19 * sA, 0);
    sh.lineTo(10 * sA, 0);
    sh.lineTo(10 * sA, 36 * sA);
    sh.absarc(0, 36 * sA, 10 * sA, 0, Math.PI, false);
    sh.lineTo(-10 * sA, 0);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: A.depth - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: lowQ() ? 24 : 56 });
    g.translate(0, A.y0, -A.depth / 2 + 0.01);
    B.brass.add(g, null, GOLD);
    // uplight cans in front of each leg on the top step
    for (const sx of [-1, 1]) B.steel.add(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 10), at(sx * 14.5 * sA, A.y0 + 0.015, A.depth / 2 + 0.06), STEEL);
    for (const sx of [-1, 1]) B.led.add(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 10), at(sx * 14.5 * sA, A.y0 + 0.032, A.depth / 2 + 0.06), WARM);
    // brass mast from the apex to the teal signal hub (where the festoon strings meet)
    B.brass.add(new THREE.CylinderGeometry(0.008, 0.01, S.hub.y - archTop + 0.01, 8), at(0, (archTop + S.hub.y) / 2, 0), GOLD);
    B.led.add(new THREE.SphereGeometry(0.035, 16, 12), at(0, S.hub.y, 0), TEAL);
  }
  const glowCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (glowCanvas) {
    glowCanvas.width = 32;
    glowCanvas.height = 128;
    drawGlow(glowCanvas);
  }
  const glowTex = own(glowCanvas ? new THREE.CanvasTexture(glowCanvas) : new THREE.Texture());
  const glowMat = own(new THREE.MeshBasicMaterial({ map: glowTex, color: WARM, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const glowGeo = own(new THREE.PlaneGeometry(0.24, 1.0));
  for (const sx of [-1, 1]) {
    const gm = new THREE.Mesh(glowGeo, glowMat);
    gm.position.set(sx * 14.5 * sA, A.y0 + 0.5, A.depth / 2 + 0.012);
    gm.renderOrder = 4;
    local.add(gm);
  }

  /* ---------------- curved seating islands */
  for (const bn of S.benches) {
    const { r0, r1, seat } = S.bench;
    B.concrete.add(ringSolid(r0 + 0.02, r1 - 0.02, Y, seat - 0.02, bn.a0 + 0.02, bn.a1 - 0.02), null, "#cfccc4");
    B.wood.add(ringSolid(r0, r1, seat - 0.02, seat, bn.a0, bn.a1), null, "#b48a63");
    // warm under-seat glow on the inner side
    B.led.add(ringSolid(r0 + 0.012, r0 + 0.018, Y + 0.004, Y + 0.012, bn.a0 + 0.04, bn.a1 - 0.04), null, WARM);
    // brass end caps
    for (const a of [bn.a0, bn.a1]) B.brass.add(new THREE.BoxGeometry(0.012, 0.03, r1 - r0), rotY(a, ((r0 + r1) / 2) * Math.sin(a), seat - 0.01, ((r0 + r1) / 2) * Math.cos(a)), GOLD);
  }

  /* ---------------- planters with trees */
  {
    const greens = ["#4f9a4b", "#5aa654", "#468c43", "#3f8a44"];
    for (const p of S.planters) {
      const h = S.planter.half;
      const sq = rotY(-Math.PI / 4, p.x, 0, p.z); // square to the plaza edges
      B.granite.box(-h, Y, -h, h, Y + S.planter.h, h, "#4a5058", sq);
      B.brass.box(-h - 0.004, Y + S.planter.h - 0.012, -h - 0.004, h + 0.004, Y + S.planter.h, h + 0.004, GOLD, sq);
      B.plant.box(-h + 0.02, Y + S.planter.h - 0.02, -h + 0.02, h - 0.02, Y + S.planter.h - 0.005, h - 0.02, "#3b2f25", sq);
      const t = p.tree;
      const yb = Y + S.planter.h;
      if (!t) {
        // low shrub bed
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const rr = i % 2 ? h * 0.55 : h * 0.25;
          B.plant.add(new THREE.IcosahedronGeometry(0.075, 0), at(p.x + Math.sin(a) * rr, yb + 0.04, p.z + Math.cos(a) * rr), greens[i % 4]);
        }
        continue;
      }
      B.plant.add(new THREE.CylinderGeometry(0.022 * t, 0.034 * t, 0.5 * t, 6), at(p.x, yb + 0.25 * t, p.z), "#4a3a2c");
      const blobs: [number, number, number, number][] = [
        [0, 0.62, 0, 0.26],
        [0.13, 0.5, 0.06, 0.19],
        [-0.12, 0.52, -0.05, 0.2],
        [0.03, 0.74, -0.03, 0.17],
        [-0.04, 0.47, 0.13, 0.16],
      ];
      blobs.forEach(([bx, by, bz, br], i) => B.plant.add(new THREE.IcosahedronGeometry(br * t, 1), at(p.x + bx * t, yb + by * t, p.z + bz * t), greens[i % 4]));
      // shrubs around the trunk + a warm uplight
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        B.plant.add(new THREE.IcosahedronGeometry(0.06, 0), at(p.x + Math.sin(a) * h * 0.6, yb + 0.03, p.z + Math.cos(a) * h * 0.6), greens[(i + 1) % 4]);
      }
      B.led.add(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 8), at(p.x + h * 0.55, yb - 0.004, p.z + h * 0.55), WARM);
    }
  }

  /* ---------------- the launch stage + panoramic LED backdrop (stage-local: front = +z) */
  const st = S.stage;
  const scr = st.screen;
  const Ms = rotY(st.rot, st.cx, 0, st.cz);
  const zs = -st.depth + 0.06; // backdrop plane (stage-local)
  {
    const z0 = -st.depth,
      z1 = st.depth;
    B.steel.box(-st.half, Y, z0, st.half, st.deck, z1, "#2b313a", Ms);
    B.brass.box(-st.half - 0.004, st.deck - 0.012, z1 - 0.004, st.half + 0.004, st.deck + 0.002, z1 + 0.006, GOLD, Ms);
    B.led.box(-st.half + 0.02, Y + 0.03, z1 + 0.001, st.half - 0.02, Y + 0.045, z1 + 0.006, TEAL, Ms);
    // steps up the front centre
    B.granite.box(-0.22, Y, z1, 0.22, Y + 0.05, z1 + 0.085, "#4a5058", Ms);
    // backdrop bezel + truss
    B.steel.box(-scr.half - 0.025, scr.y0 - 0.02, zs - 0.04, scr.half + 0.025, scr.y1 + 0.02, zs - 0.006, "#0b0f15", Ms);
    for (const sx of [-1, 1]) B.steel.box(sx * (scr.half + 0.035) - 0.015, st.deck, zs - 0.04, sx * (scr.half + 0.035) + 0.015, scr.y1 + 0.045, zs - 0.01, STEEL, Ms);
    B.steel.box(-scr.half - 0.05, scr.y1 + 0.025, zs - 0.04, scr.half + 0.05, scr.y1 + 0.045, zs - 0.01, STEEL, Ms);
    // speakers on the deck front corners + stage light cans on the truss bar
    for (const sx of [-1, 1]) {
      B.steel.box(sx * (st.half - 0.06) - 0.045, st.deck, z1 - 0.13, sx * (st.half - 0.06) + 0.045, st.deck + 0.13, z1 - 0.05, "#15181d", Ms);
      B.ink.add(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 12).rotateX(Math.PI / 2), Ms.clone().multiply(at(sx * (st.half - 0.06), st.deck + 0.085, z1 - 0.048)), "#2a2f37");
    }
    for (const x of [-0.3, 0, 0.3]) B.led.add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 10).rotateX(Math.PI / 2), Ms.clone().multiply(at(x * scr.half * 2, scr.y1 + 0.015, zs + 0.01)), WARM);
  }
  const stageCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (stageCanvas) {
    stageCanvas.width = 1024;
    stageCanvas.height = Math.round((1024 * (scr.y1 - scr.y0)) / (scr.half * 2));
    drawStage(stageCanvas, "TRIBE CENTER", "Launch nights · new neighbours welcome");
  }
  const stageTex = own(stageCanvas ? new THREE.CanvasTexture(stageCanvas) : new THREE.Texture());
  stageTex.colorSpace = THREE.SRGBColorSpace;
  stageTex.anisotropy = 4;
  const stageMat = own(new THREE.MeshBasicMaterial({ map: stageTex, toneMapped: false }));
  const stageScreen = new THREE.Mesh(own(new THREE.PlaneGeometry(scr.half * 2, scr.y1 - scr.y0)), stageMat);
  stageScreen.applyMatrix4(Ms.clone().multiply(at(0, (scr.y0 + scr.y1) / 2, zs)));
  stageScreen.name = "tribe-center-stage-screen";
  local.add(stageScreen);

  /* ---------------- kiosks: coffee cart + info desk (signs from one small canvas) */
  const signCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (signCanvas) {
    signCanvas.width = 512;
    signCanvas.height = 128;
    drawSigns(signCanvas);
  }
  const signTex = own(signCanvas ? new THREE.CanvasTexture(signCanvas) : new THREE.Texture());
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = own(new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  const signGeos: THREE.BufferGeometry[] = [];
  const sign = (u0: number, x: number, y: number, z: number, w: number, h: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
    g.translate(x, y, z);
    signGeos.push(g);
  };
  for (const kq of S.kiosks) {
    const { hx, hz } = S.kiosk;
    const x = kq.x,
      z = kq.z;
    if (kq.kind === "coffee") {
      // cart body on wheels, steel counter, espresso machine, striped awning on two posts, warm strip light
      B.wood.box(x - hx + 0.02, Y + 0.035, z - hz + 0.03, x + hx - 0.02, Y + 0.2, z + hz - 0.03, "#8a5a3a");
      B.steel.box(x - hx, Y + 0.2, z - hz + 0.01, x + hx, Y + 0.214, z + hz - 0.01, "#c9ced4");
      B.steel.box(x - 0.07, Y + 0.214, z - 0.06, x + 0.03, Y + 0.27, z + 0.01, "#d7dbe0");
      B.brass.box(x + 0.05, Y + 0.214, z - 0.03, x + 0.09, Y + 0.245, z + 0.01, GOLD);
      for (const [wx, wz] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ])
        B.steel.add(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 12).rotateZ(Math.PI / 2), at(x + wx * (hx - 0.05), Y + 0.028, z + wz * (hz - 0.04)), "#15181d");
      for (const sx of [-1, 1]) B.steel.box(x + sx * (hx - 0.012) - 0.008, Y + 0.214, z - hz + 0.012, x + sx * (hx - 0.012) + 0.008, Y + 0.41, z - hz + 0.028, STEEL);
      const tilt = new THREE.Matrix4().makeRotationX(0.32);
      for (let i = 0; i < 6; i++) {
        const x0 = x - hx - 0.02 + ((2 * hx + 0.04) * i) / 6,
          x1 = x - hx - 0.02 + ((2 * hx + 0.04) * (i + 1)) / 6;
        const m = new THREE.Matrix4().makeTranslation((x0 + x1) / 2, Y + 0.395, z).multiply(tilt);
        B.paint.add(new THREE.BoxGeometry(x1 - x0, 0.012, 2 * hz + 0.06), m, i % 2 ? "#f4f1e9" : "#2f8f87");
      }
      B.led.box(x - hx + 0.02, Y + 0.33, z + hz - 0.005, x + hx - 0.02, Y + 0.338, z + hz + 0.01, WARM);
      sign(0, x, Y + 0.12, z + hz - 0.028, 2 * hx - 0.08, 0.07);
    } else {
      // curved terrazzo desk with a brass top + a low info totem behind it
      B.terrazzo.add(ringSolid(0.15 * S.k, 0.19 * S.k, Y, Y + 0.19, -Math.PI * 0.42, Math.PI * 0.42, 48), at(x, 0, z - 0.04), "#e8e4dc");
      B.brass.add(ringSolid(0.145 * S.k, 0.198 * S.k, Y + 0.19, Y + 0.2, -Math.PI * 0.44, Math.PI * 0.44, 48), at(x, 0, z - 0.04), GOLD);
      B.led.add(ringSolid(0.192 * S.k, 0.194 * S.k, Y + 0.02, Y + 0.03, -Math.PI * 0.4, Math.PI * 0.4, 48), at(x, 0, z - 0.04), TEAL);
      B.steel.box(x - 0.07, Y, z - hz + 0.005, x + 0.07, Y + 0.42, z - hz + 0.045, STEEL);
      sign(0.5, x, Y + 0.34, z - hz + 0.047, 0.13, 0.06);
    }
  }
  const signGeo = own(mergeGeometries(signGeos, false));
  signGeos.forEach((g) => g.dispose());
  const signs = new THREE.Mesh(signGeo, signMat);
  signs.name = "tribe-center-signs";
  local.add(signs);

  /* ---------------- festoon string lights: poles + sagging wires + bulbs */
  for (const p of S.poles) {
    B.steel.add(new THREE.CylinderGeometry(0.04, 0.05, 0.02, 12), at(p.x, Y + 0.01, p.z), STEEL);
    B.steel.add(new THREE.CylinderGeometry(S.pole.r * 0.8, S.pole.r, S.pole.h, 8), at(p.x, Y + S.pole.h / 2, p.z), STEEL);
    B.brass.add(new THREE.SphereGeometry(0.022, 10, 8), at(p.x, Y + S.pole.h + 0.012, p.z), GOLD);
  }
  const spans = festoonSpans(S);
  const wirePts: number[] = [];
  const bulbs: THREE.Vector3[] = [];
  for (const sp of spans) {
    const len = Math.hypot(sp.b.x - sp.a.x, sp.b.y - sp.a.y, sp.b.z - sp.a.z);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = festoonAt(sp.a, sp.b, i / n),
        b = festoonAt(sp.a, sp.b, (i + 1) / n);
      wirePts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const nb = Math.max(4, Math.round(len / 0.11));
    for (let i = 1; i < nb; i++) {
      const q = festoonAt(sp.a, sp.b, i / nb);
      bulbs.push(new THREE.Vector3(q.x, q.y - 0.018, q.z));
    }
  }
  const wireGeo = own(new THREE.BufferGeometry());
  wireGeo.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
  const wireMat = own(new THREE.LineBasicMaterial({ color: "#2a2620", transparent: true, opacity: 0.85 }));
  const wires = new THREE.LineSegments(wireGeo, wireMat);
  wires.name = "tribe-center-festoon-wire";
  local.add(wires);
  const bulbGeo = own(new THREE.SphereGeometry(0.012, lowQ() ? 6 : 10, lowQ() ? 4 : 8));
  const bulbMat = own(new THREE.MeshBasicMaterial({ color: "#fff2d8", toneMapped: false }));
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length);
  bulbs.forEach((p, i) => bulbMesh.setMatrixAt(i, at(p.x, p.y, p.z)));
  bulbMesh.instanceMatrix.needsUpdate = true;
  bulbMesh.name = "tribe-center-festoon-bulbs";
  local.add(bulbMesh);

  /* ---------------- build merged meshes */
  const addBin = (parent: THREE.Object3D, bin: Bin, mat: THREE.Material, name: string, shadow = false, order = 0) => {
    const g = bin.build();
    if (!g) return;
    own(g);
    boxUV(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.renderOrder = order;
    parent.add(m);
  };
  addBin(group, Wd.granite, graniteMat, "tribe-center-dais");
  addBin(group, Wd.brass, brassMat, "tribe-center-dais-brass");
  addBin(group, Wd.led, ledMat, "tribe-center-dais-lights");
  addBin(local, B.terrazzo, terrazzoMat, "tribe-center-terrazzo");
  addBin(local, B.granite, graniteMat, "tribe-center-granite", true);
  addBin(local, B.brass, brassMat, "tribe-center-brass", true);
  addBin(local, B.steel, steelMat, "tribe-center-steel", true);
  addBin(local, B.wood, woodMat, "tribe-center-wood", true);
  addBin(local, B.concrete, concreteMat, "tribe-center-concrete", true);
  addBin(local, B.paint, paintMat, "tribe-center-paint", true);
  addBin(local, B.plant, plantMat, "tribe-center-plants", true);
  addBin(local, B.led, ledMat, "tribe-center-lights");
  addBin(local, B.ink, inkMat, "tribe-center-ink");

  /* ---------------- night: warm point lights over the rotunda and the stage */
  const lights: THREE.PointLight[] = [];
  const makeLights = () => {
    lights.forEach((l) => l.removeFromParent());
    lights.length = 0;
    const n = quality === "high" ? 2 : quality === "medium" ? 1 : 0;
    const spots = [
      { x: 0, y: 1.15, z: 1.0, i: 0.9 },
      { x: st.cx - 0.12, y: 0.95, z: st.cz + 0.12, i: 0.5 },
    ];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight("#ffc888", 0, 3.4 * S.k, 2);
      l.position.set(spots[i].x, spots[i].y, spots[i].z);
      l.userData.base = spots[i].i;
      local.add(l);
      lights.push(l);
    }
  };
  makeLights();

  /* ---------------- daylight */
  let daylight = opts.daylight ?? 1;
  const setDaylight = (d: number) => {
    daylight = Math.max(0, Math.min(1, d));
    const night = 1 - daylight;
    uni.uNight.value = night;
    ledMat.color.setScalar(0.95 + 1.35 * night);
    brassMat.emissiveIntensity = 0.45 * night;
    glowMat.opacity = 0.85 * night;
    stageMat.color.setScalar(1.0 + 0.25 * night);
    signMat.color.setScalar(1.0 + 0.3 * night);
    bulbMat.color.set(night > 0.5 ? "#ffcf86" : "#efe6d2").multiplyScalar(night > 0.5 ? 2.6 : 0.9);
    wireMat.opacity = 0.55 + 0.3 * daylight;
    for (const l of lights) l.intensity = (l.userData.base as number) * night;
    opts.requestRender?.();
  };
  setDaylight(daylight);

  let message = { title: "TRIBE CENTER", sub: "Launch nights · new neighbours welcome" };

  return {
    group,
    update(dt, t) {
      if (lowQ()) return false;
      uni.uTime.value = t;
      void dt;
      return true;
    },
    setDaylight,
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      makeLights();
      setDaylight(daylight);
    },
    setStageMessage(title, sub = "") {
      message = { title, sub };
      if (stageCanvas) {
        drawStage(stageCanvas, message.title, message.sub);
        stageTex.needsUpdate = true;
        opts.requestRender?.();
      }
    },
    stageAnchor() {
      local.updateWorldMatrix(true, false);
      return stageScreen.getWorldPosition(new THREE.Vector3());
    },
    dispose() {
      disposers.forEach((d) => d());
      lights.forEach((l) => l.dispose());
      group.removeFromParent();
    },
  };
}
