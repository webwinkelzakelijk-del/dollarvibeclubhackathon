import { HttpError } from "@/lib/auth";
import { decideTestimonial, deleteTestimonial, updateTestimonial } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Owner: {status: "approved" | "rejected"} to moderate a visitor testimonial, or edit fields of an
 * owner-curated one. Session only: agents (Bearer tokens) cannot approve visitor testimonials.
 */
export function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    const body = await jsonBody(req, 8 * 1024);
    if (body.status !== undefined) {
      if (/^Bearer\s+/i.test(req.headers.get("authorization") ?? "")) throw new HttpError(403, "Approving testimonials is done by the owner in the dashboard, not by agents.");
      if (body.status !== "approved" && body.status !== "rejected") throw new HttpError(400, "status must be approved or rejected");
      return Response.json({ testimonial: await decideTestimonial(await requireActor(req), id, body.status) });
    }
    return Response.json({ testimonial: await updateTestimonial(await requireActor(req), id, body) });
  });
}

export function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await deleteTestimonial(await requireActor(req), id);
    return Response.json({ ok: true });
  });
}
