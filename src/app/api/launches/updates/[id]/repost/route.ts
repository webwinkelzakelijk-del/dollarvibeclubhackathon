import { errorResponse, requireUser } from "@/lib/auth";
import { setRepost } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** POST: repost a friend's update (it reaches your own room's followers). DELETE: undo. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await setRepost(await requireUser(), id, true));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await setRepost(await requireUser(), id, false));
  } catch (e) {
    return errorResponse(e);
  }
}
