import { HttpError } from "@/lib/auth";
import { summarizeVersion } from "@/lib/mcp/agent-service";
import { decodeApiPng, readJson, withApiUser } from "@/lib/mcp/rest";
import { createDraft, listVersionsForOwner } from "@/lib/rooms";
import { ProfileSchema } from "@/lib/profile";
import { getKit, KIT_IDS, renderKit, suggestKit } from "@/lib/room-kits";
import { getBrandImport } from "@/lib/brand-import/service";

export const dynamic = "force-dynamic";

/** GET /api/v1/drafts — every version of your room, newest first. */
export async function GET(req: Request) {
  return withApiUser(req, async (user, origin) => {
    const versions = await listVersionsForOwner(user.id);
    return Response.json({ drafts: versions.map((v) => summarizeVersion(v, origin)) });
  });
}

/**
 * POST /api/v1/drafts — create a private draft.
 *   { profile, mainframe, svg }        SVG on the 512x512 template
 *   { profile, mainframe, pngBase64 }  transparent 512x512 PNG
 *   { kit, profile }                   a ready-made branded room kit (GET /api/v1/kits); mainframe is set for you
 *   + importId (from POST /api/v1/brand-import) fills brand logo/colours, building and kit you leave out
 */
export async function POST(req: Request) {
  return withApiUser(req, async (user, origin) => {
    const body = await readJson(req);
    const imp = typeof body.importId === "string" ? await getBrandImport(user, body.importId) : null;
    if (typeof body.importId === "string" && !imp) throw new HttpError(404, `No brand import ${body.importId} on this account in the last 24 h.`);
    if (imp && body.profile && typeof body.profile === "object") {
      const p = body.profile as Record<string, unknown> & { brand?: Record<string, unknown> };
      body.profile = { ...p, brand: { ...imp.brand, ...(p.brand ?? {}), logo: p.brand?.logo ?? imp.brand.logo }, building: p.building ?? imp.building, website: p.website ?? imp.profile.website };
      if (!body.kit && !body.svg && !body.pngBase64) body.kit = imp.kit;
    }
    if (typeof body.kit === "string" && !body.svg && !body.pngBase64) {
      const kitId = body.kit === "auto" ? suggestKit((body.profile as { category?: string } | undefined)?.category) : body.kit;
      if (!getKit(kitId)) throw new HttpError(400, `Unknown kit "${body.kit}". Available: ${KIT_IDS.join(", ")} (or "auto").`);
      const profile = ProfileSchema.parse(body.profile);
      const { svg, mainframe } = renderKit(kitId, profile.brand ?? null, { name: profile.name, category: profile.category });
      const { room, version } = await createDraft(user, { source: "api", profile, mainframe, art: { kind: "svg", svg } });
      return Response.json(
        {
          draft: summarizeVersion(version, origin),
          kit: kitId,
          room: { slug: room.slug },
          next: `Preview it at GET /api/v1/drafts/${version.id}/preview.png, then POST /api/v1/drafts/${version.id}/submit when the owner is happy.`,
        },
        { status: 201 },
      );
    }
    let art: { kind: "svg"; svg: string } | { kind: "png"; png: Buffer };
    if (typeof body.svg === "string" && body.svg.trim()) art = { kind: "svg", svg: body.svg };
    else if (typeof body.pngBase64 === "string" && body.pngBase64.trim()) art = { kind: "png", png: decodeApiPng(body.pngBase64) };
    else throw new HttpError(400, "Send the room art as \"svg\" (string) or \"pngBase64\" (transparent 512x512 PNG), or pick a ready-made kit with {\"kit\": \"office\", \"profile\": {...}}. See GET /api/v1/template and GET /api/v1/kits.");
    const { room, version } = await createDraft(user, { source: "api", profile: body.profile, mainframe: body.mainframe, art });
    return Response.json(
      {
        draft: summarizeVersion(version, origin),
        room: { slug: room.slug },
        next: `Preview it at GET /api/v1/drafts/${version.id}/preview.png, then POST /api/v1/drafts/${version.id}/submit when the owner is happy.`,
      },
      { status: 201 },
    );
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
