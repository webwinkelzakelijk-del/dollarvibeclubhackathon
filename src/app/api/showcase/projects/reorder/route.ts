import { reorderProjects } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: {ids: [...]} in the new order. */
export function POST(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req);
    return Response.json({ projects: await reorderProjects(await requireActor(req), body, roomParam(req, body)) });
  });
}
