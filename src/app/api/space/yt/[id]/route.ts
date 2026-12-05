import { rateLimit, requesterKey } from "@/lib/business/server";
import { errorResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * YouTube thumbnail for a screen / video hotspot, proxied from the fixed host i.ytimg.com (the id is
 * validated, so this cannot be pointed anywhere else). Lets the 3D scene texture it (same-origin)
 * without loading any YouTube script; the video itself only loads after a click, in a modal.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!/^[\w-]{11}$/.test(id)) return new Response("Bad id", { status: 400 });
    rateLimit(`space:yt:${requesterKey(req)}`, 120, 60_000);
    const res = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return new Response("Not found", { status: 404 });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 512 * 1024) return new Response("Too large", { status: 502 });
    return new Response(buf, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
