import { roomOgPng } from "@/features/share/server/images";
import { hostOf, originFrom } from "@/features/share/server/origin";

export const dynamic = "force-dynamic";

/** 1200x630 Open Graph card for a live room. Rendered once per approved version, cached in Postgres. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const clean = decodeURIComponent(slug).replace(/\.png$/i, "").toLowerCase();
  try {
    const res = await roomOgPng(clean, hostOf(originFrom(req.headers)));
    if (!res) return new Response("Room not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
    return pngResponse(res.png, res.hit);
  } catch (e) {
    console.error("[share] og failed", e);
    return new Response("Render failed", { status: 500 });
  }
}

function pngResponse(png: Buffer, hit: boolean) {
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "X-Share-Cache": hit ? "hit" : "miss",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
