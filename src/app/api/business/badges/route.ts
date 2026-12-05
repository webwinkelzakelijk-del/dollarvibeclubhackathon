import { errorResponse } from "@/lib/auth";
import { loadBadges } from "@/lib/business/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/business/badges — public: { badges: { [slug]: { verified, plan, leadForm, flagship, billboard, tourStop } } }.
 * Only rooms on Pro/Flagship appear. Use it to show a verified check on labels and profiles and to mount <LeadForm/>.
 */
export async function GET() {
  try {
    return Response.json({ badges: await loadBadges() }, { headers: { "Cache-Control": "public, max-age=30" } });
  } catch (e) {
    return errorResponse(e);
  }
}
