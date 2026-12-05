import * as THREE from "three";
import { loadKtx2Into } from "@/features/terrace/perf/ktx2";

/**
 * T-7 — the mall's realistic PBR material library.
 *
 * Every textured material is a MeshStandard/MeshPhysical with a tileable CC0 texture set from
 * public/city3d/textures/<name>_{albedo,normal,orm}.webp (albedo sRGB; normal + ORM linear;
 * ORM = R ambient occlusion, G roughness, B metalness), max anisotropy and REAL-WORLD tiling:
 * the textures repeat per world unit, so any geometry whose UVs are in world units (see
 * `boxUV()` / `planarUV()` in ./uv) shows tiles, joints and planks at their true size regardless
 * of how big the mesh is. Scale: 1 world unit = 5 m (a tier-1 storefront opening 0.72 = 3.6 m).
 *
 *   const M = getMallMaterials(renderer);            // cached per renderer
 *   walkway.material = M.floorStone; boxUV(walkway.geometry);
 *
 * Materials are usable immediately; textures stream in (await `M.ready` for screenshots).
 */
export const METERS_PER_UNIT = 5;
export const TEXTURE_BASE = "/city3d/textures/";

export type MallQuality = "low" | "medium" | "high";

type TexSpec = {
  /** real-world size (m) one texture tile covers (matches art/textures/sets.json "meters") */
  meters: number;
};

/** texture sets on disk (art/textures/sets.json is the source of truth for processing) */
export const MALL_TEXTURE_SETS = {
  floorStone: { meters: 2.4 }, // light polished terrazzo, 4x4 tiles of 60 cm with joints
  floorGranite: { meters: 1.6 }, // dark polished granite, 2x2 slabs of 80 cm
  floorWood: { meters: 2.0 }, // light oak strip floor (store interiors)
  wallCladding: { meters: 4.8 }, // anthracite composite panels 2.4 m, satin, fine joints
  metalBrushed: { meters: 0.6 }, // brushed aluminium (frames, trims, lift doors)
  steelPainted: { meters: 1.0 }, // dark powder-coated steel (posts, stairs, structure)
  shutterRibbed: { meters: 0.8 }, // ribbed roller shutter slats (horizontal ribs)
  stepGrooved: { meters: 0.4 }, // grooved aluminium escalator / stair treads (grooves along V)
  concreteColumn: { meters: 2.0 }, // smooth light concrete (columns, soffits)
  fabric: { meters: 0.5 }, // grey woven fabric (benches, store interiors)
  facadeStone: { meters: 3.0 }, // warm light travertine panels 1.5 m with joints (exterior walls)
} satisfies Record<string, TexSpec>;

export type MallTextureSet = keyof typeof MALL_TEXTURE_SETS;

export type MallMaterials = {
  /** polished light terrazzo walkways with 60 cm tile joints and soft clear-coat reflections */
  floorStone: THREE.MeshPhysicalMaterial;
  /** dark polished granite (plaza) */
  floorGranite: THREE.MeshPhysicalMaterial;
  /** warm oak floor for store interiors */
  floorWood: THREE.MeshStandardMaterial;
  /** charcoal cladding panels with joints (back walls, slab bands, bulkheads) */
  wallCladding: THREE.MeshStandardMaterial;
  /** brushed aluminium with anisotropic highlights (storefront frames, trims) */
  metalBrushed: THREE.MeshPhysicalMaterial;
  /** dark powder-coated steel (railing posts, stairs, structure) */
  steelPainted: THREE.MeshStandardMaterial;
  /** ribbed aluminium roller shutter (closed units) */
  shutterRibbed: THREE.MeshStandardMaterial;
  /** grooved escalator / stair treads */
  stepGrooved: THREE.MeshStandardMaterial;
  /** smooth light concrete columns and soffits */
  concreteColumn: THREE.MeshStandardMaterial;
  /** grey woven fabric with sheen (benches, interiors) */
  fabric: THREE.MeshPhysicalMaterial;
  /** warm light travertine cladding panels (the mall's exterior walls) */
  facadeStone: THREE.MeshStandardMaterial;
  /** shopfront / railing glass: cheap transparent physical glass with fresnel env reflections */
  glass: THREE.MeshPhysicalMaterial;
  /** dark tinted glass (lift shafts, dome panels seen from inside) */
  glassTinted: THREE.MeshPhysicalMaterial;
  /** polished chrome (handrail caps, fittings) */
  chrome: THREE.MeshStandardMaterial;
  /** black satin rubber (escalator handrails, door seals) */
  rubber: THREE.MeshStandardMaterial;
  /** white satin ceiling / soffit paint */
  ceilingWhite: THREE.MeshStandardMaterial;
  /** resolves when every texture has loaded (screenshots, first-frame quality) */
  ready: Promise<void>;
  /** the loaded texture maps by set (for custom materials) */
  maps: Record<MallTextureSet, { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }>;
  dispose(): void;
};

