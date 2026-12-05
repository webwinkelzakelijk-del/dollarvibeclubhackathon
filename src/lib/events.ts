import "server-only";
import { EventEmitter } from "node:events";
import { getDb, schema } from "@/db";

/**
 * Live world events. Persisted to the `events` table (feed / "new arrivals")
 * and broadcast in-process to SSE subscribers (/api/events). We run one container,
 * so an in-process emitter is enough.
 */
export type WorldEventType =
  | "room.draft_created"
  | "room.submitted"
  | "room.approved"
  | "room.placed"
  | "room.changes_requested"
  | "room.voted"
  | (string & {});

export type WorldEvent = { id: number; type: WorldEventType; roomId: string | null; payload: Record<string, unknown>; createdAt: string };

const g = globalThis as unknown as { __vtBus?: EventEmitter };
export const bus: EventEmitter = (g.__vtBus ??= new EventEmitter().setMaxListeners(1000));

export async function emitEvent(type: WorldEventType, roomId: string | null, payload: Record<string, unknown> = {}): Promise<WorldEvent> {
  const db = await getDb();
  const [row] = await db.insert(schema.events).values({ type, roomId, payload }).returning();
  const evt: WorldEvent = { id: row.id, type, roomId, payload, createdAt: row.createdAt.toISOString() };
  bus.emit("event", evt);
  return evt;
}
