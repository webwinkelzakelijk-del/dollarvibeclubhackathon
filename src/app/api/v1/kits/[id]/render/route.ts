import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/auth";
import { BrandSchema } from "@/lib/profile";
import { getKit, renderKit } from "@/lib/room-kits";
import { cors } from "@/lib/mcp/rest";
import { clientKey, limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const Body = z.object({
  brand: BrandSchema.partial().optional(),
  name: z.string().max(60).default(""),
  category: z.string().max(40).optional(),
});

/**
 * POST /api/v1/kits/:id/render { brand?, name, category? } -> { svg, mainframe }
 * Public live-preview endpoint (used by /dashboard/kits). Nothing is saved.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    // SECURITY (lane S): public + CPU-bound (resvg logo raster); throttle per client.
    limit("kit-render:" + clientKey(req), 90, 60_000);
    if (!getKit(id)) throw new HttpError(404, `Unknown kit "${id}"`);
    const body = Body.parse(await req.json().catch(() => ({})));
    const { svg, mainframe } = renderKit(id, body.brand ?? null, { name: body.name || "Your business", category: body.category });
    return cors(Response.json({ svg, mainframe }, { headers: { "Cache-Control": "no-store" } }));
  } catch (e) {
    return cors(errorResponse(e));
  }
}

export { OPTIONS } from "@/lib/mcp/rest";
