import { addProject } from "@/features/showcase/server/service";
import { originOf, requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: add a featured project {title, summary?, url, repoUrl?, stack?[]}. */
export function POST(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req);
    return Response.json({ project: await addProject(await requireActor(req), body, roomParam(req, body), originOf(req)) }, { status: 201 });
  });
}
