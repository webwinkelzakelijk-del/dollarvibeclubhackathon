import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { HttpError } from "@/lib/auth";

/** A live (approved + placed) room by slug, or 404. */
export async function getLiveRoomBySlug(slug: string) {
  const db = await getDb();
  const [room] = await db
    .select()
    .from(schema.rooms)
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.approvedVersionId), isNotNull(schema.rooms.gridX)))
    .limit(1);
  if (!room) throw new HttpError(404, "Room not found");
  return room;
}

export async function netVotesFor(roomId: string): Promise<number> {
  const db = await getDb();
  const [{ net }] = await db
    .select({ net: sql<number>`coalesce(sum(${schema.votes.value}), 0)` })
    .from(schema.votes)
    .where(eq(schema.votes.roomId, roomId));
  return Number(net);
}
