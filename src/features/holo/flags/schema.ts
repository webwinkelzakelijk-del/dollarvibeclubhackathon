import { z } from "zod";

/**
 * FLAGS — the `profile.flag` contract (MCP set_brand_flag, POST /api/flags, the dashboard Flag panel).
 * Part of the room profile, so a flag change is a normal room-version draft: private until an admin approves it,
 * visitors keep seeing the last approved flag. Missing field = the default flag (brand colour + logo / initial).
 */
export const FLAG_TEXT_MAX = 18;
export const FLAG_LOGO_MAX = 160_000; // data URI chars (~120 KB file); the editor downsizes PNGs to <= 512 px

export const FlagSchema = z.object({
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a #RRGGBB hex colour")
    .describe("Flag cloth colour #RRGGBB. Brief palette colours pass as-is; any other colour is softened into the city palette (saturation <= 55%, lightness 20-80%)."),
  logo: z
    .union([
      z.literal("brand"),
      z.literal("none"),
      z
        .string()
        .max(FLAG_LOGO_MAX)
        .regex(/^data:image\/(png|svg\+xml|webp);base64,/, "Logo must be a data:image/png|svg+xml|webp;base64 URI"),
    ])
    .default("brand")
    .describe('"brand" = the brand kit logo (or the brand initial), "none" = plain flag, or a transparent PNG / SVG / WebP as a base64 data URI (PNG must have transparency)'),
  text: z.string().max(FLAG_TEXT_MAX).optional().describe(`Optional short banner text under the logo (max ${FLAG_TEXT_MAX} chars)`),
  backing: z
    .enum(["auto", "disc", "none"])
    .default("auto")
    .describe('"auto" adds a soft cream / canvas disc behind the logo when it lacks contrast on the flag colour'),
});
export type Flag = z.infer<typeof FlagSchema>;
