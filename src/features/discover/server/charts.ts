import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bus, type WorldEvent } from "@/lib/events";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";
import { BRIEF_SLUGS } from "../brands";
import { CHARTS_TTL_MS, type ChartBoard, type ChartRow, type ChartsDTO } from "../types";

/**
 * #10 TRIBE CHARTS — weekly leaderboards, computed server-side with four cheap grouped queries over indexed
 * tables (votes, analytics_events, rooms) and cached in memory for CHARTS_TTL_MS per demo flag.
 *
 *   votes    most net votes cast in the last 7 days (falls back to all-time net votes when nobody voted yet)
 *   growing  visitors this week vs the week before (enter + profile opens, distinct browsers)
 *   visited  most visitors this week
 *   newest   newest rooms on the map
 *
 * Demo flag: `demo=false` drops the fictional DEMO brands (seeded rooms that are not among the brief's ten) and
 * the synthetic is_demo analytics. The brief's ten brands and member rooms always count.
 */

const WEEK_MS = 7 * 864e5;
const TOP = 5;
type Row = Record<string, unknown>;

async function rows(q: ReturnType<typeof sql>): Promise<Row[]> {
  const db = await getDb();
  const r = (await db.execute(q)) as unknown;
  return (Array.isArray(r) ? r : ((r as { rows?: Row[] }).rows ?? [])) as Row[];
}

/** a seeded room that is not one of the brief's ten = a fictional demo brand (C-9 also sets LiveRoom.isDemo) */
export function isDemoRoom(r: Pick<LiveRoom, "slug" | "isSeed"> & { isDemo?: boolean }): boolean {
  return r.isDemo ?? (r.isSeed && !BRIEF_SLUGS.has(r.slug));
}

const g = globalThis as unknown as { __vtCharts?: Map<string, { at: number; p: Promise<ChartsDTO> }> };
const cache = (g.__vtCharts ??= new Map());
// standings change with votes and new rooms: drop the cache on those (every instance relays all events to its bus)
const gb = globalThis as unknown as { __vtChartsBus?: boolean };
if (!gb.__vtChartsBus) {
  gb.__vtChartsBus = true;
  bus.on("event", (e: WorldEvent) => {
    if (e.type === "room.voted" || e.type === "room.placed" || e.type === "world.refresh") cache.clear();
  });
}

export function chartsDemoDefault(): boolean {
  return process.env.VT_CHARTS_DEMO !== "0";
}

export function getCharts(opts: { demo?: boolean } = {}): Promise<ChartsDTO> {
  const demo = opts.demo ?? chartsDemoDefault();
  const key = demo ? "demo" : "real";
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CHARTS_TTL_MS) return hit.p;
  const p = compute(demo).catch((e) => {
    cache.delete(key);
    throw e;
  });
  cache.set(key, { at: Date.now(), p });
  return p;
}

/** drop the cache (a vote / a new room can call this; the TTL covers everything else) */
export function invalidateCharts() {
  cache.clear();
}

