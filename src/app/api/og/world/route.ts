import { worldOgPng } from "@/features/share/server/images";
import { hostOf, originFrom } from "@/features/share/server/origin";

export const dynamic = "force-dynamic";

/** 1200x630 Open Graph card of the whole world map (home page). Cached per world layout. */
export async function GET(req: Request) {
  try {
    const { png, hit } = await worldOgPng(hostOf(originFrom(req.headers)));
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(png.length),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Share-Cache": hit ? "hit" : "miss",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (e) {
    console.error("[share] og world failed", e);
    return new Response("Render failed", { status: 500 });
  }
}
