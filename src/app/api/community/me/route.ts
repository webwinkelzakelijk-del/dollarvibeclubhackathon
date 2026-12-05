import { errorResponse, requireUser } from "@/lib/auth";
import { myHistory } from "@/features/community/server/coins";

export const dynamic = "force-dynamic";

/** GET: my donation history, goal contributions, received donations, thank-you notifications, ledger. */
export async function GET() {
  try {
    return Response.json(await myHistory(await requireUser()));
  } catch (e) {
    return errorResponse(e);
  }
}
