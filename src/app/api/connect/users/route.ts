import { and, ilike, ne, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { authed } from "@/features/connect/server/http";
import { blockSet, pub } from "@/features/connect/server/core";

export const dynamic = "force-dynamic";

/** GET ?q= — member lookup for invites (signed-in only; handles + display names, never emails). */
export const GET = authed(async ({ user, url }) => {
  const q = (url.searchParams.get("q") ?? "").trim().replace(/^@/, "").replace(/[%_\\]/g, "").slice(0, 40);
  if (q.length < 2) return { users: [] };
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.users)
    .where(and(ne(schema.users.id, user.id), or(ilike(schema.users.username, `${q}%`), ilike(schema.users.displayName, `${q}%`))))
    .limit(12);
  const blocked = await blockSet(user.id);
  // seed placeholder owners (owner-<slug>) aren't real people to invite
  return { users: rows.filter((u) => !blocked.has(u.id) && !u.username.startsWith("owner-")).slice(0, 8).map(pub) };
});
