import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { revokeApiKey } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** DELETE /api/keys/:id — revoke one of your keys. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    if (!(await revokeApiKey(user, id))) throw new HttpError(404, "Key not found");
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
