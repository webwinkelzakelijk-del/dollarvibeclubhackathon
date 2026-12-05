/** Brand colours for share assets (pure; client + server). Falls back to Vibe Tribe gold. */
import type { Profile } from "@/lib/profile";

export const FALLBACK_PRIMARY = "#F2C06B";

export type BrandTone = {
  /** the brand's own primary */
  primary: string;
  accent: string | null;
  /** primary adjusted to stay readable/glowing on the #10151D night canvas */
  onDark: string;
  /** text colour to put ON the primary (buttons) */
  onPrimary: string;
  logo: string | null;
};

function parse(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const hex = (c: [number, number, number]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function luminance(color: string): number {
  const c = parse(color);
  if (!c) return 0.5;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return a;
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export function brandTone(profile: Pick<Profile, "brand">): BrandTone {
  const primary = profile.brand?.primary && parse(profile.brand.primary) ? profile.brand.primary.toUpperCase() : FALLBACK_PRIMARY;
  let onDark = primary;
  for (let t = 0.15; luminance(onDark) < 0.22 && t <= 0.9; t += 0.15) onDark = mix(primary, "#FFFFFF", t);
  return {
    primary,
    accent: profile.brand?.accent ?? null,
    onDark,
    onPrimary: luminance(primary) > 0.45 ? "#10151D" : "#FFFFFF",
    logo: profile.brand?.logo ?? null,
  };
}
