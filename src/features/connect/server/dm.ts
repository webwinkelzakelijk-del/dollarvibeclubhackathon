import "server-only";
import { and, desc, eq, gt, lt, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { LIMITS, type ConversationDetail, type ConversationSummary, type Message } from "../shared";
import {
  areFriends,
  assertRate,
  blockedBetween,
  cleanText,
  friendState,
  ownsAnyRoom,
  pair,
  ping,
  preview,
  pub,
  roomBySlug,
  roomsBy,
  throttled,
  userByUsername,
  usersById,
} from "./core";
import { onlineSet } from "./presence";

type Conv = typeof C.conversations.$inferSelect;
const otherOf = (c: Conv, me: string) => (c.userLo === me ? c.userHi : c.userLo);
const readPatch = (c: Conv, me: string, at: Date) => (c.userLo === me ? { loReadAt: at } : { hiReadAt: at });

async function convFor(me: User, id: unknown): Promise<Conv> {
  if (typeof id !== "string" || !/^dm_[a-z0-9]{8,32}$/.test(id)) throw new HttpError(404, "Conversation not found");
  const db = await getDb();
  const [c] = await db.select().from(C.conversations).where(eq(C.conversations.id, id)).limit(1);
  // Only the two participants may read or write a conversation.
  if (!c || (c.userLo !== me.id && c.userHi !== me.id)) throw new HttpError(404, "Conversation not found");
  return c;
}

async function convBetween(a: string, b: string): Promise<Conv | null> {
  const [lo, hi] = pair(a, b);
  const db = await getDb();
  const [c] = await db
    .select()
    .from(C.conversations)
    .where(and(eq(C.conversations.userLo, lo), eq(C.conversations.userHi, hi)))
    .limit(1);
  return c ?? null;
}

async function assertMessageRate(me: string): Promise<void> {
  await assertRate(C.messages, C.messages.senderId, C.messages.createdAt, me, LIMITS.perMinute, 60_000, "messages");
  await assertRate(C.messages, C.messages.senderId, C.messages.createdAt, me, LIMITS.perDay, 864e5, "messages today");
}

/**
 * Who may open a NEW conversation with whom (anti-spam):
 *  - friends, or
 *  - the recipient owns a room ("Message the owner" — the business inbox).
 * Existing conversations can always continue unless either side blocked the other.
 */
async function assertCanStart(me: User, other: User): Promise<void> {
  if (other.id === me.id) throw new HttpError(400, "You can't message yourself.");
  const bl = await blockedBetween(me.id, other.id);
  if (bl.byA) throw new HttpError(409, `You blocked @${other.username}. Unblock them to send messages.`);
  if (bl.byB) throw new HttpError(403, "This member isn't accepting your messages.");
  if (await areFriends(me.id, other.id)) return;
  if (await ownsAnyRoom(other.id)) return;
  throw new HttpError(403, `Connect with @${other.username} first — messages are open between connections and to room owners.`);
}

async function insertMessage(me: User, c: Conv, text: string, via: "web" | "agent"): Promise<Message> {
  const db = await getDb();
  const now = new Date();
  const id = newId("msg");
  await db.insert(C.messages).values({ id, conversationId: c.id, senderId: me.id, body: text, via, createdAt: now });
  await db
    .update(C.conversations)
    .set({ lastMessageAt: now, ...readPatch(c, me.id, now) })
    .where(eq(C.conversations.id, c.id));
  await ping(otherOf(c, me.id), "dm", { c: c.id });
  return { id, text, fromMe: true, at: now.toISOString(), via };
}

/** Send to a member by username (starts the conversation if needed). `roomSlug` = "Message the owner" of that room. */
export async function sendToUser(me: User, input: { to?: unknown; roomSlug?: unknown; text: unknown }): Promise<{ conversationId: string; message: Message }> {
  const text = cleanText(input.text, LIMITS.messageMax, "Message");
  let other: User;
  let roomId: string | null = null;
  if (input.roomSlug !== undefined && input.roomSlug !== null && input.roomSlug !== "") {
    const room = await roomBySlug(input.roomSlug);
    if (!room.live) throw new HttpError(404, "Room not found");
    const owner = (await usersById([room.ownerId])).get(room.ownerId);
    if (!owner) throw new HttpError(404, "Room owner not found");
    other = owner;
    roomId = room.id;
  } else other = await userByUsername(input.to);

  let c = await convBetween(me.id, other.id);
  if (c) {
    const bl = await blockedBetween(me.id, other.id);
    if (bl.byA) throw new HttpError(409, `You blocked @${other.username}. Unblock them to send messages.`);
    if (bl.byB) throw new HttpError(403, "This member isn't accepting your messages.");
  } else {
    await assertCanStart(me, other);
    await assertRate(C.conversations, C.conversations.createdBy, C.conversations.createdAt, me.id, LIMITS.newConversationsPerHour, 3600_000, "new conversations");
  }
  await assertMessageRate(me.id);
  if (!c) {
    const [lo, hi] = pair(me.id, other.id);
    const db = await getDb();
    const [row] = await db
      .insert(C.conversations)
      .values({ id: newId("dm"), userLo: lo, userHi: hi, roomId, createdBy: me.id })
      .onConflictDoNothing()
      .returning();
    c = row ?? (await convBetween(me.id, other.id));
    if (!c) throw new HttpError(500, "Could not start the conversation");
  }
  return { conversationId: c.id, message: await insertMessage(me, c, text, "web") };
}

/**
 * Send in an existing conversation. `requireReply` (agents): the other participant must have written first,
 * so an agent can only REPLY — never cold-message anyone.
 */
export async function sendInConversation(me: User, id: unknown, textIn: unknown, opts: { via?: "web" | "agent"; requireReply?: boolean } = {}): Promise<Message> {
  const c = await convFor(me, id);
  const text = cleanText(textIn, LIMITS.messageMax, "Message");
  const other = otherOf(c, me.id);
  const bl = await blockedBetween(me.id, other);
  if (bl.byA || bl.byB) throw new HttpError(403, "Messages are blocked in this conversation.");
  if (opts.requireReply) {
    const db = await getDb();
    const [theirs] = await db
      .select({ id: C.messages.id })
      .from(C.messages)
      .where(and(eq(C.messages.conversationId, c.id), eq(C.messages.senderId, other)))
      .limit(1);
    if (!theirs) throw new HttpError(403, "Agents can only reply in conversations the other member started or wrote in.");
  }
  await assertMessageRate(me.id);
  return insertMessage(me, c, text, opts.via ?? "web");
}

export async function getConversation(me: User, id: unknown, before?: unknown, limit = 40): Promise<ConversationDetail> {
  const c = await convFor(me, id);
  const db = await getDb();
  const otherId = otherOf(c, me.id);
  const conds = [eq(C.messages.conversationId, c.id)];
  if (typeof before === "string" && before) {
    const t = new Date(before);
    if (!Number.isNaN(t.getTime())) conds.push(lt(C.messages.createdAt, t));
  }
  const rows = await db
    .select()
    .from(C.messages)
    .where(and(...conds))
    .orderBy(desc(C.messages.createdAt))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const msgs = rows.slice(0, limit).reverse();
  const other = (await usersById([otherId])).get(otherId);
  const room = c.roomId ? (await roomsBy({ ids: [c.roomId] }))[0] : null;
  const bl = await blockedBetween(me.id, otherId);
  const online = await onlineSet([otherId]);
  return {
    id: c.id,
    other: { ...(other ? pub(other) : { username: "deleted", displayName: "Former member" }), online: online.has(otherId), friend: await friendState(me.id, otherId) },
    room: room ? { slug: room.slug, name: room.name } : null,
    messages: msgs.map((m) => ({ id: m.id, text: m.body, fromMe: m.senderId === me.id, at: m.createdAt.toISOString(), via: m.via })),
    otherReadAt: (c.userLo === otherId ? c.loReadAt : c.hiReadAt)?.toISOString() ?? null,
    canSend: !bl.byA && !bl.byB && !!other,
    blockedByMe: bl.byA,
    hasMore,
  };
}

/** Read receipt: mark read up to now and tell the other side (so their "Seen" updates live). */
export async function markRead(me: User, id: unknown): Promise<void> {
  const c = await convFor(me, id);
  const db = await getDb();
  const mine = c.userLo === me.id ? c.loReadAt : c.hiReadAt;
  if (mine && mine >= c.lastMessageAt) return;
  await db
    .update(C.conversations)
    .set(readPatch(c, me.id, new Date()))
    .where(eq(C.conversations.id, c.id));
  await ping(otherOf(c, me.id), "read", { c: c.id });
}

/** Ephemeral typing indicator through the private ping channel (nothing stored). */
export async function typing(me: User, id: unknown): Promise<void> {
  const c = await convFor(me, id);
  if (throttled(`typing:${me.id}:${c.id}`, 2500)) return;
  const other = otherOf(c, me.id);
  const bl = await blockedBetween(me.id, other);
  if (bl.byA || bl.byB) return;
  await ping(other, "typing", { c: c.id });
}

export async function listConversations(me: User, limit = 50): Promise<ConversationSummary[]> {
  const db = await getDb();
  const convs = await db
    .select()
    .from(C.conversations)
    .where(or(eq(C.conversations.userLo, me.id), eq(C.conversations.userHi, me.id)))
    .orderBy(desc(C.conversations.lastMessageAt))
    .limit(limit);
  if (!convs.length) return [];
  const others = convs.map((c) => otherOf(c, me.id));
  const users = await usersById(others);
  const rooms = new Map((await roomsBy({ ids: convs.map((c) => c.roomId).filter((x): x is string => !!x) })).map((r) => [r.id, r]));
  const online = await onlineSet(others);
  const myBlocks = new Set(
    (await db.select().from(C.blocks).where(eq(C.blocks.blockerId, me.id))).map((b) => b.blockedId),
  );
  return Promise.all(
    convs.map(async (c) => {
      const otherId = otherOf(c, me.id);
      const readAt = c.userLo === me.id ? c.loReadAt : c.hiReadAt;
      const [last] = await db.select().from(C.messages).where(eq(C.messages.conversationId, c.id)).orderBy(desc(C.messages.createdAt)).limit(1);
      const unreadConds = [eq(C.messages.conversationId, c.id), ne(C.messages.senderId, me.id)];
      if (readAt) unreadConds.push(gt(C.messages.createdAt, readAt));
      const [u] = await db
        .select({ n: sql<number>`count(*)` })
        .from(C.messages)
        .where(and(...unreadConds));
      const other = users.get(otherId);
      const room = c.roomId ? rooms.get(c.roomId) : undefined;
      return {
        id: c.id,
        other: { ...(other ? pub(other) : { username: "deleted", displayName: "Former member" }), online: online.has(otherId) },
        room: room ? { slug: room.slug, name: room.name } : null,
        last: last ? { text: preview(last.body), fromMe: last.senderId === me.id, at: last.createdAt.toISOString(), via: last.via } : null,
        unread: Number(u?.n ?? 0),
        blockedByMe: myBlocks.has(otherId),
      } satisfies ConversationSummary;
    }),
  );
}

/** Unread DM count (for the badge) in one query. */
export async function unreadDmCount(me: string): Promise<number> {
  const db = await getDb();
  const [r] = await db
    .select({ n: sql<number>`count(*)` })
    .from(C.messages)
    .innerJoin(C.conversations, eq(C.conversations.id, C.messages.conversationId))
    .where(
      and(
        ne(C.messages.senderId, me),
        or(
          and(eq(C.conversations.userLo, me), sql`(${C.conversations.loReadAt} IS NULL OR ${C.messages.createdAt} > ${C.conversations.loReadAt})`),
          and(eq(C.conversations.userHi, me), sql`(${C.conversations.hiReadAt} IS NULL OR ${C.messages.createdAt} > ${C.conversations.hiReadAt})`),
        ),
      ),
    );
  return Number(r?.n ?? 0);
}

/** For the MCP list_inbox tool: recent messages of a conversation as plain data. */
export async function recentMessages(me: User, id: string, limit = 6) {
  const d = await getConversation(me, id, undefined, limit);
  return d.messages.map((m) => ({ from: m.fromMe ? "you" : `@${d.other.username}`, text: m.text, at: m.at, via: m.via }));
}

export async function conversationWith(me: User, username: unknown): Promise<string | null> {
  const other = await userByUsername(username);
  return (await convBetween(me.id, other.id))?.id ?? null;
}
