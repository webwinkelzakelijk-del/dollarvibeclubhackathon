import { errorResponse, requireUser } from "@/lib/auth";
import { postUpdate } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** POST {title, body?, url?, kind?: update|launch|milestone, launchId?, roomSlug?}: post an update to your room's followers. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const update = await postUpdate(await requireUser(), body, typeof body.roomSlug === "string" ? body.roomSlug : null);
    return Response.json({ update }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
