import { readJson, withApiUser } from "@/lib/mcp/rest";
import { getExtras, setHours } from "@/features/agents/server/extras";

export const dynamic = "force-dynamic";

/** GET /api/v1/hours — the working copy (what will be in the next draft) + what is live. */
export async function GET(req: Request) {
  return withApiUser(req, async (user) => {
    const e = await getExtras(user);
    return Response.json({ hours: e.hours, live: e.live.hours, unsavedChanges: e.dirty });
  });
}

/** PUT /api/v1/hours — { "hours": ... } replaces the working copy. Then POST /api/v1/profile/save (reviewed before it goes live). */
export async function PUT(req: Request) {
  return withApiUser(req, async (user) => {
    const b = await readJson(req);
    const e = await setHours(user, "hours" in b ? b.hours : b);
    return Response.json({ hours: e.hours, unsavedChanges: e.dirty, next: "POST /api/v1/profile/save to save a private draft (add {\"submit\": true} once the owner agreed)." });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
