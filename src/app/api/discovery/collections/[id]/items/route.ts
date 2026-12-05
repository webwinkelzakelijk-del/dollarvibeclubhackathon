import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { addItems, removeItem } from "@/features/discovery/collections";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST { slug } or { slugs: [] } adds rooms; DELETE ?slug= removes one. Owner only. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { slug?: unknown; slugs?: unknown };
    const slugs = Array.isArray(body.slugs) ? body.slugs.filter((s): s is string => typeof s === "string") : typeof body.slug === "string" ? [body.slug] : [];
    if (!slugs.length) throw new HttpError(400, "slug required");
    return Response.json({ slugs: await addItems(await requireUser(), id, slugs) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const slug = new URL(req.url).searchParams.get("slug");
    if (!slug) throw new HttpError(400, "slug required");
    return Response.json({ slugs: await removeItem(await requireUser(), id, slug) });
  } catch (e) {
    return errorResponse(e);
  }
}
