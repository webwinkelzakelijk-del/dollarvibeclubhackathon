/**
 * R-2 — THEMES + LIGHTING (pure data, no three.js; the editor's swatches use the same numbers as the renderer).
 * Every colour is a mix of the five brief colours (page 8) plus the brand accent, toned into the night palette.
 */
import { BRIEF } from "@/features/holo/tokens";
import type { LightingPreset, SurfaceStyle, ThemeId, Tint } from "./spec";

export type Rgb = [number, number, number];

export function hexToRgb(h: string): Rgb {
  const n = parseInt(h.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(c: Rgb): string {
  return "#" + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
}
export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
const scale = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

export const PAL = {
  canvas: hexToRgb(BRIEF.canvas),
  outline: hexToRgb(BRIEF.outline),
  signs: hexToRgb(BRIEF.signs),
  active: hexToRgb(BRIEF.active),
  shadows: hexToRgb(BRIEF.shadows),
};
const cs = (t: number) => mixRgb(PAL.canvas, PAL.shadows, t);

/** the brand colour toned into the night palette (same idea as C-3's room kit) */
export function toneBrand(hex: string | undefined, amount = 0.42): Rgb {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return mixRgb(PAL.shadows, PAL.active, 0.3);
  return mixRgb(hexToRgb(hex), PAL.canvas, amount);
}

export type ThemeColours = {
  wall: Rgb;
  floor: Rgb;
  ceiling: Rgb;
  trim: Rgb;
  furn: Rgb;
  furnDark: Rgb;
  furnLight: Rgb;
  wood: Rgb;
  metal: Rgb;
  fabric: Rgb;
};

export type ThemeDef = {
  id: ThemeId;
  label: string;
  /** how strongly the brand colour washes the walls (brand-wash) */
  brandWall?: number;
  colours: ThemeColours;
  /** what picking the theme suggests for surfaces + lighting (the editor applies these) */
  suggest: { walls: SurfaceStyle; floor: SurfaceStyle; ceiling: SurfaceStyle; lighting: LightingPreset; strips: "teal" | "gold" | "cream" | "brand" };
};

const base = (o: Partial<ThemeColours>): ThemeColours => ({
  wall: cs(0.5),
  floor: cs(0.32),
  ceiling: cs(0.2),
  trim: cs(0.8),
  furn: cs(0.46),
  furnDark: cs(0.18),
  furnLight: cs(0.85),
  wood: mixRgb(cs(0.45), PAL.signs, 0.22),
  metal: mixRgb(PAL.shadows, PAL.outline, 0.35),
  fabric: cs(0.6),
  ...o,
});

export const THEME_DEFS: Record<ThemeId, ThemeDef> = {
  midnight: { id: "midnight", label: "Midnight", colours: base({}), suggest: { walls: "panels", floor: "tiles", ceiling: "plain", lighting: "studio", strips: "teal" } },
  slate: {
    id: "slate",
    label: "Slate",
    colours: base({ wall: cs(0.7), floor: cs(0.42), ceiling: cs(0.35), furn: cs(0.32), trim: cs(0.95) }),
    suggest: { walls: "plain", floor: "concrete", ceiling: "plain", lighting: "daylight", strips: "cream" },
  },
  graphite: {
    id: "graphite",
    label: "Graphite",
    colours: base({ wall: cs(0.26), floor: cs(0.16), ceiling: cs(0.1), furn: cs(0.55), trim: cs(0.5) }),
    suggest: { walls: "grid", floor: "tiles", ceiling: "grid", lighting: "neon-night", strips: "teal" },
  },
  "ink-gold": {
    id: "ink-gold",
    label: "Ink & gold",
    colours: base({ wall: cs(0.22), floor: mixRgb(cs(0.25), PAL.signs, 0.08), trim: mixRgb(cs(0.4), PAL.signs, 0.55), furn: mixRgb(cs(0.35), PAL.signs, 0.12), wood: mixRgb(cs(0.4), PAL.signs, 0.4) }),
    suggest: { walls: "panels", floor: "wood", ceiling: "plain", lighting: "warm-lounge", strips: "gold" },
  },
  "teal-lab": {
    id: "teal-lab",
    label: "Teal lab",
    colours: base({ wall: mixRgb(cs(0.42), PAL.active, 0.12), floor: mixRgb(cs(0.3), PAL.active, 0.06), trim: mixRgb(cs(0.6), PAL.active, 0.3), furn: mixRgb(cs(0.5), PAL.active, 0.1) }),
    suggest: { walls: "grid", floor: "tiles", ceiling: "grid", lighting: "studio", strips: "teal" },
  },
  "cream-gallery": {
    id: "cream-gallery",
    label: "Cream gallery",
    colours: base({
      wall: mixRgb(PAL.shadows, PAL.outline, 0.62),
      floor: mixRgb(cs(0.6), PAL.outline, 0.25),
      ceiling: mixRgb(PAL.shadows, PAL.outline, 0.5),
      trim: mixRgb(PAL.shadows, PAL.outline, 0.85),
      furn: cs(0.35),
      furnLight: mixRgb(PAL.shadows, PAL.outline, 0.7),
    }),
    suggest: { walls: "plain", floor: "terrazzo", ceiling: "plain", lighting: "gallery", strips: "cream" },
  },
  dusk: {
    id: "dusk",
    label: "Dusk",
    colours: base({ wall: mixRgb(cs(0.45), PAL.signs, 0.1), floor: mixRgb(cs(0.3), PAL.signs, 0.06), ceiling: mixRgb(cs(0.2), PAL.active, 0.06), furn: mixRgb(cs(0.4), PAL.signs, 0.1) }),
    suggest: { walls: "concrete", floor: "wood", ceiling: "plain", lighting: "warm-lounge", strips: "gold" },
  },
  "brand-wash": {
    id: "brand-wash",
    label: "Brand wash",
    brandWall: 0.38,
    colours: base({}),
    suggest: { walls: "panels", floor: "tiles", ceiling: "plain", lighting: "studio", strips: "brand" },
  },
  concrete: {
    id: "concrete",
    label: "Concrete",
    colours: base({ wall: cs(0.62), floor: cs(0.5), ceiling: cs(0.45), furn: cs(0.3), wood: mixRgb(cs(0.5), PAL.signs, 0.28) }),
    suggest: { walls: "concrete", floor: "concrete", ceiling: "concrete", lighting: "daylight", strips: "cream" },
  },
  "warm-wood": {
    id: "warm-wood",
    label: "Warm wood",
    colours: base({ wall: mixRgb(cs(0.5), PAL.signs, 0.16), floor: mixRgb(cs(0.48), PAL.signs, 0.3), ceiling: mixRgb(cs(0.3), PAL.signs, 0.12), wood: mixRgb(cs(0.55), PAL.signs, 0.42), furn: mixRgb(cs(0.5), PAL.signs, 0.18) }),
    suggest: { walls: "wood", floor: "wood", ceiling: "plain", lighting: "warm-lounge", strips: "gold" },
  },
  "neon-arcade": {
    id: "neon-arcade",
    label: "Neon arcade",
    colours: base({ wall: cs(0.14), floor: cs(0.1), ceiling: cs(0.06), furn: cs(0.4), furnDark: cs(0.08), trim: mixRgb(cs(0.3), PAL.active, 0.4) }),
    suggest: { walls: "grid", floor: "carpet", ceiling: "grid", lighting: "neon-night", strips: "brand" },
  },
  paper: {
    id: "paper",
    label: "Paper",
    colours: base({
      wall: mixRgb(PAL.shadows, PAL.outline, 0.78),
      floor: mixRgb(PAL.shadows, PAL.outline, 0.45),
      ceiling: mixRgb(PAL.shadows, PAL.outline, 0.7),
      trim: mixRgb(PAL.shadows, PAL.outline, 0.95),
      furn: mixRgb(PAL.shadows, PAL.outline, 0.3),
      furnDark: cs(0.6),
      wood: mixRgb(mixRgb(PAL.shadows, PAL.outline, 0.5), PAL.signs, 0.3),
    }),
    suggest: { walls: "plain", floor: "wood", ceiling: "plain", lighting: "gallery", strips: "cream" },
  },
};

export type LightingDef = {
  id: LightingPreset;
  label: string;
  /** key light direction (world, normalised by the renderer): from the upper left by default */
  dir: [number, number, number];
  key: Rgb;
  ambient: Rgb;
  /** toon ramp: lit / mid / shade multipliers */
  ramp: [number, number, number];
  /** strip / glow gain (kept below the bloom threshold) */
  glow: number;
  /** wall gradient: + brighter at the top (daylight), - glow pooled at the floor (neon) */
  wallGrad: number;
};

export const LIGHTING_DEFS: Record<LightingPreset, LightingDef> = {
  studio: { id: "studio", label: "Studio", dir: [-0.55, 1, 0.45], key: mixRgb(PAL.outline, PAL.active, 0.06), ambient: scale(mixRgb(PAL.shadows, PAL.outline, 0.4), 0.42), ramp: [1, 0.8, 0.62], glow: 0.9, wallGrad: 0.1 },
  "warm-lounge": {
    id: "warm-lounge",
    label: "Warm lounge",
    dir: [-0.4, 1, 0.6],
    key: mixRgb(PAL.outline, PAL.signs, 0.45),
    ambient: scale(mixRgb(PAL.shadows, PAL.signs, 0.35), 0.38),
    ramp: [0.95, 0.74, 0.55],
    glow: 0.8,
    wallGrad: -0.06,
  },
  "neon-night": {
    id: "neon-night",
    label: "Neon night",
    dir: [0.3, 1, 0.5],
    key: scale(mixRgb(PAL.outline, PAL.active, 0.45), 0.82),
    ambient: scale(mixRgb(PAL.shadows, PAL.active, 0.3), 0.3),
    ramp: [0.9, 0.62, 0.42],
    glow: 1,
    wallGrad: -0.16,
  },
  gallery: { id: "gallery", label: "Gallery", dir: [-0.2, 1, 0.3], key: PAL.outline, ambient: scale(mixRgb(PAL.shadows, PAL.outline, 0.6), 0.5), ramp: [1, 0.88, 0.76], glow: 0.55, wallGrad: 0.14 },
  daylight: { id: "daylight", label: "Daylight", dir: [-0.8, 0.9, 0.2], key: mixRgb(PAL.outline, PAL.signs, 0.12), ambient: scale(mixRgb(PAL.shadows, PAL.outline, 0.55), 0.5), ramp: [1.05, 0.84, 0.66], glow: 0.6, wallGrad: 0.2 },
};

/** resolve an item / surface tint role to a colour */
export function tintColour(t: Tint, th: ThemeColours, brand: Rgb, accent: Rgb): Rgb | null {
  switch (t) {
    case "brand":
      return brand;
    case "accent":
      return accent;
    case "gold":
      return mixRgb(PAL.canvas, PAL.signs, 0.72);
    case "teal":
      return mixRgb(PAL.canvas, PAL.active, 0.62);
    case "cream":
      return mixRgb(PAL.shadows, PAL.outline, 0.8);
    case "dark":
      return th.furnDark;
    default:
      return null;
  }
}

export function stripColour(s: string, brandRaw: Rgb): Rgb | null {
  if (s === "teal") return PAL.active;
  if (s === "gold") return PAL.signs;
  if (s === "cream") return mixRgb(PAL.outline, PAL.shadows, 0.15);
  if (s === "brand") return mixRgb(brandRaw, PAL.outline, 0.15);
  return null;
}
