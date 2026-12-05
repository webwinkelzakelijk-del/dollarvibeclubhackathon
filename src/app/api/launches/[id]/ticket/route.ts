import { errorResponse, requireUser } from "@/lib/auth";
import { buyTicket } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** POST: simulated checkout for a ticketed event (no card is charged). Idempotent: returns your existing ticket. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json({ ticket: await buyTicket(await requireUser(), id) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
