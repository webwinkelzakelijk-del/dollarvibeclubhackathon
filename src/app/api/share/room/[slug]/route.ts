import { roomHeroPng } from "@/features/share/server/images";

export const dynamic = "force-dynamic";

/** Transparent PNG of a live room standing on its slab (used by the printable poster). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const res = await roomHeroPng(decodeURIComponent(slug).replace(/\.png$/i, "").toLowerCase());
    if (!res) return new Response("Room not found", { status: 404 });
    return new Response(new Uint8Array(res.png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Share-Cache": res.hit ? "hit" : "miss" },
    });
  } catch (e) {
    console.error("[share] hero failed", e);
    return new Response("Render failed", { status: 500 });
  }
}
