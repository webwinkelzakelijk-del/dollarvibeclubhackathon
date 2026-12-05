import { errorResponse } from "@/lib/auth";
import { publicSponsors } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

/**
 * GET: rooms with an active SPONSORED guided-tour stop (for Lane H's tour).
 * Response: { slugs: string[], stops: [{ slug, name, headline, endsAt, isDemo }] }
 */
export async function GET() {
  try {
    const p = await publicSponsors();
    const seen = new Set<string>();
    const stops = p.tourStops
      .filter((s) => (seen.has(s.roomSlug) ? false : (seen.add(s.roomSlug), true)))
      .map((s) => ({ slug: s.roomSlug, name: s.roomName, headline: s.headline, endsAt: s.endsAt, isDemo: s.isDemo }));
    return Response.json({ slugs: stops.map((s) => s.slug), stops }, { headers: { "Cache-Control": "public, max-age=30" } });
  } catch (e) {
    return errorResponse(e);
  }
}
