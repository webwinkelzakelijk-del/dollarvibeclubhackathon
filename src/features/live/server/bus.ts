import "server-only";
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import { getDb, getNotifier } from "@/db";
import * as t from "@/db/schema-live";
import { bus, type WorldEvent } from "@/lib/events";

/**
 * R-3 live fan-out on the EXISTING realtime stack: the same Postgres LISTEN/NOTIFY channel and in-process `bus`
 * as src/lib/events.ts, but every live event carries an AUDIENCE and only /api/live/stream delivers it, filtered
 * per subscriber (/api/events drops every `live.*` type, so chat, doorbell names and WebRTC SDP never reach the
 * public world stream).
 *
 *   aud.room  -> everyone inside that brand space        aud.to  -> one participant (pid) of that space
 *   aud.mgr   -> the owner + co-owners of that room      aud.ring -> the guest waiting on that doorbell ring
 *
 * persist=true also writes `live_events` (bigserial id = the SSE id) so a reconnecting EventSource gets what it
 * missed via Last-Event-ID; ephemeral events (poses, typing, reactions) are NOTIFY-only. Payloads too big for
 * NOTIFY (an SDP offer can be ~6 KB) travel as a pointer that each instance resolves once.
 */
export type Aud = t.LiveAud;
export type LiveBusEvent = { id: number; type: string; aud: Aud; payload: Record<string, unknown> };

const NOTIFY_MAX = 7000;

export async function liveEmit(type: string, aud: Aud, payload: Record<string, unknown>, persist = false): Promise<number> {
  let id = 0;
  if (persist) {
    const db = await getDb();
    const [row] = await db.insert(t.events).values({ type, aud, payload }).returning({ id: t.events.id });
    id = Number(row.id);
    maybePrune();
  }
  const evt: WorldEvent = { id: 0, type, roomId: null, payload: { __lid: id, __aud: aud, ...payload }, createdAt: new Date().toISOString() };
  const json = JSON.stringify(evt);
  if (json.length <= NOTIFY_MAX) {
    await (await getNotifier()).notify(json);
  } else if (id) {
    const ptr: WorldEvent = { id: 0, type: "live.ptr", roomId: null, payload: { __lid: id }, createdAt: evt.createdAt };
    await (await getNotifier()).notify(JSON.stringify(ptr));
  } else {
    bus.emit("event", evt); // too big and not persisted: this instance only
  }
  return id;
}

/* ------------------------------- subscribe (per SSE connection) ------------------------------- */

const g = globalThis as unknown as { __vtLivePtr?: Map<number, Promise<LiveBusEvent | null>> };
const ptrCache = (g.__vtLivePtr ??= new Map());

async function loadById(id: number): Promise<LiveBusEvent | null> {
  const db = await getDb();
  const [r] = await db.select().from(t.events).where(eq(t.events.id, id)).limit(1);
  return r ? { id: Number(r.id), type: r.type, aud: r.aud, payload: r.payload } : null;
}

function resolvePtr(id: number): Promise<LiveBusEvent | null> {
  let p = ptrCache.get(id);
  if (!p) {
    p = loadById(id).catch(() => null);
    ptrCache.set(id, p);
    if (ptrCache.size > 400) for (const k of ptrCache.keys()) if (ptrCache.size > 200) ptrCache.delete(k);
  }
  return p;
}

/** Listen to every live event on this instance. Returns an unsubscribe. */
export function onLive(cb: (e: LiveBusEvent) => void): () => void {
  const handler = (w: WorldEvent) => {
    if (!w || typeof w.type !== "string" || !w.type.startsWith("live.")) return;
    const p = (w.payload ?? {}) as Record<string, unknown>;
    if (w.type === "live.ptr") {
      const id = Number(p.__lid);
      if (id) void resolvePtr(id).then((e) => e && cb(e));
      return;
    }
    const { __lid, __aud, ...payload } = p;
    cb({ id: Number(__lid) || 0, type: w.type, aud: (__aud ?? {}) as Aud, payload });
  };
  bus.on("event", handler);
  return () => bus.off("event", handler);
}

/** Persisted live events after `since` (max 5 minutes old), oldest first. */
export async function liveSince(since: number, limit = 400): Promise<LiveBusEvent[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.events)
    .where(and(gt(t.events.id, since), gt(t.events.createdAt, new Date(Date.now() - 5 * 60_000))))
    .orderBy(asc(t.events.id))
    .limit(limit);
  return rows.map((r) => ({ id: Number(r.id), type: r.type, aud: r.aud, payload: r.payload }));
}

export async function liveCursor(): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ m: sql<number>`coalesce(max(${t.events.id}), 0)` }).from(t.events);
  return Number(r?.m ?? 0);
}

/** The log is only a replay buffer: drop rows older than 15 minutes (at most once a minute per instance). */
let lastPrune = 0;
function maybePrune() {
  const now = Date.now();
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  void getDb()
    .then((db) => db.delete(t.events).where(lt(t.events.createdAt, new Date(now - 15 * 60_000))))
    .catch(() => {});
}
