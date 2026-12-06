import { errorResponse } from "@/lib/auth";
import { tickLaunchAlerts } from "@/features/discover/server/reminders";

export const dynamic = "force-dynamic";

/**
 * F-3 #9: the heartbeat open maps send about once a minute. It runs the throttled pre-launch scan that emits
 * `launch.reminder` (10 min before) and `launch.live` (at the start) on the SSE stream, once per launch.
 */
export async function GET() {
  try {
    const sent = await tickLaunchAlerts();
    return Response.json({ ok: true, sent, now: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
