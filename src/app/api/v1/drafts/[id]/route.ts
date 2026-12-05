import { getOwnDraft, STATUS_MEANING, summarizeVersion } from "@/lib/mcp/agent-service";
import { withApiUser } from "@/lib/mcp/rest";

export const dynamic = "force-dynamic";

/** GET /api/v1/drafts/:id — one version with status, admin note and profile. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApiUser(req, async (user, origin) => {
    const { version } = await getOwnDraft(user, id);
    return Response.json({ draft: { ...summarizeVersion(version, origin), meaning: STATUS_MEANING[version.status], profile: version.profile } });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
