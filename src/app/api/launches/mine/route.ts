import { errorResponse, requireUser } from "@/lib/auth";
import { managedRoomData, myLaunches } from "@/features/launches/server";

export const dynamic = "force-dynamic";

/** GET ?room=<slug>: launches + updates for your room (admins may pick any live room). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const slug = new URL(req.url).searchParams.get("room");
    return Response.json(slug ? await managedRoomData(user, slug) : await myLaunches(user));
  } catch (e) {
    return errorResponse(e);
  }
}
