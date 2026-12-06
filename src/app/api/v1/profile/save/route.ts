import { withApiUser } from "@/lib/mcp/rest";
import { saveProfileDraft } from "@/features/agents/server/extras";

export const dynamic = "force-dynamic";

/** POST /api/v1/profile/save — { submit?: boolean }: links + hours + downloads -> a new private room draft (same art). */
export async function POST(req: Request) {
  return withApiUser(req, async (user) => {
    const b = (await req.json().catch(() => ({}))) as { submit?: unknown };
    return Response.json(await saveProfileDraft(user, { submit: b?.submit === true, source: "api" }), { status: 201 });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
