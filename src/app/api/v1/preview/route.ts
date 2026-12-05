import { HttpError } from "@/lib/auth";
import { MainframeSchema } from "@/lib/profile";
import { readJson, withApiUser } from "@/lib/mcp/rest";
import { renderRoomPreview } from "@/lib/render-preview";
import { sanitizeSvg, SvgRejected } from "@/lib/svg-sanitize";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/preview { svg, mainframe?, brand?: "#RRGGBB", title? } — dry-run render without saving.
 * Returns image/png (or JSON { warnings } with ?format=json).
 */
export async function POST(req: Request) {
  return withApiUser(req, async () => {
    const body = await readJson(req);
    if (typeof body.svg !== "string") throw new HttpError(400, "svg (string) is required");
    let svg: string;
    try {
      svg = sanitizeSvg(body.svg);
    } catch (e) {
      if (e instanceof SvgRejected) throw new HttpError(400, `SVG rejected: ${e.message}`);
      throw e;
    }
    const mainframe = body.mainframe != null ? MainframeSchema.parse(body.mainframe) : null;
    const pv = await renderRoomPreview({ art: { kind: "svg", svg }, mainframe, label: "DRY RUN", title: typeof body.title === "string" ? body.title : undefined, brand: typeof body.brand === "string" ? body.brand : undefined });
    if (new URL(req.url).searchParams.get("format") === "json") return Response.json({ warnings: pv.warnings, checks: pv.checks, pngBase64: pv.png.toString("base64") });
    return new Response(new Uint8Array(pv.png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Room-Checks": encodeURIComponent(JSON.stringify(pv.warnings)) } });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
