import { launchById, launchIcs, publicOrigin } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET: "Add to calendar" - an RFC 5545 .ics file for the launch (public). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const launch = await launchById(id);
  if (!launch || launch.cancelled) return new Response("Launch not found", { status: 404 });
  const name = `${launch.roomSlug}-launch.ics`;
  return new Response(launchIcs(launch, publicOrigin(req)), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
