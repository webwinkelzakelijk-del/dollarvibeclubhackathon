import type { Metadata } from "next";
import { World } from "@/components/world/World";
import { engineHint, likelyDaylight, loadWorld, siteOrigin, worldBootScript } from "@/components/world/server";
import { listLiveRooms } from "@/lib/rooms";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Share links: rich previews for /p/<slug>. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const room = (await listLiveRooms().catch(() => [])).find((r) => r.slug === slug);
  if (!room) return { title: "Vibe Tribe — World map" };
  const p = room.profile;
  const title = `${p.name} — ${p.tagline}`;
  const description = [
    `${p.ownerName}${p.region ? ` · ${p.region}` : ""}, ${p.country}.`,
    p.metric ? `${p.metric.value} ${p.metric.label}.` : "",
    p.story,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 280);
  const image = { url: `/api/og/${encodeURIComponent(slug)}`, width: 1200, height: 630, alt: `${p.name} on Vibe Tribe` };
  return {
    metadataBase: await siteOrigin(),
    title: `${p.name} · Vibe Tribe`,
    description,
    alternates: { canonical: `/p/${slug}` },
    openGraph: { title, description, url: `/p/${slug}`, siteName: "Vibe Tribe", type: "profile", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** Opens the world centred on this room with its public profile already open (no sign-in needed). */
export default async function SharedProfile({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = sp.tab;
  const engine = await engineHint(sp);
  const engine3d = engine === "3d";
  const { rooms, assets } = await loadWorld();
  return (
    <>
      <World initialRooms={rooms} initialSlug={slug} initialTab={typeof tab === "string" ? tab.slice(0, 40) : null} assets={assets} likelyDaylight={likelyDaylight()} engineHint={engine} />
      {/* places the camera + day/night before first paint (see components/world/boot.ts) */}
      <script dangerouslySetInnerHTML={{ __html: worldBootScript(rooms, slug, engine3d) }} />
    </>
  );
}
