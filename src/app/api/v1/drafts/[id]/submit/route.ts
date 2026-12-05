import { summarizeVersion } from "@/lib/mcp/agent-service";
import { withApiUser } from "@/lib/mcp/rest";
import { submitDraft } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** POST /api/v1/drafts/:id/submit — send a draft to the admin review queue. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApiUser(req, async (user, origin) => {
    const v = await submitDraft(user, id);
    return Response.json({ draft: summarizeVersion(v, origin), next: "An admin will approve it onto the world map or send it back with a note. Poll GET /api/v1/drafts/" + v.id });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
