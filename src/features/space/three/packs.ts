import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KIT } from "@/lib/city3d";
import { loadKit } from "@/features/city3d/kit";
import type { AssetDef } from "../library";
import { glow, std } from "./objects";

/**
 * Lane N — Lane E's library assets: kit.glb props and the lazy library packs
 * (public/city3d/library-<category>.glb). A pack loads once, only when one of its assets is used.
 * Clones share geometry with the pack (marked kitShared => never disposed by disposeTree) and get
 * the brand colours on the shared palette's Brand_Primary / Brand_Accent / LED_Brand materials.
 */
const packs = new Map<string, Promise<THREE.Object3D | null>>();

function loadPack(file: string): Promise<THREE.Object3D | null> {
  let p = packs.get(file);
  if (!p) {
    p = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(`/city3d/${file}`)
      .then((g) => {
        g.scene.updateMatrixWorld(true);
        return g.scene as THREE.Object3D;
      })
      .catch((e) => {
        console.warn("[space] library pack failed", file, e);
        return null;
      });
    packs.set(file, p);
  }
  return p;
}

/** Prototype of a library asset (cached per asset id), or null if unavailable. */
const protos = new Map<string, Promise<THREE.Object3D | null>>();
export function libraryProto(def: Pick<AssetDef, "id" | "node" | "pack">): Promise<THREE.Object3D | null> {
  let p = protos.get(def.id);
  if (!p) {
    p = (async () => {
      const node = def.node ?? def.id;
      let src: THREE.Object3D | undefined;
      if (def.pack) src = (await loadPack(def.pack))?.getObjectByName(node);
      else src = (await loadKit())?.part(node);
      if (!src) return null;
      // re-root at the node's own origin (pack nodes may carry a world transform)
      const holder = new THREE.Group();
      const c = src.clone(true);
      c.position.set(0, 0, 0);
      c.quaternion.identity();
      holder.add(c);
      holder.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = m.receiveShadow = true;
          m.userData.kitShared = true;
        }
      });
      return holder;
    })();
    protos.set(def.id, p);
  }
  return p;
}

const M = KIT.materials;

/** A placeable clone with the brand palette applied. */
export function cloneTinted(proto: THREE.Object3D, tint: string, accent: string): THREE.Object3D {
  const c = proto.clone(true);
  c.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.userData.kitShared = true;
    const swap = (mat: THREE.Material) => (mat.name === M.brandPrimary ? std(tint, 0.5, 0.1) : mat.name === M.brandAccent ? std(accent, 0.5, 0.1) : mat.name === M.brandLed ? glow(tint, 1.6) : mat);
    m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
  });
  return c;
}
