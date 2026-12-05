import { z } from "zod";
import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { addStamps, listStamps } from "@/features/game/server";

export const dynamic = "force-dynamic";

/** GET: the signed-in member's passport stamps ({ stamps: [] } for guests — they keep stamps in localStorage). */
export async function GET() {
  try {
    const user = await getCurrentUser();
    return Response.json({ signedIn: !!user, stamps: user ? await listStamps(user.id) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ slugs: z.array(z.string().max(64)).min(1).max(200) });

/** POST { slugs }: stamp rooms (also used to merge guest stamps on sign-in). Returns all stamps. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { slugs } = Body.parse(await req.json());
    return Response.json({ signedIn: true, stamps: await addStamps(user.id, slugs) });
  } catch (e) {
    return errorResponse(e);
  }
}
