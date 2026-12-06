import { readJson, withApiUser } from "@/lib/mcp/rest";
import { runTool } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** POST /api/v1/tools/<name> — run one feature tool with JSON arguments (validated like MCP, rate-limited, logged to the live build). */
export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return withApiUser(req, async (user, origin) => {
    const args = req.headers.get("content-length") === "0" ? {} : await readJson(req).catch(() => ({}));
    return Response.json({ tool: name, result: await runTool(user, origin, name, args) });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
