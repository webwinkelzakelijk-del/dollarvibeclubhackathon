import { addTestimonial } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: add a curated testimonial {name, role?, company?, quote, rating?} (published immediately). */
export function POST(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req, 8 * 1024);
    return Response.json({ testimonial: await addTestimonial(await requireActor(req), body, roomParam(req, body)) }, { status: 201 });
  });
}
