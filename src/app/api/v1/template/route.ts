import { roomBrief } from "@/lib/mcp/agent-service";
import { cors } from "@/lib/mcp/rest";
import { getOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** GET /api/v1/template — the room brief as JSON (public: canvas, floor, rules, palette, profile schema, example). */
export async function GET(req: Request) {
  return cors(Response.json(roomBrief(getOrigin(req))));
}

export { OPTIONS } from "@/lib/mcp/rest";