/** one library per quality + base, shared by EVERY caller (structure, storefronts, entrance), whatever
 *  renderer they pass: shared materials = shared programs, shared textures = one download + one upload */
const cache = new Map<string, MallMaterials>();
/** texture objects shared across qualities (keyed by URL) */
const texCache = new Map<string, { tex: THREE.Texture; ready: Promise<void> }>();
const loadListeners = new Set<(t: THREE.Texture) => void>();

/**
 * Subscribe to texture arrivals (returns an unsubscribe). The host's on-demand render loop MUST request a
 * frame here: until a texture's image arrives its sampler is unbound and the surface renders black, and a
 * static scene (day, nothing animating) would otherwise keep that black frame on screen.
 */
export function onMallTextureLoad(cb: (t: THREE.Texture) => void): () => void {
  loadListeners.add(cb);
  return () => loadListeners.delete(cb);
}

/** start downloading every texture of the library now (e.g. while the city module loads); resolves when done */
export function preloadMallTextures(opts: { quality?: MallQuality; base?: string } = {}): Promise<void> {
  return getMallMaterials(null, opts).ready;
}

/**
 * The shared material library (cached per quality: every caller gets the same instances). `quality` low drops
 * clear-coat/sheen/anisotropy; it never changes which keys exist. `renderer` is optional (anisotropy hint).
 */
