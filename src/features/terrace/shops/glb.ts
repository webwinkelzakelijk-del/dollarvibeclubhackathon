import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Rect } from "./atlases";
import { applyDetail } from "./detail";

/**
 * T-2 — the Blender storefront + interior kit (art/blender/storefronts/storefronts.py ->
 * public/city3d/library-storefronts.glb + library-interiors.glb). Loaded once, lazily; clones share
 * the pack geometry + neutral materials, contract materials are swapped per brand:
 *   Sign_Face -> the shared sign-atlas material (UVs remapped onto the brand's fascia slot)
 *   Brand_Primary / Brand_Accent -> cached brand-tinted materials, LED_Brand -> cached brand glow
 *   Glass -> the kit's shared glass
 */
export type Packs = { storefronts: THREE.Object3D; interiors: THREE.Object3D };

let ready: Packs | null = null;
let loading: Promise<Packs | null> | null = null;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export function loadedPacks(): Packs | null {
  return ready;
}
export function loadPacks(): Promise<Packs | null> {
  loading ??= Promise.all([loader.loadAsync("/city3d/library-storefronts.glb"), loader.loadAsync("/city3d/library-interiors.glb")])
    .then(([a, b]) => {
      a.scene.updateMatrixWorld(true);
      b.scene.updateMatrixWorld(true);
      ready = { storefronts: a.scene, interiors: b.scene };
      return ready;
    })
    .catch((e) => {
      console.warn("[storefronts] kit packs unavailable, using code-built storefronts", e);
      return null;
    });
  return loading;
}

export type CloneOpts = { primary: string; accent: string; glass: THREE.Material; sign?: { mat: THREE.Material; rect: Rect } };

/** A clone of pack node `name` (from storefronts or interiors) with brand materials applied; null if missing. */
export function cloneNode(packs: Packs, name: string, o: CloneOpts): THREE.Object3D | null {
  const src = packs.storefronts.getObjectByName(name) ?? packs.interiors.getObjectByName(name);
  if (!src) return null;
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  c.quaternion.identity();
  c.scale.set(1, 1, 1);
  c.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.kitShared = true;
    // materials stay the pack's own (flatten() maps them by name: Brand_*, LED_Brand, Glass, Sign_Face)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => m.name === "Sign_Face") && !o.sign) mesh.visible = false;
  });
  return c;
}

/** Facade module widths (cells) in the kit. */
export const MODULES: [string, number][] = [
  ["n", 1.2],
  ["m", 1.6],
  ["w", 2.4],
];
/** Heights the kit modules were built for (terraces.ts unitHeight + fasciaHeight); runtime scales y if the contract moves. */
export const KIT_HT = 1.02;
export const KIT_HG = 0.72;
export function moduleFor(width: number): { key: string; w: number } {
  let best = MODULES[0];
  for (const m of MODULES) if (Math.abs(m[1] - width) < Math.abs(best[1] - width)) best = m;
  return { key: best[0], w: best[1] };
}

/* ------------------------------------------------------------ flatten: few shared materials per store */
let solidMat: THREE.MeshStandardMaterial | null = null;
/** interior self-illumination of the kit props (0 day .. ~0.45 night): lit shops glow from within */
const interiorGlow = { value: 0.06 };
export function setInteriorNight(night: number) {
  interiorGlow.value = 0.06 + 0.4 * night;
}
let glowMat: THREE.MeshBasicMaterial | null = null;
/** Shared materials for flattened kit geometry: vertex colours + the kit's baked AO atlas (uv1). */
export function flatMaterials(packs: Packs): { solid: THREE.MeshStandardMaterial; glow: THREE.MeshBasicMaterial } {
  if (!solidMat) {
    let ao: THREE.Texture | null = null;
    packs.interiors.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!ao && m && !Array.isArray(m) && m.aoMap) ao = m.aoMap;
    });
    solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08, aoMap: ao, aoMapIntensity: 1 });
    solidMat.name = "storefront-kit-solid";
    solidMat.onBeforeCompile = (sh) => {
      sh.uniforms.uInteriorGlow = interiorGlow;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uInteriorGlow;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance += vColor * uInteriorGlow;\n#endif");
    };
    solidMat.customProgramCacheKey = () => "storefront-kit-solid-v1";
    applyDetail(solidMat, "solid", { scale: 4 });
    glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    glowMat.name = "storefront-kit-glow";
  }
  return { solid: solidMat, glow: glowMat! };
}

