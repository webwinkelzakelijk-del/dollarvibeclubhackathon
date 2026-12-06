import { listLiveRooms } from "@/lib/rooms";
import { brandCtxOf, buildPreset, effectiveSpec } from "@/features/holo/custom/presets";
import { BrandSpaceViewer, type ViewerRoom } from "@/features/holo/custom/dev/Viewer";

export const metadata = { title: "Brand space · dev", robots: { index: false } };
export const dynamic = "force-dynamic";

/** R-2 dev gallery: every live room's effective (approved / seeded) brand space spec, rendered by buildBrandSpace. */
export default async function Page({ searchParams }: { searchParams: Promise<{ slug?: string; view?: string; preset?: string }> }) {
  const sp = await searchParams;
  const rooms: ViewerRoom[] = (await listLiveRooms()).map((r) => ({
    slug: r.slug,
    name: r.profile.name,
    brand: r.profile.brand?.primary ?? null,
    brandAccent: r.profile.brand?.accent ?? null,
    logo: r.profile.brand?.logo ?? null,
    downloads: (r.profile.downloads ?? []).map((d) => ({ title: d.title, url: `/api/downloads/${d.id}` })),
    spec: sp.preset ? buildPreset(sp.preset, brandCtxOf(r.slug, r.profile)) : effectiveSpec(r.slug, r.profile),
  }));
  return <BrandSpaceViewer rooms={rooms} initialSlug={sp.slug ?? rooms[0]?.slug ?? ""} initialView={(sp.view as "overview" | "inside" | "top") ?? "overview"} />;
}
