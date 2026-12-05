import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { SpaceSchema } from "@/lib/profile";
import { SEED_SPACES } from "../seed-spaces";

/**
 * Lane N — idempotent lazy backfill: gives a few demo brands a tasteful example space by setting
 * profile.space on their seed rooms' APPROVED version (only when it has none yet; members' rooms
 * are never touched). Runs once per process on first editor / API / MCP use.
 */
const g = globalThis as unknown as { __vtSpaceBackfill?: Promise<void> };

export function ensureSeedSpaces(): Promise<void> {
  g.__vtSpaceBackfill ??= (async () => {
    try {
      const db = await getDb();
      for (const [slug, raw] of Object.entries(SEED_SPACES)) {
        const space = SpaceSchema.parse(raw);
        await db.execute(sql`
          UPDATE room_versions v SET profile = jsonb_set(v.profile, '{space}', ${JSON.stringify(space)}::jsonb)
          FROM rooms r
          WHERE r.slug = ${slug} AND r.is_seed = true AND v.room_id = r.id AND v.id = r.approved_version_id
            AND NOT (v.profile ? 'space')`);
      }
    } catch (e) {
      console.error("[space] seed backfill failed", e);
      g.__vtSpaceBackfill = undefined;
    }
  })();
  return g.__vtSpaceBackfill;
}
