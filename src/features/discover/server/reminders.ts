import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { emitEvent } from "@/lib/events";
import { LIVE_ALERT_WINDOW_MS, REMINDER_LEAD_MS, type LaunchAlertPayload, type LaunchAlertType } from "../types";

/**
 * #9 SCHEDULED PRE-LAUNCH REMINDERS. The container scales to zero, so there is no cron: every open world map pings
 * GET /api/discover/alerts about once a minute, and that request runs `tickLaunchAlerts()` (throttled to one run per
 * TICK_MS per instance). A run emits, once per launch (deduped against the persisted `events` table):
 *   launch.reminder  the launch starts within REMINDER_LEAD_MS (10 min)       -> "NAME goes live in 10 min"
 *   launch.live      the launch started less than LIVE_ALERT_WINDOW_MS ago    -> "NAME opened their room (live now)"
 * Both travel on the existing SSE stream (event: world); clients only alert for rooms they follow, and dedupe again
 * on their side (their own launch-time check is the fallback when no map was open to tick).
 */

const TICK_MS = 10_000;
type Row = Record<string, unknown>;
const g = globalThis as unknown as { __vtLaunchTick?: { at: number; p: Promise<number> | null } };
const st = (g.__vtLaunchTick ??= { at: 0, p: null });

async function rows(q: ReturnType<typeof sql>): Promise<Row[]> {
  const db = await getDb();
  const r = (await db.execute(q)) as unknown;
  return (Array.isArray(r) ? r : ((r as { rows?: Row[] }).rows ?? [])) as Row[];
}

/** run the reminder scan (throttled); resolves to the number of alerts emitted */
export function tickLaunchAlerts(): Promise<number> {
  if (st.p) return st.p;
  if (Date.now() - st.at < TICK_MS) return Promise.resolve(0);
  st.at = Date.now();
  st.p = scan()
    .catch((e) => {
      console.warn("[discover] launch alert tick failed", e);
      return 0;
    })
    .finally(() => {
      st.p = null;
    });
  return st.p;
}

async function scan(): Promise<number> {
  const now = Date.now();
  const from = new Date(now - LIVE_ALERT_WINDOW_MS).toISOString();
  const to = new Date(now + REMINDER_LEAD_MS).toISOString();
  // launches + their room's display name (approved version's profile), only for rooms on the map
  const due = await rows(sql`
    SELECT l.id, l.room_id, l.title, l.starts_at, r.slug, v.profile->>'name' AS name
    FROM launches l
    JOIN rooms r ON r.id = l.room_id AND r.grid_x IS NOT NULL
    LEFT JOIN room_versions v ON v.id = r.approved_version_id
    WHERE l.cancelled_at IS NULL AND l.starts_at > ${from}::timestamptz AND l.starts_at <= ${to}::timestamptz
    ORDER BY l.starts_at
    LIMIT 50`);
  if (!due.length) return 0;
  const sent = await rows(sql`
    SELECT type, payload->>'launchId' AS launch_id FROM events
    WHERE type IN ('launch.reminder', 'launch.live') AND created_at > ${new Date(now - 864e5).toISOString()}::timestamptz`);
  const done = new Set(sent.map((s) => `${s.type}:${s.launch_id}`));
  let n = 0;
  for (const d of due) {
    const startsAt = d.starts_at instanceof Date ? d.starts_at : new Date(String(d.starts_at));
    const type: LaunchAlertType = startsAt.getTime() > now ? "launch.reminder" : "launch.live";
    const id = String(d.id);
    if (done.has(`${type}:${id}`)) continue;
    // never send a stale reminder after the live alert went out
    if (type === "launch.reminder" && done.has(`launch.live:${id}`)) continue;
    const payload: LaunchAlertPayload = { launchId: id, slug: String(d.slug), roomName: String(d.name ?? d.slug), title: String(d.title), startsAt: startsAt.toISOString() };
    await emitEvent(type, String(d.room_id), payload);
    done.add(`${type}:${id}`);
    n++;
  }
  return n;
}
