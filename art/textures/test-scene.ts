/**
 * T-7 material test scene: a small mall corner built ONLY from the material library + lighting preset.
 * Bundled + screenshotted by art/textures/test-scene.mjs (no Next route needed).
 */
import * as THREE from "three";
import { applyMallLighting, boxUV, getMallMaterials, type MallQuality } from "@/features/terrace/materials";

const params = new URLSearchParams(location.search);
const quality = (params.get("q") ?? "high") as MallQuality;
const daylight = Number(params.get("day") ?? "1");
const view = params.get("view") ?? "corner";

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(daylight > 0.5 ? "#b9c9d6" : "#0b1220");
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.02, 100);

const M = getMallMaterials(renderer, { quality });
const L = applyMallLighting(scene, renderer, quality);

/** box from min/max corners with world-unit UVs */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material, shadow = true) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  boxUV(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// ---- floor: terrazzo walkway, dark granite plaza in front
box(-3, -0.05, -3, 3, 0, 0.6, M.floorStone);
box(-3, -0.05, 0.6, 3, 0, 3, M.floorGranite);
box(-3, -0.02, 0.58, 3, 0.004, 0.62, M.metalBrushed); // brushed transition strip

// ---- back wall: charcoal cladding with two store units
const W = -1.4; // wall face z
box(-3, 1.35, W, 3, 1.6, W + 1.1, M.wallCladding); // slab overhang (closed top)
box(-3, 1.349, W, 3, 1.35, W + 1.1, M.ceilingWhite, false);

// open store (left): wood floor interior, brushed frame, glass front
const sx0 = -2.6,
  sx1 = -0.4,
  depth = 1.2;
box(sx0, 0, W - depth, sx1, 0.01, W, M.floorWood); // interior floor
box(sx0 - 0.04, 0, W - depth, sx0, 1.0, W, M.wallCladding); // side walls
box(sx1, 0, W - depth, sx1 + 0.04, 1.0, W, M.wallCladding);
box(sx0, 0, W - depth - 0.04, sx1, 1.0, W - depth, M.concreteColumn); // back
box(sx0, 0.98, W - depth, sx1, 1.0, W, M.ceilingWhite);
// frame (brushed aluminium) + glass
const fz = W + 0.01;
box(sx0, 0, fz, sx0 + 0.03, 0.78, fz + 0.03, M.metalBrushed);
box(sx1 - 0.03, 0, fz, sx1, 0.78, fz + 0.03, M.metalBrushed);
box(sx0, 0.75, fz, sx1, 0.78, fz + 0.03, M.metalBrushed);
box((sx0 + sx1) / 2 - 0.012, 0, fz, (sx0 + sx1) / 2 + 0.012, 0.75, fz + 0.03, M.metalBrushed);
box(sx0 + 0.03, 0.005, fz + 0.012, sx1 - 0.03, 0.75, fz + 0.018, M.glass, false);
box(sx0, 0.78, fz, sx1, 1.08, fz + 0.03, M.steelPainted); // fascia
// interior: fabric bench + displays
box(-2.2, 0.01, W - 0.8, -1.4, 0.12, W - 0.5, M.fabric);
box(-1.2, 0.01, W - 0.9, -0.8, 0.3, W - 0.6, M.concreteColumn);
const warm = new THREE.MeshStandardMaterial({ color: "#ffe2b8", emissive: "#ffcf8a", emissiveIntensity: 2.2 });
for (const x of [-2.2, -1.5, -0.8]) {
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 16), warm);
  s.position.set(x, 0.975, W - 0.6);
  scene.add(s);
}
L.addPractical(new THREE.Vector3(-1.5, 0.85, W - 0.6), { intensity: 0.6, distance: 2 });

// back wall around the two openings
box(-3, 0, W - 0.2, sx0 - 0.04, 2.2, W, M.wallCladding);
box(sx1 + 0.04, 0, W - 0.2, 0.2, 2.2, W, M.wallCladding);
box(2.4, 0, W - 0.2, 3, 2.2, W, M.wallCladding);
box(sx0 - 0.04, 1.08, W - 0.2, 0.2, 2.2, W, M.wallCladding);
box(0.2, 1.08, W - 0.2, 2.4, 2.2, W, M.wallCladding);
box(0.2, 0, W - 0.25, 2.4, 1.08, W - 0.2, M.wallCladding);

// closed store (right): ribbed roller shutter in a brushed frame
const cx0 = 0.2,
  cx1 = 2.4;
box(cx0, 0, W - 0.1, cx1, 0.01, W, M.floorStone);
const shutter = box(cx0 + 0.03, 0.0, W - 0.02, cx1 - 0.03, 0.78, W, M.shutterRibbed);
shutter.receiveShadow = true;
box(cx0, 0, W, cx0 + 0.03, 0.81, W + 0.03, M.metalBrushed);
box(cx1 - 0.03, 0, W, cx1, 0.81, W + 0.03, M.metalBrushed);
box(cx0, 0.78, W, cx1, 0.84, W + 0.05, M.metalBrushed); // shutter box
box(cx0, 0.84, fz, cx1, 1.08, fz + 0.03, M.steelPainted);
// AVAILABLE plate
const plate = new THREE.MeshStandardMaterial({ color: "#f4f1e9", roughness: 0.4 });
box((cx0 + cx1) / 2 - 0.25, 0.42, W + 0.0, (cx0 + cx1) / 2 + 0.25, 0.5, W + 0.012, plate, false);

// ---- concrete column + railing along the walkway edge
box(-0.22, 0, -0.35, -0.02, 1.35, -0.15, M.concreteColumn);
for (let x = -2.8; x <= 2.81; x += 0.7) box(x - 0.012, 0, 0.5, x + 0.012, 0.22, 0.524, M.steelPainted);
box(-2.8, 0.22, 0.5, 2.8, 0.235, 0.524, M.chrome); // handrail
box(-2.8, 0.02, 0.508, 2.8, 0.21, 0.516, M.glass, false);

// ---- staircase with grooved treads + rubber handrail
for (let i = 0; i < 6; i++) {
  const y = i * 0.04;
  box(1.6, y, 1.2 + i * 0.07, 2.4, y + 0.04, 1.2 + i * 0.07 + 0.07 + 0.001, M.stepGrooved);
}
box(1.56, 0.0, 1.2, 1.6, 0.36, 1.62, M.steelPainted);
box(1.56, 0.36, 1.2, 1.6, 0.38, 1.62, M.rubber);

// ---- material spheres on the plaza (one per key material)
const balls: [keyof typeof M, number][] = [
  ["floorStone", -2.4],
  ["floorGranite", -1.8],
  ["wallCladding", -1.2],
  ["metalBrushed", -0.6],
  ["steelPainted", 0],
  ["chrome", 0.6],
  ["glass", 1.2],
];
for (const [k, x] of balls) {
  const g = new THREE.SphereGeometry(0.16, 48, 24);
  const s = new THREE.Mesh(g, M[k] as THREE.Material);
  s.position.set(x, 0.16, 1.9);
  s.castShadow = true;
  scene.add(s);
}

L.fitShadow(new THREE.Box3(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2.2, 3)));
L.setDaylight(daylight);

if (view === "corner") {
  camera.position.set(2.9, 1.7, 3.6);
  camera.lookAt(-0.6, 0.35, -0.6);
} else {
  camera.position.set(0.2, 0.55, 2.6);
  camera.lookAt(-0.4, 0.35, -1.2);
}

(async () => {
  await M.ready;
  await L.post(camera);
  L.render(camera);
  (window as unknown as { __ready: boolean }).__ready = true;
})();
