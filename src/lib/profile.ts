import { z } from "zod";
import { FlagSchema } from "@/features/holo/flags/schema";
import { BrandSpaceSpecSchema } from "@/features/holo/custom/spec";

/**
 * The public business profile shown when a visitor clicks a room's mainframe.
 * This is THE shared contract for MCP, the REST API, the PDF brief and the PNG upload form.
 * Brief p.17: story, audience, problem, price, location, dated user/sales count,
 * featured work and contact details.
 */
/**
 * SECURITY (lane S): z.string().url() accepts javascript:, data: and vbscript: URLs. Profile links
 * are rendered as <a href> on the profile, the embed widget (raw HTML), share pages and the PDF,
 * so only absolute http(s) URLs are accepted.
 */
const HttpUrl = z
  .string()
  .max(2000)
  .url()
  .refine((u) => /^https?:\/\//i.test(u.trim()), "Use an http:// or https:// link");

export const FeaturedWorkSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().max(200).default(""),
  url: HttpUrl.optional(),
});

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a #RRGGBB hex colour");

/** Brand kit. Vibe Tribe is a brand-neutral business district: the brand supplies the colour. */
export const BrandSchema = z.object({
  primary: HEX.describe("Main brand colour, e.g. #E5322D"),
  accent: HEX.optional().describe("Secondary brand colour"),
  logo: z
    .string()
    .max(200_000)
    .regex(/^data:image\/(svg\+xml|png|webp);base64,/, "Logo must be a data:image/svg+xml|png|webp;base64 URI")
    .optional()
    .describe("Square logo as a base64 data URI (SVG preferred), shown on the room sign and profile"),
});
export type Brand = z.infer<typeof BrandSchema>;

/**
 * The brand's building on the city map. Vibe Tribe is a business district: each brand owns a
 * building on its plot (exterior); clicking it enters the room (interior, = the room art).
 * Floors grow with votes (every 10 net votes adds a floor on top of `floors`).
 */
export const BUILDING_STYLES = ["glass-tower", "office", "brick-loft", "storefront", "studio", "landmark"] as const;
export const ROOFTOPS = ["flat", "garden", "terrace", "antenna", "billboard", "dome"] as const;
export const BuildingSchema = z.object({
  style: z.enum(BUILDING_STYLES).describe("glass-tower (tech/finance), office (agency/law/services), brick-loft (creative/maker), storefront (retail/food/beauty), studio (media/creator), landmark (community/culture)"),
  floors: z.number().int().min(1).max(6).default(2).describe("Base floors before vote growth"),
  facade: HEX.optional().describe("Facade colour; defaults to brand.primary"),
  accent: HEX.optional().describe("Trim/awning/window-frame colour; defaults to brand.accent"),
  signText: z.string().min(1).max(24).optional().describe("Text on the sign above the entrance; defaults to the business name"),
  rooftop: z.enum(ROOFTOPS).default("flat"),
  logoOnFacade: z.boolean().default(true).describe("Show brand.logo on the front facade"),
});
export type Building = z.infer<typeof BuildingSchema>;

/**
 * THE BRAND'S SPACE — massive customisation of the plot they paid for (Lane N edits it,
 * Lane K renders the exterior in 3D, the host renders interior hotspots). Goes through
 * admin approval like every edit. Limits per plan are enforced server-side by Lane N.
 */
