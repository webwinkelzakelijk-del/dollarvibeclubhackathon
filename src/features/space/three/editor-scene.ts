import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KIT } from "@/lib/city3d";
import type { Space } from "@/lib/profile";
import { resolveBuilding } from "@/features/city/building-svg";
import type { Brand, Building } from "@/lib/profile";
import { DecalAtlas } from "@/features/city3d/atlas";
import { buildBuilding, buildDecals } from "@/features/city3d/building";
import { createAtlasMaterial, createCityMaterial, type CityUniforms } from "@/features/city3d/materials";
import { emitOf, KIND, Parts } from "@/features/city3d/parts";
import { loadKit } from "@/features/city3d/kit";
import { kitClone } from "@/features/city3d/kitprops";
import { codeAsset, kitAssets, type Anchor, type KitManifest } from "../library";
import { buildAsset, disposeShared, disposeTree, placeholder, tickTree } from "./objects";
import { buildScreen, type Dims } from "./screens";

/**
 * Lane N — the Space Editor's live 3D preview: the brand's plot + building (Lane K's procedural
 * builder and city material), neighbouring blocks for context, every placement / screen, the
 * accent light pool and the ambient effect. Orbit + zoom, click to select, drag to move with
 * snapping on the anchor's surface (plot / roof / facade), drop from the library.
 * Bloom (UnrealBloom -> OutputPass) on medium/high; pauses while hidden.
 */

type Placement = Space["placements"][number];
export type Selection = { kind: "placement" | "screen"; id: string } | null;
export type SceneProfile = { name: string; category?: string; brand?: Partial<Brand> | null; building?: Partial<Building> | null };
export type SceneInput = {
  space: Space;
  profile: SceneProfile;
  selection: Selection;
  night: boolean;
  quality: "low" | "medium" | "high";
  plot: 1 | 2;
  snap: boolean;
};
export type SceneEvents = {
  onSelect: (sel: Selection) => void;
  onMove: (id: string, patch: Partial<Placement>, commit: boolean) => void;
};
export type SurfaceHit = { anchor: Anchor; x: number; z: number; y: number };

const G = 0.025; // sidewalk top (ground level for plot placements)
const H = KIT.blockSize / 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const SNAP = 0.025;

/* ------------------------------- transforms ------------------------------- */

export type PlotDims = Dims & { plot: number };

/** Placement -> cell-local transform (shared contract with Lane K's world renderer). */
export function placementTransform(p: Pick<Placement, "anchor" | "x" | "y" | "z" | "rotY">, d: PlotDims): { pos: THREE.Vector3; rotY: number } {
  const r = THREE.MathUtils.degToRad(p.rotY ?? 0);
  const y = p.y ?? 0;
  switch (p.anchor) {
    case "roof": {
      const hr = d.H * 0.9;
      return { pos: new THREE.Vector3(d.cx + (p.x - 0.5) * 2 * hr, G + d.top + y, d.cz + (p.z - 0.5) * 2 * hr), rotY: r };
    }
    case "facade-left":
      return { pos: new THREE.Vector3(d.cx + (p.x - 0.5) * 2 * d.H, G + y, d.cz + d.H + 0.004), rotY: r };
    case "facade-right":
      return { pos: new THREE.Vector3(d.cx + d.H + 0.004, G + y, d.cz + (0.5 - p.x) * 2 * d.H), rotY: Math.PI / 2 + r };
    default:
      return { pos: new THREE.Vector3(p.x * d.plot, G + y, p.z * d.plot), rotY: r };
  }
}

/** World point on an anchor's surface -> placement fields. */
function surfaceToPlacement(anchor: Anchor, pt: THREE.Vector3, d: PlotDims): { x: number; z: number; y?: number } {
  switch (anchor) {
    case "roof": {
      const hr = d.H * 0.9;
      return { x: clamp01((pt.x - d.cx) / (2 * hr) + 0.5), z: clamp01((pt.z - d.cz) / (2 * hr) + 0.5) };
    }
    case "facade-left":
      return { x: clamp01((pt.x - d.cx) / (2 * d.H) + 0.5), z: 0.5, y: Math.min(3, Math.max(0, pt.y - G)) };
    case "facade-right":
      return { x: clamp01(0.5 - (pt.z - d.cz) / (2 * d.H)), z: 0.5, y: Math.min(3, Math.max(0, pt.y - G)) };
    default:
      return { x: clamp01(pt.x / d.plot), z: clamp01(pt.z / d.plot) };
  }
}

