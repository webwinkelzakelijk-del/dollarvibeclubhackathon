import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { createCollection, listMyCollections } from "@/features/discovery/collections";

export const dynamic = "force-dynamic";

/** GET -> my collections (empty for guests). POST { name, description?, slugs? } -> new public collection. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    return Response.json({ signedIn: Boolean(user), collections: user ? await listMyCollections(user) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const collection = await createCollection(user, await req.json().catch(() => ({})));
    return Response.json({ collection, url: `/c/${collection.id}` }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
