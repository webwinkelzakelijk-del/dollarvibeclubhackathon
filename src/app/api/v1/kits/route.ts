import { KIT_SAMPLE_NAMES, listKits, suggestKit, type KitId } from "@/lib/room-kits";
import { cors } from "@/lib/mcp/rest";
import { getOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/kits[?category=Coffee] — ready-made branded room kits (public).
 * Create a room with POST /api/v1/drafts { kit, profile } (profile.brand colours it).
 */
export async function GET(req: Request) {
  const origin = getOrigin(req);
  const category = new URL(req.url).searchParams.get("category") ?? undefined;
  const kits = listKits().map((k) => {
    const s = KIT_SAMPLE_NAMES[k.id as KitId];
    const q = new URLSearchParams({ name: s.name, category: s.category });
    return { ...k, previewPng: `${origin}/api/v1/kits/${k.id}/preview.png?${q}` };
  });
  return cors(
    Response.json({
      kits,
      suggested: category ? suggestKit(category) : null,
      usage: `POST ${origin}/api/v1/drafts with {"kit": "<id>", "profile": {..., "brand": {"primary": "#RRGGBB"}}} and Authorization: Bearer vt_live_...`,
      previewParams: "preview.png?primary=%23RRGGBB&accent=%23RRGGBB&name=...&category=...&size=64..512&bg=dark",
    }),
  );
}

export { OPTIONS } from "@/lib/mcp/rest";
