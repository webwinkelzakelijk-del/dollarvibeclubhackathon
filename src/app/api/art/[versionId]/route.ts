import { getCurrentUser, getUserFromBearer } from "@/lib/auth";
import { getVersionForViewer } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/**
 * Room art for a version. Public if it is the room's approved version;
 * otherwise only the owner or an admin (session cookie or Bearer) can see the draft.
 * Always render with <img src>, never inline — the CSP below blocks scripts regardless.
 */
export async function GET(req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  const viewer = (await getCurrentUser()) ?? (await getUserFromBearer(req));
  const row = await getVersionForViewer(versionId, viewer);
  if (!row) return new Response("Not found", { status: 404 });
  const { version } = row;
  const isPublic = row.room.approvedVersionId === version.id;
  const headers: Record<string, string> = {
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": isPublic ? "public, max-age=300" : "private, no-store",
  };
  if (version.artKind === "png" && version.artPng) {
    return new Response(new Uint8Array(version.artPng), { headers: { ...headers, "Content-Type": "image/png" } });
  }
  return new Response(version.artSvg ?? "", { headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" } });
}
