import { saveSpaceDraft, spaceErrorResponse, spaceUser } from "@/features/space/server/space";

export const dynamic = "force-dynamic";

/** POST {space?, submit?}: save the space as a NEW private room draft (admin approval like every edit). */
export async function POST(req: Request) {
  try {
    const user = await spaceUser(req);
    const body = ((await req.json().catch(() => ({}))) ?? {}) as { space?: unknown; submit?: unknown };
    return Response.json(await saveSpaceDraft(user, { space: body.space, submit: body.submit === true }), { status: 201 });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}
