import "server-only";
import type { Metadata } from "next";
import { getShareRoom } from "./server/data";
import { requestOrigin } from "./server/origin";

/**
 * Share metadata for Lane C's pages. Usage in src/app/p/[slug]/page.tsx:
 *
 *   export async function generateMetadata({ params }) {
 *     const { slug } = await params;
 *     return roomShareMetadata(slug);
 *   }
 *
 * and in src/app/page.tsx: `export const generateMetadata = worldShareMetadata;`
 * Produces og:image -> /api/og/<slug> (1200x630) and twitter:card=summary_large_image.
 */
export async function roomShareMetadata(slug: string): Promise<Metadata> {
  const origin = await requestOrigin();
  const room = await getShareRoom(slug.toLowerCase());
  if (!room) return { metadataBase: new URL(origin), title: "Room not found · Vibe Tribe" };
  const p = room.profile;
  const title = `${p.name} · Vibe Tribe`;
  const description = `${p.tagline} ${p.ownerName}${p.country ? `, ${p.country}` : ""}.`;
  const image = { url: `/api/og/${encodeURIComponent(room.slug)}`, width: 1200, height: 630, alt: `${p.name}'s room on Vibe Tribe`, type: "image/png" };
  return {
    metadataBase: new URL(origin),
    title,
    description,
    alternates: { canonical: `/p/${room.slug}` },
    openGraph: { type: "website", siteName: "Vibe Tribe", title, description, url: `/p/${room.slug}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export async function worldShareMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  const title = "Vibe Tribe";
  const description = "A world where any business can open a room. Pan the map, step inside, meet the owner.";
  const image = { url: "/api/og/world", width: 1200, height: 630, alt: "The Vibe Tribe world map", type: "image/png" };
  return {
    metadataBase: new URL(origin),
    title,
    description,
    openGraph: { type: "website", siteName: "Vibe Tribe", title, description, url: "/", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
