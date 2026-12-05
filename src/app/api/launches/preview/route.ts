import { errorResponse, requireAdmin } from "@/lib/auth";
import { previewFireworks } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** POST {slug?}: admin-only stage control - every viewer sees fireworks over that room (or Tribe Center). */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => ({}))) as { slug?: string };
    return Response.json(await previewFireworks(admin, body.slug ?? null));
  } catch (e) {
    return errorResponse(e);
  }
}
