import { projectCover } from "@/features/showcase/server/service";
import { handle } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: a project's cover image (WebP). URLs carry ?v=<hash>, so it's cached immutably. */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params;
    const c = await projectCover(id);
    if (!c) return new Response("Not found", { status: 404 });
    const v = new URL(req.url).searchParams.get("v");
    return new Response(new Uint8Array(c.data), {
      headers: {
        "Content-Type": c.type,
        "Content-Length": String(c.data.length),
        "Cache-Control": v === c.hash ? "public, max-age=31536000, immutable" : "public, max-age=60",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  });
}
