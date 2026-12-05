import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { BUILDING_STYLES, ROOFTOPS } from "@/lib/profile";
import { currentBuilding, saveBuildingDraft } from "@/features/city/server/building";

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** MCP tools contributed by: Lane K - city mode. Lane A's MCP server registers these. */
export const tools: McpToolExtension[] = [
  {
    name: "design_building",
    description:
      "Design the brand's BUILDING on the Vibe Tribe city map (the exterior; the room art is its interior). " +
      "Saves a new PRIVATE DRAFT (copies the current room art + profile, swaps in profile.building) that goes through admin approval like any edit; pass submit:true to submit it right away. " +
      "Spec (same as profile.building in get_room_brief): style = glass-tower (tech/finance) | office (agency/law/services) | brick-loft (creative/maker) | storefront (retail/food/beauty) | studio (media/creator) | landmark (community/culture); " +
      "floors 1-6 (every 10 net votes adds a floor on top); facade = the building's LED/brand light colour (defaults to brand.primary); accent = canopy/trim (defaults to brand.accent); " +
      "signText ≤ 24 chars on the holographic sign (defaults to the business name); rooftop = flat (landing pad) | garden | terrace | antenna (spire) | billboard (holo board) | dome (glass dome); logoOnFacade shows brand.logo on the facade. " +
      "Returns a previewUrl (PNG, day; add &day=0 for night).",
    inputShape: {
      style: z.enum(BUILDING_STYLES),
      floors: z.number().int().min(1).max(6),
      facade: HEX.optional(),
      accent: HEX.optional(),
      signText: z.string().min(1).max(24).optional(),
      rooftop: z.enum(ROOFTOPS).optional(),
      logoOnFacade: z.boolean().optional(),
      submit: z.boolean().optional().describe("Also submit the draft for admin review"),
    },
    handler: async ({ user, origin }, args) => {
      const { submit, ...building } = args as Record<string, unknown> & { submit?: boolean };
      const saved = await saveBuildingDraft(user, { building: { rooftop: "flat", logoOnFacade: true, ...building }, submit: submit === true });
      const { profile } = await currentBuilding(user);
      const spec = Buffer.from(JSON.stringify({ name: profile.name, category: profile.category, brand: { primary: profile.brand?.primary, accent: profile.brand?.accent }, building: saved.building })).toString("base64url");
      return {
        ok: true,
        draft: { versionId: saved.versionId, version: saved.version, status: saved.status },
        building: saved.building,
        previewUrl: `${origin}/api/city/preview?spec=${spec}`,
        designer: `${origin}/dashboard/building`,
        next: saved.status === "submitted" ? "Submitted for admin review." : "Private draft saved. Submit it for review with submit_for_review (or design_building with submit:true).",
      };
    },
  },
];
