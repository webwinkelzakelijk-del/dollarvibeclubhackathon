import { readMedia } from "@/features/space/server/media";

export const dynamic = "force-dynamic";

/** Public, immutable: an uploaded space image (WebP) or model (.glb). Ids are random and content never changes. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await readMedia(id);
  if (!row) return new Response("Not found", { status: 404 });
  const etag = `"${row.sha256.slice(0, 32)}"`;
  const headers = {
    "Content-Type": row.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(row.bytes), { headers });
}
