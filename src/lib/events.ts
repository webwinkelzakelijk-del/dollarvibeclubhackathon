import "server-only";
import { EventEmitter } from "node:events";
import { gt, asc } from "drizzle-orm";
import { getDb, getNotifier, schema } from "@/db";

/**
 * Live world events.
 *
 *  emitEvent(type, roomId, payload)  -> persisted in `events` (id is the SSE id; replayable after
 *                                       reconnect / cold start / redeploy) AND broadcast live.
 *  broadcast(type, payload)          -> ephemeral, NOT persisted (avatar positions, chat typing,
 *                                       presence). Keep payloads < 6 KB.
 *
 * Fan-out goes through Postgres LISTEN/NOTIFY so it works across container instances
 * (breezedeploy autoscale) and survives scale-to-zero; each instance relays to its local `bus`,
 * which /api/events streams to browsers as `event: world`.
 */
export type WorldEventType =
  | "room.draft_created"
  | "room.submitted"
  | "room.approved"
  | "room.placed"
  | "room.changes_requested"
  | "room.voted"
  | "presence"
  | (string & {});

export type WorldEvent = {
  /** Persisted events have a numeric id; ephemeral broadcasts have id 0. */
  id: number;
  type: WorldEventType;
  roomId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
};

const g = globalThis as unknown as { __vtBus?: EventEmitter };
export const bus: EventEmitter = (g.__vtBus ??= new EventEmitter().setMaxListeners(5000));

/** Persisted + live. */
export async function emitEvent(type: WorldEventType, roomId: string | null, payload: Record<string, unknown> = {}): Promise<WorldEvent> {
  const db = await getDb();
  const [row] = await db.insert(schema.events).values({ type, roomId, payload }).returning();
  const evt: WorldEvent = { id: row.id, type, roomId, payload, createdAt: row.createdAt.toISOString() };
  await publish(evt);
  return evt;
}

/** Ephemeral, live only. */
export async function broadcast(type: WorldEventType, payload: Record<string, unknown> = {}, roomId: string | null = null): Promise<void> {
  await publish({ id: 0, type, roomId, payload, createdAt: new Date().toISOString() });
}

async function publish(evt: WorldEvent): Promise<void> {
  const notifier = await getNotifier();
  const json = JSON.stringify(evt);
  if (json.length > 7500) {
    // Too big for NOTIFY: relay locally only (persisted events can still be replayed by id).
    bus.emit("event", evt);
    return;
  }
  await notifier.notify(json);
}

/** Persisted events after `lastId` (for Last-Event-ID replay), oldest first. */
export async function eventsSince(lastId: number, limit = 200): Promise<WorldEvent[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.events).where(gt(schema.events.id, lastId)).orderBy(asc(schema.events.id)).limit(limit);
  return rows.map((r) => ({ id: r.id, type: r.type, roomId: r.roomId, payload: r.payload, createdAt: r.createdAt.toISOString() }));
}
