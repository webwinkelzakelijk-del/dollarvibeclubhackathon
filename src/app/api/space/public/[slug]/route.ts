import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Profile } from "@/lib/profile";
import { ensureSeedSpaces } from "@/features/space/server/backfill";

export const dynamic = "force-dynamic";

/** Public: the APPROVED space of a live room (what visitors see). Used by the interior overlay as a fallback. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return Response.json({ space: null }, { status: 400 });
  await ensureSeedSpaces();
  const db = await getDb();
  const [row] = await db
    .select({ profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.approvedVersionId)))
    .limit(1);
  const space = (row?.profile as Profile | undefined)?.space ?? null;
  return Response.json({ space }, { headers: { "Cache-Control": "public, max-age=60" } });
}
