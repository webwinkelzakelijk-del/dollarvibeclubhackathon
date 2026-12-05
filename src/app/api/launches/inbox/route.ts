import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { inbox, markInboxSeen } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET: the bell - updates + launches from rooms you follow, with unread count since your last visit. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ signedIn: false });
    return Response.json({ signedIn: true, ...(await inbox(user)) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST: mark everything as seen (stores last_seen_at). */
export async function POST() {
  try {
    await markInboxSeen(await requireUser());
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
