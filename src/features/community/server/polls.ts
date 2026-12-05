import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as t from "@/db/schema-community";
import type { User } from "@/db/schema";
import { HttpError, } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { newId } from "@/lib/crypto";
import { broadcast, emitEvent } from "@/lib/events";
import { POLL_OPTION_MAX, POLL_OPTIONS_MAX, POLL_OPTIONS_MIN, POLL_QUESTION_MAX, type Poll, type PollData } from "../shared";
import { cleanText, maskProfanity, type RoomRef } from "./util";

function toPoll(p: typeof t.polls.$inferSelect): Poll {
  return { id: p.id, question: p.question, options: p.options, status: p.status, createdAt: p.createdAt.toISOString() };
}

async function counts(pollId: string, n: number): Promise<number[]> {
  const db = await getDb();
  const rows = await db
    .select({ idx: t.pollVotes.optionIdx, n: sql<number>`count(*)` })
    .from(t.pollVotes)
    .where(eq(t.pollVotes.pollId, pollId))
    .groupBy(t.pollVotes.optionIdx);
  const out = Array.from({ length: n }, () => 0);
  for (const r of rows) if (r.idx >= 0 && r.idx < n) out[r.idx] = Number(r.n);
  return out;
}

export function voterKey(user: User | null, clientId: string | null): string | null {
  if (user) return `u:${user.id}`;
  return clientId ? `c:${clientId}` : null;
}

/** Latest poll for a room (open preferred; else the most recent closed one, to show results). */
export async function getRoomPoll(roomId: string, key: string | null): Promise<PollData> {
  const db = await getDb();
  const [p] = await db
    .select()
    .from(t.polls)
    .where(eq(t.polls.roomId, roomId))
    .orderBy(sql`case when ${t.polls.status} = 'open' then 0 else 1 end`, desc(t.polls.createdAt))
    .limit(1);
  if (!p) return { poll: null, counts: [], total: 0, myVote: null };
  const c = await counts(p.id, p.options.length);
  let myVote: number | null = null;
  if (key) {
    const [v] = await db.select().from(t.pollVotes).where(and(eq(t.pollVotes.pollId, p.id), eq(t.pollVotes.voterKey, key))).limit(1);
    myVote = v?.optionIdx ?? null;
  }
  return { poll: toPoll(p), counts: c, total: c.reduce((a, b) => a + b, 0), myVote };
}

/** Owner creates a poll for THEIR room; admins may target any room by slug (moderation / demos). */
export async function createPoll(user: User, questionIn: unknown, optionsIn: unknown, roomSlug?: unknown): Promise<{ poll: Poll; roomSlug: string }> {
  let room: { id: string; slug: string } | null = null;
  if (typeof roomSlug === "string" && roomSlug) {
    const db0 = await getDb();
    const [r] = await db0.select().from(schema.rooms).where(eq(schema.rooms.slug, roomSlug)).limit(1);
    if (!r) throw new HttpError(404, "Room not found");
    if (r.ownerId !== user.id && user.role !== "admin") throw new HttpError(403, "You can only create polls for your own room");
    room = r;
  } else room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(404, "You don't have a room yet — build one first, then ask your visitors a question.");
  const question = maskProfanity(cleanText(questionIn, POLL_QUESTION_MAX, "Question"));
  const raw = Array.isArray(optionsIn) ? optionsIn : typeof optionsIn === "string" ? optionsIn.split("\n") : [];
  const options = raw.map((o) => (typeof o === "string" ? o : "")).map((o) => o.trim()).filter(Boolean);
  if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) throw new HttpError(400, `Give ${POLL_OPTIONS_MIN}–${POLL_OPTIONS_MAX} options`);
  const cleaned = options.map((o, i) => maskProfanity(cleanText(o, POLL_OPTION_MAX, `Option ${i + 1}`)));
  if (new Set(cleaned.map((o) => o.toLowerCase())).size !== cleaned.length) throw new HttpError(400, "Options must be different from each other");
  const db = await getDb();
  const p = await db.transaction(async (tx) => {
    await tx.update(t.polls).set({ status: "closed", closedAt: new Date() }).where(and(eq(t.polls.roomId, room.id), eq(t.polls.status, "open")));
    const [p] = await tx.insert(t.polls).values({ id: newId("poll"), roomId: room.id, question, options: cleaned, createdBy: user.id }).returning();
    return p;
  });
  const poll = toPoll(p);
  await emitEvent("community.poll_created", room.id, { roomSlug: room.slug, poll });
  return { poll, roomSlug: room.slug };
}

export async function closeMyPoll(user: User): Promise<void> {
  const room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(404, "No room");
  const db = await getDb();
  const rows = await db
    .update(t.polls)
    .set({ status: "closed", closedAt: new Date() })
    .where(and(eq(t.polls.roomId, room.id), eq(t.polls.status, "open")))
    .returning();
  if (rows[0]) await emitEvent("community.poll_closed", room.id, { roomSlug: room.slug, pollId: rows[0].id });
}

export async function vote(room: RoomRef, user: User | null, clientId: string | null, pollId: string, optionIn: unknown): Promise<PollData> {
  const key = voterKey(user, clientId);
  if (!key) throw new HttpError(400, "clientId is required for guests");
  const db = await getDb();
  const [p] = await db.select().from(t.polls).where(and(eq(t.polls.id, pollId), eq(t.polls.roomId, room.id))).limit(1);
  if (!p) throw new HttpError(404, "Poll not found");
  if (p.status !== "open") throw new HttpError(409, "This poll is closed");
  const option = typeof optionIn === "string" ? Number(optionIn) : optionIn;
  if (typeof option !== "number" || !Number.isInteger(option) || option < 0 || option >= p.options.length) throw new HttpError(400, "Pick one of the options");
  const ins = await db.insert(t.pollVotes).values({ pollId: p.id, voterKey: key, optionIdx: option, userId: user?.id ?? null }).onConflictDoNothing().returning();
  if (!ins.length) throw new HttpError(409, "You already voted in this poll");
  const c = await counts(p.id, p.options.length);
  const total = c.reduce((a, b) => a + b, 0);
  await broadcast("community.poll_vote", { roomSlug: room.slug, pollId: p.id, counts: c, total }, room.id);
  return { poll: toPoll(p), counts: c, total, myVote: option };
}
