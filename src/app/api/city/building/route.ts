import { errorResponse, requireUser } from "@/lib/auth";
import { currentBuilding, saveBuildingDraft } from "@/features/city/server/building";

export const dynamic = "force-dynamic";

/** GET: my room's current building spec (+ the brand kit it defaults from). */
export async function GET() {
  try {
    const { room, version, profile } = await currentBuilding(await requireUser());
    return Response.json({ slug: room.slug, versionId: version.id, status: version.status, name: profile.name, category: profile.category, brand: profile.brand ?? null, building: profile.building ?? null });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {building, logo?, submit?} — save as a new private draft (admin approval like any edit). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    return Response.json(await saveBuildingDraft(user, await req.json()), { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
