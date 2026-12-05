import { errorResponse, requireAdmin } from "@/lib/auth";
import { adminSponsors } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdmin();
    return Response.json(await adminSponsors());
  } catch (e) {
    return errorResponse(e);
  }
}
