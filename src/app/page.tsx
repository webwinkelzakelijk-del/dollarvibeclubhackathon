import type { Metadata, Viewport } from "next";
import { World } from "@/components/world/World";
import { engine3dHint, holoWorld, likelyDaylight, loadWorld, siteOrigin, worldBootScript } from "@/components/world/server";
import { HoloWorld } from "@/components/world/holo/HoloWorld";

export const dynamic = "force-dynamic";

/** The world canvas handles pinch/zoom itself: lock the page zoom here only (content pages stay zoomable). */
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#10151d" };

export async function generateMetadata(): Promise<Metadata> {
  return {
  metadataBase: await siteOrigin(),
  title: "Vibe Tribe — World map",
  description: "A living isometric world where any business can open a room. Walk around Tribe Center, step inside, meet the owners.",
  openGraph: {
    title: "Vibe Tribe — World map",
    description: "A living isometric world where any business can open a room.",
    images: [{ url: "/api/og/world", width: 1200, height: 630, alt: "The Vibe Tribe world map" }],
    type: "website",
  },
  twitter: { card: "summary_large_image", title: "Vibe Tribe — World map", images: ["/api/og/world"] },
  };
}

/** The world map (Lane C). Server renders the live rooms so the city paints on first load. */
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { rooms, assets } = await loadWorld();
  if (await holoWorld(sp)) return <HoloWorld initialRooms={rooms} />;
  const engine3d = await engine3dHint(sp);
  return (
    <>
      <World initialRooms={rooms} assets={assets} likelyDaylight={likelyDaylight()} engine3dHint={engine3d} />
      {/* places the camera + day/night before first paint (see components/world/boot.ts) */}
      <script dangerouslySetInnerHTML={{ __html: worldBootScript(rooms, null, engine3d) }} />
    </>
  );
}
