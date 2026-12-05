import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Rect } from "./atlases";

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

const brandCache = new Map<string, THREE.Material>();
function brandMat(hex: string, kind: "primary" | "accent" | "led"): THREE.Material {
  const key = `${kind}:${hex}`;
  let m = brandCache.get(key);
  if (!m) {
    m =
      kind === "led"
        ? new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(1.5), toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: hex, roughness: kind === "primary" ? 0.55 : 0.45, metalness: 0.05 });
    m.name = `kit_${key}`;
    brandCache.set(key, m);
  }
  return m;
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
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.kitShared = true;
    const swap = (m: THREE.Material): THREE.Material => {
      switch (m.name) {
        case "Brand_Primary":
          return brandMat(o.primary, "primary");
        case "Brand_Accent":
          return brandMat(o.accent, "accent");
        case "LED_Brand":
          return brandMat(o.primary, "led");
        case "Glass":
          return o.glass;
        case "Sign_Face":
          if (o.sign) {
            // per-unit copy of this primitive's UVs remapped into the brand's atlas slot
            const r = o.sign.rect;
            const g = mesh.geometry.clone();
            const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
            if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + (1 - uv.getY(i)) * (r[3] - r[1]));
            mesh.geometry = g;
            mesh.userData.kitShared = false;
            mesh.userData.ownGeometry = true;
            return o.sign.mat;
          }
          mesh.visible = false; // the brand sign is drawn by the storefront (exact aspect per width)
          return m;
        default:
          return m;
      }
    };
    if (Array.isArray(mesh.material)) {
      // multi-material node: the Sign_Face primitive is rare; split handled by three's groups
      mesh.material = mesh.material.map(swap);
    } else mesh.material = swap(mesh.material);
  });
  return c;
}

/** Facade module widths (cells) in the kit. */
export const MODULES: [string, number][] = [
  ["n", 0.75],
  ["m", 1.0],
  ["w", 2.0],
];
export function moduleFor(width: number): { key: string; w: number } {
  let best = MODULES[0];
  for (const m of MODULES) if (Math.abs(m[1] - width) < Math.abs(best[1] - width)) best = m;
  return { key: best[0], w: best[1] };
}
