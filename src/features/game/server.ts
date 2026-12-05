import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { gamePassportStamps } from "@/db/schema-game";
import { listLiveRooms } from "@/lib/rooms";

export type Stamp = { slug: string; stampedAt: string };

export async function listStamps(userId: string): Promise<Stamp[]> {
  const db = await getDb();
  const rows = await db.select().from(gamePassportStamps).where(eq(gamePassportStamps.userId, userId)).orderBy(asc(gamePassportStamps.stampedAt));
  return rows.map((r) => ({ slug: r.roomSlug, stampedAt: r.stampedAt.toISOString() }));
}

/** Add stamps for live rooms only (ignores unknown slugs). Idempotent. */
export async function addStamps(userId: string, slugs: string[]): Promise<Stamp[]> {
  const wanted = [...new Set(slugs.filter((s) => /^[a-z0-9-]{1,64}$/.test(s)))].slice(0, 200);
  if (wanted.length) {
    const live = new Set((await listLiveRooms()).map((r) => r.slug));
    const ok = wanted.filter((s) => live.has(s));
    if (ok.length) {
      const db = await getDb();
      await db
        .insert(gamePassportStamps)
        .values(ok.map((roomSlug) => ({ userId, roomSlug })))
        .onConflictDoNothing();
    }
  }
  return listStamps(userId);
}
