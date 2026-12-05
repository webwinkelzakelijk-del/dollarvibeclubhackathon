import { errorResponse, requireUser } from "@/lib/auth";
import { getWallet, refillWallet, unreadThanks } from "@/features/community/server/coins";

export const dynamic = "force-dynamic";

/** GET: my simulated Vibe-coin wallet (created with 100 demo coins on first use). */
export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ wallet: await getWallet(user), unreadThanks: await unreadThanks(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST: free simulated top-up (+50) when the balance is under 10. */
export async function POST() {
  try {
    return Response.json({ wallet: await refillWallet(await requireUser()) });
  } catch (e) {
    return errorResponse(e);
  }
}
