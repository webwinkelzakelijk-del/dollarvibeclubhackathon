import { z } from "zod";
import { errorResponse, requireAdmin } from "@/lib/auth";
import { requestChanges } from "@/lib/rooms";
import { toVersionDTO } from "@/components/dashboard/dto";

export const dynamic = "force-dynamic";

const NoteSchema = z.object({ note: z.string().trim().min(3, "Write a short note for the owner").max(1000) });

/** POST /api/admin/versions/:id/request-changes { note } — send a submission back to its owner. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;
    const { note } = NoteSchema.parse(await req.json().catch(() => ({})));
    const version = await requestChanges(admin, id, note);
    return Response.json({ version: toVersionDTO(version) });
  } catch (e) {
    return errorResponse(e);
  }
}
