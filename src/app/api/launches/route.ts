import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { scheduleLaunch, worldLaunches } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET: upcoming + live launches across the world (public). Lazily seeds the demo launches. */
export async function GET() {
  try {
    return Response.json(await worldLaunches(await getCurrentUser()));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {title, description?, startsAt, durationMinutes?, url?, roomSlug?}: schedule a launch for your live room. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = (await req.json()) as Record<string, unknown>;
    const launch = await scheduleLaunch(user, body, typeof body.roomSlug === "string" ? body.roomSlug : null);
    return Response.json({ launch }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
