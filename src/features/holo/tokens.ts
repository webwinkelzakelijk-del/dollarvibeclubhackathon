/**
 * HOLO design tokens — the one source of truth for the holographic map look.
 * CSS mirrors these as custom properties in src/styles/holo.css (keep both in sync).
 *
 * Use from JS/three.js (colours as hex numbers for materials, strings for canvas/CSS):
 *   import { HOLO, HOLO_HEX, HOLO_MOTION } from "@/features/holo/tokens";
 */

/**
 * THE BRIEF PALETTE (DollarVibeClub brief, page 8). Five colours, nothing else; derived tints
 * (opacity / darker / lighter of these five) are allowed, other hues are not.
 *   Canvas         #10151D  backgrounds, ground, panels
 *   Outline        #F4F1E9  building edges, text, HUD lines, buttons
 *   Signs          #F2C06B  brand signs, owner names, premium
 *   Active screens #72C6BD  glow: roads, traffic, live, hover, kinetic pass
 *   Shadows        #566675  ordinary buildings, grid, secondary
 */
export const BRIEF = {
  canvas: "#10151D",
  outline: "#F4F1E9",
  signs: "#F2C06B",
  active: "#72C6BD",
  shadows: "#566675",
} as const;

export const HOLO = {
  ...BRIEF,
  bg: "#10151D", // page / void (Canvas)
  deep: "#0C1017", // terrain base, deep panels (Canvas, darker)
  panel: "rgba(16,21,29,0.78)", // glass panel fill (+ backdrop-blur 14px) (Canvas)
  panelSolid: "#1A2029", // panel fill when blur is unavailable / on animated elements (Canvas, lighter)
  line: "rgba(244,241,233,0.16)", // 1px hairlines (Outline)
  lineStrong: "rgba(244,241,233,0.4)", // hover / active hairline (Outline)
  glow: "#72C6BD", // primary emissive: roads, traffic, live, hover (Active screens)
  glow2: "#9FD8D1", // secondary emissive highlight (Active screens, lighter)
  ice: "#F4F1E9", // text + primary buttons + building edges (Outline)
  dim: "#8593A1", // secondary TEXT (Shadows, lightened to pass AA 4.5:1 on Canvas: 5.6:1)
  shadow: "#566675", // ordinary buildings, grid, secondary strokes (Shadows; not for small text: 3.1:1)
  gold: "#F2C06B", // brand signs, owner names, premium (Signs)
  teal: "#72C6BD", // online / live (Active screens)
  danger: "#F2C06B", // errors: Signs + an explicit label (no other hues in the brief)
} as const;

export type HoloColor = keyof typeof HOLO;

/** Same palette as 0xRRGGBB numbers for three.js materials (opaque colours only). */
export const HOLO_HEX = {
  canvas: 0x10151d,
  outline: 0xf4f1e9,
  signs: 0xf2c06b,
  active: 0x72c6bd,
  shadows: 0x566675,
  bg: 0x10151d,
  deep: 0x0c1017,
  panelSolid: 0x1a2029,
  glow: 0x72c6bd,
  glow2: 0x9fd8d1,
  ice: 0xf4f1e9,
  dim: 0x8593a1,
  shadow: 0x566675,
  gold: 0xf2c06b,
  teal: 0x72c6bd,
  danger: 0xf2c06b,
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
