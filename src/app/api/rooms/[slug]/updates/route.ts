import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { errorResponse } from "@/lib/auth";
import { towerTiles } from "@/lib/room-template";
import { getLiveRoomBySlug } from "../room";

export const dynamic = "force-dynamic";

export type RoomUpdate = { at: string; kind: "placed" | "approved" | "tower"; text: string };

/** GET /api/rooms/:slug/updates — public timeline for the profile's "Updates" tab. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const room = await getLiveRoomBySlug(slug);
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.events)
      .where(and(eq(schema.events.roomId, room.id), inArray(schema.events.type, ["room.placed", "room.approved", "room.voted"])))
      .orderBy(asc(schema.events.id))
      .limit(500);
    const out: RoomUpdate[] = [];
    if (!rows.some((r) => r.type === "room.placed") && room.placedAt)
      out.push({ at: room.placedAt.toISOString(), kind: "placed", text: room.isSeed ? "Opened at Tribe Center as a founding room" : "Moved into the world" });
    let tiles = 1;
    for (const r of rows) {
      const at = r.createdAt.toISOString();
      if (r.type === "room.placed") out.push({ at, kind: "placed", text: "Moved into the world — a new neighbour" });
      else if (r.type === "room.approved") out.push({ at, kind: "approved", text: "Room refreshed: a new version was approved" });
      else {
        const t = towerTiles(Number(r.payload.netVotes ?? 0));
        if (t !== tiles) out.push({ at, kind: "tower", text: t > tiles ? `Tower grew to ${t} tiles high` : `Tower settled to ${t} tile${t === 1 ? "" : "s"}` });
        tiles = t;
      }
    }
    return Response.json({ updates: out.reverse().slice(0, 20) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
