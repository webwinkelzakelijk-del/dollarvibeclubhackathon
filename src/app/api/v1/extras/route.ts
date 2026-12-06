import { withApiUser } from "@/lib/mcp/rest";
import { getExtras } from "@/features/agents/server/extras";

export const dynamic = "force-dynamic";

/** GET /api/v1/extras — links, opening hours and downloads (working copy + what is live). */
export async function GET(req: Request) {
  return withApiUser(req, async (user) => Response.json(await getExtras(user)));
}

export { OPTIONS } from "@/lib/mcp/rest";
