import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as t from "@/db/schema-community";
import type { Summary } from "../shared";
import { currentGoal } from "./goal";

/** One cheap read for every tile overlay + the HUD: guestbook counts, coins raised, open polls, goal. */
export async function getSummary(): Promise<Summary> {
  const db = await getDb();
  const [gb, raised, polls, goal] = await Promise.all([
    db
      .select({ slug: schema.rooms.slug, n: sql<number>`count(*)` })
      .from(t.guestbook)
      .innerJoin(schema.rooms, eq(schema.rooms.id, t.guestbook.roomId))
      .where(eq(t.guestbook.hidden, false))
      .groupBy(schema.rooms.slug),
    db
      .select({ slug: schema.rooms.slug, n: sql<number>`sum(${t.donations.amount})` })
      .from(t.donations)
      .innerJoin(schema.rooms, eq(schema.rooms.id, t.donations.roomId))
      .groupBy(schema.rooms.slug),
    db
      .select({ slug: schema.rooms.slug })
      .from(t.polls)
      .innerJoin(schema.rooms, eq(schema.rooms.id, t.polls.roomId))
      .where(eq(t.polls.status, "open")),
    currentGoal(),
  ]);
  return {
    goal,
    guestbook: Object.fromEntries(gb.map((r) => [r.slug, Number(r.n)])),
    raised: Object.fromEntries(raised.map((r) => [r.slug, Number(r.n)])),
    polls: Object.fromEntries(polls.map((r) => [r.slug, true])),
  };
}
