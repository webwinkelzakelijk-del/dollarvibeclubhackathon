import { errorResponse, requireUser } from "@/lib/auth";
import { cancelLaunch, editLaunch, launchById } from "@/features/launches/server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const launch = await launchById(id);
  return launch ? Response.json({ launch }) : Response.json({ error: "Launch not found" }, { status: 404 });
}

/** PATCH: edit title/description/startsAt/durationMinutes/url (owner or admin). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json({ launch: await editLaunch(await requireUser(), id, await req.json()) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE: cancel the launch (owner or admin). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await cancelLaunch(await requireUser(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
