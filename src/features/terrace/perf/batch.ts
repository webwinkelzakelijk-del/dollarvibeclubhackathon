import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * T-8 — STATIC BATCHING: one draw call per shared material for everything under a layer.
 *
 *   const batch = batchStatic(storefrontLayer, { onRebuilt: () => shadows.dirty() });
 *   // ... the layer's owner keeps adding / removing / rebuilding its children as before ...
 *   batch.dispose();
 *
 * Every visible static Mesh under `layer` that shares a material (+ shadow flags, render order, attribute
 * layout) with at least one other mesh is baked into ONE merged mesh in the layer's frame. The originals
 * stay in the graph, hidden (visible = false), so picking / Box3.setFromObject / anchors keep working
 * (three's Raycaster ignores `visible`); the merged meshes ignore raycasts. Material-driven animation
 * (colour, opacity, emissive, uniforms) keeps working because the merged mesh uses the same material.
 *
 * Rebuilds automatically (coalesced to one microtask) when the layer or one of its direct children gains or
 * loses a child. Not batched: InstancedMesh / BatchedMesh / SkinnedMesh / morph targets, multi-material
 * meshes, invisible materials (hit boxes), anything with `userData.noBatch` on itself or an ancestor
 * (set it on anything whose TRANSFORM animates; call refresh() after toggling it).
 */
export type StaticBatch = {
  /** rebuild now (synchronously) */
  refresh: () => void;
  /** rebuild on the next microtask (coalesced) */
  invalidate: () => void;
  readonly stats: { sources: number; batches: number; skipped: number; ms: number };
  dispose: () => void;
};

export type BatchOptions = {
  /** called after every rebuild (e.g. re-bake the shadow map, request a frame) */
  onRebuilt?: () => void;
  /** extra exclusion test */
  exclude?: (o: THREE.Object3D) => boolean;
  /** minimum members for a merge (default 2) */
  minGroup?: number;
};

const noRaycast = () => {};

function signature(g: THREE.BufferGeometry): string | null {
  const parts: string[] = [];
  for (const name of Object.keys(g.attributes).sort()) {
    const a = g.attributes[name] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) parts.push(`${name}:${a.itemSize}:${a.normalized ? 1 : 0}:i`);
    else parts.push(`${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${(a as THREE.BufferAttribute).array.constructor.name}`);
  }
  if (!g.attributes.position) return null;
  if (Object.keys(g.morphAttributes).length) return null;
  return parts.join(",");
}

/** geometry in the layer frame, indexed (Uint32), plain (non-interleaved) attributes */
function bake(src: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.attributes[name] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
      const ia = a as THREE.InterleavedBufferAttribute;
      const Arr = (ia.data.array as Float32Array).constructor as new (n: number) => Float32Array;
      const out = new Arr(ia.count * ia.itemSize);
      for (let i = 0; i < ia.count; i++) for (let c = 0; c < ia.itemSize; c++) out[i * ia.itemSize + c] = ia.getComponent(i, c);
      g.setAttribute(name, new THREE.BufferAttribute(out, ia.itemSize, ia.normalized));
    } else g.setAttribute(name, (a as THREE.BufferAttribute).clone());
  }
  const n = g.attributes.position.count;
  let index: Uint32Array;
  if (src.index) index = Uint32Array.from(src.index.array as ArrayLike<number>);
  else {
    index = new Uint32Array(n);
    for (let i = 0; i < n; i++) index[i] = i;
  }
  // honour draw range / first group range only when it is the whole thing (keep it simple and correct)
  if (m.determinant() < 0) for (let i = 0; i + 2 < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.applyMatrix4(m);
  return g;
}

