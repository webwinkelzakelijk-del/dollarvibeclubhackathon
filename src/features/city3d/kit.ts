import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { KIT } from "@/lib/city3d";
import type { ResolvedBuilding } from "@/features/city/building-svg";
import type { DecalSlot } from "./building";
import type { CityUniforms } from "./materials";

/**
 * Lane K — Lane E's Blender kit (public/city3d/kit.glb + manifest.json), feature-detected.
 * Buildings are composed from `<style>__ground`, `<style>__floor` x N and `roof__<roof>`, then
 * MERGED CITY-WIDE PER MATERIAL: brand colours become vertex colours (Brand_Primary/Accent,
 * LED_Brand), Sign/Logo/Billboard quads get their UVs remapped into the shared decal atlas.
 * => draw calls ≈ number of kit materials (~20) for the whole city, whatever the room count.
 */
export type Kit = {
  root: THREE.Object3D;
  part: (name: string) => THREE.Object3D | undefined;
  /** every node whose name starts with `prefix` (e.g. "prop__tree" -> prop__tree, prop__tree_big, library trees…) */
  variants: (prefix: string) => string[];
};

let kitPromise: Promise<Kit | null> | null = null;
export function loadKit(base = "/city3d/"): Promise<Kit | null> {
  kitPromise ??= (async () => {
    try {
      const res = await fetch(base + "manifest.json", { cache: "force-cache" });
      if (!res.ok) return null;
      const manifest = (await res.json()) as { file?: string; library?: unknown; libraries?: unknown };
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(base + (manifest.file ?? "kit.glb"));
      const root = new THREE.Group();
      root.add(gltf.scene);
      // Lane E's asset library (library-*.glb): nodes named <category>__<variant> become extra variants.
      // Only an explicit array is preloaded; Lane E's `library: { note, packs }` index is lazy-load-only
      // (spreading that object threw "not iterable" and dropped the whole kit to procedural buildings).
      const list = (v: unknown) => (Array.isArray(v) ? (v as (string | { file?: string })[]) : []);
      const libs = [...list(manifest.library), ...list(manifest.libraries)].map((x) => (typeof x === "string" ? x : x?.file)).filter((f): f is string => !!f);
      const extra = await Promise.all(libs.map((f) => loader.loadAsync(base + f).then((g) => g.scene).catch(() => null)));
      for (const s of extra) if (s) root.add(s);
      root.updateMatrixWorld(true);
      const names: string[] = [];
      root.traverse((o) => o.name && o.name.includes("__") && names.push(o.name));
      const cache = new Map<string, string[]>();
      return {
        root,
        part: (n: string) => root.getObjectByName(n),
        variants: (prefix: string) => {
          let v = cache.get(prefix);
          if (!v) cache.set(prefix, (v = [...new Set(names.filter((n) => n.startsWith(prefix)))]));
          return v;
        },
      };
    } catch (e) {
      console.warn("[city3d] kit.glb unavailable, using procedural buildings", e);
      return null;
    }
  })();
  return kitPromise;
}

export type KitBuilding = { slug: string; b: ResolvedBuilding; pos: THREE.Vector3; slot: DecalSlot | null };

const M = KIT.materials;
const BRAND = new Set<string>([M.brandPrimary, M.brandAccent, M.brandLed]);
const DECAL = new Set<string>([M.sign, M.logo, M.billboard]);

