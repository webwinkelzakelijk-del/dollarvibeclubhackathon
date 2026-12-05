import { listLiveRooms } from "@/lib/rooms";
import { HoloFlatWorld } from "@/features/holo/flat";

export const dynamic = "force-dynamic";
export const metadata = { title: "Holo flat world harness · Vibe Tribe" };

/** H-3 dev harness for the 2D holo fallback: /dev/holo-flat[?slug=<room>] (hidden in production like every /dev page). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rooms = await listLiveRooms();
  const slug = typeof sp.slug === "string" ? sp.slug : null;
  return <HoloFlatWorld initialRooms={rooms} initialSlug={slug} />;
}
