import { addMilestone } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: add a milestone {title, date: YYYY-MM-DD, body?, url?, share?: boolean}. */
export function POST(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req);
    return Response.json({ milestone: await addMilestone(await requireActor(req), body, roomParam(req, body), { share: body.share === true }) }, { status: 201 });
  });
}
