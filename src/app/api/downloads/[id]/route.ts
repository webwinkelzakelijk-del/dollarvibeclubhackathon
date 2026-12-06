import { getCurrentUser } from "@/lib/auth";
import { clientKey, isLimited, recordFailure } from "@/lib/rate-limit";
import { countDownload, getFileForDownload, isPublicFile } from "@/features/agents/server/files";

export const dynamic = "force-dynamic";

/**
 * GET /api/downloads/<file_id> — the ONLY place owner files are served from.
 * Public once the owner's APPROVED room version lists the file; owner + admins always (drafts stay private).
 * Always an attachment with the sniffed type, nosniff and a sandboxing CSP: nothing is rendered or executed
 * in our origin. Counts one download per client per file per 10 minutes (owner/admin previews don't count).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await getFileForDownload(id);
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  if (!f) return notFound();
  const viewer = await getCurrentUser().catch(() => null);
  const privileged = !!viewer && (viewer.id === f.ownerId || viewer.role === "admin");
  const isPublic = await isPublicFile(f.ownerId, f.id);
  if (!isPublic && !privileged) return notFound();
  if (isPublic && !privileged) {
    const key = `dl:${f.id}:${clientKey(req)}`;
    if (!isLimited(key, 1)) {
      recordFailure(key, 10 * 60_000);
      await countDownload(f.id);
    }
  }
  const name = f.filename;
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.size),
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Download-Options": "noopen",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": isPublic ? "public, max-age=300" : "private, no-store",
      ETag: `"${f.sha256.slice(0, 32)}"`,
    },
  });
}
