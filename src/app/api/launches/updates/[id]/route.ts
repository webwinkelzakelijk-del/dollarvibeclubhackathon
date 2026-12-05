import { errorResponse, requireUser } from "@/lib/auth";
import { deleteUpdate } from "@/features/launches/server";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await deleteUpdate(await requireUser(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
