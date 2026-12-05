import { getShareRoom } from "@/features/share/server/data";
import { EMBED_CSP, embedHtml, notFoundHtml } from "@/features/share/server/embed-html";
import { originFrom } from "@/features/share/server/origin";

export const dynamic = "force-dynamic";

/**
 * Embeddable room card. A route handler (not a page) so this one route can be framed by any site
 * (CSP frame-ancestors *) without a global proxy, and stays a tiny self-contained document.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const room = await getShareRoom(decodeURIComponent(slug).toLowerCase());
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": EMBED_CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": room ? "public, max-age=120, stale-while-revalidate=600" : "public, max-age=30",
  };
  if (!room) return new Response(notFoundHtml(), { status: 404, headers });
  return new Response(embedHtml(room, originFrom(req.headers)), { headers });
}
