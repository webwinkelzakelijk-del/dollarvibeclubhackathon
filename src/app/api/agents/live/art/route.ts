import { ownerFromShare } from "@/features/agents/server/live";
import { listVersionsForOwner } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** GET /api/agents/live/art?token=&v= — the draft art for a share-link holder (only that owner's versions, only while the link is valid). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const owner = await ownerFromShare(url.searchParams.get("token"));
  const nf = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!owner) return nf();
  const v = (await listVersionsForOwner(owner.id)).find((x) => x.id === url.searchParams.get("v"));
  if (!v) return nf();
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  if (v.artKind === "png" && v.artPng) return new Response(new Uint8Array(v.artPng), { headers: { ...headers, "Content-Type": "image/png" } });
  // sanitized SVG, served as an image with a script-free CSP (rendered only via <img>)
  return new Response(v.artSvg ?? "", { headers: { ...headers, "Content-Type": "image/svg+xml", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:" } });
}
