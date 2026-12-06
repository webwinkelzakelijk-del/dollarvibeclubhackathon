import type { MetadataRoute } from "next";
import { siteOrigin } from "@/components/world/server";
import { listLiveRooms } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** C-9: every public page + every live room's share link (fictional demo brands are left out). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = (await siteOrigin()).origin;
  const rooms = (await listLiveRooms().catch(() => [])).filter((r) => !r.isDemo);
  const now = new Date();
  return [
    { url: `${origin}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${origin}/pricing`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${origin}/docs/agents`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${origin}/signup`, changeFrequency: "monthly", priority: 0.6 },
    ...rooms.map((r) => ({
      url: `${origin}/p/${r.slug}`,
      lastModified: r.placedAt ? new Date(r.placedAt) : now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
