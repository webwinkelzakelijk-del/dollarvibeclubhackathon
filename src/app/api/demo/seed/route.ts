import { errorResponse, HttpError, requireAdmin } from "@/lib/auth";
import { runDemoSeed } from "@/features/demo/seed";

export const dynamic = "force-dynamic";

/**
 * POST /api/demo/seed  (admin only, idempotent) — prepares the judging demo; see docs/DEMO.md.
 * Body (optional JSON): { "launchAt": "<ISO>" | null, "launchInMinutes": 10 }
 *   launchAt / launchInMinutes move the DollarVibeClub launch so the countdown + fireworks happen during the demo.
 */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => ({}))) as { launchAt?: unknown; launchInMinutes?: unknown };
    let launchAt: Date | null = null;
    if (typeof body.launchInMinutes === "number") {
      if (body.launchInMinutes < 1 || body.launchInMinutes > 60 * 24 * 30) throw new HttpError(400, "launchInMinutes must be 1..43200");
      launchAt = new Date(Date.now() + body.launchInMinutes * 60_000);
    } else if (typeof body.launchAt === "string") {
      launchAt = new Date(body.launchAt);
      if (Number.isNaN(launchAt.getTime())) throw new HttpError(400, "launchAt must be an ISO date-time");
    }
    return Response.json(await runDemoSeed(admin, { launchAt }), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
