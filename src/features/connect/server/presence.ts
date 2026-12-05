import "server-only";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { LIMITS, type Online, type OnlinePerson } from "../shared";
import { blockSet, friendshipMap, pub, stateOf, throttled } from "./core";

const since = () => new Date(Date.now() - LIMITS.onlineWindowMs);

export async function getSettings(userId: string): Promise<{ hideOnline: boolean }> {
  const db = await getDb();
  const [s] = await db.select().from(C.settings).where(eq(C.settings.userId, userId)).limit(1);
  return { hideOnline: s?.hideOnline ?? false };
}

export async function setHideOnline(userId: string, hideOnline: boolean): Promise<void> {
  const db = await getDb();
  await db
    .insert(C.settings)
    .values({ userId, hideOnline })
    .onConflictDoUpdate({ target: C.settings.userId, set: { hideOnline, updatedAt: new Date() } });
}

/** Signed-in heartbeat (also records the room they're in, if any). Throttled per instance. */
export async function heartbeat(me: User, roomSlug: string | null, leaving = false): Promise<void> {
  const db = await getDb();
  const slug = roomSlug && /^[a-z0-9-]{1,80}$/.test(roomSlug) ? roomSlug : null;
  if (leaving) {
    await db.update(C.presence).set({ lastSeenAt: new Date(0) }).where(eq(C.presence.userId, me.id));
    return;
  }
  if (throttled(`hb:${me.id}:${slug ?? ""}`, 8_000)) return;
  await db
    .insert(C.presence)
    .values({ userId: me.id, roomSlug: slug, lastSeenAt: new Date() })
    .onConflictDoUpdate({ target: C.presence.userId, set: { roomSlug: slug, lastSeenAt: new Date() } });
}

/** Which of these users are online right now (respects "hide my online status"). */
export async function onlineSet(ids: string[]): Promise<Set<string>> {
  const uniq = [...new Set(ids)].filter(Boolean);
  if (!uniq.length) return new Set();
  const db = await getDb();
  const rows = await db
    .select({ userId: C.presence.userId, hide: C.settings.hideOnline })
    .from(C.presence)
    .leftJoin(C.settings, eq(C.settings.userId, C.presence.userId))
    .where(and(inArray(C.presence.userId, uniq), gt(C.presence.lastSeenAt, since())));
  return new Set(rows.filter((r) => !r.hide).map((r) => r.userId));
}

/**
 * "People here now". Guests get only a count (no list, no names). Members see other signed-in members,
 * friends first, with the room they're in. Hidden members and blocked pairs are left out.
 */
export async function listOnline(me: User | null): Promise<Online> {
  const db = await getDb();
  const rows = await db
    .select({ userId: C.presence.userId, roomSlug: C.presence.roomSlug, seen: C.presence.lastSeenAt, hide: C.settings.hideOnline, user: schema.users })
    .from(C.presence)
    .innerJoin(schema.users, eq(schema.users.id, C.presence.userId))
    .leftJoin(C.settings, eq(C.settings.userId, C.presence.userId))
    .where(gt(C.presence.lastSeenAt, since()))
    .orderBy(desc(C.presence.lastSeenAt))
    .limit(200);
  const visible = rows.filter((r) => !r.hide || r.userId === me?.id);
  if (!me) return { signedIn: false, members: visible.length, people: [] };
  const blocked = await blockSet(me.id);
  const friends = await friendshipMap(me.id);
  const people: OnlinePerson[] = visible
    .filter((r) => !blocked.has(r.userId))
    .map((r) => ({
      ...pub(r.user),
      isMe: r.userId === me.id,
      friend: r.userId === me.id ? "self" : stateOf(me.id, friends.get(r.userId) ?? null),
      roomSlug: r.roomSlug,
    }));
  const rank = (p: OnlinePerson) => (p.isMe ? 0 : p.friend === "friends" ? 1 : p.friend === "incoming" || p.friend === "outgoing" ? 2 : 3);
  people.sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName));
  return { signedIn: true, members: visible.length, people: people.slice(0, 80) };
}
