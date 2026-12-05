import { errorResponse, requireUser } from "@/lib/auth";
import { thankDonation } from "@/features/community/server/coins";
import { readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** POST {message} — the room owner thanks a supporter (shown on the wall; donor gets a notification). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser();
    const b = await readJson(req);
    return Response.json({ donation: await thankDonation(user, id, b.message) });
  } catch (e) {
    return errorResponse(e);
  }
}
