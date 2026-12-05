import { getCurrentUser, getUserFromBearer } from "@/lib/auth";
import { getVersionForViewer } from "@/lib/rooms";
import { artHashOf, getThumb, THUMB_WIDTHS, type ThumbWidth } from "@/lib/art";

export const dynamic = "force-dynamic";

/**
 * Room art for a version. Public if it is the room's approved version;
 * otherwise only the owner or an admin (session cookie or Bearer) can see the draft.
 * Always render with <img src>, never inline — the CSP below blocks scripts regardless.
 *
 *  ?w=128|256|512  -> cached PNG thumbnail (level of detail for the zoomed-out map)
 *  ?h=<artHash>    -> when it matches, the response is cached forever (immutable)
 */
export async function GET(req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  const url = new URL(req.url);
  const viewer = (await getCurrentUser()) ?? (await getUserFromBearer(req));
  const row = await getVersionForViewer(versionId, viewer);
  if (!row) return new Response("Not found", { status: 404 });
  const { version } = row;
  const isPublic = row.room.approvedVersionId === version.id;
  const hash = version.artHash ?? artHashOf(version);
  const immutable = isPublic && url.searchParams.get("h") === hash;
  const headers: Record<string, string> = {
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
    "X-Content-Type-Options": "nosniff",
    ETag: `"${hash}"`,
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : isPublic ? "public, max-age=300" : "private, no-store",
  };

  const w = Number(url.searchParams.get("w"));
  if (w) {
    if (!(THUMB_WIDTHS as readonly number[]).includes(w)) return new Response("Bad width", { status: 400 });
    const png = await getThumb(version, w as ThumbWidth);
    return new Response(new Uint8Array(png), { headers: { ...headers, ETag: `"${hash}-${w}"`, "Content-Type": "image/png" } });
  }
  if (req.headers.get("if-none-match") === `"${hash}"`) return new Response(null, { status: 304, headers });
  if (version.artKind === "png" && version.artPng) {
    return new Response(new Uint8Array(version.artPng), { headers: { ...headers, "Content-Type": "image/png" } });
  }
  return new Response(version.artSvg ?? "", { headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" } });
}
