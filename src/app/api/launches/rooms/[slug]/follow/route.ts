import { errorResponse, requireUser } from "@/lib/auth";
import { setFollow } from "@/features/launches/server";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    return Response.json(await setFollow(await requireUser(), slug, true));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    return Response.json(await setFollow(await requireUser(), slug, false));
  } catch (e) {
    return errorResponse(e);
  }
}
