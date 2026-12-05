import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * T-2 — cross-store batching (render rules: one merged mesh per material for the whole mall).
 * Every storefront registers its per-material meshes here. Once a store is in the scene and settled
 * (not growing), its meshes are baked into world space, hidden (they stay raycastable for picking),
 * and merged with every other store's geometry of the same material into ONE mesh per material,
 * parented to the scene. The mall then costs ~1 draw call per material (≈12) instead of ~6-14 per store.
 *
 * Rebuilds happen only when a store is added, removed or toggles visibility (never per frame).
 * The batch meshes' onBeforeRender runs the per-frame work once per frame (store animations that
 * are active, the shared sign clock), with no allocations.
 */
type Entry = {
  root: THREE.Object3D;
  meshes: THREE.Mesh[];
  stable: () => boolean;
  /** world-space copies per material (null = not baked yet) */
  baked: Map<THREE.Material, THREE.BufferGeometry[]> | null;
  shown: boolean;
};

export class StoreBatcher {
  readonly group = new THREE.Group();
  private entries = new Map<THREE.Object3D, Entry>();
  private batches = new Map<THREE.Material, THREE.Mesh>();
  private dirty = false;
  /** materials whose batch lost a store (rebuild on the next flush) */
  private stale = new Set<THREE.Material>();
  private frame = -1;
  /** per-frame callbacks of stores that are animating (door glow, pulse) */
  readonly active = new Set<() => void>();
  /** extra per-frame hooks (shared sign clock) */
  private hooks: (() => void)[] = [];
  constructor(private request: () => void) {
    this.group.name = "storefronts-batched";
    this.group.matrixAutoUpdate = false;
  }
  addHook(fn: () => void) {
    if (!this.hooks.includes(fn)) this.hooks.push(fn);
  }

  register(root: THREE.Object3D, meshes: THREE.Mesh[], stable: () => boolean) {
    this.entries.set(root, { root, meshes, stable, baked: null, shown: false });
    this.dirty = true;
  }
  unregister(root: THREE.Object3D) {
    const e = this.entries.get(root);
    if (!e) return;
    this.entries.delete(root);
    if (e.baked)
      for (const [mat, gs] of e.baked) {
        this.stale.add(mat);
        for (const g of gs) g.dispose();
      }
    this.dirty = true;
    this.request();
  }
  /** a store's state changed (growth finished, ...): re-check on the next frame */
  touch() {
    this.dirty = true;
    this.request();
  }

  /** a store's own (not yet batched) mesh is being drawn: it is in the scene now, try to batch it */
  seen(root: THREE.Object3D) {
    const e = this.entries.get(root);
    if (e && !e.baked) this.dirty = true;
  }

  /** Per-frame entry point: call from any storefront / batch mesh onBeforeRender (runs once per frame). */
  readonly beforeRender = (renderer: THREE.WebGLRenderer, scene: THREE.Object3D) => {
    const f = renderer.info.render.frame;
    if (f === this.frame) return;
    this.frame = f;
    for (const fn of this.hooks) fn();
    for (const fn of this.active) fn();
    // a store hidden / shown by the host (e.g. while inside a store) must follow in the batch
    for (const e of this.entries.values()) if (e.baked && visibleIn(e.root, scene) !== e.shown) this.dirty = true;
    if (this.dirty) this.flush(scene);
  };

  private flush(scene: THREE.Object3D) {
    this.dirty = false;
    if (this.group.parent !== scene) scene.add(this.group);
    const changed = new Set<THREE.Material>();
    for (const e of this.entries.values()) {
      const shown = visibleIn(e.root, scene);
      if (!e.baked) {
        if (!shown || !e.stable()) continue; // not in the scene yet / growing: drawn on its own; touch() re-checks

        e.root.updateWorldMatrix(true, true);
        e.baked = new Map();
        for (const m of e.meshes) {
          const g = m.geometry.clone();
          g.applyMatrix4(m.matrixWorld);
          const list = e.baked.get(m.material as THREE.Material) ?? [];
          list.push(g);
          e.baked.set(m.material as THREE.Material, list);
          changed.add(m.material as THREE.Material);
        }
      } else if (shown !== e.shown) for (const k of e.baked.keys()) changed.add(k);
      e.shown = shown;
    }
    for (const mat of this.stale) changed.add(mat);
    this.stale.clear();
    for (const mat of changed) this.rebuild(mat);
    if (changed.size) this.request();
  }

