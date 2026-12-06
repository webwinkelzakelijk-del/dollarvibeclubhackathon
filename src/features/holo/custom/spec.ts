/**
 * R-2 — BRAND SPACE SPEC (v1): everything an owner (or their agent) can customise inside the walk-in brand space.
 * Pure data + zod, no three.js: imported by the profile contract, the API, MCP, the editor and the renderer.
 *
 * Stored at profile.space.room (inside the existing Space, so it rides the existing working copy -> draft ->
 * admin approval flow; visitors see the last approved version). When a room has no spec yet, `effectiveSpec()`
 * (./presets) derives a good-looking one from the brand (seeded specs for the brief + demo brands).
 *
 * SPACE FRAME (local units, 1 grid cell = 1 unit): the floor spans x in [-w/2, w/2], z in [-d/2, d/2], y up.
 * The BACK wall (lobby wall: logo, mainframe) stands at z = -d/2; the ENTRANCE (door, centre) is at z = +d/2; side
 * walls at x = +-w/2; ceiling at y = h. Grid cell (i, j) covers x in [-w/2 + i, -w/2 + i + 1], z in [-d/2 + j, ...].
 * Item rotation r = quarter turns (0: the item's front faces +z, towards the entrance).
 */
import { z } from "zod";
import { ITEM_KINDS } from "./catalog";

export const SPEC_VERSION = 1 as const;

export const SPACE_SIZES = { s: { w: 12, d: 10, h: 5 }, m: { w: 16, d: 12, h: 5 }, l: { w: 20, d: 16, h: 6 } } as const;
export type SpaceSize = keyof typeof SPACE_SIZES;

export const THEMES = [
  "midnight",
  "slate",
  "graphite",
  "ink-gold",
  "teal-lab",
  "cream-gallery",
  "dusk",
  "brand-wash",
  "concrete",
  "warm-wood",
  "neon-arcade",
  "paper",
] as const;
export type ThemeId = (typeof THEMES)[number];

export const SURFACE_STYLES = ["plain", "panels", "tiles", "wood", "terrazzo", "concrete", "carpet", "grid"] as const;
export type SurfaceStyle = (typeof SURFACE_STYLES)[number];

export const LIGHTING_PRESETS = ["studio", "warm-lounge", "neon-night", "gallery", "daylight"] as const;
export type LightingPreset = (typeof LIGHTING_PRESETS)[number];

/** strip lights along the wall/ceiling edges: brief teal, gold, cream, the brand colour, or off */
export const STRIP_COLOURS = ["teal", "gold", "cream", "brand", "off"] as const;
/** tint roles an item can take: never a raw hex, so every room stays palette-safe */
export const TINTS = ["neutral", "brand", "accent", "gold", "teal", "cream", "dark"] as const;
export type Tint = (typeof TINTS)[number];

export const SIGN_SPOTS = ["lobby", "roof", "entrance"] as const;
export const SIGN_STYLES = ["gold", "neon", "cream", "brand"] as const;
export const PARTICLES = ["none", "dust", "fireflies", "sparkles", "snow", "bubbles", "confetti"] as const;
/** C-7's ambient library (public/audio/ambient/manifest.json); unknown ids fall back to "room" */
export const MUSIC = ["none", "room", "city", "home"] as const;
export const DOOR_POLICIES = ["open", "ring", "locked"] as const;
export const MEDIA_KINDS = ["image", "video", "link", "product", "download"] as const;
/** named floor areas (templates set them; R-1 / R-3 use them for spawn, meeting spots, spatial audio) */
export const ZONE_KINDS = ["lobby", "lounge", "stage", "work", "meeting", "shop", "play", "gallery", "bar", "downloads"] as const;

const HttpUrl = z
  .string()
  .max(2000)
  .url()
  .refine((u) => /^https?:\/\//i.test(u.trim()), "Use an http:// or https:// link");
const MEDIA_ID = /^sm_[a-z0-9]{16}$/;
/** an absolute http(s) link, or a same-origin path (F-4 downloads: /api/...) */
const LinkUrl = z.union([HttpUrl, z.string().max(500).regex(/^\/(?!\/)[\w\-./?=&%]*$/, "Use an http(s):// link or a /path on this site")]);

export const SurfaceSchema = z.object({
  style: z.enum(SURFACE_STYLES).default("plain"),
  /** 0 = the theme's base colour, 1 = fully tinted with `tint` */
  amount: z.number().min(0).max(1).default(0),
  tint: z.enum(TINTS).default("neutral"),
  /** pattern scale multiplier (1 = default) */
  scale: z.number().min(0.5).max(3).default(1),
});
export type Surface = z.infer<typeof SurfaceSchema>;

/** A media slot on an item (screen, poster, frame, plinth, kiosk, projector, whiteboard...). */
export const MediaSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  /** image: an uploaded media id (sm_...) from POST /api/space/media; video: a YouTube URL */
  src: z.string().max(2000).optional(),
  title: z.string().max(60).optional(),
  body: z.string().max(200).optional(),
  price: z.string().max(30).optional(),
  /** link / product / download: where a click goes (download: the file URL, e.g. F-4's /api/... file) */
  url: LinkUrl.optional(),
});
export type Media = z.infer<typeof MediaSchema>;

