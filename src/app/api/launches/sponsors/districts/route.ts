import { errorResponse, requireAdmin } from "@/lib/auth";
import { createDistrict } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

/** POST {name, sponsorSlug?, cells: [[x,y],...], endsAt?}: name a sponsored district. */
export async function POST(req: Request) {
  try {
    return Response.json({ district: await createDistrict(await requireAdmin(), await req.json()) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