  private rebuild(mat: THREE.Material) {
    const geos: THREE.BufferGeometry[] = [];
    let renderOrder = 0;
    let hook: THREE.Mesh["onBeforeRender"] | null = null;
    for (const e of this.entries.values()) {
      const list = e.baked?.get(mat);
      if (!list || !e.shown) continue;
      geos.push(...list);
      const src = e.meshes.find((m) => m.material === mat);
      if (src) {
        renderOrder = src.renderOrder;
        if (src.userData.batchHook) hook = src.userData.batchHook;
      }
    }
    let mesh = this.batches.get(mat) ?? null;
    const g = geos.length ? mergeSafe(geos) : null;
    // the stores' own meshes hide once batched (still raycastable); if a merge ever fails they stay drawn
    for (const e of this.entries.values()) if (e.baked?.has(mat)) for (const m of e.meshes) if (m.material === mat) m.visible = !g;
    if (!g) {
      if (mesh) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        this.batches.delete(mat);
      }
      return;
    }
    if (!mesh) {
      mesh = new THREE.Mesh(g, mat);
      mesh.name = `storefronts:${mat.name || mat.type}`;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.batches.set(mat, mesh);
    } else {
      mesh.geometry.dispose();
      mesh.geometry = g;
    }
    mesh.renderOrder = renderOrder;
    const h = hook;
    mesh.onBeforeRender = h
      ? (r, s, c, gg, mm, gr) => {
          this.beforeRender(r, s);
          h(r, s, c, gg, mm, gr);
        }
      : (r, s) => this.beforeRender(r, s);
  }

  dispose() {
    for (const m of this.batches.values()) m.geometry.dispose();
    this.batches.clear();
    this.group.removeFromParent();
    for (const e of this.entries.values()) if (e.baked) for (const gs of e.baked.values()) for (const g of gs) g.dispose();
    this.entries.clear();
  }

  /** for the harness / perf report */
  stats() {
    return { stores: this.entries.size, batched: [...this.entries.values()].filter((e) => e.baked).length, drawCalls: this.batches.size };
  }
}

function visibleIn(o: THREE.Object3D, scene: THREE.Object3D): boolean {
  let x: THREE.Object3D | null = o;
  while (x) {
    if (!x.visible) return false;
    if (x === scene) return true;
    x = x.parent;
  }
  return false; // not attached to this scene (yet)
}

/** merge, normalising index-ness and attribute sets (keeps only attributes every geometry has) */
function mergeSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 1) return geos[0].clone();
  const indexed = geos.every((g) => g.index);
  let list = indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(list[0].attributes).filter((n) => list.every((g) => g.getAttribute(n) && g.getAttribute(n).itemSize === list[0].getAttribute(n).itemSize));
  const differs = list.some((g) => Object.keys(g.attributes).length !== names.length);
  if (differs) {
    list = list.map((g) => {
      const c = new THREE.BufferGeometry();
      for (const n of names) c.setAttribute(n, g.getAttribute(n));
      if (g.index) c.setIndex(g.index);
      return c;
    });
  }
  const m = mergeGeometries(list, false);
  if (!indexed) for (let i = 0; i < list.length; i++) if (list[i] !== geos[i] && !differs) list[i].dispose();
  if (m) {
    m.computeBoundingSphere();
    m.computeBoundingBox();
  }
  return m;
}
