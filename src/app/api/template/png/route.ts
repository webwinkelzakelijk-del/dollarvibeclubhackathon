import { Resvg } from "@resvg/resvg-js";
import { templateSvg } from "../template-svg";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let cached: Uint8Array | null = null;

/** GET /api/template/png — the same template as a transparent 512x512 RGBA PNG (rendered with resvg). */
export function GET(req: Request) {
  cached ??= new Uint8Array(new Resvg(templateSvg(), { fitTo: { mode: "original" }, font: { loadSystemFonts: false } }).render().asPng());
  const download = new URL(req.url).searchParams.has("download");
  return new Response(cached as BodyInit, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600",
      ...(download ? { "Content-Disposition": 'attachment; filename="vibe-tribe-room-template.png"' } : {}),
    },
  });
}
