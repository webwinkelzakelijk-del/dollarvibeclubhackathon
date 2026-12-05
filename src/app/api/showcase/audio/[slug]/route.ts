import { audioBytes } from "@/features/showcase/server/service";
import { handle } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: the owner's audio introduction. Supports Range (seeking); immutable when ?v=<hash> matches. */
export function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handle(async () => {
    const { slug } = await params;
    const a = await audioBytes(slug);
    if (!a) return new Response("Not found", { status: 404 });
    const v = new URL(req.url).searchParams.get("v");
    const base = {
      "Content-Type": a.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": v === a.hash ? "public, max-age=31536000, immutable" : "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    };
    const total = a.data.length;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
    if (m && (m[1] || m[2])) {
      let start = m[1] ? Number(m[1]) : total - Number(m[2]);
      let end = m[1] && m[2] ? Number(m[2]) : total - 1;
      start = Math.max(0, start);
      end = Math.min(total - 1, end);
      if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${total}` } });
      const chunk = a.data.subarray(start, end + 1);
      return new Response(new Uint8Array(chunk), { status: 206, headers: { ...base, "Content-Length": String(chunk.length), "Content-Range": `bytes ${start}-${end}/${total}` } });
    }
    return new Response(new Uint8Array(a.data), { headers: { ...base, "Content-Length": String(total) } });
  });
}
