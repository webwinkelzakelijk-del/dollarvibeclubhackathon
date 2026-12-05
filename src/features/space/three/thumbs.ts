import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { loadKit } from "@/features/city3d/kit";
import { kitClone } from "@/features/city3d/kitprops";
import type { AssetDef } from "../library";
import { buildAsset, disposeTree } from "./objects";

/**
 * Lane N — library thumbnails rendered from the real 3D assets (code-made + kit props), once per
 * brand colour, with one small offscreen renderer, in idle chunks. Results are cached in memory.
 */
const cache = new Map<string, string>();
const SIZE = 144;

export async function renderThumbs(assets: AssetDef[], brand: { primary: string; accent: string }, onThumb: (id: string, url: string) => void): Promise<() => void> {
  let cancelled = false;
  const todo = assets.filter((a) => {
    const hit = cache.get(`${a.id}|${brand.primary}`);
    if (hit) onThumb(a.id, hit);
    return !hit && a.source !== "custom" && !a.thumb;
  });
  if (!todo.length) return () => {};
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight("#f4f6ff", "#40382c", 1.2));
  const key = new THREE.DirectionalLight("#fff4e2", 2.4);
  key.position.set(-2, 4, 3);
  scene.add(key);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  const kit = todo.some((a) => a.source === "kit") ? await loadKit() : null;

  const run = async () => {
    for (const a of todo) {
      if (cancelled) break;
      let obj: THREE.Object3D | null = buildAsset(a.id, { tint: brand.primary, accent: brand.accent, label: a.defaultText ?? "", quality: "medium" });
      if (!obj && kit && a.node) obj = kitClone(kit, a.node, 0, 0, 0);
      if (!obj) continue;
      scene.add(obj);
      obj.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(obj);
      const c = box.getCenter(new THREE.Vector3());
      const r = Math.max(0.02, box.getSize(new THREE.Vector3()).length() / 2);
      const dir = new THREE.Vector3(1, 0.75, 1).normalize();
      cam.position.copy(c).addScaledVector(dir, r * 6);
      cam.lookAt(c);
      Object.assign(cam, { left: -r * 1.05, right: r * 1.05, top: r * 1.05, bottom: -r * 1.05, near: 0.001, far: r * 20 });
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
      const url = canvas.toDataURL("image/webp", 0.85);
      cache.set(`${a.id}|${brand.primary}`, url);
      onThumb(a.id, url);
      scene.remove(obj);
      if (a.source !== "kit") disposeTree(obj);
      await new Promise((res) => setTimeout(res, 0));
    }
    env.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  void run();
  return () => {
    cancelled = true;
  };
}
