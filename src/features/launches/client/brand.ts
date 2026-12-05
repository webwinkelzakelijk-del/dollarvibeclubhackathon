import type { LiveRoom } from "@/lib/rooms";
import { PALETTE } from "../types";

/** Relative luminance (0..1) of a #RRGGBB colour. */
function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** The world is neutral; the brand is the colour. Falls back to gold when a room has no brand kit. */
export function brandOf(room: LiveRoom | undefined | null): { primary: string; accent: string; light: string[] } {
  const primary = room?.profile.brand?.primary ?? PALETTE.sign;
  const accent = room?.profile.brand?.accent ?? PALETTE.screen;
  // Colours that read as light on a night sky (skip near-black accents).
  const light = [primary, accent].filter((c) => lum(c) > 0.08);
  return { primary, accent, light: light.length ? light : [PALETTE.sign] };
}

/** Text colour that stays readable on top of `bg`. */
export function onColor(bg: string): string {
  return lum(bg) > 0.35 ? PALETTE.dark : PALETTE.outline;
}
