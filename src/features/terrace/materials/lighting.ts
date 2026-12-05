import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import type { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { MallQuality } from "./library";

/**
 * T-7 — the mall's lighting + post preset (three r181, physically based lights).
 *
 *   const L = applyMallLighting(scene, renderer, quality);
 *   L.fitShadow(new THREE.Box3().setFromObject(mall));   // sun shadow frustum fitted to the mall
 *   L.addPractical(new THREE.Vector3(x, y, z));           // warm store/downlight (budgeted per quality)
 *   await L.post(camera);                                  // EffectComposer (lazy import); null on low
 *   loop: L.render(camera)                                 // composer if any, else renderer.render
 *   resize: L.setSize(w, h)                                // after renderer.setSize
 *   L.setDaylight(0..1)                                    // day -> night (sun, env, exposure, bloom)
 *
 * Rig: ACES filmic tone mapping, PMREM RoomEnvironment as scene.environment (soft reflections on
 * glass, polished floors, metal), warm low sun with soft PCF shadows (fitted ortho frustum,
 * small negative bias + normal bias), cool hemisphere fill, budgeted warm point lights.
 * Post by quality: high = bloom (threshold 1: only HDR emissives glow) + grade/vignette + OutputPass
 * + SMAA; medium = grade/vignette + OutputPass + SMAA; low = no composer (direct, tone-mapped).
 * Options let a host that already owns lights/post (T-1's shell) take only what it needs.
 */
export type MallLightingOptions = {
  /** add the sun + hemisphere (default true) */
  lights?: boolean;
  /** set scene.environment from a PMREM RoomEnvironment (default true; an existing one is reused) and drive
   *  scene.environmentIntensity with daylight */
  environment?: boolean;
  /** tone mapping + exposure on the renderer (default true) */
  toneMapping?: boolean;
  /** drive renderer.toneMappingExposure with daylight (default true: night slightly lifted) */
  exposure?: boolean;
  /** sun direction (towards the light), default warm afternoon sun from upper left */
  sunDir?: THREE.Vector3;
};

export type MallLighting = {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  practicals: THREE.Group;
  /** max practical point lights for this quality (0 / 4 / 8) */
  practicalBudget: number;
  fitShadow(box: THREE.Box3): void;
  addPractical(pos: THREE.Vector3, opts?: { color?: THREE.ColorRepresentation; intensity?: number; distance?: number }): THREE.PointLight | null;
  setDaylight(d: number): void;
  post(camera: THREE.Camera): Promise<EffectComposer | null>;
  render(camera: THREE.Camera): void;
  setSize(w: number, h: number): void;
  dispose(): void;
};

/** filmic grade + vignette, applied after OutputPass (display-referred sRGB values) */
const GradeShader = {
  name: "MallGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uWarm: { value: 0.015 },
    uVignette: { value: 0.28 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse; uniform float uContrast, uSaturation, uWarm, uVignette, uAspect; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 col = c.rgb;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;
  col += vec3(uWarm, uWarm * 0.35, -uWarm);
  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
  col *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(d) * 1.25);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
}`,
};

export function applyMallLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer, quality: MallQuality, opts: MallLightingOptions = {}): MallLighting {
  const owned: { dispose(): void }[] = [];
  if (opts.toneMapping !== false) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.shadowMap.enabled = quality !== "low";
  renderer.shadowMap.type = THREE.PCFShadowMap; // soft since r182; radius below softens r181 too

  let envTarget: THREE.WebGLRenderTarget | null = null;
  if (opts.environment !== false && !scene.environment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;
    room.dispose();
    pmrem.dispose();
  }

  const sun = new THREE.DirectionalLight("#fff1dc", 2.3);
  sun.name = "mall-sun";
  const sunDir = (opts.sunDir ?? new THREE.Vector3(-0.55, 1, 0.35)).clone().normalize();
  sun.castShadow = quality !== "low";
  const map = quality === "high" ? 4096 : 2048;
  sun.shadow.mapSize.set(map, map);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.015;
  sun.shadow.radius = quality === "high" ? 3 : 2;
  const hemi = new THREE.HemisphereLight("#cfe0ff", "#3a332c", 0.55);
  hemi.name = "mall-hemi";
  const practicals = new THREE.Group();
  practicals.name = "mall-practicals";
  if (opts.lights !== false) {
    scene.add(sun, sun.target, hemi);
  }
  scene.add(practicals);
  const practicalBudget = quality === "high" ? 8 : quality === "medium" ? 4 : 0;

  const fitShadow = (box: THREE.Box3) => {
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    sun.position.copy(c).addScaledVector(sunDir, r * 2);
    sun.target.position.copy(c);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    // tight ortho frustum: project the 8 box corners into light space
    const view = new THREE.Matrix4().lookAt(sun.position, c, new THREE.Vector3(0, 1, 0));
    view.setPosition(sun.position);
    const inv = view.clone().invert();
    const lb = new THREE.Box3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      lb.expandByPoint(p);
    }
    const cam = sun.shadow.camera;
    const pad = r * 0.02;
    cam.left = lb.min.x - pad;
    cam.right = lb.max.x + pad;
    cam.bottom = lb.min.y - pad;
    cam.top = lb.max.y + pad;
    cam.near = Math.max(0.01, -lb.max.z - pad);
    cam.far = -lb.min.z + pad;
    cam.updateProjectionMatrix();
  };

  const addPractical: MallLighting["addPractical"] = (pos, o = {}) => {
    if (practicals.children.length >= practicalBudget) return null;
    const l = new THREE.PointLight(o.color ?? "#ffc98a", o.intensity ?? 1.2, o.distance ?? 3, 2);
    l.position.copy(pos);
    l.castShadow = false;
    practicals.add(l);
    return l;
  };

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  let grade: { uniforms: typeof GradeShader.uniforms } | null = null;
  let size = renderer.getSize(new THREE.Vector2());
  let daylight = 1;

  const setDaylight = (d: number) => {
    daylight = THREE.MathUtils.clamp(d, 0, 1);
    sun.intensity = 0.15 + 2.15 * daylight;
    sun.color.set(daylight > 0.5 ? "#fff1dc" : "#9fb4ff");
    hemi.intensity = 0.32 + 0.23 * daylight;
    hemi.color.set(daylight > 0.5 ? "#cfe0ff" : "#7d93c8");
    if (opts.environment !== false) scene.environmentIntensity = 0.3 + 0.5 * daylight;
    if (opts.exposure !== false) renderer.toneMappingExposure = 1.18 - 0.1 * daylight;
    for (const l of practicals.children as THREE.PointLight[]) {
      const base = (l.userData.base as number | undefined) ?? (l.userData.base = l.intensity);
      // never toggle visibility: a changing light count recompiles every lit program (day/night hitch)
      l.intensity = base * (1 - daylight);
    }
    // subtle halo on small hot spots only (Kevin: no haze over the glass, no white blobs)
    if (bloom) bloom.strength = 0.12 + 0.16 * (1 - daylight);
    if (grade) grade.uniforms.uVignette.value = 0.24 + 0.14 * (1 - daylight);
  };

  const post = async (camera: THREE.Camera) => {
    if (quality === "low") return null;
    if (composer) return composer;
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { SMAAPass }] = await Promise.all([
      import("three/examples/jsm/postprocessing/EffectComposer.js"),
      import("three/examples/jsm/postprocessing/RenderPass.js"),
      import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
      import("three/examples/jsm/postprocessing/OutputPass.js"),
      import("three/examples/jsm/postprocessing/ShaderPass.js"),
      import("three/examples/jsm/postprocessing/SMAAPass.js"),
    ]);
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    if (quality === "high") {
      // threshold above 1: LED colours (<= 1) stay crisp, only true HDR hot spots bloom; tight radius
      bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.15, 1.05);
      c.addPass(bloom);
    }
    c.addPass(new OutputPass());
    const g = new ShaderPass(GradeShader);
    grade = g as unknown as { uniforms: typeof GradeShader.uniforms };
    c.addPass(g);
    c.addPass(new SMAAPass());
    c.setPixelRatio(renderer.getPixelRatio());
    c.setSize(size.x, size.y);
    grade.uniforms.uAspect.value = size.x / Math.max(1, size.y);
    composer = c;
    setDaylight(daylight);
    return c;
  };

  return {
    sun,
    hemi,
    practicals,
    practicalBudget,
    fitShadow,
    addPractical,
    setDaylight,
    post,
    render(camera) {
      if (composer) composer.render();
      else renderer.render(scene, camera);
    },
    setSize(w, h) {
      size = new THREE.Vector2(w, h);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
      if (grade) grade.uniforms.uAspect.value = w / Math.max(1, h);
    },
    dispose() {
      scene.remove(sun, sun.target, hemi, practicals);
      sun.dispose();
      hemi.dispose();
      for (const l of practicals.children as THREE.PointLight[]) l.dispose();
      composer?.dispose();
      if (envTarget) {
        if (scene.environment === envTarget.texture) scene.environment = null;
        envTarget.dispose();
      }
      for (const o of owned) o.dispose();
    },
  };
}

/**
 * Warm practicals for the terrace mall: spread the quality budget over the walkway light pools
 * (T-1's instanced "light-pools" mesh), hanging just under the slab above each pool.
 */
export function mallPracticals(L: MallLighting, scene: THREE.Scene): number {
  const pools = scene.getObjectByName("light-pools") as THREE.InstancedMesh | undefined;
  if (!pools || !pools.isInstancedMesh || L.practicalBudget === 0) return 0;
  const n = pools.count;
  const k = Math.min(L.practicalBudget, n);
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  for (let i = 0; i < k; i++) {
    pools.getMatrixAt(Math.floor(((i + 0.5) * n) / k), m);
    p.setFromMatrixPosition(m).applyMatrix4(pools.matrixWorld);
    p.y += 1.0; // just under the slab above (ceiling 1.35): soft pool, no hot spot on the railing
    L.addPractical(p, { color: "#ffc483", intensity: 0.45, distance: 2.4 });
  }
  return k;
}
