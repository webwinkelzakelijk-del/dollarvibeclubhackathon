import * as THREE from "three";
import { ADVANCE, drawPixelText, fitLines, GLYPH_H, measure } from "./pixelfont";

/**
 * MALL-2 — pixel textures for shop units. Everything is drawn at 1 texel = 1 "art pixel" and sampled
 * NEAREST, so it survives the HI-BIT 640 quantise + upscale as crisp pixel art.
 * Brief palette anchors: canvas #10151D, outline #F4F1E9, signs #F2C06B, screens #72C6BD, shadows #566675.
 */
export const PAL = { canvas: "#10151D", outline: "#F4F1E9", sign: "#F2C06B", screen: "#72C6BD", shadow: "#566675" } as const;

function px(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  x.imageSmoothingEnabled = false;
  return { c, x };
}

/** Relative luminance 0..1 (sRGB approx). */
export function luma(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
export const inkOn = (bg: string) => (luma(bg) > 0.55 ? PAL.canvas : PAL.outline);
export function shade(hex: string, t: number): string {
  const c = new THREE.Color(hex);
  if (t < 0) c.lerp(new THREE.Color(PAL.canvas), -t);
  else c.lerp(new THREE.Color(PAL.outline), t);
  return "#" + c.getHexString();
}

/* ------------------------------- logo pixels ------------------------------- */

const logoCache = new Map<string, Promise<HTMLCanvasElement | null>>();
/** brand.logo (data URI) downsampled to an N x N pixel-art canvas (alpha-thresholded). */
export function pixelLogo(dataUri: string | null | undefined, n = 12): Promise<HTMLCanvasElement | null> {
  if (!dataUri || !/^data:image\/(svg\+xml|png|webp);base64,/.test(dataUri)) return Promise.resolve(null);
  const key = `${n}|${dataUri.length}|${dataUri.slice(-48)}`;
  let p = logoCache.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const { c, x } = canvas(n, n);
        x.imageSmoothingEnabled = true;
        x.drawImage(img, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n);
        for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0;
        x.putImageData(d, 0, 0);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = dataUri;
    });
    logoCache.set(key, p);
  }
  return p;
}

/* -------------------------------- sign board -------------------------------- */

export type SignSpec = { name: string; brand: string; accent: string; logo?: HTMLCanvasElement | null; tag?: { text: string; color: string } };

/**
 * The hero sign: brand-colour board, 1-px dark outline, 1-px light bevel (key light upper-left),
 * pixel logo + business name in VT5x7, lit edge. Returns the texture + its size in texels.
 */
export function signTexture(s: SignSpec, maxTextPx = 96): { tex: THREE.CanvasTexture; w: number; h: number; draw: (logo: HTMLCanvasElement | null) => void } {
  const lines = fitLines(s.name, maxTextPx, 2);
  const textW = Math.max(...lines.map((l) => measure(l)), 8);
  const logoPx = 12;
  const pad = 4;
  const w = pad + logoPx + 4 + textW + pad + 2;
  const h = Math.max(logoPx, lines.length * (GLYPH_H + 2) - 2) + pad * 2 + 2;
  const { c, x } = canvas(w, h);
  const tex = px(c);
  const ink = inkOn(s.brand);
  const draw = (logo: HTMLCanvasElement | null) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = PAL.canvas;
    x.fillRect(0, 0, w, h);
    x.fillStyle = s.brand;
    x.fillRect(1, 1, w - 2, h - 2);
    x.fillStyle = shade(s.brand, 0.35);
    x.fillRect(1, 1, w - 2, 1);
    x.fillRect(1, 1, 1, h - 2);
    x.fillStyle = shade(s.brand, -0.35);
    x.fillRect(1, h - 2, w - 2, 1);
    x.fillRect(w - 2, 1, 1, h - 2);
    // logo tile
    const ly = Math.floor((h - logoPx) / 2);
    if (logo) {
      x.fillStyle = luma(s.brand) > 0.55 ? PAL.canvas : PAL.outline;
      x.fillRect(pad - 1, ly - 1, logoPx + 2, logoPx + 2);
      x.drawImage(logo, pad, ly);
    } else {
      x.fillStyle = ink;
      x.fillRect(pad, ly, logoPx, logoPx);
      x.fillStyle = s.brand;
      drawPixelText(x, s.name.replace(/[^a-z0-9]/gi, "").slice(0, 1) || "*", pad + 4, ly + 2, s.brand);
    }
    // name
    const tx = pad + logoPx + 4;
    const ty = Math.floor((h - (lines.length * (GLYPH_H + 2) - 2)) / 2);
    lines.forEach((l, i) => drawPixelText(x, l, tx, ty + i * (GLYPH_H + 2), ink, 1, luma(s.brand) > 0.55 ? undefined : shade(s.brand, -0.55)));
    tex.needsUpdate = true;
  };
  draw(s.logo ?? null);
  return { tex, w, h, draw };
}

