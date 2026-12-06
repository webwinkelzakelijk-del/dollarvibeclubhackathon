/**
 * C-8 — CLOUDS YOU ZOOM THROUGH.
 *   const clouds = mountClouds(map.scene, { camera: map.camera, tier, timeUniform: map.timeUniform, bounds: MAP_HALF,
 *                                           requestRender: map.requestRender, setAnimating: map.setAnimating,
 *                                           shared: map.shared, onFrame: map.onFrame });
 *   clouds.setTier(t); clouds.setRoomView(open); clouds.dispose();
 *
 * A slab of soft cloud between the far view and the home view. From far away you look down at the city through the
 * gaps; zooming in carries the camera through the layer (the clouds dissolve around the eye: a short misty pass)
 * and the city below is clear; zooming out brings them back. The same drifting field casts very soft shadows on the
 * ground (terrain shader, `holoCloudShadow`, uniforms in the map's shared block).
 *
 * Cost: 1 draw call, and only while the camera is above the layer base (below it every ray points down and misses:
 * the mesh is hidden -> 0 draw calls at the home / street / room views). Drift comes from the shared time uniform,
 * so it rides the engine's ambient frames (tiers 2+; no extra animation loop). Tiers 0-1: no clouds, no shadows.
 * Tier 2: 10 steps, no edge detail; tier 3: 16 + detail; tier 4: 24 + detail. Not pickable, never in a room view;
 * DOM HUD / labels are above the canvas.
 */
import * as THREE from "three";
import type { Tier } from "@/components/world/holo/contract";
import { createSharedUniforms, HOLO_COMMON, type SharedUniforms } from "@/features/holo/map/shaders";
import { CITY_HEX } from "@/features/holo/map/palette";
import { bakeCloudNoise } from "./noise";
import { CLOUD_VERT, cloudFrag } from "./shaders";

/** the layer altitude (m): above the home view on every screen shape, well below the far views */
export const CLOUD_BASE = 1500;
export const CLOUD_TOP = 1850;
const NOISE_N = 256;
/** the misty pass starts this far below the base and lasts this far above the top (m) */
const MIST_BELOW = 160;
const MIST_ABOVE = 380;
/** world metres per noise tile */
const TILE_M = 2400;
const STEPS = [0, 0, 10, 16, 24];
/** light-march steps on the volumetric path (tiers 3-4) */
const LIGHT_STEPS = [0, 0, 0, 2, 3];
/** coverage threshold (lower = more cloud) */
const COVER = 0.4;

export type CloudsOptions = {
  camera: () => THREE.Camera;
  tier: Tier;
  timeUniform: { value: number };
  /** slab half size (m): clouds thin out past it */
  bounds: number;
  requestRender: () => void;
  setAnimating?: (on: boolean) => void;
  /** the map's shared uniform block (vignette, cloud-shadow uniforms); a private one is made if absent */
  shared?: SharedUniforms;
  /** subscribe update() to the engine's frames (else the host calls update itself) */
  onFrame?: (cb: (dt: number, t: number) => void) => () => void;
  /** override the altitudes */
  base?: number;
  top?: number;
};

export type CloudsHandle = {
  update: (dt: number, t: number) => void;
  setTier: (t: Tier) => void;
  /** a room view is open: no clouds (and no cloud shadows) until it closes */
  setRoomView: (open: boolean) => void;
  readonly mesh: THREE.Mesh;
  /** probe (e2e / debug): camera altitude, inside-the-layer 0..1, drawn this frame */
  readonly state: { camY: number; inside: number; visible: boolean };
  dispose: () => void;
};

