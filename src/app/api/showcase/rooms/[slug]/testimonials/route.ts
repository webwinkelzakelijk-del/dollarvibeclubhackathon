import { submitTestimonial } from "@/features/showcase/server/service";
import { actor } from "@/features/showcase/server/rooms";
import { clientIp, handle, jsonBody } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: a visitor submits a testimonial. It stays pending until the owner approves it. Rate-limited. */
export function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handle(async () => {
    const { slug } = await params;
    const body = await jsonBody(req, 8 * 1024);
    const r = await submitTestimonial(slug, body, { viewer: await actor(req), ip: clientIp(req), ua: req.headers.get("user-agent") ?? "" });
    return Response.json({ ...r, message: "Thanks! The owner reviews testimonials before they appear." }, { status: 202 });
  });
}
