import { errorResponse, getCurrentUser } from "@/lib/auth";
import { roomLaunchInfo } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET: a room's launches, updates timeline, follower count and the viewer's follow state (public). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    return Response.json(await roomLaunchInfo(slug, await getCurrentUser()));
  } catch (e) {
    return errorResponse(e);
  }
}
