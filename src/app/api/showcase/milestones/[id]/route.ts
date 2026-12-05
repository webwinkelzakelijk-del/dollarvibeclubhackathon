import { deleteMilestone, updateMilestone } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    return Response.json({ milestone: await updateMilestone(await requireActor(req), id, await jsonBody(req)) });
  });
}

export function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await deleteMilestone(await requireActor(req), id);
    return Response.json({ ok: true });
  });
}