/** Narrow vertical blade sign: logo/initials + vertical letters (max 7). */
export function bladeTexture(s: SignSpec): THREE.CanvasTexture {
  const letters = s.name.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 7) || "*";
  const w = 11;
  const h = 4 + letters.length * (GLYPH_H + 2) + 2;
  const { c, x } = canvas(w, h);
  x.fillStyle = PAL.canvas;
  x.fillRect(0, 0, w, h);
  x.fillStyle = s.brand;
  x.fillRect(1, 1, w - 2, h - 2);
  x.fillStyle = shade(s.brand, 0.35);
  x.fillRect(1, 1, 1, h - 2);
  const ink = inkOn(s.brand);
  for (let i = 0; i < letters.length; i++) drawPixelText(x, letters[i], 3, 3 + i * (GLYPH_H + 2), ink);
  return px(c);
}

/** Fascia band along a storefront: brand stripe, accent pin-line and a repeating logo dot. */
export function fasciaTexture(s: SignSpec, lengthPx = 48): THREE.CanvasTexture {
  const h = 6;
  const { c, x } = canvas(lengthPx, h);
  x.fillStyle = shade(s.brand, -0.25);
  x.fillRect(0, 0, lengthPx, h);
  x.fillStyle = s.brand;
  x.fillRect(0, 1, lengthPx, 3);
  x.fillStyle = s.accent;
  x.fillRect(0, 4, lengthPx, 1);
  x.fillStyle = shade(s.brand, 0.45);
  for (let i = 3; i < lengthPx; i += 8) x.fillRect(i, 2, 2, 1);
  return px(c);
}

/** Small tag board ("ON AIR", "FOCUS 25:00"…). */
export function tagTexture(text: string, color: string): { tex: THREE.CanvasTexture; w: number; h: number } {
  const w = measure(text) + 6;
  const h = GLYPH_H + 6;
  const { c, x } = canvas(w, h);
  x.fillStyle = PAL.canvas;
  x.fillRect(0, 0, w, h);
  x.fillStyle = color;
  x.fillRect(1, 1, w - 2, h - 2);
  drawPixelText(x, text, 3, 3, inkOn(color));
  return { tex: px(c), w, h };
}

/** Construction hoarding: brand diagonal stripes + "COMING SOON". */
export function hoardingTexture(brand: string, text = "COMING SOON"): THREE.CanvasTexture {
  const w = Math.max(48, measure(text) + 10);
  const h = 20;
  const { c, x } = canvas(w, h);
  x.fillStyle = PAL.canvas;
  x.fillRect(0, 0, w, h);
  for (let i = -h; i < w; i += 6) {
    x.fillStyle = i % 12 === 0 ? brand : PAL.sign;
    for (let k = 0; k < 3; k++) for (let y = 0; y < h; y++) x.fillRect(i + y + k, y, 1, 1);
  }
  x.fillStyle = PAL.canvas;
  x.fillRect(2, 5, w - 4, GLYPH_H + 4);
  drawPixelText(x, text, Math.floor((w - measure(text)) / 2), 7, PAL.outline);
  return px(c);
}

/** Pixel "screen" for an in-store display (text/product/youtube title) — teal glass look. */
export function screenPixelTexture(title: string, sub: string | undefined, brand: string): THREE.CanvasTexture {
  const w = 64;
  const h = 36;
  const { c, x } = canvas(w, h);
  x.fillStyle = PAL.canvas;
  x.fillRect(0, 0, w, h);
  x.fillStyle = "#16242c";
  x.fillRect(1, 1, w - 2, h - 2);
  x.fillStyle = brand;
  x.fillRect(3, 3, 10, 2);
  const lines = fitLines(title, w - 6, 2);
  lines.forEach((l, i) => drawPixelText(x, l, 3, 7 + i * 9, PAL.outline));
  if (sub) drawPixelText(x, fitLines(sub, w - 6, 1)[0] ?? "", 3, h - 9, PAL.screen);
  for (let y = 1; y < h - 1; y += 2) {
    x.fillStyle = "rgba(0,0,0,0.18)";
    x.fillRect(1, y, w - 2, 1);
  }
  return px(c);
}

/* -------------------------------- room art -------------------------------- */

const artCache = new Map<string, Promise<THREE.Texture | null>>();
/**
 * The agent's 512 room art (approved version) as a texture: the PNG thumbnail (512) or the SVG,
 * downsampled to 256 so it reads as pixel art in the 640 pipeline. Same-origin <img>, never inline SVG.
 */
export function roomArtTexture(url: string, size = 256): Promise<THREE.Texture | null> {
  let p = artCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        const { c, x } = canvas(size, size);
        x.imageSmoothingEnabled = true;
        x.drawImage(img, 0, 0, size, size);
        const t = px(c);
        t.magFilter = THREE.NearestFilter;
        resolve(t);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    artCache.set(url, p);
  }
  return p;
}

export const SIGN_TEXEL = ADVANCE; // re-export for docs: font advance in texels
