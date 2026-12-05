import "server-only";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema-community";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { broadcast } from "@/lib/events";
import { CHAT_HISTORY, CHAT_MAX, type ChatMessage } from "../shared";
import { cleanText, isModerator, maskProfanity, type RoomRef } from "./util";

export async function listChat(room: RoomRef, viewer: User | null): Promise<{ messages: ChatMessage[]; canModerate: boolean }> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.chatMessages)
    .where(and(eq(t.chatMessages.roomId, room.id), isNull(t.chatMessages.deletedAt)))
    .orderBy(desc(t.chatMessages.createdAt))
    .limit(CHAT_HISTORY);
  return {
    messages: rows.reverse().map((r) => ({ id: r.id, roomSlug: room.slug, clientId: r.clientId, name: r.name, text: r.text, createdAt: r.createdAt.toISOString() })),
    canModerate: isModerator(viewer, room),
  };
}

/** Rate limit: at most 5 messages per 10 s and 20 per minute, per user. */
async function assertChatRate(userId: string) {
  const db = await getDb();
  const [{ ten, sixty }] = await db
    .select({
      ten: sql<number>`count(*) filter (where ${t.chatMessages.createdAt} > now() - interval '10 seconds')`,
      sixty: sql<number>`count(*)`,
    })
    .from(t.chatMessages)
    .where(and(eq(t.chatMessages.userId, userId), gt(t.chatMessages.createdAt, new Date(Date.now() - 60_000))));
  if (Number(ten) >= 5 || Number(sixty) >= 20) throw new HttpError(429, "Slow down a little — too many messages");
}

export async function postChat(room: RoomRef, user: User, clientId: string | null, textIn: unknown): Promise<ChatMessage> {
  const text = maskProfanity(cleanText(textIn, CHAT_MAX, "Message").replace(/\n+/g, " "));
  await assertChatRate(user.id);
  const db = await getDb();
  const [row] = await db
    .insert(t.chatMessages)
    .values({ id: newId("msg"), roomId: room.id, userId: user.id, clientId, name: user.displayName, text })
    .returning();
  const msg: ChatMessage = { id: row.id, roomSlug: room.slug, clientId, name: row.name, text, createdAt: row.createdAt.toISOString() };
  // Lane F renders these as speech bubbles above avatars (same clientId scheme).
  await broadcast("chat.message", { ...msg }, room.id);
  return msg;
}

export async function deleteChat(room: RoomRef, user: User | null, id: string): Promise<void> {
  if (!isModerator(user, room)) throw new HttpError(403, "Only admins or the room owner can delete messages");
  const db = await getDb();
  const rows = await db
    .update(t.chatMessages)
    .set({ deletedAt: new Date() })
    .where(and(eq(t.chatMessages.id, id), eq(t.chatMessages.roomId, room.id)))
    .returning();
  if (!rows.length) throw new HttpError(404, "Message not found");
  await broadcast("community.chat_deleted", { roomSlug: room.slug, id }, room.id);
}
