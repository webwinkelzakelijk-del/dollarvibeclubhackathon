import * as THREE from "three";
import type { UnitKit } from "@/lib/mall";
import { BRIEF } from "../pixel/palette";
import { drawText, GLYPH_H, textWidth } from "../pixel/font5x7";

/** World size of one art pixel at default zoom (signs: 1 texel = 1 art pixel). x = along a camera-facing plane, y = vertical. */
export const TEXEL = { x: 0.0105, y: 0.0129 };

/**
 * Lane MALL-1 — shared palette materials, brand materials, pixel-font text and images.
 * Flat-shaded standard materials: the hi-bit pipeline quantises the lit result to the palette.
 */
const P = {
  navy: BRIEF.canvas,
  slate: BRIEF.shadows,
  offwhite: BRIEF.outline,
  gold: BRIEF.signs,
  teal: BRIEF.screens,
  floor: "#DADAD6",
  floorDark: "#A5ACAF",
  tile: "#BFC3C2",
  wall: "#F4F1E9",
  wallDark: "#8B949C",
  steel: "#707D88",
  deck: "#BFC3C2",
  courtBlue: "#3B7BF5",
  courtOrange: "#F2852A",
  turf: "#3DBA63",
  courtLine: "#FFFDF7",
  wood: "#B68D4D",
  red: "#E23B4A",
  purple: "#8D5CF6",
  pink: "#F2559F",
  water: "#4F928D",
  plant: "#3DBA63",
  plantDark: "#174F2C",
} as const;
/** MALL-2 (shops) material names -> MallKit palette materials */
const ALIAS: Record<string, string> = { slab: "slate", trim: "offwhite", light: "lamp", screen: "tealGlow", plant: "plant" };
export type MatName = keyof typeof P | "glass" | "goldGlow" | "tealGlow" | "lamp" | "ghost";

/** 4 light bands (core shadow, shadow, mid, highlight) — the cel/toon shading pass. */
function bandRamp(): THREE.DataTexture {
  const v = [46, 110, 185, 255];
  const d = new Uint8Array(v.length * 4);
  v.forEach((x, i) => d.set([x, x, x, 255], i * 4));
  const t = new THREE.DataTexture(d, v.length, 1, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export class MallKit implements UnitKit {
  readonly bands = bandRamp();
  THREE = THREE;
  private mats = new Map<string, THREE.Material>();
  private brands = new Map<string, THREE.Material>();
  private texts = new Map<string, { texture: THREE.Texture; width: number; height: number }>();
  private images = new Map<string, THREE.Texture>();
  /** materials whose emissive scales with night */
  readonly nightGlow: THREE.MeshToonMaterial[] = [];
  onChange: () => void = () => {};

  material(name: string): THREE.Material {
    name = ALIAS[name] ?? name;
    let m = this.mats.get(name);
    if (m) return m;
    if (name === "glass") m = new THREE.MeshToonMaterial({ color: "#AAE0D9", transparent: true, opacity: 0.4, gradientMap: this.bands, depthWrite: false });
    else if (name === "ghost") m = new THREE.MeshBasicMaterial({ color: P.slate, transparent: true, opacity: 0.16, depthWrite: false });
    else if (name === "goldGlow" || name === "tealGlow" || name === "lamp") {
      const col = name === "goldGlow" ? P.gold : name === "tealGlow" ? P.teal : "#FFF3D2";
      const s = new THREE.MeshToonMaterial({ color: col, emissive: col, emissiveIntensity: 0.4, gradientMap: this.bands });
      this.nightGlow.push(s);
      m = s;
    } else {
      const col = (P as Record<string, string>)[name] ?? P.wall;
      m = new THREE.MeshToonMaterial({ color: col, gradientMap: this.bands });
    }
    m.name = name;
    this.mats.set(name, m);
    return m;
  }

  brandMaterial(hex: string, opts: { emissive?: boolean } = {}): THREE.Material {
    const key = hex + (opts.emissive ? "!" : "");
    let m = this.brands.get(key);
    if (!m) {
      const s = new THREE.MeshToonMaterial({ color: hex, gradientMap: this.bands, emissive: opts.emissive ? hex : "#000000", emissiveIntensity: opts.emissive ? 0.5 : 0 });
      if (opts.emissive) this.nightGlow.push(s);
      m = s;
      this.brands.set(key, m);
    }
    return m;
  }

  /**
   * Crisp pixel text: drawn at the TARGET pixel size (px ≈ 7–10 at 640 wide), alpha thresholded
   * to hard edges, NearestFilter. Width/height are in texture pixels.
   */
  pixelText(text: string, opts: { fg: string; bg?: string; px?: number; maxWidth?: number }) {
    const key = JSON.stringify([text, opts]);
    const hit = this.texts.get(key);
    if (hit) return hit;
    // 5x7 bitmap font, integer scale: px ≥ 12 -> 2x, else 1x (1 texel = 1 art pixel at default zoom)
    const scale = (opts.px ?? 7) >= 12 ? 2 : 1;
    let label = text.toUpperCase();
    const max = opts.maxWidth ?? 120;
    while (textWidth(label, scale) > max && label.length > 3) label = label.slice(0, -2) + "…";
    const pad = 2 * scale;
    const w = textWidth(label, scale) + pad * 2;
    const h = GLYPH_H * scale + pad * 2;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d")!;
    if (opts.bg) {
      g.fillStyle = opts.bg;
      g.fillRect(0, 0, w, h);
      // 1-px darker bottom/right edge for a hand-made sign look
      g.fillStyle = "rgba(16,21,29,0.55)";
      g.fillRect(0, h - 1, w, 1);
      g.fillRect(w - 1, 0, 1, h);
    }
    drawText(g, label, pad, pad, opts.fg, scale);
    const texture = new THREE.CanvasTexture(cv);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    const out = { texture, width: w, height: h };
    this.texts.set(key, out);
    return out;
  }

  image(src: string): THREE.Texture {
    let t = this.images.get(src);
    if (!t) {
      t = new THREE.TextureLoader().load(src, () => this.onChange());
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      this.images.set(src, t);
    }
    return t;
  }

  setNight(night: number) {
    for (const m of this.nightGlow) m.emissiveIntensity = 0.35 + 1.4 * night;
  }

  dispose() {
    this.bands.dispose();
    for (const m of [...this.mats.values(), ...this.brands.values()]) m.dispose();
    for (const t of this.texts.values()) t.texture.dispose();
    for (const t of this.images.values()) t.dispose();
  }
}

