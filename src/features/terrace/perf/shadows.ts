import type * as THREE from "three";

/**
 * T-8 — BAKED SHADOW MAP: the sun's shadow map is rendered once and reused (shadowMap.autoUpdate = false),
 * re-rendered only when something that casts shadows changes (city rebuilt, storefronts re-batched, the
 * entrance revealed, quality tier, a lane calling markShadowsDirty()). The mall's sun direction is fixed
 * (only its colour / intensity follow daylight), so a daylight change needs no re-bake.
 *
 * Late async content (kit packs, plugins) is caught by a few scheduled re-bakes after mount.
 */
let current: ShadowBaker | null = null;

export type ShadowBaker = {
  /** re-render the shadow map on the next frame */
  dirty: () => void;
  readonly bakes: number;
  dispose: () => void;
};

export function bakeShadows(renderer: THREE.WebGLRenderer, requestRender: () => void, opts: { settle?: number[] } = {}): ShadowBaker {
  renderer.shadowMap.autoUpdate = false;
  let bakes = 0;
  let disposed = false;
  const dirty = () => {
    if (disposed || !renderer.shadowMap.enabled) return;
    renderer.shadowMap.needsUpdate = true;
    bakes++;
    requestRender();
  };
  const timers = (opts.settle ?? [600, 2000, 5000, 10000]).map((ms) => window.setTimeout(dirty, ms));
  dirty();
  const b: ShadowBaker = {
    dirty,
    get bakes() {
      return bakes;
    },
    dispose() {
      disposed = true;
      timers.forEach(clearTimeout);
      renderer.shadowMap.autoUpdate = true;
      if (current === b) current = null;
    },
  };
  current = b;
  return b;
}

/** For any lane: something that casts shadows moved / appeared / disappeared (no-op without a baker). */
export function markShadowsDirty() {
  current?.dirty();
}

/** Re-bake the shadow map (coalesced) whenever `layer` or one of its direct children gains / loses a child. */
export function watchShadowCasters(layer: THREE.Object3D): () => void {
  let queued = false;
  const hooked = new Set<THREE.Object3D>();
  const fire = () => {
    queued = false;
    for (const c of layer.children) hook(c);
    markShadowsDirty();
  };
  const on = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(fire);
  };
  const hook = (o: THREE.Object3D) => {
    if (hooked.has(o)) return;
    hooked.add(o);
    o.addEventListener("childadded", on);
    o.addEventListener("childremoved", on);
  };
  hook(layer);
  for (const c of layer.children) hook(c);
  return () => {
    for (const o of hooked) {
      o.removeEventListener("childadded", on);
      o.removeEventListener("childremoved", on);
    }
    hooked.clear();
  };
}
