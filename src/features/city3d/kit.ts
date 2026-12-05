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
  /** every node whose name starts with `prefix` (kit + loaded library packs) */
  variants: (prefix: string) => string[];
  /** lazily load library packs by category (manifest.library.packs); resolves when loaded */
  ensure: (categories: string[]) => Promise<void>;
  /** manifest entry for a library asset id (category, pack, size, origin) */
  asset: (id: string) => LibraryAsset | undefined;
  /** which library categories are loaded */
  loaded: Set<string>;
};
export type LibraryAsset = { category: string; pack: string; tris: number; size: [number, number, number]; origin: "foot" | "centre" };
type Manifest = { file?: string; library?: { packs?: Record<string, { file: string }>; assets?: Record<string, LibraryAsset> } };

let kitPromise: Promise<Kit | null> | null = null;
export function loadKit(base = "/city3d/"): Promise<Kit | null> {
  kitPromise ??= (async () => {
    try {
      const res = await fetch(base + "manifest.json", { cache: "force-cache" });
      if (!res.ok) return null;
      const manifest = (await res.json()) as Manifest;
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(base + (manifest.file ?? "kit.glb"));
      const root = new THREE.Group();
      const byName = new Map<string, THREE.Object3D>();
      const matByName = new Map<string, THREE.Material>();
      const names: string[] = [];
      const cache = new Map<string, string[]>();
      /**
       * one material instance per (name, baked-AO atlas) => merge/instancing stay cheap. Each pack
       * bakes AO into its OWN atlas (TEXCOORD_1), so sharing across packs would sample the wrong AO.
       */
      const adopt = (scene: THREE.Object3D, packKey: string) => {
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            const fix = (x: THREE.Material) => {
              if (!x.name) return x;
              const ao = (x as THREE.MeshStandardMaterial).aoMap ? packKey : "";
              const key = x.name + "|" + ao;
              const prev = matByName.get(key);
              if (prev) return prev;
              matByName.set(key, x);
              return x;
            };
            m.material = Array.isArray(m.material) ? m.material.map(fix) : fix(m.material);
          }
          if (o.name && o.name.includes("__") && !byName.has(o.name)) {
            byName.set(o.name, o);
            names.push(o.name);
          }
        });
        root.add(scene);
        root.updateMatrixWorld(true);
        cache.clear();
      };
      adopt(gltf.scene, "kit");
      const loaded = new Set<string>();
      const pending = new Map<string, Promise<void>>();
      const packs = manifest.library?.packs ?? {};
      const assets = manifest.library?.assets ?? {};
      return {
        root,
        part: (n: string) => byName.get(n),
        variants: (prefix: string) => {
          let v = cache.get(prefix);
          if (!v) cache.set(prefix, (v = names.filter((n) => n.startsWith(prefix))));
          return v;
        },
        asset: (id: string) => assets[id],
        loaded,
        ensure: async (cats: string[]) => {
          await Promise.all(
            cats.map((cat) => {
              const pk = packs[cat];
              if (!pk || loaded.has(cat)) return Promise.resolve();
              let pr = pending.get(cat);
              if (!pr) {
                pr = loader
                  .loadAsync(base + pk.file)
                  .then((g) => {
                    adopt(g.scene, cat);
                    loaded.add(cat);
                  })
                  .catch((e) => console.warn("[city3d] pack failed", cat, e));
                pending.set(cat, pr);
              }
              return pr;
            }),
          );
        },
      };
    } catch (e) {
      console.warn("[city3d] kit.glb unavailable, using procedural buildings", e);
      return null;
    }
  })();
  return kitPromise;
}

/** Static library/kit nodes placed by matrix, merged city-wide per material (draw calls ≈ materials). */
export function mergeStatic(kit: Kit, items: { node: string; m: THREE.Matrix4 }[]): THREE.Group {
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const mw = new THREE.Matrix4();
  for (const it of items) {
    const node = kit.part(it.node);
    if (!node) continue;
    const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: flat.getAttribute("position").count, materialIndex: 0 }];
      mw.copy(it.m).multiply(inv).multiply(mesh.matrixWorld);
      for (const g of groups) {
        const mat = mats[g.materialIndex ?? 0];
        const sub = slice(flat, g.start, g.count);
        sub.applyMatrix4(mw);
        let list = buckets.get(mat);
        if (!list) buckets.set(mat, (list = []));
        list.push(sub);
      }
      if (flat !== mesh.geometry) flat.dispose();
    });
  }
  const group = new THREE.Group();
  group.name = "kit-static";
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(normalise(geos, false), false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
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
    // one style variant per building (base, v2..v4 from library-styles), stable by slug
    const h = hashSlug(slug);
    const vs = [""].concat([2, 3, 4].map((n) => `__v${n}`)).filter((s) => !s || kit.part(KIT.nodes.ground(b.style) + s));
    const v = vs[h % vs.length];
    const parts: [string, number][] = [[KIT.nodes.ground(b.style) + v, 0]];
    for (let k = 1; k <= b.floors; k++) parts.push([KIT.nodes.floor(b.style) + (kit.part(KIT.nodes.floor(b.style) + v) ? v : ""), KIT.groundFloorHeight + KIT.floorHeight * (k - 1)]);
    const roofBase = KIT.groundFloorHeight + KIT.floorHeight * b.floors;
    // skyscraper toppers crown the tall towers; everyone else keeps the brand's chosen rooftop
    const toppers = ["topper__crown", "topper__halo", "topper__spires", "topper__wind"].filter((n) => kit.part(n));
    const tall = b.floors >= 6 && (b.style === "glass-tower" || b.style === "office");
    parts.push([tall && toppers.length ? toppers[h % toppers.length] : KIT.nodes.roof(b.rooftop), roofBase]);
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
          const key = DECAL.has(name) ? "__decal" : BRAND.has(name) ? name + "|" + ((mat as THREE.MeshStandardMaterial).aoMap?.uuid ?? "") : mat.uuid;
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

function hashSlug(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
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
