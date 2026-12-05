/**
 * C-2 — the brief palette (p.8) as the city's own constants, so the map never depends on token names that the
 * UI lane may rename. Derived tints (darker / lighter / opacity of these five) only; no other hues.
 *   Canvas #10151D  backgrounds, ground, panels
 *   Outline #F4F1E9 building edges, text, HUD lines
 *   Signs #F2C06B   brand signs, owner names, premium
 *   Active #72C6BD  glow: roads, traffic, live, hover
 *   Shadows #566675 ordinary buildings, grid, secondary text
 */
export const CITY_HEX = {
  canvas: 0x10151d,
  outline: 0xf4f1e9,
  signs: 0xf2c06b,
  active: 0x72c6bd,
  shadows: 0x566675,
  /** the void around the floating slab (Canvas, darker) */
  void: 0x07090d,
  /** slab top (Canvas, a touch lighter) */
  ground: 0x121821,
  /** water (Canvas, darker) */
  water: 0x0a0e14,
} as const;

export const CITY_CSS = {
  canvas: "#10151D",
  outline: "#F4F1E9",
  signs: "#F2C06B",
  active: "#72C6BD",
  shadows: "#566675",
  void: "#07090D",
} as const;
