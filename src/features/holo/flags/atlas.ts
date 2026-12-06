/**
 * FLAGS — the flag-face atlas (Canvas2D, redrawn only when flags or logos change).
 *
 * One cell per flag (FACE_W x FACE_H = 320 x 200, 1.6:1), 6 columns (1920 px wide; 36 brands = 1920 x 1200, ~12 MB with mips). A face is calm on purpose: the flag colour, the owner's
 * transparent logo centred at ~45 % of the flag height (an optional soft cream / canvas backing disc when the logo
 * lacks contrast), and an optional short banner line under it. No patterns. The cream hem at the pole and the
 * gold trim are drawn by the cloth shader (so they never flip on the back side). Mipmapped by the layer, so the
 * logo stays readable at mid zoom and becomes a quiet colour patch far away.
 */
import { FLAG_CANVAS, FLAG_CREAM, backingFor, inkFor, luminanceRgb, type ResolvedFlag } from "./palette";

export const FACE_W = 320;
export const FACE_H = 200;
export const ATLAS_COLS = 6;
/** the hem strip at the pole (u < HEM_U) is drawn by the shader: keep content out of it */
export const HEM_U = 0.07;

export type FaceItem = { slot: number; flag: ResolvedFlag; logo: HTMLImageElement | null; logoLum: number | null };

export function atlasRows(count: number): number {
  return Math.max(1, Math.ceil(count / ATLAS_COLS));
}

/** average luminance (0..1) of a logo's opaque pixels, null when it cannot be read */
export function logoLuminance(img: HTMLImageElement): number | null {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const r = Math.min(32 / (img.naturalWidth || 32), 32 / (img.naturalHeight || 32));
    g.drawImage(img, (32 - (img.naturalWidth || 32) * r) / 2, (32 - (img.naturalHeight || 32) * r) / 2, (img.naturalWidth || 32) * r, (img.naturalHeight || 32) * r);
    const d = g.getImageData(0, 0, 32, 32).data;
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      if (a < 0.5) continue;
      sum += luminanceRgb(d[i], d[i + 1], d[i + 2]) * a;
      n += a;
    }
    return n > 4 ? sum / n : null;
  } catch {
    return null;
  }
}

function fontFamily(): string {
  try {
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-holo-mono").trim();
    return `${mono ? mono + ", " : ""}"JetBrains Mono", ui-monospace, monospace`;
  } catch {
    return `"JetBrains Mono", ui-monospace, monospace`;
  }
}

/** draw one flag face into ctx at (ox, oy) with size (w, h) */
export function drawFace(g: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, it: Omit<FaceItem, "slot">) {
  const f = it.flag;
  const fam = fontFamily();
  g.save();
  g.beginPath();
  g.rect(ox, oy, w, h);
  g.clip();
  g.fillStyle = f.color;
  g.fillRect(ox, oy, w, h);
  // a whisper of depth: slightly darker towards the fly end (reads as cloth, not a sticker)
  const grad = g.createLinearGradient(ox, 0, ox + w, 0);
  grad.addColorStop(0, "rgba(255,255,255,0.05)");
  grad.addColorStop(1, "rgba(0,0,0,0.08)");
  g.fillStyle = grad;
  g.fillRect(ox, oy, w, h);

  const hasText = !!f.text;
  const cx = ox + w * (HEM_U + (1 - HEM_U) / 2);
  const box = h * 0.45; // logo box: ~45 % of the flag height (padding included below)
  const cy = oy + h * (hasText ? 0.42 : 0.5);
  const ink = inkFor(f.color);

  if (it.logo || f.monogram) {
    // backing disc when the logo lacks contrast (auto), or always (disc)
    const lum = it.logo ? it.logoLum : ink === FLAG_CREAM ? 0.9 : 0.02;
    const back = it.logo && lum != null ? backingFor(lum, f.color, f.backing) : { disc: f.backing === "disc" ? (ink === FLAG_CREAM ? FLAG_CANVAS : FLAG_CREAM) : null };
    if (back.disc) {
      g.beginPath();
      g.arc(cx, cy, box * 0.62, 0, Math.PI * 2);
      g.fillStyle = back.disc === FLAG_CREAM ? "rgba(244,241,233,0.94)" : "rgba(16,21,29,0.88)";
      g.shadowColor = "rgba(0,0,0,0.18)";
      g.shadowBlur = h * 0.03;
      g.fill();
      g.shadowBlur = 0;
    }
    if (it.logo) {
      const nw = it.logo.naturalWidth || 256, nh = it.logo.naturalHeight || 256;
      const inner = box * (back.disc ? 0.78 : 0.92); // padding inside the box
      const r = Math.min(inner / nw, inner / nh);
      g.drawImage(it.logo, cx - (nw * r) / 2, cy - (nh * r) / 2, nw * r, nh * r);
    } else if (f.monogram) {
      const monoInk = back.disc ? inkFor(back.disc) : ink;
      g.strokeStyle = monoInk;
      g.globalAlpha = 0.85;
      g.lineWidth = h * 0.014;
      g.beginPath();
      g.arc(cx, cy, box * 0.5, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = monoInk;
      g.font = `800 ${Math.round(box * (f.monogram.length > 1 ? 0.44 : 0.56))}px ${fam}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(f.monogram, cx, cy + h * 0.008);
    }
  }
  if (hasText) {
    const t = f.text.toUpperCase();
    let size = Math.round(h * 0.11);
    g.font = `700 ${size}px ${fam}`;
    const maxW = w * (1 - HEM_U) * 0.84;
    while (g.measureText(t).width > maxW && size > 12) g.font = `700 ${(size -= 1)}px ${fam}`;
    g.fillStyle = ink;
    g.globalAlpha = 0.92;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, cx, oy + h * (it.logo || f.monogram ? 0.8 : 0.5));
    g.globalAlpha = 1;
  }
  g.restore();
}

export function drawFlagAtlas(canvas: HTMLCanvasElement, items: FaceItem[], rows: number) {
  canvas.width = ATLAS_COLS * FACE_W;
  canvas.height = rows * FACE_H;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (const it of items) {
    if (it.slot >= ATLAS_COLS * rows) continue;
    drawFace(g, (it.slot % ATLAS_COLS) * FACE_W, Math.floor(it.slot / ATLAS_COLS) * FACE_H, FACE_W, FACE_H, it);
  }
}
