import "server-only";
import { and, desc, gt, inArray, isNull, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { launches, roomUpdates } from "@/db/schema-launches";
import { broadcast, bus, type WorldEvent } from "@/lib/events";
import { listLiveRooms } from "@/lib/rooms";
import { FEED_EVENT_TYPES, PRESENCE_EVENT, PRESENCE_TTL_MS, feedFromEvent, launchItem, presenceItem, updateItem, type FeedItem, type FeedPayload, type RoomRef } from "./feed";

/**
 * F-1 LIVING CITY — server side.
 *
 * Presence ("who is inside which building"): anonymous visitors in a room view beat POST /api/life/presence; each
 * beat is an ephemeral `life.presence` broadcast (LISTEN/NOTIFY fan-out, so every instance sees every beat) and
 * every instance folds the beats it relays into this in-memory table. A cold instance is complete again after one
 * beat period (15 s). Nothing is persisted: presence is not worth a write per visitor.
 *
 * Feed backfill (GET /api/feed): the last ticker-worthy persisted world events + launches in the next 24 h + the
 * current presence counts, so a fresh map shows a full ticker before the first live event arrives.
 */

type Seat = { room: string | null; at: number };
type Store = { seats: Map<string, Seat>; listening: boolean };
const g = globalThis as unknown as { __vtLife?: Store };
const store: Store = (g.__vtLife ??= { seats: new Map(), listening: false });

function listen() {
  if (store.listening) return;
  store.listening = true;
  bus.on("event", (e: WorldEvent) => {
    if (e.type !== PRESENCE_EVENT) return;
    const id = typeof e.payload.clientId === "string" ? e.payload.clientId : null;
    if (!id) return;
    const room = typeof e.payload.room === "string" ? e.payload.room : null;
    store.seats.set(id, { room, at: Date.now() });
    if (store.seats.size > 5000) prune();
  });
}

function prune() {
  const dead = Date.now() - PRESENCE_TTL_MS;
  for (const [k, s] of store.seats) if (s.at < dead || !s.room) store.seats.delete(k);
}

/** slug -> people inside right now */
export function presenceCounts(): Record<string, number> {
  prune();
  const out: Record<string, number> = {};
  for (const s of store.seats.values()) if (s.room) out[s.room] = (out[s.room] ?? 0) + 1;
  return out;
}

/** one beat: `room` = the building the visitor is inside (null = left), `prev` = where they were before */
export async function beat(clientId: string, room: string | null, prev: string | null): Promise<void> {
  await getDb(); // LISTEN active on this instance
  listen();
  await broadcast(PRESENCE_EVENT, { clientId, room, prev });
}

export async function feed(): Promise<FeedPayload> {
  const db = await getDb();
  listen();
  const rooms = await listLiveRooms();
  const byId = new Map<string, RoomRef>(rooms.map((r) => [r.id, { slug: r.slug, name: r.profile.name }]));
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const items: FeedItem[] = [];

  const ev = await db
    .select()
    .from(schema.events)
    .where(inArray(schema.events.type, [...FEED_EVENT_TYPES]))
    .orderBy(desc(schema.events.id))
    .limit(80);
  for (const e of ev) {
    const it = feedFromEvent({ id: e.id, type: e.type, roomId: e.roomId, payload: e.payload, createdAt: e.createdAt.toISOString() }, (id) => (id ? (byId.get(id) ?? null) : null));
    // only rooms that are still live on the map (a click flies there)
    if (it && (!it.slug || bySlug.has(it.slug))) items.push(it);
    if (items.length >= 24) break;
  }

  // room updates (posts, milestones) straight from their table: seeded demo posts have no event
  try {
    const ups = await db.select().from(roomUpdates).orderBy(desc(roomUpdates.createdAt)).limit(12);
    for (const u of ups) {
      const r = rooms.find((x) => x.id === u.roomId);
      if (!r) continue;
      const it = updateItem(u.id, r.slug, r.profile.name, u.title, u.kind, u.createdAt.toISOString());
      if (it && !items.some((x) => x.id === it.id)) items.push(it);
    }
  } catch {
    // launches lane missing in this DB
  }

  const now = Date.now();
  try {
    const ls = await db
      .select()
      .from(launches)
      .where(and(isNull(launches.cancelledAt), lt(launches.startsAt, new Date(now + 24 * 3600_000)), gt(launches.startsAt, new Date(now - 6 * 3600_000))))
      .orderBy(launches.startsAt)
      .limit(12);
    for (const l of ls) {
      const r = rooms.find((x) => x.id === l.roomId);
      if (!r) continue;
      const it = launchItem(l.id, r.slug, r.profile.name, l.startsAt.toISOString(), l.durationMinutes, now);
      if (it) items.push(it);
    }
  } catch {
    // launches lane missing in this DB: the feed still works
  }

  // a quiet city still has news: the newest neighbour, the vote leaders, the district itself (all real data)
  if (items.length < 6) {
    const newest = rooms.filter((r) => !r.isSeed && r.placedAt).sort((a, b) => Date.parse(b.placedAt!) - Date.parse(a.placedAt!))[0];
    if (newest && !items.some((x) => x.kind === "neighbor" && x.slug === newest.slug))
      items.push({ id: `fact:newest:${newest.slug}`, kind: "neighbor", text: `Newest neighbor: ${newest.profile.name}`, slug: newest.slug, at: newest.placedAt!, tone: "gold" });
    const leaders = [...rooms].filter((r) => r.netVotes > 0).sort((a, b) => b.netVotes - a.netVotes).slice(0, 2);
    for (const r of leaders) items.push({ id: `fact:votes:${r.slug}`, kind: "votes", text: `${r.profile.name} leads with ${r.netVotes} votes`, slug: r.slug, at: new Date(now - 3600_000).toISOString(), tone: "gold" });
    const cats = new Set(rooms.map((r) => r.profile.category)).size;
    items.push({ id: "fact:district", kind: "neighbor", text: `${rooms.length} brands live in the Tribe · ${cats} districts`, slug: null, at: new Date(now - 7200_000).toISOString(), tone: "plain" });
  }

  const presence = presenceCounts();
  for (const [slug, n] of Object.entries(presence)) {
    const r = bySlug.get(slug);
    if (r && n > 0) items.push(presenceItem(slug, r.profile.name, n));
  }
  return { items, presence };
}