export function batchStatic(layer: THREE.Object3D, opts: BatchOptions = {}): StaticBatch {
  const minGroup = opts.minGroup ?? 2;
  const out = new THREE.Group();
  out.name = "static-batches";
  out.userData.noBatch = true;
  const hidden = new Set<THREE.Object3D>();
  const stats = { sources: 0, batches: 0, skipped: 0, ms: 0 };
  let queued = false;
  let disposed = false;
  let inRebuild = false;
  const hooked = new Set<THREE.Object3D>();

  const onChildChange = (e: { child?: THREE.Object3D }) => {
    if (inRebuild || e.child === out) return;
    invalidate();
  };
  const hook = (o: THREE.Object3D) => {
    if (hooked.has(o) || o === out) return;
    hooked.add(o);
    o.addEventListener("childadded", onChildChange);
    o.addEventListener("childremoved", onChildChange);
  };
  const unhookAll = () => {
    for (const o of hooked) {
      o.removeEventListener("childadded", onChildChange);
      o.removeEventListener("childremoved", onChildChange);
    }
    hooked.clear();
  };

  function clear() {
    for (const o of hidden) {
      o.visible = true;
      o.matrixAutoUpdate = o.userData.batchMAU ?? true;
      o.matrixWorldAutoUpdate = true;
    }
    hidden.clear();
    for (const c of [...out.children]) {
      out.remove(c);
      (c as THREE.Mesh).geometry?.dispose();
    }
  }

  function refresh() {
    if (disposed) return;
    queued = false;
    const t0 = performance.now();
    inRebuild = true;
    try {
      clear();
      if (out.parent !== layer) layer.add(out);
      unhookAll();
      hook(layer);
      for (const c of layer.children) hook(c);
      layer.updateMatrixWorld(true);
      const inv = layer.matrixWorld.clone().invert();
      const groups = new Map<string, { mat: THREE.Material; meshes: THREE.Mesh[] }>();
      let skipped = 0;
      const visit = (o: THREE.Object3D) => {
        if (o === out || !o.visible || o.userData.noBatch || opts.exclude?.(o)) {
          if (o !== out) skipped++;
          return;
        }
        const m = o as THREE.Mesh;
        if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && !(m as unknown as { isBatchedMesh?: boolean }).isBatchedMesh) {
          const mat = m.material;
          const sig = !Array.isArray(mat) && mat.visible !== false && m.geometry ? signature(m.geometry) : null;
          if (sig && !Array.isArray(mat)) {
            const key = `${mat.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${m.renderOrder}|${m.layers.mask}|${m.frustumCulled ? 1 : 0}|${sig}`;
            let g = groups.get(key);
            if (!g) groups.set(key, (g = { mat, meshes: [] }));
            g.meshes.push(m);
          }
        }
        for (const c of o.children) visit(c);
      };
      for (const c of layer.children) visit(c);
      let sources = 0;
      let batches = 0;
      const tmp = new THREE.Matrix4();
      for (const { mat, meshes } of groups.values()) {
        if (meshes.length < minGroup) continue;
        const geos = meshes.map((m) => bake(m.geometry, tmp.multiplyMatrices(inv, m.matrixWorld)));
        const merged = mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        if (!merged) continue;
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        const first = meshes[0];
        const mesh = new THREE.Mesh(merged, mat);
        mesh.name = `batch:${mat.name || mat.type}`;
        mesh.castShadow = first.castShadow;
        mesh.receiveShadow = first.receiveShadow;
        mesh.renderOrder = first.renderOrder;
        mesh.layers.mask = first.layers.mask;
        mesh.frustumCulled = first.frustumCulled;
        mesh.raycast = noRaycast;
        // per-material hooks (e.g. T-2's sign clock: onBeforeRender updates the shared uniforms) ride along
        const obr = meshes.find((m) => m.onBeforeRender !== THREE.Mesh.prototype.onBeforeRender)?.onBeforeRender;
        if (obr) mesh.onBeforeRender = obr;
        mesh.userData.batched = meshes.length;
        mesh.matrixAutoUpdate = false;
        out.add(mesh);
        for (const m of meshes) {
          m.visible = false;
          // static and hidden: skip it in the per-frame matrix walk (matrixWorld stays valid for picking)
          m.userData.batchMAU = m.matrixAutoUpdate;
          m.matrixAutoUpdate = false;
          m.matrixWorldAutoUpdate = false;
          hidden.add(m);
        }
        sources += meshes.length;
        batches++;
      }
      out.updateMatrixWorld(true);
      stats.sources = sources;
      stats.batches = batches;
      stats.skipped = skipped;
    } finally {
      inRebuild = false;
    }
    stats.ms = Math.round((performance.now() - t0) * 10) / 10;
    opts.onRebuilt?.();
  }

  function invalidate() {
    if (queued || disposed) return;
    queued = true;
    queueMicrotask(refresh);
  }

  refresh();
  return {
    refresh,
    invalidate,
    stats,
    dispose() {
      disposed = true;
      unhookAll();
      clear();
      layer.remove(out);
    },
  };
}