export const ItemSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[\w-]+$/, "letters, digits, _ and - only"),
  kind: z.enum(ITEM_KINDS),
  variant: z.number().int().min(0).max(3).default(0),
  /** grid cell of the item's footprint corner (min x, min z after rotation) */
  x: z.number().int().min(0).max(31),
  z: z.number().int().min(0).max(31),
  /** quarter turns, 0 = front faces the entrance (+z) */
  r: z.number().int().min(0).max(3).default(0),
  tint: z.enum(TINTS).default("neutral"),
  media: MediaSchema.optional(),
});
export type Item = z.infer<typeof ItemSchema>;

export const SignSchema = z.object({
  at: z.enum(SIGN_SPOTS),
  /** logo = the brand's logo (profile.brand.logo) or an uploaded image (logoMedia); text = `text` or the room name */
  kind: z.enum(["logo", "text"]).default("text"),
  text: z.string().max(28).optional(),
  logoMedia: z.string().regex(MEDIA_ID, "an uploaded media id (sm_...)").optional(),
  style: z.enum(SIGN_STYLES).default("gold"),
});
export type Sign = z.infer<typeof SignSchema>;

export const ZoneSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[\w-]+$/),
  kind: z.enum(ZONE_KINDS),
  label: z.string().max(32).optional(),
  x: z.number().int().min(0).max(31),
  z: z.number().int().min(0).max(31),
  w: z.number().int().min(1).max(20),
  d: z.number().int().min(1).max(16),
});
export type Zone = z.infer<typeof ZoneSchema>;

export const BrandSpaceSpecSchema = z.object({
  v: z.literal(SPEC_VERSION).default(SPEC_VERSION),
  size: z.enum(["s", "m", "l"]).default("m"),
  theme: z.enum(THEMES).default("midnight"),
  /** brand accent override (#RRGGBB); default = profile.brand.primary. Toned into the night palette on render. */
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  walls: SurfaceSchema.default({ style: "panels", amount: 0, tint: "neutral", scale: 1 }),
  floor: SurfaceSchema.default({ style: "tiles", amount: 0, tint: "neutral", scale: 1 }),
  ceiling: SurfaceSchema.default({ style: "plain", amount: 0, tint: "neutral", scale: 1 }),
  lighting: z
    .object({
      preset: z.enum(LIGHTING_PRESETS).default("studio"),
      strips: z.enum(STRIP_COLOURS).default("teal"),
      /** 0.5 .. 1.3 overall exposure (capped well below white blow-out) */
      level: z.number().min(0.5).max(1.3).default(1),
    })
    .default({ preset: "studio", strips: "teal", level: 1 }),
  signage: z.array(SignSchema).max(3).default([]),
  items: z.array(ItemSchema).max(120).default([]),
  zones: z.array(ZoneSchema).max(8).default([]),
  /** the industry template this space started from (informational) */
  template: z.string().max(24).optional(),
  ambience: z
    .object({
      particles: z.enum(PARTICLES).default("none"),
      density: z.number().min(0).max(1).default(0.5),
      music: z
        .string()
        .regex(/^[a-z0-9-]{1,32}$/)
        .default("none"),
    })
    .default({ particles: "none", density: 0.5, music: "none" }),
  name: z.string().max(40).optional(),
  welcome: z.string().max(160).optional(),
  door: z.enum(DOOR_POLICIES).default("open"),
});
export type BrandSpaceSpec = z.infer<typeof BrandSpaceSpecSchema>;
/** what callers may send (every field optional, defaults filled by parse) */
export type BrandSpaceSpecInput = z.input<typeof BrandSpaceSpecSchema>;

export function dimsOf(spec: Pick<BrandSpaceSpec, "size">) {
  return SPACE_SIZES[spec.size] ?? SPACE_SIZES.m;
}
