import { templateSvg } from "../template-svg";

export const dynamic = "force-dynamic";

/** GET /api/template/svg — the empty 512x512 room footprint (transparent), to draw on top of. */
export function GET(req: Request) {
  const download = new URL(req.url).searchParams.has("download");
  return new Response(templateSvg(), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      ...(download ? { "Content-Disposition": 'attachment; filename="vibe-tribe-room-template.svg"' } : {}),
    },
  });
}
