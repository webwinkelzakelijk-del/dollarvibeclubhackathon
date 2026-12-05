import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { deleteCollection, getPublicCollection, updateCollection } from "@/features/discovery/collections";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Public read of a collection (live rooms only). PATCH { name?, description? } / DELETE by the owner. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const c = await getPublicCollection(id, await getCurrentUser());
    if (!c) return Response.json({ error: "Collection not found" }, { status: 404 });
    return Response.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    await updateCollection(await requireUser(), id, await req.json().catch(() => ({})));
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    await deleteCollection(await requireUser(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
