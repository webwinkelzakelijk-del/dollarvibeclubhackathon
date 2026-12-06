import { withApiUser } from "@/lib/mcp/rest";
import { toolCatalog } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** GET /api/v1/tools — every feature tool (links, hours, files, launches, updates, polls, guestbook, space…) with its JSON schema. Same tools as MCP. */
export async function GET(req: Request) {
  return withApiUser(req, async (_user, origin) => Response.json({ tools: toolCatalog(origin), howTo: "POST /api/v1/tools/<name> with the arguments as a JSON object (Authorization: Bearer vt_live_...)." }));
}

export { OPTIONS } from "@/lib/mcp/rest";