/** Compose + merge every building. Returns one Group with ≈ one Mesh per material. */
export function buildKitCity(kit: Kit, list: KitBuilding[], u: CityUniforms, decalMat: THREE.Material, ledMat: THREE.Material): { group: THREE.Group; heights: Map<string, number>; materials: THREE.Material[] } {
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const heights = new Map<string, number>();
  const owned: THREE.Material[] = [];
  const col = new THREE.Color();
  const m = new THREE.Matrix4();

  for (const { slug, b, pos, slot } of list) {
    const parts: [string, number][] = [[KIT.nodes.ground(b.style), 0]];
    for (let k = 1; k <= b.floors; k++) parts.push([KIT.nodes.floor(b.style), KIT.groundFloorHeight + KIT.floorHeight * (k - 1)]);
    const roofBase = KIT.groundFloorHeight + KIT.floorHeight * b.floors;
    parts.push([KIT.nodes.roof(b.rooftop), roofBase]);
    let top = roofBase;
    const lastIdx = parts.length - 1;
    parts.forEach(([name, y], idx) => {
      const node = kit.part(name);
      if (!node) return;
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute("position").count, materialIndex: 0 }];
        const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
        m.makeTranslation(pos.x, pos.y + y, pos.z).multiply(mesh.matrixWorld);
        for (const g of groups) {
          const mat = mats[g.materialIndex ?? 0];
          const name = mat.name;
          // the logo quad exists on every part; keep only the top floor's (or the ground's when no floors)
          if (name === M.logo && (!slot?.logo || idx !== (b.floors > 0 ? lastIdx - 1 : 0))) continue;
          if (name === M.billboard && !slot) continue;
          const sub = slice(flat, g.start, g.count);
          sub.applyMatrix4(m);
          sub.computeBoundingBox();
          top = Math.max(top, sub.boundingBox!.max.y - pos.y);
          if (BRAND.has(name)) {
            const hex = name === M.brandAccent ? (b.accent === "#F4F1E9" ? b.facade : b.accent) : name === M.brandLed ? (b.led ?? b.facade) : b.facade;
            col.set(hex);
            const n = sub.getAttribute("position").count;
            const c = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3);
            sub.setAttribute("color", new THREE.BufferAttribute(c, 3));
          }
          if (DECAL.has(name) && slot) {
            const rect = name === M.logo ? slot.logo : slot.sign;
            if (!rect) continue;
            const uv = sub.getAttribute("uv") as THREE.BufferAttribute | undefined;
            if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + uv.getX(i) * (rect[2] - rect[0]), rect[1] + (1 - uv.getY(i)) * (rect[3] - rect[1])); // glTF UV v runs top-down; the atlas texture is flipY
          }
          const key = DECAL.has(name) ? "__decal" : name;
          let bucket = buckets.get(key);
          if (!bucket) {
            let bm: THREE.Material;
            if (key === "__decal") bm = decalMat;
            else if (name === M.brandLed) bm = ledMat;
            else if (BRAND.has(name)) {
              const c = (mat as THREE.MeshStandardMaterial).clone();
              c.vertexColors = true;
              c.color.set("#ffffff");
              owned.push(c);
              bm = c;
            } else bm = mat;
            bucket = { mat: bm, geos: [] };
            buckets.set(key, bucket);
          }
          bucket.geos.push(sub);
        }
        if (flat !== mesh.geometry) flat.dispose();
      });
    });
    heights.set(slug, top);
  }

  const group = new THREE.Group();
  group.name = "kit-buildings";
  for (const [key, { mat, geos }] of buckets) {
    const merged = mergeGeometries(normalise(geos, key === "__decal" || mat === ledMat || (mat as THREE.MeshStandardMaterial).vertexColors === true), false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = key !== "__decal";
    mesh.receiveShadow = true;
    mesh.name = key;
    if (key === "__decal") mesh.renderOrder = 2;
    group.add(mesh);
  }
  void u;
  return { group, heights, materials: owned };
}

/** Non-indexed slice [start, start+count) of a non-indexed geometry, all attributes as Float32. */
function slice(src: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv", "uv1"]) {
    const a = src.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!a) continue;
    const out = new Float32Array(count * a.itemSize);
    for (let i = 0; i < count; i++)
      for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(start + i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  return g;
}

/** Make every geometry in a bucket carry the same attribute set (mergeGeometries requires it). */
function normalise(geos: THREE.BufferGeometry[], withColor: boolean): THREE.BufferGeometry[] {
  for (const g of geos) {
    const n = g.getAttribute("position").count;
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.getAttribute("uv1")) g.setAttribute("uv1", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (withColor && !g.getAttribute("color")) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (!withColor && g.getAttribute("color")) g.deleteAttribute("color");
  }
  return geos;
}

/** Unlit vertex-coloured LED material that brightens at night. */
export function createLedMaterial(u: CityUniforms): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = u.uNight;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uNight;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb *= 0.75 + 0.9 * uNight;");
  };
  m.customProgramCacheKey = () => "vt-led-v1";
  return m;
}
