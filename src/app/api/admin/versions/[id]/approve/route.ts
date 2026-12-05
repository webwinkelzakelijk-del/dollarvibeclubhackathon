import { z } from "zod";
import { errorResponse, HttpError, requireAdmin } from "@/lib/auth";
import { approveVersion, openSlots } from "@/lib/rooms";
import { toRoomDTO, toVersionDTO } from "@/components/dashboard/dto";

export const dynamic = "force-dynamic";

const ApproveSchema = z.object({ slot: z.tuple([z.number().int(), z.number().int()]).optional() });

/**
 * POST /api/admin/versions/:id/approve { slot?: [x, y] }
 * New rooms are placed at `slot` (or the first open slot when omitted); edits of a placed room keep their spot.
 * A slot that is no longer open is a 409 — we never silently place a room somewhere the admin didn't pick.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;
    const text = await req.text();
    let raw: unknown = {};
    if (text.trim()) {
      try {
        raw = JSON.parse(text);
      } catch {
        throw new HttpError(400, "Body must be JSON: { slot?: [x, y] }");
      }
    }
    const { slot } = ApproveSchema.parse(raw ?? {});
    if (slot) {
      const open = await openSlots();
      if (!open.some(([x, y]) => x === slot[0] && y === slot[1])) throw new HttpError(409, `Plot (${slot[0]}, ${slot[1]}) is no longer open — pick another`);
    }
    const { room, version } = await approveVersion(admin, id, slot);
    return Response.json({ room: toRoomDTO(room), version: toVersionDTO(version) });
  } catch (e) {
    return errorResponse(e);
  }
}
