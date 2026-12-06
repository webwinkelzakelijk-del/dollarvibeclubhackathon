import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { siteSettings } from "@/db/schema-season";
import { bus, emitEvent, type WorldEvent } from "@/lib/events";
import { isSeason, SEASON_EVENT, type Season } from "./types";

/**
 * F-2: the active season, stored server-side (site_settings, key "season"). Reads are cached in memory for a few
 * seconds (the root layout reads it on every dynamic page); a change is persisted, emitted as a replayable world
 * event (`site.season`, pushed to every open world over the one SSE stream) and refreshes this instance's cache.
 * Other instances pick it up from the same event via the bus (LISTEN/NOTIFY) or when the TTL runs out.
 */
const KEY = "season";
const TTL_MS = 5000;
const g = globalThis as unknown as { __vtSeason?: { value: Season; at: number; hooked?: boolean } };

function cache() {
  const c = (g.__vtSeason ??= { value: "none", at: 0 });
  if (!c.hooked) {
    c.hooked = true;
    bus.on("event", (evt: WorldEvent) => {
      if (evt.type === SEASON_EVENT && isSeason(evt.payload?.season)) {
        c.value = evt.payload.season;
        c.at = Date.now();
      }
    });
  }
  return c;
}

export async function getSeason(): Promise<Season> {
  const c = cache();
  if (Date.now() - c.at < TTL_MS) return c.value;
  try {
    const db = await getDb();
    const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, KEY)).limit(1);
    c.value = isSeason(row?.value) ? row.value : "none";
    c.at = Date.now();
  } catch (e) {
    console.warn("[season] read failed", e);
  }
  return c.value;
}

/** never throws, never touches the DB while `next build` prerenders static pages */
export async function getSeasonSafe(): Promise<Season> {
  if (process.env.NEXT_PHASE === "phase-production-build") return "none";
  try {
    return await getSeason();
  } catch {
    return "none";
  }
}

export async function setSeason(season: Season, by: string | null = null): Promise<Season> {
  const db = await getDb();
  await db
    .insert(siteSettings)
    .values({ key: KEY, value: season })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value: season, updatedAt: new Date() } });
  const c = cache();
  c.value = season;
  c.at = Date.now();
  await emitEvent(SEASON_EVENT, null, { season, by });
  return season;
}
