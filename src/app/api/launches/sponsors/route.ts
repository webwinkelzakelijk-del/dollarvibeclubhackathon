import { errorResponse } from "@/lib/auth";
import { publicSponsors } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

/** GET: public sponsorship data for the world (billboard rotation, districts, sponsored tour stops). */
export async function GET() {
  try {
    return Response.json(await publicSponsors());
  } catch (e) {
    return errorResponse(e);
  }
}
