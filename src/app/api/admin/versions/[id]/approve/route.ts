import { z } from "zod";
import { errorResponse, requireAdmin } from "@/lib/auth";
import { approveVersion } from "@/lib/rooms";
import { toRoomDTO, toVersionDTO } from "@/components/dashboard/dto";

export const dynamic = "force-dynamic";

const ApproveSchema = z.object({ slot: z.tuple([z.number().int(), z.number().int()]).optional() });

/**
 * POST /api/admin/versions/:id/approve { slot?: [x, y] }
 * New rooms are placed at `slot` (or the first open slot); edits of a placed room keep their spot.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;
    const raw = await req.json().catch(() => ({}));
    const { slot } = ApproveSchema.parse(raw ?? {});
    const { room, version } = await approveVersion(admin, id, slot);
    return Response.json({ room: toRoomDTO(room), version: toVersionDTO(version) });
  } catch (e) {
    return errorResponse(e);
  }
}
