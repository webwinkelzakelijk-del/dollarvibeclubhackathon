/**
 * FLAGS — colour rules (pure, no DOM / three.js; used by the 3D layer, the dashboard editor and the server).
 *
 * A flag's colour is the owner's choice, clamped into a palette-safe range so it never clashes with the city:
 *   - presets: the brief palette (Canvas, Outline, Signs, Active, Shadows) + the brand's own primary / accent
 *   - custom: any #RRGGBB, softened into HSL saturation <= 0.62 and lightness 0.2 .. 0.8 (no neon, no pure
 *     black / white), which keeps every flag inside the city's muted, inked look.
 * Contrast: the banner text is cream or canvas (whichever reads better); a logo whose average luminance is too
 * close to the flag colour gets a soft backing disc (cream behind dark logos, canvas behind light ones).
 */
export const FLAG_BRIEF = [
  { id: "canvas", label: "Canvas", hex: "#10151D" },
  { id: "outline", label: "Outline", hex: "#F4F1E9" },
  { id: "signs", label: "Signs gold", hex: "#F2C06B" },
  { id: "active", label: "Active teal", hex: "#72C6BD" },
  { id: "shadows", label: "Shadows", hex: "#566675" },
] as const;

export const FLAG_CREAM = "#F4F1E9";
export const FLAG_CANVAS = "#10151D";
export const FLAG_GOLD = "#F2C06B";

const HEX_RE = /^#[0-9a-f]{6}$/i;
export const isHex = (s: unknown): s is string => typeof s === "string" && HEX_RE.test(s);

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** WCAG relative luminance 0..1 */
export function luminance(hex: string): number {
  return luminanceRgb(...hexToRgb(hex));
}
export function luminanceRgb(r: number, g: number, b: number): number {
  const ch = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
export function contrastRatio(la: number, lb: number): number {
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** the colours that are always allowed as-is (brief palette) */
const BRIEF_SET = new Set(FLAG_BRIEF.map((c) => c.hex.toUpperCase()));

/**
 * Clamp any colour into the palette-safe range. Brief colours pass unchanged; everything else is softened:
 * saturation <= 0.62, lightness 0.2 .. 0.8. Returns { hex, changed }.
 */
export function clampFlagColor(hex: string): { hex: string; changed: boolean } {
  if (!isHex(hex)) return { hex: FLAG_BRIEF[4].hex, changed: true };
  const up = hex.toUpperCase();
  if (BRIEF_SET.has(up)) return { hex: up, changed: false };
  const [h, s, l] = rgbToHsl(...hexToRgb(up));
  const s2 = Math.min(s, 0.62);
  const l2 = Math.min(0.8, Math.max(0.2, l));
  if (Math.abs(s2 - s) < 0.005 && Math.abs(l2 - l) < 0.005) return { hex: up, changed: false };
  const out = rgbToHex(...hslToRgb(h, s2, l2));
  return { hex: out, changed: out !== up };
}

/** the swatches the editor offers: brief palette + the brand's primary / accent (clamped) */
export function flagSwatches(brand?: { primary?: string | null; accent?: string | null } | null) {
  const out: { id: string; label: string; hex: string }[] = FLAG_BRIEF.map((c) => ({ ...c }));
  if (isHex(brand?.primary)) out.push({ id: "brand", label: "Brand colour", hex: clampFlagColor(brand.primary).hex });
  if (isHex(brand?.accent)) out.push({ id: "brand-accent", label: "Brand accent", hex: clampFlagColor(brand.accent).hex });
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(c.hex) ? false : (seen.add(c.hex), true)));
}

/** text / monogram ink on a flag colour: cream or canvas, whichever has more contrast */
export function inkFor(flagHex: string): string {
  const l = luminance(flagHex);
  return contrastRatio(l, luminance(FLAG_CREAM)) >= contrastRatio(l, luminance(FLAG_CANVAS)) ? FLAG_CREAM : FLAG_CANVAS;
}

/**
 * Logo contrast: given the logo's average luminance (opaque pixels, 0..1) and the flag colour, decide whether a
 * backing disc is needed, and which colour. ratio < 2.2 => disc (cream behind dark logos, canvas behind light).
 */
export function backingFor(logoLum: number, flagHex: string, mode: "auto" | "disc" | "none" = "auto"): { disc: string | null; ratio: number } {
  const ratio = contrastRatio(logoLum, luminance(flagHex));
  if (mode === "none") return { disc: null, ratio };
  const discHex = logoLum < 0.36 ? FLAG_CREAM : FLAG_CANVAS;
  if (mode === "disc") return { disc: discHex, ratio };
  return { disc: ratio < 2.2 ? discHex : null, ratio };
}

/** simple custom-colour check for the editor: warnings in plain words (never blocks: the colour is clamped) */
export function colorAdvice(hex: string): string[] {
  const out: string[] = [];
  if (!isHex(hex)) return ["Use a #RRGGBB colour."];
  const c = clampFlagColor(hex);
  if (c.changed) out.push(`Softened to ${c.hex} so it sits in the city palette (no neon, no pure black or white).`);
  return out;
}

export type FlagLike = { color: string; logo?: string; text?: string; backing?: "auto" | "disc" | "none" };
type ProfileLike = { name: string; brand?: { primary?: string; accent?: string; logo?: string } | null; flag?: FlagLike | null };

/**
 * The flag a building shows: the approved `profile.flag`, or the default (brand colour, the brand logo or its
 * initial, no text). Seeded / demo brands have no flag field, so they all get this default.
 */
export type ResolvedFlag = { color: string; logo: string | null; monogram: string | null; text: string; backing: "auto" | "disc" | "none" };
export function resolveFlag(p: ProfileLike): ResolvedFlag {
  const f = p.flag ?? null;
  const color = clampFlagColor(f?.color ?? p.brand?.primary ?? FLAG_BRIEF[4].hex).hex;
  const logoSrc = !f || !f.logo || f.logo === "brand" ? p.brand?.logo ?? null : f.logo === "none" ? null : f.logo;
  const words = p.name.trim().split(/\s+/).filter(Boolean);
  const monogram = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "·").slice(0, 1)).toUpperCase();
  return { color, logo: logoSrc, monogram, text: (f?.text ?? "").trim().slice(0, 18), backing: f?.backing ?? "auto" };
}
