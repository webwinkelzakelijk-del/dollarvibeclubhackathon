import { errorResponse, HttpError } from "@/lib/auth";
import { buildingPreviewPng, type PreviewSpec } from "@/features/city/server/building";

export const dynamic = "force-dynamic";

/**
 * GET /api/city/preview?spec=<base64url JSON {name, category?, brand?, building?, netVotes?}>&day=0|1
 * Public PNG of a building on a street plot (server-rendered with resvg). Used by MCP design_building.
 */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const raw = sp.get("spec");
    if (!raw || raw.length > 4000) throw new HttpError(400, "spec is required");
    let spec: PreviewSpec;
    try {
      spec = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    } catch {
      throw new HttpError(400, "spec must be base64url JSON");
    }
    if (typeof spec?.name !== "string") throw new HttpError(400, "spec.name is required");
    const png = await buildingPreviewPng({ ...spec, brand: spec.brand ? { ...spec.brand, logo: undefined } : undefined }, sp.get("day") === "0" ? 0 : 1);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
  } catch (e) {
    return errorResponse(e);
  }
}
