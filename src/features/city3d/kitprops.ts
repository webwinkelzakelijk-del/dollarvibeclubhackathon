import * as THREE from "three";
import type { Kit } from "./kit";

/**
 * Lane K — instanced kit props. A kit node may hold several primitives (one per material);
 * each becomes ONE InstancedMesh sharing the kit material => draw calls = primitives, not copies.
 */
export class KitInstances {
  readonly group = new THREE.Group();
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly count: number;

  constructor(kit: Kit, node: string, count: number, castShadow = true) {
    this.count = count;
    this.group.name = `kit:${node}`;
    const src = kit.part(node);
    if (!src || count <= 0) return;
    src.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // bake the primitive's transform relative to the node root into the geometry
      const g = m.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const inst = new THREE.InstancedMesh(g, m.material, count);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.meshes.push(inst);
      this.group.add(inst);
    });
  }

  get ok() {
    return this.meshes.length > 0;
  }

  setMatrixAt(i: number, m: THREE.Matrix4) {
    for (const x of this.meshes) x.setMatrixAt(i, m);
  }

  setColorAt(i: number, c: THREE.Color) {
    for (const x of this.meshes) x.setColorAt(i, c);
  }

  commit() {
    for (const x of this.meshes) {
      x.instanceMatrix.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const x of this.meshes) {
      x.geometry.dispose();
      x.dispose();
    }
  }
}

/** One static clone of a kit node at a position (for unique pieces like plaza__center). */
export function kitClone(kit: Kit, node: string, x: number, y: number, z: number): THREE.Object3D | null {
  const src = kit.part(node);
  if (!src) return null;
  const c = src.clone(true);
  c.position.set(x, y, z);
  c.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.kitShared = true; // geometry/material belong to the kit: never dispose
    }
  });
  return c;
}
