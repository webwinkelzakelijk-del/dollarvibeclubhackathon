import { errorResponse, requireUser } from "@/lib/auth";
import { attendees } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET: attendee list + simulated ticket revenue (room owner or admin). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await attendees(await requireUser(), id));
  } catch (e) {
    return errorResponse(e);
  }
}
