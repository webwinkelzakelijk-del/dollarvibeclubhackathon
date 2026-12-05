import { deleteProject, updateProject } from "@/features/showcase/server/service";
import { originOf, requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    return Response.json({ project: await updateProject(await requireActor(req), id, await jsonBody(req), originOf(req)) });
  });
}

export function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await deleteProject(await requireActor(req), id);
    return Response.json({ ok: true });
  });
}
