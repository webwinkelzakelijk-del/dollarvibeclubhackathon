import { errorResponse, requireUser } from "@/lib/auth";
import { setRsvp } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** POST: RSVP (I'm going). DELETE: cancel RSVP. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await setRsvp(await requireUser(), id, true));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await setRsvp(await requireUser(), id, false));
  } catch (e) {
    return errorResponse(e);
  }
}
