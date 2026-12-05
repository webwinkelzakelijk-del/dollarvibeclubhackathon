import "server-only";
import { and, desc, eq, gt, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema-community";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { emitEvent } from "@/lib/events";
import { GUESTBOOK_MAX, NAME_MAX, type GuestbookEntry } from "../shared";
import { cleanText, isModerator, maskProfanity, type RoomRef } from "./util";

function toEntry(r: typeof t.guestbook.$inferSelect): GuestbookEntry {
  return { id: r.id, name: r.name, message: r.message, createdAt: r.createdAt.toISOString(), hidden: r.hidden, member: !!r.userId };
}

export async function listGuestbook(room: RoomRef, viewer: User | null, limit = 60): Promise<{ entries: GuestbookEntry[]; count: number; canModerate: boolean }> {
  const db = await getDb();
  const mod = isModerator(viewer, room);
  const rows = await db
    .select()
    .from(t.guestbook)
    .where(mod ? eq(t.guestbook.roomId, room.id) : and(eq(t.guestbook.roomId, room.id), eq(t.guestbook.hidden, false)))
    .orderBy(desc(t.guestbook.createdAt))
    .limit(limit);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(t.guestbook)
    .where(and(eq(t.guestbook.roomId, room.id), eq(t.guestbook.hidden, false)));
  return { entries: rows.map(toEntry), count: Number(n), canModerate: mod };
}

/**
 * Rate limits (stateless — counted from rows): per visitor (client id / account) 5 signatures per
 * 10 min and one per room per 2 min; per IP 15 per 10 min (IPs are shared at venues / NAT).
 */
async function assertGuestbookRate(room: RoomRef, ipHash: string, clientId: string | null, userId: string | null) {
  const db = await getDb();
  const since = new Date(Date.now() - 10 * 60_000);
  const who = [];
  if (clientId) who.push(eq(t.guestbook.clientId, clientId));
  if (userId) who.push(eq(t.guestbook.userId, userId));
  const recent = await db
    .select({ roomId: t.guestbook.roomId, createdAt: t.guestbook.createdAt, ipHash: t.guestbook.ipHash, clientId: t.guestbook.clientId, userId: t.guestbook.userId })
    .from(t.guestbook)
    .where(and(gt(t.guestbook.createdAt, since), or(eq(t.guestbook.ipHash, ipHash), ...who)))
    .limit(40);
  const mine = recent.filter((r) => (clientId && r.clientId === clientId) || (userId && r.userId === userId));
  const fromIp = recent.filter((r) => r.ipHash === ipHash);
  if (mine.length >= 5 || fromIp.length >= 15) throw new HttpError(429, "Easy there — you've signed a lot of guestbooks. Try again in a few minutes.");
  if (mine.some((r) => r.roomId === room.id && r.createdAt.getTime() > Date.now() - 120_000))
    throw new HttpError(429, "You just signed this guestbook. Give it a couple of minutes.");
}

export async function signGuestbook(
  room: RoomRef,
  viewer: User | null,
  input: { name?: unknown; message?: unknown; clientId: string | null; ipHash: string },
): Promise<GuestbookEntry> {
  const message = maskProfanity(cleanText(input.message, GUESTBOOK_MAX, "Message"));
  let name: string;
  if (viewer) name = viewer.displayName.slice(0, NAME_MAX);
  else {
    if (!input.clientId) throw new HttpError(400, "clientId is required for guests");
    name = maskProfanity(cleanText(input.name, NAME_MAX, "Name"));
  }
  await assertGuestbookRate(room, input.ipHash, input.clientId, viewer?.id ?? null);
  const db = await getDb();
  const [row] = await db
    .insert(t.guestbook)
    .values({ id: newId("gb"), roomId: room.id, userId: viewer?.id ?? null, clientId: input.clientId, ipHash: input.ipHash, name, message })
    .returning();
  const entry = toEntry(row);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(t.guestbook)
    .where(and(eq(t.guestbook.roomId, room.id), eq(t.guestbook.hidden, false)));
  await emitEvent("community.guestbook_signed", room.id, { roomSlug: room.slug, count: Number(n), entry });
  return entry;
}

export async function setGuestbookHidden(room: RoomRef, viewer: User | null, id: string, hidden: boolean): Promise<void> {
  if (!isModerator(viewer, room)) throw new HttpError(403, "Only the room owner or an admin can moderate this guestbook");
  const db = await getDb();
  const [row] = await db
    .update(t.guestbook)
    .set({ hidden })
    .where(and(eq(t.guestbook.id, id), eq(t.guestbook.roomId, room.id)))
    .returning();
  if (!row) throw new HttpError(404, "Entry not found");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(t.guestbook)
    .where(and(eq(t.guestbook.roomId, room.id), eq(t.guestbook.hidden, false)));
  await emitEvent("community.guestbook_moderated", room.id, { roomSlug: room.slug, count: Number(n), id, hidden });
}
