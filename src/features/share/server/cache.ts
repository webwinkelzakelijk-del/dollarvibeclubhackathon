import "server-only";
import { eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { shareOgCache } from "@/db/schema-share";
import { sha256 } from "@/lib/crypto";

/** Bump when the card/map layout changes so every cached image re-renders once. */
export const RENDER_REV = "r10";

const inflight = new Map<string, Promise<Buffer>>();

/**
 * One whole render (data load + room rasters + composite) at a time per instance, so concurrent
 * share requests queue instead of each holding their art + bitmaps in memory at once (512 MiB box).
 */
let renderChain: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const p = renderChain.then(fn, fn);
  renderChain = p.catch(() => {});
  return p;
}

export function cacheKey(kind: string, ...parts: (string | number)[]): string {
  const raw = parts.join("|");
  return `${kind}:${RENDER_REV}:${raw.length > 120 ? sha256(raw) : raw}`;
}

/**
 * Render once, serve many: returns the cached PNG for `key`, or renders it, stores it in Postgres
 * and returns it. Concurrent requests for the same key on this instance share one render.
 */
export async function cachedPng(key: string, render: () => Promise<Buffer>): Promise<{ png: Buffer; hit: boolean }> {
  const db = await getDb();
  const [row] = await db.select({ png: shareOgCache.png }).from(shareOgCache).where(eq(shareOgCache.key, key)).limit(1);
  if (row) {
    void db
      .update(shareOgCache)
      .set({ hits: sql`${shareOgCache.hits} + 1` })
      .where(eq(shareOgCache.key, key))
      .catch(() => {});
    return { png: row.png, hit: true };
  }
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      try {
        const png = await exclusive(render);
        await db
          .insert(shareOgCache)
          .values({ key, png, bytes: png.length })
          .onConflictDoNothing()
          .catch((e) => console.warn("[share] cache write failed", e));
        // Map snapshots are per-view; keep the table small.
        if (key.startsWith("snap:") && Math.random() < 0.1) {
          await db
            .delete(shareOgCache)
            .where(sql`${shareOgCache.key} LIKE 'snap:%' AND ${lt(shareOgCache.createdAt, new Date(Date.now() - 3 * 864e5))}`)
            .catch(() => {});
        }
        return png;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
  }
  return { png: await p, hit: false };
}

/**
 * Get-or-make for intermediate rasters (per-room map tiles) used INSIDE a render: no render lock
 * (the caller already holds it), no in-flight dedupe. Stored in the same table.
 */
export async function cachedRaster(key: string, make: () => Promise<Buffer | null>): Promise<Buffer | null> {
  const db = await getDb();
  const [row] = await db.select({ png: shareOgCache.png }).from(shareOgCache).where(eq(shareOgCache.key, key)).limit(1);
  if (row) return row.png;
  const png = await make();
  if (png) await db.insert(shareOgCache).values({ key, png, bytes: png.length }).onConflictDoNothing().catch(() => {});
  return png;
}
