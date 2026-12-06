import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { getFlagState, saveFlagDraft } from "@/features/holo/flags/server";
import { FLAG_BRIEF } from "@/features/holo/flags/palette";
import { FLAG_TEXT_MAX } from "@/features/holo/flags/schema";

/**
 * MCP tools contributed by: FLAGS (rooftop brand flags on the HOLO city map). Owner-only (the authenticated
 * user's own room). set_brand_flag creates a private room-version draft (admin approval like every edit).
 */
const PALETTE = FLAG_BRIEF.map((c) => `${c.label} ${c.hex}`).join(", ");

export const tools: McpToolExtension[] = [
  {
    name: "get_brand_flag",
    description:
      "Get the brand's rooftop FLAG on the city map: the approved flag visitors see, the latest version's flag + review status, and the colour swatches (brief palette + the brand colours). " +
      "A building without a flag shows the default: brand colour + the brand logo (or its initial).",
    inputShape: {},
    handler: async ({ user, origin }) => ({ ...(await getFlagState(user)), editor: `${origin}/dashboard/flag` }),
  },
  {
    name: "set_brand_flag",
    description:
      "Design the brand's rooftop FLAG (real cloth on the 3D city map): flag colour + a transparent logo centred at ~45% of the flag height + optional short banner text. " +
      `Colour: any #RRGGBB; brief palette colours pass as-is (${PALETTE}), other colours are softened into the city palette (saturation <= 55%, lightness 20-80%). ` +
      'logo: "brand" (brand kit logo or initial, default), "none" (plain flag), or a transparent PNG (32-1024 px, <= 120 KB, real transparent background) / SVG as a base64 data URI. ' +
      `text: optional, max ${FLAG_TEXT_MAX} chars. backing: "auto" adds a soft cream / canvas disc behind a low-contrast logo. ` +
      "Creates a PRIVATE draft (a new room version); submit: true sends it to admin review. Visitors keep seeing the last approved flag until then.",
    inputShape: {
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe("Flag colour #RRGGBB"),
      logo: z.string().max(170_000).optional().describe('"brand" | "none" | data:image/png;base64,... | data:image/svg+xml;base64,...'),
      text: z.string().max(FLAG_TEXT_MAX).optional(),
      backing: z.enum(["auto", "disc", "none"]).optional(),
      submit: z.boolean().optional().describe("true: submit the draft for admin review right away"),
    },
    handler: async ({ user, origin }, args) => {
      const flag = { color: args.color, logo: args.logo ?? "brand", text: args.text, backing: args.backing ?? "auto" };
      const out = await saveFlagDraft(user, flag, { submit: args.submit === true, source: "mcp" });
      return { ...out, editor: `${origin}/dashboard/flag` };
    },
  },
];