const ago = (iso: string | null, now: number) => {
  if (!iso) return "";
  const m = Math.max(0, (now - Date.parse(iso)) / 60_000);
  if (m < 60) return `${Math.max(1, Math.round(m))}m ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};

async function compute(demo: boolean): Promise<ChartsDTO> {
  const now = Date.now();
  const since = new Date(now - WEEK_MS);
  const prev = new Date(now - 2 * WEEK_MS);
  const live = (await listLiveRooms()).filter((r) => demo || !isDemoRoom(r));
  const byId = new Map(live.map((r) => [r.id, r]));
  const row = (r: LiveRoom, value: number, label: string): ChartRow => ({
    slug: r.slug,
    name: r.profile.name,
    category: r.profile.category,
    brand: r.profile.brand?.primary ?? null,
    value,
    label,
    demo: isDemoRoom(r),
  });
  const ids = live.map((r) => r.id);
  if (!ids.length) return { at: new Date(now).toISOString(), since: since.toISOString(), demo, boards: [] };
  const idList = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );

  const [weekVotes, visits] = await Promise.all([
    rows(sql`SELECT room_id, COALESCE(SUM(value), 0)::int AS net, COUNT(*)::int AS n
             FROM votes WHERE updated_at >= ${since.toISOString()}::timestamptz AND room_id IN (${idList})
             GROUP BY room_id`),
    // visitors = distinct browsers (anonymous hits without a client id count once each)
    rows(sql`SELECT room_id,
               COUNT(DISTINCT COALESCE(client_hash, id::text)) FILTER (WHERE created_at >= ${since.toISOString()}::timestamptz)::int AS cur,
               COUNT(DISTINCT COALESCE(client_hash, id::text)) FILTER (WHERE created_at < ${since.toISOString()}::timestamptz)::int AS prev
             FROM analytics_events
             WHERE created_at >= ${prev.toISOString()}::timestamptz AND kind IN ('enter', 'profile_open', 'map_view')
               AND room_id IN (${idList}) ${demo ? sql`` : sql`AND is_demo = false`}
             GROUP BY room_id`),
  ]);

  /* most votes this week */
  let votesRows = weekVotes
    .map((v) => ({ r: byId.get(String(v.room_id)), net: Number(v.net) }))
    .filter((x): x is { r: LiveRoom; net: number } => !!x.r && x.net > 0)
    .sort((a, b) => b.net - a.net || b.r.netVotes - a.r.netVotes)
    .slice(0, TOP)
    .map(({ r, net }) => row(r, net, `+${net}`));
  let votesFallback: ChartBoard["fallback"] = null;
  if (!votesRows.length) {
    votesFallback = "all-time";
    votesRows = [...live]
      .filter((r) => r.netVotes > 0)
      .sort((a, b) => b.netVotes - a.netVotes || a.profile.name.localeCompare(b.profile.name))
      .slice(0, TOP)
      .map((r) => row(r, r.netVotes, `${r.netVotes}`));
  }

  /* visits */
  const vis = visits
    .map((v) => ({ r: byId.get(String(v.room_id)), cur: Number(v.cur), prev: Number(v.prev) }))
    .filter((x): x is { r: LiveRoom; cur: number; prev: number } => !!x.r);
  const visited = vis
    .filter((x) => x.cur > 0)
    .sort((a, b) => b.cur - a.cur || b.r.netVotes - a.r.netVotes)
    .slice(0, TOP)
    .map(({ r, cur }) => row(r, cur, `${cur}`));
  const growing = vis
    .filter((x) => x.cur > x.prev)
    .map((x) => ({ ...x, growth: x.prev > 0 ? (x.cur - x.prev) / x.prev : x.cur }))
    .sort((a, b) => b.growth - a.growth || b.cur - a.cur)
    .slice(0, TOP)
    .map(({ r, cur, prev: p, growth }) => row(r, Math.round(growth * 100), p > 0 ? `+${Math.round(growth * 100)}%` : `+${cur} new`));

  /* newest */
  const newest = [...live]
    .filter((r) => r.placedAt)
    .sort((a, b) => Date.parse(b.placedAt!) - Date.parse(a.placedAt!))
    .slice(0, TOP)
    .map((r) => row(r, Date.parse(r.placedAt!), ago(r.placedAt, now)));

  const boards: ChartBoard[] = [
    { key: "votes", title: "Most votes", blurb: votesFallback ? "all-time net votes (no votes cast this week yet)" : "net votes cast in the last 7 days", rows: votesRows, fallback: votesFallback },
    { key: "growing", title: "Fastest growing", blurb: "visitors this week vs last week", rows: growing, fallback: null },
    { key: "visited", title: "Most visited", blurb: "visitors in the last 7 days", rows: visited, fallback: null },
    { key: "newest", title: "Newest", blurb: "latest rooms to move in", rows: newest, fallback: null },
  ];
  return { at: new Date(now).toISOString(), since: since.toISOString(), demo, boards };
}
