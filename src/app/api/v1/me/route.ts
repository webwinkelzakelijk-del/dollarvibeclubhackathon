import { getStatus } from "@/lib/mcp/agent-service";
import { withApiUser } from "@/lib/mcp/rest";

export const dynamic = "force-dynamic";

/** GET /api/v1/me — account, membership, room + versions, next steps. */
export async function GET(req: Request) {
  return withApiUser(req, async (user, origin) => Response.json(await getStatus(user, origin)));
}

export { OPTIONS } from "@/lib/mcp/rest";
