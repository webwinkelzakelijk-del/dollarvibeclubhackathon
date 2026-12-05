import { sql } from "drizzle-orm";
import type { DB } from "./index";
import * as schema from "./schema";
import { hashPassword, newId, randomToken } from "@/lib/crypto";
import { DEFAULT_MAINFRAME, SEED_BRANDS } from "./seed-data";
import { placeholderArt, seedArtFor } from "./seed-art";

/**
 * Runs once on an empty database (called from getDb()).
 *  - Admin + judge accounts (password: SEED_PASSWORD env, default "vibetribe-demo").
 *    Judges are admins (admin is a superset: they can also build a room as a member).
 *    They start UNPAID and UNCONNECTED so they experience the real member flow.
 *  - The ten demo brands, approved and placed on the p.10 square layout.
 */
export const SEED_ACCOUNTS = ["admin", "tommy", "judge1", "judge2", "judge3", "judge4", "judge5"];

export async function seedIfEmpty(db: DB): Promise<void> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(schema.users);
  if (Number(n) > 0) return;
  const password = process.env.SEED_PASSWORD || "vibetribe-demo";

  for (const username of SEED_ACCOUNTS) {
    await db.insert(schema.users).values({
      id: newId("usr"),
      username,
      email: `${username}@vibetribe.test`,
      displayName: username === "tommy" ? "Tommy" : username[0].toUpperCase() + username.slice(1),
      passwordHash: hashPassword(password),
      role: "admin",
    });
  }

  const now = new Date();
  for (const b of SEED_BRANDS) {
    const userId = newId("usr");
    await db.insert(schema.users).values({
      id: userId,
      username: `owner-${b.slug}`,
      email: `${b.slug}@vibetribe.test`,
      displayName: b.profile.ownerName,
      passwordHash: hashPassword(randomToken()),
      role: "member",
      membershipPaidAt: now,
      agentConnectedAt: now,
    });
    const roomId = newId("room");
    const versionId = newId("ver");
    const art = seedArtFor(b.slug);
    await db.insert(schema.rooms).values({ id: roomId, slug: b.slug, ownerId: userId, gridX: b.x, gridY: b.y, isSeed: true, placedAt: now });
    await db.insert(schema.roomVersions).values({
      id: versionId,
      roomId,
      version: 1,
      status: "approved",
      source: "seed",
      artKind: "svg",
      artSvg: art?.svg ?? placeholderArt(b.profile.name),
      mainframe: art?.mainframe ?? DEFAULT_MAINFRAME,
      profile: b.profile,
      submittedAt: now,
      reviewedAt: now,
    });
    await db.update(schema.rooms).set({ approvedVersionId: versionId }).where(sql`${schema.rooms.id} = ${roomId}`);
  }
  console.log(`[db] seeded ${SEED_ACCOUNTS.length} admin/judge accounts and ${SEED_BRANDS.length} demo rooms`);
}