const SafeUrl = z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "http(s) only");
export const PlacementSchema = z.object({
  id: z.string().min(1).max(40),
  /** Asset id from public/city3d/manifest.json (library), or "custom" for the brand's uploaded model. */
  asset: z.string().min(1).max(80),
  /** Where: around the building on the plot, on the roof, or on a facade. */
  anchor: z.enum(["plot", "roof", "facade-left", "facade-right"]).default("plot"),
  /** Plot-local position, 0..1 across the cell (x along X, z along Z); facade: 0..1 along the face. */
  x: z.number().min(0).max(1),
  z: z.number().min(0).max(1),
  /** Height offset in world units (e.g. hang on a facade), 0..3. */
  y: z.number().min(0).max(3).default(0),
  rotY: z.number().min(-360).max(360).default(0),
  scale: z.number().min(0.2).max(3).default(1),
  tint: HEX.optional(),
  label: z.string().max(40).optional(),
  link: SafeUrl.optional(),
});
export const ScreenSchema = z.object({
  id: z.string().min(1).max(40),
  slot: z.enum(["facade-led", "rooftop-billboard", "lobby", "plaza-front"]),
  kind: z.enum(["image", "text", "youtube", "product"]),
  /** image: an uploaded asset id (/api/space/media/<id>); youtube: video URL; text/product: unused. */
  src: z.string().max(2000).optional(),
  title: z.string().max(60).optional(),
  body: z.string().max(200).optional(),
  price: z.string().max(30).optional(),
  link: SafeUrl.optional(),
});
export const HotspotSchema = z.object({
  id: z.string().min(1).max(40),
  /** Position on the interior room art, in 512-canvas px. */
  x: z.number().min(0).max(512),
  y: z.number().min(0).max(512),
  kind: z.enum(["link", "product", "video", "lead", "info"]),
  label: z.string().min(1).max(40),
  body: z.string().max(300).optional(),
  price: z.string().max(30).optional(),
  url: SafeUrl.optional(),
  image: z.string().max(200).optional().describe("uploaded media id"),
});
export const SpaceSchema = z.object({
  placements: z.array(PlacementSchema).max(200).default([]),
  screens: z.array(ScreenSchema).max(12).default([]),
  hotspots: z.array(HotspotSchema).max(24).default([]),
  ambient: z
    .object({
      light: HEX.optional().describe("Accent light colour pooled around the building at night"),
      effect: z.enum(["none", "sparkles", "confetti", "aurora", "snow"]).default("none"),
      music: SafeUrl.optional().describe("Ambient music URL; never autoplays — visitors press play"),
    })
    .default({ effect: "none" }),
  /** The brand's own glTF, uploaded + validated by Lane N (asset id), placed via a placement with asset "custom". */
  customModel: z.object({ id: z.string().max(60), scale: z.number().min(0.1).max(3).default(1) }).optional(),
  /** R-2: the walk-in BRAND SPACE (2.0) customisation: theme, surfaces, lighting, signage, items, media, ambience, door. */
  room: BrandSpaceSpecSchema.optional().describe("The walk-in 3D brand space (theme, lighting, signage, furniture on the grid, media slots, ambience, door policy). See GET /api/space/room for the catalog."),
});
export type Space = z.infer<typeof SpaceSchema>;

export const ProfileSchema = z.object({
  name: z.string().min(1).max(60).describe("Business or project name, e.g. 'CoLateral'"),
  tagline: z.string().min(1).max(120).describe("One sentence: what it is"),
  ownerName: z.string().min(1).max(80).describe("Who runs it, e.g. 'Nic Vandewetering'"),
  category: z.string().min(1).max(40).describe("Industry or skill, e.g. 'AI tools', 'Fitness', 'YouTube creator'"),
  country: z.string().min(1).max(60),
  region: z.string().max(60).optional().describe("City / state / province"),
  headline: z.string().max(80).optional().describe("Hero title on the profile, e.g. 'Inside Nic's basement studio'"),
  story: z.string().min(1).max(1200).describe("Why it exists — the story"),
  audience: z.string().max(300).optional().describe("Who it is for"),
  problem: z.string().max(400).optional().describe("The problem it solves"),
  price: z.string().max(80).optional().describe("e.g. 'CA$139 one-time license', 'Free', '$9/month'"),
  metric: z
    .object({
      value: z.string().min(1).max(40).describe("e.g. '305K'"),
      label: z.string().min(1).max(60).describe("e.g. 'YouTube subscribers', 'licenses sold'"),
      asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date of the count, YYYY-MM-DD"),
    })
    .optional()
    .describe("A dated user or sales count"),
  cta: z.object({
    label: z.string().min(1).max(40).describe("Primary button, e.g. 'Watch the channel', 'Try it free'"),
    url: HttpUrl,
  }),
  contact: z
    .object({
      email: z.string().email().optional(),
      url: HttpUrl.optional(),
      label: z.string().max(40).optional().describe("e.g. 'Contact Tommy'"),
    })
    .default({}),
  featuredWork: z.array(FeaturedWorkSchema).max(6).default([]),
  website: HttpUrl.optional(),
  brand: BrandSchema.optional().describe("Brand kit: the world stays neutral; these colours + logo style the room's sign, glow, plinth edge and profile card"),
  building: BuildingSchema.optional().describe("The brand's building on the city map (exterior). The room art is its interior."),
  space: SpaceSchema.optional().describe("Everything the brand customises in the space it paid for: placed objects, screens, interior hotspots, atmosphere, custom 3D model."),
  /** FLAGS lane: the rooftop flag (colour + transparent logo + short text); missing = brand colour + logo/initial */
  flag: FlagSchema.optional().describe("The brand's rooftop flag on the city map: colour, transparent logo, short banner text"),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Clickable mainframe hotspot, in room-canvas coordinates (see room-template.ts). */
export const MainframeSchema = z.object({
  x: z.number().min(0).max(512),
  y: z.number().min(0).max(512),
  w: z.number().min(24).max(256),
  h: z.number().min(24).max(256),
});
export type Mainframe = z.infer<typeof MainframeSchema>;
