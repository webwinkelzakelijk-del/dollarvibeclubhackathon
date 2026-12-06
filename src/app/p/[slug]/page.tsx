import type { Metadata, Viewport } from "next";
import { World } from "@/components/world/World";
import { engine3dHint, holoWorld, likelyDaylight, loadWorld, siteOrigin, worldBootScript } from "@/components/world/server";
import { HoloWorld } from "@/components/world/holo/HoloWorld";
import { listLiveRooms } from "@/lib/rooms";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Share links: rich previews for /p/<slug>. */
/** The world canvas handles pinch/zoom itself: lock the page zoom here only (content pages stay zoomable). */
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#10151d" };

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

/** C-9: schema.org Organization for search engines (real brands only; the fictional demo brands get none). */
async function roomJsonLd(rooms: Awaited<ReturnType<typeof listLiveRooms>>, slug: string): Promise<string | null> {
  const room = rooms.find((r) => r.slug === slug);
  if (!room || room.isDemo) return null;
  const p = room.profile;
  const origin = (await siteOrigin()).origin;
  const data = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: p.name,
    description: p.tagline,
    url: `${origin}/p/${slug}`,
    ...(p.website ? { sameAs: [p.website] } : {}),
    ...(p.country ? { address: { "@type": "PostalAddress", addressCountry: p.country, ...(p.region ? { addressRegion: p.region } : {}) } } : {}),
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Opens the world centred on this room with its public profile already open (no sign-in needed). */
export default async function SharedProfile({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = sp.tab;
  const { rooms, assets } = await loadWorld();
  const initialTab = typeof tab === "string" ? tab.slice(0, 40) : null;
  const ld = await roomJsonLd(rooms, slug);
  if (await holoWorld(sp))
    return (
      <>
        <HoloWorld initialRooms={rooms} initialSlug={slug} initialTab={initialTab} />
        {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />}
      </>
    );
  const engine3d = await engine3dHint(sp);
  return (
    <>
      <World initialRooms={rooms} initialSlug={slug} initialTab={typeof tab === "string" ? tab.slice(0, 40) : null} assets={assets} likelyDaylight={likelyDaylight()} engine3dHint={engine3d} />
      {/* places the camera + day/night before first paint (see components/world/boot.ts) */}
      <script dangerouslySetInnerHTML={{ __html: worldBootScript(rooms, slug, engine3d) }} />
    </>
  );
}
