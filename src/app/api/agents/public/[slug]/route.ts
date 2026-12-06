import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { publicDownloads } from "@/features/agents/server/files";

export const dynamic = "force-dynamic";

/** GET /api/agents/public/<slug> — a LIVE room's approved links, opening hours and downloads (with sizes + counts). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await getDb();
  const [row] = await db
    .select({ ownerId: schema.rooms.ownerId, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.approvedVersionId)))
    .limit(1);
  if (!row) return Response.json({ error: "Not found" }, { status: 404 });
  const downloads = await publicDownloads(row.ownerId, row.profile.downloads ?? []);
  return Response.json(
    { links: row.profile.links ?? [], hours: row.profile.hours ?? null, downloads },
    { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } },
  );
}
