import { shareMilestone } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: share a milestone with followers (Lane G room update, kind "milestone"). */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params;
    return Response.json(await shareMilestone(await requireActor(req), id));
  });
}
