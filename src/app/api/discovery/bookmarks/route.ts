import { errorResponse, getCurrentUser, HttpError, requireUser } from "@/lib/auth";
import { listBookmarkSlugs, setBookmark } from "@/features/discovery/collections";

export const dynamic = "force-dynamic";

/** GET -> { slugs } (empty for guests). POST { slug } bookmarks, DELETE ?slug= removes. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    return Response.json({ signedIn: Boolean(user), slugs: user ? await listBookmarkSlugs(user) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = (await req.json().catch(() => ({}))) as { slug?: unknown };
    if (typeof body.slug !== "string") throw new HttpError(400, "slug required");
    return Response.json({ slugs: await setBookmark(user, body.slug, true) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser();
    const slug = new URL(req.url).searchParams.get("slug");
    if (!slug) throw new HttpError(400, "slug required");
    return Response.json({ slugs: await setBookmark(user, slug, false) });
  } catch (e) {
    return errorResponse(e);
  }
}
