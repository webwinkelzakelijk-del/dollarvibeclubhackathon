import { errorResponse } from "@/lib/auth";
import { chartsDemoDefault, getCharts } from "@/features/discover/server/charts";
import { tickLaunchAlerts } from "@/features/discover/server/reminders";

export const dynamic = "force-dynamic";

/**
 * F-3 #10 TRIBE CHARTS (public): weekly leaderboards (most votes, fastest growing, most visited, newest).
 * ?demo=0 leaves out the fictional DEMO brands and demo analytics (default: env VT_CHARTS_DEMO, on).
 * Computed with cheap grouped SQL, cached 60 s per flag.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("demo");
    const demo = q === "0" ? false : q === "1" ? true : chartsDemoDefault();
    void tickLaunchAlerts();
    return Response.json(await getCharts({ demo }), { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } });
  } catch (e) {
    return errorResponse(e);
  }
}
