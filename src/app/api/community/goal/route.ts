import { errorResponse, requireAdmin } from "@/lib/auth";
import { createGoal, currentGoal, topContributors } from "@/features/community/server/goal";
import { readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** GET: the community goal (+ top contributors). */
export async function GET() {
  try {
    const goal = await currentGoal();
    return Response.json({ goal, top: goal ? await topContributors(goal.id) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {title, target} — admin starts a new goal (one active at a time). */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const b = await readJson(req);
    return Response.json({ goal: await createGoal(admin, b.title, b.target) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
