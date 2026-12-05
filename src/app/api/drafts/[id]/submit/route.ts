import { errorResponse, requireUser } from "@/lib/auth";
import { submitDraft } from "@/lib/rooms";
import { toVersionDTO } from "@/components/dashboard/dto";

export const dynamic = "force-dynamic";

/** POST /api/drafts/:id/submit — send a draft (or a sent-back version) to the admin review queue. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const version = await submitDraft(user, id);
    return Response.json({ version: toVersionDTO(version) });
  } catch (e) {
    return errorResponse(e);
  }
}
