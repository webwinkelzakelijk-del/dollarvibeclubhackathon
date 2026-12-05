import type * as THREE_NS from "three";
import type { UnitKit } from "@/lib/mall";
import { drawPixelText, GLYPH_H, measure } from "./pixelfont";

/**
 * MALL-2 — a stand-alone UnitKit (palette materials built from the brief's five anchors) so units
 * render without MALL-1's renderer (dev harness, tests). MALL-1's kit replaces it in the mall.
 */
const PALETTE: Record<string, { c: string; e?: boolean; r?: number; m?: number; o?: number }> = {
  wall: { c: "#2b3442" },
  slab: { c: "#566675" },
  floor: { c: "#d8d2c4" },
  trim: { c: "#F4F1E9" },
  steel: { c: "#8a98a8", r: 0.4, m: 0.6 },
  glass: { c: "#72C6BD", o: 0.45 },
  navy: { c: "#10151D" },
  gold: { c: "#F2C06B", r: 0.4, m: 0.5 },
  light: { c: "#F4F1E9", e: true },
  screen: { c: "#72C6BD", e: true },
  plant: { c: "#3f9a5a" },
  wood: { c: "#8a6a4c" },
  // MALL-1 MallKit names (aliases resolve to these)
  slate: { c: "#566675" },
  offwhite: { c: "#F4F1E9" },
  lamp: { c: "#FFF3D2", e: true },
  tealGlow: { c: "#72C6BD", e: true },
  goldGlow: { c: "#F2C06B", e: true },
  teal: { c: "#72C6BD" },
  wallDark: { c: "#8B949C" },
  floorDark: { c: "#A5ACAF" },
};

export function createDefaultKit(THREE: typeof THREE_NS): UnitKit & { dispose: () => void } {
  const cache = new Map<string, THREE_NS.Material>();
  const material = (name: string) => {
    let m = cache.get(`p:${name}`);
    if (!m) {
      const p = PALETTE[name] ?? { c: "#ff00ff" };
      m = p.e
        ? new THREE.MeshBasicMaterial({ color: new THREE.Color(p.c).multiplyScalar(1.2), toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: p.c, roughness: p.r ?? 0.8, metalness: p.m ?? 0, transparent: p.o !== undefined, opacity: p.o ?? 1, flatShading: true });
      cache.set(`p:${name}`, m);
    }
    return m;
  };
  const brandMaterial = (hex: string, opts?: { emissive?: boolean }) => {
    const key = `b:${hex}:${opts?.emissive ? 1 : 0}`;
    let m = cache.get(key);
    if (!m) {
      m = opts?.emissive ? new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(1.25), toneMapped: false }) : new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7, metalness: 0.05, flatShading: true });
      cache.set(key, m);
    }
    return m;
  };
  const texCache = new Map<string, { texture: THREE_NS.Texture; width: number; height: number }>();
  const pixelText: UnitKit["pixelText"] = (text, o) => {
    const key = `${text}|${o.fg}|${o.bg}|${o.px}`;
    let t = texCache.get(key);
    if (!t) {
      const s = o.px ?? 1;
      const w = measure(text, s) + 4 * s;
      const h = (GLYPH_H + 4) * s;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d")!;
      if (o.bg) {
        x.fillStyle = o.bg;
        x.fillRect(0, 0, w, h);
      }
      drawPixelText(x, text, 2 * s, 2 * s, o.fg, s);
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      t = { texture: tex, width: w, height: h };
      texCache.set(key, t);
    }
    return t;
  };
  const imgCache = new Map<string, THREE_NS.Texture>();
  const image = (src: string) => {
    let t = imgCache.get(src);
    if (!t) {
      t = new THREE.TextureLoader().load(src);
      t.magFilter = THREE.NearestFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      imgCache.set(src, t);
    }
    return t;
  };
  return {
    THREE,
    material,
    brandMaterial,
    pixelText,
    image,
    dispose() {
      cache.forEach((m) => m.dispose());
      texCache.forEach((t) => t.texture.dispose());
      imgCache.forEach((t) => t.dispose());
    },
  };
}
