import { errorResponse, getCurrentUser } from "@/lib/auth";
import { heartbeat } from "@/features/connect/server/presence";
import { assertSameOrigin } from "@/features/connect/server/core";

export const dynamic = "force-dynamic";

/**
 * POST {room?: slug, leaving?: boolean} — signed-in heartbeat for "People here now".
 * Guests are a no-op (they're counted from the host's anonymous presence ping, never listed).
 * Accepts sendBeacon (text/plain body) for the leaving beat.
 */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 204 });
    const body = (await req.text().then((t) => JSON.parse(t || "{}")).catch(() => ({}))) as { room?: unknown; leaving?: unknown };
    await heartbeat(user, typeof body.room === "string" ? body.room : null, body.leaving === true);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
