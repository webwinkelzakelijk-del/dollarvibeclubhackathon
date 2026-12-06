import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { liveRoomBySlug } from "@/features/community/server/util";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";
import { LiveBrandSpace } from "@/features/live/ui/LiveBrandSpace";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load(slug: string) {
  try {
    const room = await liveRoomBySlug(slug);
    const db = await getDb();
    const [v] = await db
      .select({ profile: schema.roomVersions.profile })
      .from(schema.rooms)
      .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
      .where(eq(schema.rooms.id, room.id))
      .limit(1);
    return { ...room, category: v?.profile.category ?? "" };
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load((await params).slug);
  return { title: r ? `${r.name} · brand space · Vibe Tribe` : "Brand space · Vibe Tribe", robots: { index: false } };
}

/** R-3: a brand's live space (door -> chat, presence, voice/video, screen share). */
export default async function LivePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const r = await load(slug);
  if (!r) notFound();
  return <LiveBrandSpace slug={r.slug} name={r.name} ownerName={r.ownerName} category={r.category} enter={sp.enter === "1"} />;
}
