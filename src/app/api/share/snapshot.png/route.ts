import { snapshotPng } from "@/features/share/server/images";
import { hostOf, originFrom } from "@/features/share/server/origin";

export const dynamic = "force-dynamic";

/**
 * GET /api/share/snapshot.png?cx=&cy=&zoom=&w=&h=
 *   cx, cy  world-space point at the centre of the view (src/lib/iso.ts coordinates)
 *   zoom    screen px per world unit
 *   w, h    viewport size in CSS px; output is up to 2x that, capped at 1600 px
 *   fit=1   ignore cx/cy/zoom and frame the whole world
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const num = (k: string) => {
    const v = u.searchParams.get(k);
    return v == null || v === "" ? undefined : Number(v);
  };
  try {
    const res = await snapshotPng(
      { cx: num("cx"), cy: num("cy"), zoom: num("zoom"), w: num("w"), h: num("h"), fit: u.searchParams.get("fit") === "1" },
      hostOf(originFrom(req.headers)),
    );
    return new Response(new Uint8Array(res.png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(res.png.length),
        "Content-Disposition": `inline; filename="vibetribe-snapshot.png"`,
        "Cache-Control": "public, max-age=3600",
        "X-Share-Cache": res.hit ? "hit" : "miss",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (e) {
    console.error("[share] snapshot failed", e);
    return new Response("Render failed", { status: 500 });
  }
}