const tmpC = new THREE.Color();
/**
 * Bake every kit clone under `frame` (transforms relative to `space`) into three geometries:
 * solid (vertex colour = material / brand colour, keeps uv1 for the AO atlas), glow (emissive / LED /
 * brand LED) and glass. Sign_Face primitives are dropped (the storefront draws the brand sign).
 */
/** kit material name -> T-7 mall material key (textured buckets, only when the library is in use) */
export const TEXTURED: Record<string, "wallCladding" | "metalBrushed" | "shutterRibbed" | "steelPainted"> = {
  M_mall_charcoal: "wallCladding",
  M_mall_charcoal_dark: "wallCladding",
  M_mall_mullion: "metalBrushed",
  M_chrome: "metalBrushed",
  M_shutter: "shutterRibbed",
  M_mall_reveal: "steelPainted",
};
export function flatten(frame: THREE.Object3D, space: THREE.Object3D, brand: { primary: string; accent: string }, textured = false) {
  const out = { solid: [] as THREE.BufferGeometry[], glow: [] as THREE.BufferGeometry[], glass: [] as THREE.BufferGeometry[], tex: {} as Record<string, THREE.BufferGeometry[]> };
  space.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert();
  frame.updateMatrixWorld(true);
  frame.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const m = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const name = m.name;
    if (name === "Sign_Face") return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (a !== "position" && a !== "normal" && a !== "uv1") g.deleteAttribute(a);
    // meshopt/quantized attributes (normalized ints) -> plain Float32 so every store merges cleanly
    for (const a of Object.keys(g.attributes)) {
      const src = g.getAttribute(a) as THREE.BufferAttribute;
      if (src.array instanceof Float32Array && !src.normalized && !(src as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
      const f = new Float32Array(src.count * src.itemSize);
      for (let i = 0; i < src.count; i++) for (let k = 0; k < src.itemSize; k++) f[i * src.itemSize + k] = src.getComponent(i, k);
      g.setAttribute(a, new THREE.BufferAttribute(f, src.itemSize));
    }
    const n = g.getAttribute("position").count;
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv1")) g.setAttribute("uv1", new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.999), 2));
    if (textured && TEXTURED[name]) {
      (out.tex[TEXTURED[name]] ??= []).push(g);
      return;
    }
    let bucket: "solid" | "glow" | "glass" = "solid";
    if (name === "Glass") bucket = "glass";
    else if (name === "LED_Brand") {
      bucket = "glow";
      tmpC.set(brand.primary).multiplyScalar(1.5);
    } else if (name === "Brand_Primary") tmpC.set(brand.primary);
    else if (name === "Brand_Accent") tmpC.set(brand.accent);
    else if (m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) {
      bucket = "glow";
      tmpC.copy(m.emissive).multiplyScalar(Math.max(1, m.emissiveIntensity));
    } else if (name === "M_shutter") tmpC.set("#cfd4d9"); // light brushed-aluminium roller shutter
    else if (name === "M_fixture_dark" && /shutter/.test(mesh.parent?.name ?? "") ) tmpC.set("#9aa2ab");
    else tmpC.copy(m.color ?? tmpC.set("#ffffff"));
    if (bucket !== "glass") {
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    } else g.deleteAttribute("uv1");
    out[bucket].push(g);
  });
  return out;
}
