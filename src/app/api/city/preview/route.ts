import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/auth";
import { BrandSchema, BuildingSchema } from "@/lib/profile";
import { clientKey, limit } from "@/lib/rate-limit";
import { buildingPreviewPng, type PreviewSpec } from "@/features/city/server/building";

export const dynamic = "force-dynamic";

/**
 * SECURITY (lane S): the spec arrives as raw JSON from an unauthenticated URL and its strings are
 * interpolated into SVG markup that resvg renders. An unvalidated `facade` such as
 * `#fff"/><image href="/dev/zero"/>` injected an element that made resvg read local files (DoS or
 * an image off the server's disk in the public PNG). Validate with the profile schemas (hex
 * colours, enum style/rooftop, length caps); the logo is never accepted here.
 */
const Spec = z.object({
  name: z.string().min(1).max(60),
  category: z.string().max(40).optional(),
  brand: BrandSchema.omit({ logo: true }).partial().optional(),
  building: BuildingSchema.partial().optional(),
  netVotes: z.number().int().min(-1000).max(100000).optional(),
});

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
    limit("city-preview:" + clientKey(req), 120, 60_000); // public resvg render
    const parsed = Spec.safeParse(spec);
    if (!parsed.success) throw new HttpError(400, `Invalid spec: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`);
    const png = await buildingPreviewPng(parsed.data as PreviewSpec, sp.get("day") === "0" ? 0 : 1);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
  } catch (e) {
    return errorResponse(e);
  }
}
