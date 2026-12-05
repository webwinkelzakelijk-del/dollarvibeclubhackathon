import { spaceErrorResponse, spaceUser, submitSpaceDraft } from "@/features/space/server/space";

export const dynamic = "force-dynamic";

/** POST {versionId}: submit a saved space draft for admin review. */
export async function POST(req: Request) {
  try {
    const user = await spaceUser(req);
    const body = ((await req.json().catch(() => ({}))) ?? {}) as { versionId?: unknown };
    if (typeof body.versionId !== "string") return Response.json({ error: "versionId required" }, { status: 400 });
    return Response.json(await submitSpaceDraft(user, body.versionId));
  } catch (e) {
    return spaceErrorResponse(e);
  }
}
