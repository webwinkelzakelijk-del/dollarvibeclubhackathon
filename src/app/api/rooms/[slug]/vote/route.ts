import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { castVote } from "@/lib/rooms";
import { towerTiles } from "@/lib/room-template";
import { getLiveRoomBySlug, netVotesFor } from "../room";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };
const VoteSchema = z.object({ value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) });

/** GET /api/rooms/:slug/vote — the viewer's current vote (0 if none / signed out) + net votes. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { slug } = await params;
    const room = await getLiveRoomBySlug(slug);
    const user = await getCurrentUser();
    let vote = 0;
    if (user) {
      const db = await getDb();
      const [v] = await db
        .select({ value: schema.votes.value })
        .from(schema.votes)
        .where(and(eq(schema.votes.roomId, room.id), eq(schema.votes.userId, user.id)))
        .limit(1);
      vote = v?.value ?? 0;
    }
    const netVotes = await netVotesFor(room.id);
    return Response.json({ slug, signedIn: !!user, vote, netVotes, tiles: towerTiles(netVotes) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/rooms/:slug/vote {value: 1 | -1 | 0} — one vote per member, changeable (brief p.16). */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { slug } = await params;
    const user = await requireUser();
    const { value } = VoteSchema.parse(await req.json().catch(() => ({})));
    const room = await getLiveRoomBySlug(slug);
    const netVotes = await castVote(user, room.id, value);
    return Response.json({ slug, signedIn: true, vote: value, netVotes, tiles: towerTiles(netVotes) });
  } catch (e) {
    return errorResponse(e);
  }
}