export function getMallMaterials(renderer: THREE.WebGLRenderer | null, opts: { quality?: MallQuality; base?: string } = {}): MallMaterials {
  const quality = opts.quality ?? "high";
  const base = opts.base ?? TEXTURE_BASE;
  const key = `${quality}|${base}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const lib = build(renderer, quality, base);
  cache.set(key, lib);
  const dispose = lib.dispose;
  lib.dispose = () => {
    cache.delete(key);
    dispose();
  };
  return lib;
}

function build(renderer: THREE.WebGLRenderer | null, quality: MallQuality, base: string): MallMaterials {
  const imageLoader = new THREE.ImageLoader();
  // three clamps anisotropy to the GPU maximum; textures are shared across qualities, so always ask for 16
  void renderer;
  const textures: THREE.Texture[] = [];
  const pending: Promise<void>[] = [];
  const hi = quality !== "low";

  const load = (file: string, srgb: boolean, repeat: number) => {
    const url = base + file;
    const known = texCache.get(url);
    if (known) {
      pending.push(known.ready);
      return known.tex;
    }
    let done!: () => void;
    const ready = new Promise<void>((r) => (done = r));
    pending.push(ready);
    // T-8: GPU-native KTX2 (Basis) first, filled into this same texture object; the WebP is the fallback
    const t = new THREE.Texture();
    const loaded = () => {
      done();
      for (const cb of loadListeners) cb(t);
    };
    void loadKtx2Into(t, url.replace(/\.webp$/, ".ktx2")).then((ok) => {
      if (ok) return loaded();
      imageLoader.load(
        url,
        (img) => {
          t.image = img;
          t.needsUpdate = true;
          loaded();
        },
        undefined,
        () => done(),
      );
    });
    texCache.set(url, { tex: t, ready });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 16;
    t.repeat.set(repeat, repeat);
    textures.push(t);
    return t;
  };

  const maps = {} as MallMaterials["maps"];
  for (const name of Object.keys(MALL_TEXTURE_SETS) as MallTextureSet[]) {
    // world-unit UVs -> one texture tile every `meters` metres
    const rep = METERS_PER_UNIT / MALL_TEXTURE_SETS[name].meters;
    maps[name] = { albedo: load(`${name}_albedo.webp`, true, rep), normal: load(`${name}_normal.webp`, false, rep), orm: load(`${name}_orm.webp`, false, rep) };
  }

  /** standard params for a texture set: albedo + normal + ORM (ao/roughness/metalness from one map) */
  const pbr = (name: MallTextureSet, normalScale = 1) => {
    const m = maps[name];
    return {
      name: `mall-${name}`,
      map: m.albedo,
      normalMap: m.normal,
      normalScale: new THREE.Vector2(normalScale, normalScale),
      aoMap: m.orm,
      aoMapIntensity: 1,
      roughnessMap: m.orm,
      roughness: 1,
      metalnessMap: m.orm,
      metalness: 1,
    };
  };

  const floorStone = new THREE.MeshPhysicalMaterial({ ...pbr("floorStone", 0.8), clearcoat: hi ? 0.55 : 0, clearcoatRoughness: 0.14, envMapIntensity: 1.0 });
  const floorGranite = new THREE.MeshPhysicalMaterial({ ...pbr("floorGranite", 0.8), clearcoat: hi ? 0.7 : 0, clearcoatRoughness: 0.08 });
  const floorWood = new THREE.MeshStandardMaterial({ ...pbr("floorWood", 0.7) });
  const wallCladding = new THREE.MeshStandardMaterial({ ...pbr("wallCladding", 0.3) });
  const metalBrushed = new THREE.MeshPhysicalMaterial({
    ...pbr("metalBrushed", 0.6),
    // brushing runs along U (texture streaks are horizontal): stretched highlights along the frame
    anisotropy: hi ? 0.7 : 0,
    anisotropyRotation: 0,
  });
  const steelPainted = new THREE.MeshStandardMaterial({ ...pbr("steelPainted", 0.5) });
  const shutterRibbed = new THREE.MeshStandardMaterial({ ...pbr("shutterRibbed", 1.2) });
  const stepGrooved = new THREE.MeshStandardMaterial({ ...pbr("stepGrooved", 1.2) });
  const concreteColumn = new THREE.MeshStandardMaterial({ ...pbr("concreteColumn", 0.6) });
  const facadeStone = new THREE.MeshStandardMaterial({ ...pbr("facadeStone", 0.7) });
  const fabric = new THREE.MeshPhysicalMaterial({ ...pbr("fabric", 1), sheen: hi ? 0.6 : 0, sheenRoughness: 0.7, sheenColor: new THREE.Color("#c9ccd2") });

  const glass = new THREE.MeshPhysicalMaterial({
    name: "mall-glass",
    // near-black body: almost no diffuse haze, the look comes from fresnel env reflections
    color: "#22323a",
    metalness: 0,
    roughness: 0.03,
    ior: 1.5,
    specularIntensity: 1,
    envMapIntensity: 1.2,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const glassTinted = new THREE.MeshPhysicalMaterial({
    name: "mall-glass-tinted",
    color: "#5d6e78",
    metalness: 0,
    roughness: 0.06,
    ior: 1.5,
    envMapIntensity: 1.4,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const chrome = new THREE.MeshStandardMaterial({ name: "mall-chrome", color: "#e8eaec", metalness: 1, roughness: 0.08 });
  const rubber = new THREE.MeshStandardMaterial({ name: "mall-rubber", color: "#111214", metalness: 0, roughness: 0.55 });
  const ceilingWhite = new THREE.MeshStandardMaterial({ name: "mall-ceiling", color: "#eeeeea", metalness: 0, roughness: 0.85 });

  const mats = { floorStone, floorGranite, floorWood, wallCladding, metalBrushed, steelPainted, shutterRibbed, stepGrooved, concreteColumn, fabric, facadeStone, glass, glassTinted, chrome, rubber, ceilingWhite };
  return {
    ...mats,
    maps,
    ready: Promise.all(pending).then(() => undefined),
    dispose() {
      // textures are shared across qualities and callers: only the materials go
      for (const m of Object.values(mats)) m.dispose();
    },
  };
}

/**
 * A clone of `material` whose textures repeat `rx` x `ry` times over 0..1 UVs (for stock geometry
 * like PlaneGeometry / BoxGeometry without world-unit UVs). Texture images are shared.
 * Prefer `boxUV()` on the geometry + the shared material: no clone, no extra program.
 */
export function withTiling<T extends THREE.MeshStandardMaterial>(material: T, widthUnits: number, heightUnits = widthUnits): T {
  const c = material.clone() as T;
  const slots = ["map", "normalMap", "aoMap", "roughnessMap", "metalnessMap"] as const;
  const seen = new Map<THREE.Texture, THREE.Texture>();
  for (const s of slots) {
    const t = c[s] as THREE.Texture | null;
    if (!t) continue;
    let nt = seen.get(t);
    if (!nt) {
      nt = t.clone();
      nt.repeat.set(t.repeat.x * widthUnits, t.repeat.y * heightUnits);
      seen.set(t, nt);
    }
    (c as unknown as Record<string, THREE.Texture>)[s] = nt;
  }
  return c;
}
