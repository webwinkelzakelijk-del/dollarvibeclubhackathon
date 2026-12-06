import { readJson, withApiUser } from "@/lib/mcp/rest";
import { getExtras, setDownloads } from "@/features/agents/server/extras";

export const dynamic = "force-dynamic";

/** GET /api/v1/downloads — the working copy (what will be in the next draft) + what is live. */
export async function GET(req: Request) {
  return withApiUser(req, async (user) => {
    const e = await getExtras(user);
    return Response.json({ downloads: e.downloads, live: e.live.downloads, unsavedChanges: e.dirty });
  });
}

/** PUT /api/v1/downloads — { "downloads": ... } replaces the working copy. Then POST /api/v1/profile/save (reviewed before it goes live). */
export async function PUT(req: Request) {
  return withApiUser(req, async (user) => {
    const b = await readJson(req);
    const e = await setDownloads(user, "downloads" in b ? b.downloads : b);
    return Response.json({ downloads: e.downloads, unsavedChanges: e.dirty, next: "POST /api/v1/profile/save to save a private draft (add {\"submit\": true} once the owner agreed)." });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
