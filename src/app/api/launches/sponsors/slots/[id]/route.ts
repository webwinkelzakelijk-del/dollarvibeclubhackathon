import { errorResponse, requireAdmin } from "@/lib/auth";
import { deleteSlot } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await deleteSlot(await requireAdmin(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
