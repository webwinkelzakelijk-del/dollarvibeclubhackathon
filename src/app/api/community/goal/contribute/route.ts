import { errorResponse, requireUser } from "@/lib/auth";
import { contribute } from "@/features/community/server/goal";
import { readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** POST {amount} — pool simulated coins into the community goal. Emits community.goal_reached once. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readJson(req);
    return Response.json({ ...(await contribute(user, b.amount)), simulated: true });
  } catch (e) {
    return errorResponse(e);
  }
}
