import { editorState } from "@/features/space/server/state";
import { putWorking, spaceErrorResponse, spaceUser } from "@/features/space/server/space";

export const dynamic = "force-dynamic";

/** GET: my space (working copy), plan limits, status, profile summary, media. Owner only (session or Bearer). */
export async function GET(req: Request) {
  try {
    return Response.json(await editorState(await spaceUser(req)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}

/** PUT {space}: replace the working copy (validated, plan-limited). Not visible to visitors until saved as a draft and approved. */
export async function PUT(req: Request) {
  try {
    const user = await spaceUser(req);
    const body = (await req.json().catch(() => null)) as { space?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "JSON body {space} required" }, { status: 400 });
    return Response.json({ space: await putWorking(user, body.space) });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}
