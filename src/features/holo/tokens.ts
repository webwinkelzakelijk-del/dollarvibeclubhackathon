/**
 * HOLO design tokens — the one source of truth for the holographic map look.
 * CSS mirrors these as custom properties in src/styles/holo.css (keep both in sync).
 *
 * Use from JS/three.js (colours as hex numbers for materials, strings for canvas/CSS):
 *   import { HOLO, HOLO_HEX, HOLO_MOTION } from "@/features/holo/tokens";
 */

export const HOLO = {
  bg: "#020814", // page / void
  deep: "#04112A", // terrain base, deep panels
  panel: "rgba(14,24,48,0.72)", // glass panel fill (+ backdrop-blur 14px)
  panelSolid: "#0E1830", // panel fill when blur is unavailable / on animated elements
  line: "rgba(120,170,255,0.18)", // 1px hairlines
  lineStrong: "rgba(120,170,255,0.38)", // hover / active hairline
  glow: "#2F8BFF", // primary emissive (roads, blocks)
  glow2: "#5FB6FF", // secondary emissive (highlights, light pools)
  ice: "#DCE6FF", // text + primary buttons
  dim: "#6E7FA6", // secondary text
  gold: "#F2C06B", // Vibe Tribe premium / sponsor only
  teal: "#72C6BD", // online / live
  danger: "#FF6B7A", // errors (sparingly)
} as const;

export type HoloColor = keyof typeof HOLO;

/** Same palette as 0xRRGGBB numbers for three.js materials (opaque colours only). */
export const HOLO_HEX = {
  bg: 0x020814,
  deep: 0x04112a,
  panelSolid: 0x0e1830,
  glow: 0x2f8bff,
  glow2: 0x5fb6ff,
  ice: 0xdce6ff,
  dim: 0x6e7fa6,
  gold: 0xf2c06b,
  teal: 0x72c6bd,
  danger: 0xff6b7a,
} as const;

/** Geometry of the HUD language. */
export const HOLO_SHAPE = {
  chamfer: 14, // px, cut-corner size on panels / buttons
  chamferSm: 8, // px, small chips + tags
  hairline: 1, // px border width
  blur: 14, // px backdrop blur on glass panels
  frameInset: 30, // px HUD frame inset on desktop (12 on phones, + safe areas)
  frameInsetPhone: 12,
  labelTracking: "0.12em",
} as const;

/** Motion: GSAP eases + durations. Always check prefersReducedMotion() first. */
export const HOLO_MOTION = {
  ease: "expo.out",
  easeSoft: "power3.out",
  easeInOut: "power3.inOut",
  dur: 0.8, // default entrance
  durFast: 0.6,
  durSlow: 1.2,
  stagger: 0.06,
  staggerChars: 0.018,
} as const;

/** Fonts (CSS variables set by src/features/holo/fonts.ts on <html>). */
export const HOLO_FONT = {
  sans: "var(--font-holo-sans), 'Inter Tight', system-ui, sans-serif",
  mono: "var(--font-holo-mono), 'JetBrains Mono', ui-monospace, monospace",
} as const;

/** Zero-padded numeric tag used on cards and lists: 1 -> "001". */
export function holoTag(n: number, width = 3): string {
  return String(Math.max(0, Math.floor(n))).padStart(width, "0");
}

/** True when the user asked for reduced motion (SSR-safe: false on the server). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