/* ---------------------------------- sky ---------------------------------- */

function skyTexture(night: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  if (night) {
    g.addColorStop(0, "#05080e");
    g.addColorStop(0.55, "#0d1522");
    g.addColorStop(1, "#1a2433");
  } else {
    g.addColorStop(0, "#7d9fc4");
    g.addColorStop(0.6, "#c9d6e3");
    g.addColorStop(1, "#ece6da");
  }
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function radialTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/* ---------------------------- ambient particles ---------------------------- */

const FX_VERT = `
uniform float uTime; uniform float uMode; uniform float uPx;
attribute float aPhase; attribute vec3 aColor;
varying vec3 vColor; varying float vAlpha;
void main() {
  vec3 p = position;
  float a = 1.0;
  if (uMode < 1.5) {            // sparkles: twinkle in place, slow drift up
    p.y += mod(uTime * 0.03 + aPhase, 0.6);
    a = pow(max(0.0, sin(uTime * 2.2 + aPhase * 30.0)), 3.0);
  } else if (uMode < 2.5) {     // confetti: fall + flutter
    p.y = 1.4 - mod(uTime * 0.12 + aPhase * 1.4, 1.4);
    p.x += sin(uTime * 2.0 + aPhase * 20.0) * 0.03;
    p.z += cos(uTime * 1.7 + aPhase * 17.0) * 0.03;
    a = 0.95;
  } else {                      // snow
    p.y = 1.6 - mod(uTime * 0.05 + aPhase * 1.6, 1.6);
    p.x += sin(uTime * 0.6 + aPhase * 9.0) * 0.04;
    a = 0.85;
  }
  vColor = aColor; vAlpha = a;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = uMode < 1.5 ? 0.014 : uMode < 2.5 ? 0.012 : 0.008;
  gl_PointSize = s * uPx / -mv.z;
}`;
const FX_FRAG = `
uniform float uMode;
varying vec3 vColor; varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float m = uMode > 1.5 && uMode < 2.5 ? step(abs(c.x), 0.32) * step(abs(c.y), 0.18) : smoothstep(0.5, 0.0, d);
  if (m * vAlpha < 0.02) discard;
  gl_FragColor = vec4(vColor * (uMode < 1.5 ? 2.2 : 1.0), m * vAlpha);
}`;

const AURORA_FRAG = `
uniform float uTime; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv;
void main() {
  float w = sin(vUv.x * 9.0 + uTime * 0.6) * 0.08 + sin(vUv.x * 23.0 - uTime * 0.9) * 0.03;
  float band = smoothstep(0.0, 0.35, vUv.y + w) * smoothstep(1.0, 0.45, vUv.y + w);
  float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  vec3 col = mix(uA, uB, vUv.y + w * 2.0);
  gl_FragColor = vec4(col * 1.6, band * edge * 0.55);
}`;

/* ---------------------------------- scene ---------------------------------- */

export function mountSpaceScene(host: HTMLElement, ev: SceneEvents) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.touchAction = "none";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();
  scene.fog = new THREE.Fog("#0d1522", 7, 16);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.9;
  controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.screenSpacePanning = true;

  const u: CityUniforms = { uNight: { value: 1 }, uTime: { value: 0 }, uPulse: { value: 1 } };
  const cityMat = createCityMaterial(u);
  // neighbours: same material, dimmer night glow and no pulse, so the brand's own plot carries the light
  const nu: CityUniforms = { uNight: { value: 0.35 }, uTime: u.uTime, uPulse: { value: 0 } };
  const nbMat = createCityMaterial(nu);
  nbMat.customProgramCacheKey = () => "vt-city-v1-nb";
  const atlas = new DecalAtlas();
  const decalMat = createAtlasMaterial(atlas.texture, u);

  const hemi = new THREE.HemisphereLight("#f2f5ff", "#3a3226", 1);
  const sun = new THREE.DirectionalLight("#fff4e2", 2.5);
  sun.position.set(-2.5, 6, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 14 });
  const sunTarget = new THREE.Object3D();
  sun.target = sunTarget;
  const rim = new THREE.DirectionalLight("#7fb6ff", 0.6);
  rim.position.set(-3, 2, -4);
  const accent = new THREE.PointLight("#F2C06B", 0, 2.4, 1.6);
  scene.add(hemi, sun, sunTarget, rim, accent);

  /* ground + plot + neighbours */
  const world = new THREE.Group();
  scene.add(world);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: "#1a212b", roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.081;
  ground.receiveShadow = true;
  world.add(ground);
  const grid = new THREE.GridHelper(12, 12, "#2b3a4c", "#202b38");
  grid.position.y = -0.079;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.6;
  world.add(grid);

  let plotMesh: THREE.Mesh | null = null;
  const plotGrid = new THREE.Group();
  world.add(plotGrid);
  const neighbours = new THREE.Group();
  world.add(neighbours);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pool.rotation.x = -Math.PI / 2;
  world.add(pool);

  const body = new THREE.Mesh(new THREE.BufferGeometry(), cityMat);
  body.castShadow = body.receiveShadow = true;
  const decals = new THREE.Mesh(new THREE.BufferGeometry(), decalMat);
  decals.renderOrder = 2;
  world.add(body, decals);

  const placementsRoot = new THREE.Group();
  const screensRoot = new THREE.Group();
  world.add(placementsRoot, screensRoot);
  const selBox = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color("#F2C06B"));
  selBox.visible = false;
  (selBox.material as THREE.LineBasicMaterial).depthTest = false;
  selBox.renderOrder = 10;
  scene.add(selBox);

  /* effects */
  let fx: THREE.Points | null = null;
  let aurora: THREE.Mesh | null = null;
  const fxUniforms = { uTime: { value: 0 }, uMode: { value: 1 }, uPx: { value: 300 } };
  const auroraUniforms = { uTime: { value: 0 }, uA: { value: new THREE.Color("#40e0b0") }, uB: { value: new THREE.Color("#7c5cff") } };

  /* post */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* state */
  let input: SceneInput | null = null;
  let dims: PlotDims = { H, top: 0.54, floors: 2, cx: 0.5, cz: 0.5, plot: 1 };
  let lastBuildingKey = "";
  let lastScreensKey = "";
  let lastFxKey = "";
  let lastEnvKey = "";
  const objs = new Map<string, { key: string; obj: THREE.Object3D }>();
  let kitManifest: KitManifest | null = null;
  let kit: Awaited<ReturnType<typeof loadKit>> = null;
  let kitRequested = false;
  const customCache = new Map<string, Promise<THREE.Object3D | null>>();
  const customReady = new Map<string, THREE.Object3D>();
  let disposed = false;

  function brandOf(p: SceneProfile) {
    return { primary: p.brand?.primary ?? "#F2C06B", accent: p.brand?.accent && !/^#(f{6}|f4f1e9)$/i.test(p.brand.accent) ? p.brand.accent : "#F2C06B" };
  }

  function buildPlot(plot: number) {
    if (plotMesh) {
      plotMesh.geometry.dispose();
      world.remove(plotMesh);
    }
    const p = new Parts();
    const e = 0.1;
    p.box(-e, -0.08, -e, plot + e, 0, plot + e, "#2a313b", [0.9, 0]);
    p.box(0.09, 0, 0.09, plot - 0.09, G, plot - 0.09, "#c9ced4", [0.85, 0]);
    const curb = emitOf("#72c6bd", KIND.edge, 0.7);
    p.box(0.09, G - 0.001, plot - 0.096, plot - 0.09, G + 0.005, plot - 0.09, "#72c6bd", [0.4, 0.2], curb);
    p.box(plot - 0.096, G - 0.001, 0.09, plot - 0.09, G + 0.005, plot - 0.09, "#72c6bd", [0.4, 0.2], curb);
    p.box(0.09, G - 0.001, 0.09, plot - 0.09, G + 0.005, 0.096, "#72c6bd", [0.4, 0.2], curb);
    p.box(0.09, G - 0.001, 0.09, 0.096, G + 0.005, plot - 0.09, "#72c6bd", [0.4, 0.2], curb);
    // lane markings on the surrounding road
    for (let i = 0; i < plot * 4; i++) {
      p.box(plot + 0.04, 0.0005, 0.06 + i * 0.25, plot + 0.06, 0.002, 0.16 + i * 0.25, "#d7c58a", [0.6, 0], emitOf("#d7c58a", KIND.edge, 0.15));
      p.box(0.06 + i * 0.25, 0.0005, plot + 0.04, 0.16 + i * 0.25, 0.002, plot + 0.06, "#d7c58a", [0.6, 0], emitOf("#d7c58a", KIND.edge, 0.15));
    }
    plotMesh = new THREE.Mesh(p.build(), cityMat);
    plotMesh.receiveShadow = true;
    world.add(plotMesh);

    // snapping guide grid (visible while dragging)
    plotGrid.clear();
    const lines: number[] = [];
    const n = 20 * plot;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * plot;
      lines.push(t, G + 0.003, 0, t, G + 0.003, plot, 0, G + 0.003, t, plot, G + 0.003, t);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
    plotGrid.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#72C6BD", transparent: true, opacity: 0.35, depthWrite: false })));
    plotGrid.visible = false;

    // neighbouring blocks (context, neutral colours)
    neighbours.children.forEach((c) => (c as THREE.Mesh).geometry?.dispose());
    neighbours.clear();
    const styles = ["office", "glass-tower", "brick-loft", "studio", "storefront", "office", "glass-tower", "landmark"] as const;
    const spots: [number, number][] = [
      [-1.3, -0.2],
      [-0.2, -1.3],
      [-1.3, -1.3],
      [plot + 0.3, -1.3],
      [-1.3, plot + 0.3],
      [plot + 0.3, plot + 0.3 + 0.9],
      [plot + 1.4, 0],
      [0, plot + 1.4],
    ];
    spots.forEach(([x, z], i) => {
      const nb = resolveBuilding({ name: "", category: "", brand: { primary: ["#5b6f86", "#72c6bd", "#8a7a66", "#6a5f8f"][i % 4] }, building: { style: styles[i], floors: 1 + ((i * 7) % 5), rooftop: "flat", logoOnFacade: false } });
      const built = buildBuilding(nb, `nb${i}`, null);
      const m = new THREE.Mesh(built.body, nbMat);
      m.position.set(x + 0.5, 0, z + 0.5);
      m.castShadow = m.receiveShadow = true;
      neighbours.add(m);
    });
  }

  function buildHouse(p: SceneProfile, plot: number) {
    const b = resolveBuilding({ name: p.name, category: p.category, brand: (p.brand ?? undefined) as Brand | undefined, building: (p.building ?? undefined) as Building | undefined }, 0);
    const slots = atlas.layout([{ key: "me", signText: b.signText, led: b.facade, logo: b.logo }]);
    const slot = slots.get("me")!;
    const built = buildBuilding(b, p.name, slot);
    body.geometry.dispose();
    body.geometry = built.body;
    decals.geometry.dispose();
    decals.geometry = buildDecals(b, slot);
    const c = plot / 2;
    body.position.set(c, G, c);
    decals.position.copy(body.position);
    dims = { H, top: built.topY, floors: b.floors, cx: c, cz: c, plot };
  }

  function ctxFor(pl: Placement, q: SceneInput["quality"], brand: { primary: string; accent: string }) {
    const def = codeAsset(pl.asset);
    return { tint: pl.tint ?? brand.primary, accent: brand.accent, label: pl.label ?? def?.defaultText ?? "", quality: q };
  }

  function makeObject(pl: Placement, inp: SceneInput): { obj: THREE.Object3D; ready: boolean } {
    const brand = brandOf(inp.profile);
    const code = buildAsset(pl.asset, ctxFor(pl, inp.quality, brand));
    if (code) return { obj: code, ready: true };
    if (pl.asset === "custom") {
      const id = inp.space.customModel?.id;
      const proto = id ? customReady.get(id) : undefined;
      if (proto) {
        const c = proto.clone(true);
        c.scale.multiplyScalar(inp.space.customModel?.scale ?? 1);
        const outer = new THREE.Group();
        outer.add(c);
        return { obj: outer, ready: true };
      }
      if (id) requestCustom(id);
      return { obj: placeholder([0.25, 0.25, 0.25], "#F2C06B"), ready: false };
    }
    // kit prop
    if (!kitRequested) {
      kitRequested = true;
      void loadKit().then((k) => {
        kit = k;
        if (!disposed) {
          objs.forEach((o) => (o.key = "")); // force rebuild of placeholders
          sync();
        }
      });
    }
    if (kit) {
      const def = kitAssets(kitManifest).find((a) => a.id === pl.asset);
      const node = kitClone(kit, def?.node ?? pl.asset, 0, 0, 0);
      if (node) {
        // kit props are authored for the city; centre their foot at the origin
        const holder = new THREE.Group();
        holder.add(node);
        return { obj: holder, ready: true };
      }
    }
    return { obj: placeholder(codeAsset(pl.asset)?.size ?? [0.1, 0.1, 0.1]), ready: false };
  }

  function requestCustom(id: string) {
    if (customCache.has(id)) return;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const pr = loader
      .loadAsync(`/api/space/media/${id}`)
      .then((gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const k = 0.3 / Math.max(size.x, size.y, size.z, 1e-6);
        const holder = new THREE.Group();
        root.position.set(-(box.min.x + size.x / 2), -box.min.y, -(box.min.z + size.z / 2));
        holder.add(root);
        holder.scale.setScalar(k);
        holder.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = m.receiveShadow = true;
            m.userData.kitShared = true;
          }
        });
        customReady.set(id, holder);
        objs.forEach((o, key) => {
          if (o.key.startsWith("custom|")) objs.set(key, { ...o, key: "" });
        });
        if (!disposed) sync();
        return holder;
      })
      .catch((e) => {
        console.warn("[space] custom model failed", e);
        return null;
      });
    customCache.set(id, pr);
  }

  function sync() {
    if (!input) return;
    const inp = input;
    const brand = brandOf(inp.profile);
    const bKey = JSON.stringify([inp.profile.name, inp.profile.category, inp.profile.brand?.primary, inp.profile.brand?.accent, inp.profile.building, inp.plot]);
    if (bKey !== lastBuildingKey) {
      lastBuildingKey = bKey;
      buildPlot(inp.plot);
      buildHouse(inp.profile, inp.plot);
      lastScreensKey = "";
      objs.forEach((o) => (o.key = ""));
    }

    // placements
    const seen = new Set<string>();
    for (const pl of inp.space.placements) {
      seen.add(pl.id);
      const key = [pl.asset, pl.tint ?? "", pl.label ?? "", inp.quality, brand.primary, pl.asset === "custom" ? `${inp.space.customModel?.id}:${inp.space.customModel?.scale}:${customReady.has(inp.space.customModel?.id ?? "")}` : ""].join("|");
      let rec = objs.get(pl.id);
      if (!rec || rec.key !== key) {
        if (rec) {
          placementsRoot.remove(rec.obj);
          disposeTree(rec.obj);
        }
        const { obj } = makeObject(pl, inp);
        obj.traverse((o) => (o.userData.pid = pl.id));
        placementsRoot.add(obj);
        rec = { key, obj };
        objs.set(pl.id, rec);
      }
      const t = placementTransform(pl, dims);
      rec.obj.position.copy(t.pos);
      rec.obj.rotation.set(0, t.rotY, 0);
      rec.obj.scale.setScalar(pl.scale ?? 1);
    }
    for (const [id, rec] of objs)
      if (!seen.has(id)) {
        placementsRoot.remove(rec.obj);
        disposeTree(rec.obj);
        objs.delete(id);
      }

    // screens (first screen per slot shows; the selected one wins)
    const sKey = JSON.stringify([inp.space.screens, inp.selection?.kind === "screen" ? inp.selection.id : null, brand.primary, dims.top]);
    if (sKey !== lastScreensKey) {
      lastScreensKey = sKey;
      screensRoot.children.slice().forEach((c) => {
        screensRoot.remove(c);
        disposeTree(c);
      });
      const bySlot = new Map<string, Space["screens"][number]>();
      for (const s of inp.space.screens) if (!bySlot.has(s.slot) || (inp.selection?.kind === "screen" && inp.selection.id === s.id)) bySlot.set(s.slot, s);
      for (const s of bySlot.values()) screensRoot.add(buildScreen(s, dims, brand.primary));
    }

    // environment: day / night, accent pool, effects, quality
    const amb = inp.space.ambient ?? { effect: "none" };
    const envKey = JSON.stringify([inp.night, amb.light, inp.quality, inp.plot]);
    if (envKey !== lastEnvKey) {
      lastEnvKey = envKey;
      const n = inp.night ? 1 : 0;
      u.uNight.value = n;
      nu.uNight.value = n * 0.35;
      u.uPulse.value = inp.quality === "low" ? 0 : 1;
      hemi.intensity = 0.12 + 1.1 * (1 - n);
      sun.intensity = 0.15 + 2.6 * (1 - n);
      sun.color.set(inp.night ? "#9fb6ff" : "#fff4e2");
      rim.intensity = inp.night ? 0.9 : 0.4;
      scene.environmentIntensity = 0.12 + 0.88 * (1 - n);
      const sky = skyTexture(inp.night);
      (scene.background as THREE.Texture | null)?.dispose?.();
      scene.background = sky;
      (scene.fog as THREE.Fog).color.set(inp.night ? "#0f1724" : "#d6dde6");
      (ground.material as THREE.MeshStandardMaterial).color.set(inp.night ? "#161c25" : "#9aa3ad");
      const light = amb.light ?? brand.primary;
      accent.color.set(light);
      accent.intensity = inp.night ? 2.2 : 0.35;
      accent.position.set(inp.plot / 2 + 0.55, 0.2, inp.plot / 2 + 0.55);
      (pool.material as THREE.MeshBasicMaterial).color.set(light).multiplyScalar(inp.night ? 0.9 : 0.25);
      pool.scale.setScalar(1.6 * inp.plot);
      pool.position.set(inp.plot / 2, G + 0.002, inp.plot / 2);
      bloom.strength = inp.night ? 0.7 : 0.25;
      bloom.threshold = inp.night ? 0.88 : 0.95;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, inp.quality === "high" ? 2 : inp.quality === "medium" ? 1.5 : 1));
      renderer.shadowMap.enabled = inp.quality !== "low";
      sunTarget.position.set(inp.plot / 2, 0, inp.plot / 2);
      sun.position.set(inp.plot / 2 - 2.5, 6, inp.plot / 2 + 1.5);
      resize();
    }
    const fKey = JSON.stringify([amb.effect, inp.quality, brand.primary, brand.accent, amb.light, inp.plot]);
    if (fKey !== lastFxKey) {
      lastFxKey = fKey;
      buildFx(amb.effect ?? "none", inp.quality, [brand.primary, brand.accent, amb.light ?? brand.primary], inp.plot);
    }

    updateSelection();
  }

  function buildFx(effect: string, q: SceneInput["quality"], cols: string[], plot: number) {
    if (fx) {
      scene.remove(fx);
      fx.geometry.dispose();
      (fx.material as THREE.Material).dispose();
      fx = null;
    }
    if (aurora) {
      scene.remove(aurora);
      aurora.geometry.dispose();
      (aurora.material as THREE.Material).dispose();
      aurora = null;
    }
    if (effect === "none" || q === "low") return;
    if (effect === "aurora") {
      auroraUniforms.uA.value.set(cols[0]).lerp(new THREE.Color("#40e0b0"), 0.5);
      auroraUniforms.uB.value.set(cols[2]).lerp(new THREE.Color("#7c5cff"), 0.4);
      const geo = new THREE.CylinderGeometry(2.6 * plot, 2.6 * plot, 1.6, 64, 1, true, Math.PI * 0.85, Math.PI * 0.8);
      aurora = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          uniforms: auroraUniforms,
          vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
          fragmentShader: AURORA_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
      aurora.position.set(plot / 2, 1.1, plot / 2);
      scene.add(aurora);
      return;
    }
    const mode = effect === "sparkles" ? 1 : effect === "confetti" ? 2 : 3;
    const n = (effect === "snow" ? 420 : effect === "confetti" ? 260 : 160) * (q === "high" ? 1 : 0.5);
    const pos = new Float32Array(n * 3);
    const ph = new Float32Array(n);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const span = effect === "sparkles" ? 0.75 * plot : 1.5 * plot;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = plot / 2 + (Math.random() - 0.5) * span * 2;
      pos[i * 3 + 1] = effect === "sparkles" ? G + Math.random() * (dims.top + 0.4) : 0;
      pos[i * 3 + 2] = plot / 2 + (Math.random() - 0.5) * span * 2;
      ph[i] = Math.random();
      c.set(effect === "snow" ? "#ffffff" : cols[i % cols.length]);
      if (effect === "sparkles") c.lerp(new THREE.Color("#ffffff"), 0.35);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    fxUniforms.uMode.value = mode;
    fx = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: fxUniforms, vertexShader: FX_VERT, fragmentShader: FX_FRAG, transparent: true, depthWrite: false, blending: mode === 1 ? THREE.AdditiveBlending : THREE.NormalBlending }));
    fx.frustumCulled = false;
    scene.add(fx);
  }

  function updateSelection() {
    const sel = input?.selection;
    let target: THREE.Object3D | undefined;
    if (sel?.kind === "placement") target = objs.get(sel.id)?.obj;
    else if (sel?.kind === "screen") target = screensRoot.children.find((c) => c.userData.screenId === sel.id);
    if (target) {
      target.updateWorldMatrix(true, true);
      selBox.box.setFromObject(target).expandByScalar(0.008);
      selBox.visible = true;
    } else selBox.visible = false;
  }

  /* ------------------------------ interaction ------------------------------ */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function setNdc(clientX: number, clientY: number) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function pick(clientX: number, clientY: number): Selection {
    setNdc(clientX, clientY);
    const hits = ray.intersectObjects([placementsRoot, screensRoot], true);
    for (const h of hits) {
      if (h.object.userData.pid) return { kind: "placement", id: h.object.userData.pid as string };
      if (h.object.userData.screenId) return { kind: "screen", id: h.object.userData.screenId as string };
    }
    return null;
  }
  const planeHit = (plane: THREE.Plane) => {
    const v = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, v) ? v : null;
  };
  function anchorPlane(anchor: Anchor): THREE.Plane {
    switch (anchor) {
      case "roof":
        return new THREE.Plane(new THREE.Vector3(0, 1, 0), -(G + dims.top));
      case "facade-left":
        return new THREE.Plane(new THREE.Vector3(0, 0, 1), -(dims.cz + dims.H));
      case "facade-right":
        return new THREE.Plane(new THREE.Vector3(1, 0, 0), -(dims.cx + dims.H));
      default:
        return new THREE.Plane(new THREE.Vector3(0, 1, 0), -G);
    }
  }

  /** What surface is under the pointer (for library drops). */
  function surfaceAt(clientX: number, clientY: number): SurfaceHit | null {
    setNdc(clientX, clientY);
    const hit = ray.intersectObject(body, false)[0];
    if (hit?.face) {
      const nrm = hit.face.normal.clone().transformDirection(body.matrixWorld);
      const p = hit.point;
      if (nrm.y > 0.7 && p.y > G + dims.top - 0.05) return { anchor: "roof", ...surfaceToPlacement("roof", p, dims), y: 0 } as SurfaceHit;
      if (nrm.z > 0.7) {
        const s = surfaceToPlacement("facade-left", p, dims);
        return { anchor: "facade-left", x: s.x, z: 0.5, y: s.y ?? 0.3 };
      }
      if (nrm.x > 0.7) {
        const s = surfaceToPlacement("facade-right", p, dims);
        return { anchor: "facade-right", x: s.x, z: 0.5, y: s.y ?? 0.3 };
      }
    }
    const g = planeHit(anchorPlane("plot"));
    if (!g) return null;
    if (g.x < -0.05 || g.z < -0.05 || g.x > dims.plot + 0.05 || g.z > dims.plot + 0.05) return null;
    const s = surfaceToPlacement("plot", g, dims);
    return { anchor: "plot", x: s.x, z: s.z, y: 0 };
  }

  let drag: { id: string; anchor: Anchor; startX: number; startY: number; moved: boolean; offset: THREE.Vector3; last: Partial<Placement> | null } | null = null;
  let downOnEmpty: { x: number; y: number } | null = null;

  function onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const sel = pick(e.clientX, e.clientY);
    if (!sel) {
      downOnEmpty = { x: e.clientX, y: e.clientY };
      return;
    }
    downOnEmpty = null;
    ev.onSelect(sel);
    if (sel.kind === "placement") {
      const pl = input?.space.placements.find((p) => p.id === sel.id);
      const obj = objs.get(sel.id)?.obj;
      if (!pl || !obj) return;
      const hit = planeHit(anchorPlane(pl.anchor));
      drag = { id: sel.id, anchor: pl.anchor, startX: e.clientX, startY: e.clientY, moved: false, offset: hit ? obj.position.clone().sub(hit) : new THREE.Vector3(), last: null };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      e.stopPropagation();
    }
  }
  function onMove(e: PointerEvent) {
    if (!drag) {
      renderer.domElement.style.cursor = pick(e.clientX, e.clientY) ? "pointer" : "grab";
      return;
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
    drag.moved = true;
    plotGrid.visible = drag.anchor === "plot";
    setNdc(e.clientX, e.clientY);
    const hit = planeHit(anchorPlane(drag.anchor));
    if (!hit) return;
    hit.add(drag.offset);
    const s = surfaceToPlacement(drag.anchor, hit, dims);
    const snap = input?.snap !== false && !e.altKey;
    const q = (v: number) => (snap ? Math.round(v / SNAP) * SNAP : Math.round(v * 1000) / 1000);
    const patch: Partial<Placement> = { x: q(s.x), z: q(s.z) };
    if (s.y !== undefined) patch.y = Math.min(3, Math.max(0, q(s.y)));
    drag.last = patch;
    ev.onMove(drag.id, patch, false);
  }
  function onUp(e: PointerEvent) {
    if (drag) {
      if (drag.moved && drag.last) ev.onMove(drag.id, drag.last, true);
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {}
      drag = null;
      controls.enabled = true;
      plotGrid.visible = false;
      return;
    }
    if (downOnEmpty && Math.hypot(e.clientX - downOnEmpty.x, e.clientY - downOnEmpty.y) < 4) ev.onSelect(null);
    downOnEmpty = null;
  }
  renderer.domElement.addEventListener("pointerdown", onDown, { capture: true });
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointercancel", onUp);

  /* ------------------------------- camera ------------------------------- */
  function resetView() {
    const plot = input?.plot ?? 1;
    const c = new THREE.Vector3(plot / 2, 0.26 + (dims.top - 0.5) * 0.4, plot / 2);
    const el = THREE.MathUtils.degToRad(28);
    const dist = 3.3 * plot + dims.top * 1.2;
    camera.position.set(c.x + Math.cos(el) * dist * Math.SQRT1_2, c.y + Math.sin(el) * dist, c.z + Math.cos(el) * dist * Math.SQRT1_2);
    controls.target.copy(c);
    controls.update();
  }

  function resize() {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fxUniforms.uPx.value = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  /* -------------------------------- loop -------------------------------- */
  let visible = true;
  const io = new IntersectionObserver((e) => (visible = e[0]?.isIntersecting ?? true));
  io.observe(host);
  let last = performance.now();
  let t = 0;
  renderer.setAnimationLoop(() => {
    if (document.hidden || !visible || !input) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    u.uTime.value = t;
    fxUniforms.uTime.value = t;
    auroraUniforms.uTime.value = t;
    controls.update();
    if (input.quality !== "low") tickTree(placementsRoot, t, dt);
    if (drag || input.selection) updateSelection();
    if (input.quality === "low") renderer.render(scene, camera);
    else composer.render(dt);
  });

  void fetch("/city3d/manifest.json", { cache: "force-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<KitManifest>) : null))
    .then((m) => {
      kitManifest = m;
    })
    .catch(() => {});

  let first = true;
  return {
    update(next: SceneInput) {
      input = next;
      sync();
      if (first) {
        first = false;
        resetView();
      }
    },
    surfaceAt,
    resetView,
    zoom(k: number) {
      const off = camera.position.clone().sub(controls.target).multiplyScalar(k);
      if (off.length() < controls.minDistance || off.length() > controls.maxDistance) return;
      camera.position.copy(controls.target).add(off);
      controls.update();
    },
    /** PNG data URL of the current view. */
    snapshot(): string {
      composer.render(0);
      return renderer.domElement.toDataURL("image/png");
    },
    get renderer() {
      return renderer;
    },
    /** Debug / verification handles (renderer stats, smoke checks). */
    get debug() {
      return { scene, camera, composer, bloom, controls };
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown, { capture: true });
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointercancel", onUp);
      controls.dispose();
      for (const { obj } of objs.values()) disposeTree(obj);
      disposeTree(screensRoot);
      neighbours.children.forEach((c) => (c as THREE.Mesh).geometry?.dispose());
      plotMesh?.geometry.dispose();
      body.geometry.dispose();
      decals.geometry.dispose();
      cityMat.dispose();
      nbMat.dispose();
      decalMat.dispose();
      atlas.dispose();
      envRT.dispose();
      composer.dispose();
      buildFx("none", "low", [], 1);
      disposeShared();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export type SpaceSceneHandle = ReturnType<typeof mountSpaceScene>;