export function mountClouds(scene: THREE.Scene, o: CloudsOptions): CloudsHandle {
  let tier = o.tier;
  const shared = o.shared ?? { ...createSharedUniforms(), uTime: o.timeUniform as SharedUniforms["uTime"] };
  const base = o.base ?? CLOUD_BASE;
  const top = o.top ?? CLOUD_TOP;

  // the noise is baked on first use (tiers 0-1 never pay for it)
  let tex: THREE.DataTexture | null = null;
  const ensureTex = () => {
    if (tex) return;
    tex = new THREE.DataTexture(bakeCloudNoise(NOISE_N), NOISE_N, NOISE_N, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    shared.uCloudTex.value = tex;
  };
  // gentle wind from the north-west; field B a little faster and veered -> the shapes slowly morph
  shared.uCloudWind.value.set(9, 5, 12.5, 2.5);
  shared.uCloudBox.value.set(base, top, o.bounds, 0.0);

  const dark = new THREE.Color(CITY_HEX.canvas).multiplyScalar(1.15);
  const mid = new THREE.Color(CITY_HEX.shadows).multiplyScalar(1.05);
  const rim = new THREE.Color(CITY_HEX.outline).multiplyScalar(0.2);
  const under = new THREE.Color(CITY_HEX.active).multiplyScalar(0.05);
  // tier 3-4: the upper-left light (Outline, dimmed: lit tops stay well below the bloom blow-out)
  const sun = new THREE.Color(CITY_HEX.shadows).multiplyScalar(0.5).add(new THREE.Color(CITY_HEX.outline).multiplyScalar(0.035));
  const look = new THREE.Vector4(0.005, 70, 1, 0);

  const defs = () => ({
    CLOUD_STEPS: STEPS[Math.max(2, tier)],
    CLOUD_DETAIL: tier >= 3 ? 1 : 0,
    CLOUD_HQ: tier >= 3 ? 1 : 0,
    CLOUD_LIGHT_STEPS: Math.max(1, LIGHT_STEPS[tier] ?? 0),
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...(shared as unknown as Record<string, THREE.IUniform>),
      uDark: { value: dark },
      uMid: { value: mid },
      uRim: { value: rim },
      uUnder: { value: under },
      uSun: { value: sun },
      uCloudLook: { value: look },
    },
    defines: defs(),
    vertexShader: CLOUD_VERT,
    fragmentShader: cloudFrag(HOLO_COMMON),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "holo:clouds";
  mesh.frustumCulled = false;
  mesh.renderOrder = 900; // after the city, blocks and labels-in-3D (everything is below the layer anyway)
  mesh.raycast = () => {}; // picking ignores clouds
  mesh.visible = false;
  scene.add(mesh);

  let roomView = false;
  const camPos = new THREE.Vector3();
  const state = { camY: 0, inside: 0, visible: false };
  const applyTier = () => {
    const on = tier >= 2;
    if (on) ensureTex();
    const d = defs();
    if ((Object.keys(d) as (keyof typeof d)[]).some((k) => mat.defines[k] !== d[k])) {
      Object.assign(mat.defines, d);
      mat.needsUpdate = true;
    }
    // ground shadows: x 1/tile, y threshold, z strength, w mid altitude
    shared.uCloud.value.set(1 / TILE_M, COVER, on && !roomView ? (tier >= 3 ? 0.3 : 0.22) : 0, (base + top) / 2);
  };
  applyTier();

  const update = () => {
    const cam = o.camera();
    cam.getWorldPosition(camPos);
    const show = tier >= 2 && !roomView && camPos.y > base - MIST_BELOW;
    if (show !== mesh.visible) mesh.visible = show;
    state.camY = camPos.y;
    state.visible = show;
    if (!show) return;
    // inside the layer: thinner, and the dissolve radius grows -> a misty pass, never a wall
    const inside = THREE.MathUtils.clamp((top - camPos.y) / (top - base), 0, 1);
    state.inside = inside;
    // mist veil around the eye: a band a little wider than the layer, so the pass lasts a few wheel steps
    look.w = THREE.MathUtils.smoothstep(camPos.y, base - MIST_BELOW, base + 120) * (1 - THREE.MathUtils.smoothstep(camPos.y, top, top + MIST_ABOVE));
    look.x = 0.005 * (1 - 0.35 * inside);
    look.y = 70 + 90 * inside;
  };

  const off = o.onFrame?.(() => update());
  update();
  o.requestRender();

  return {
    update: () => update(),
    setTier: (t) => {
      tier = t;
      applyTier();
      update();
      o.requestRender();
    },
    setRoomView: (open) => {
      roomView = open;
      applyTier();
      update();
      o.requestRender();
    },
    mesh,
    state,
    dispose: () => {
      off?.();
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
      tex?.dispose();
      shared.uCloudTex.value = null;
      shared.uCloud.value.z = 0;
    },
  };
}
