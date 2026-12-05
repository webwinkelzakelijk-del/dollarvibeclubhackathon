import { BlocksHarness } from "@/features/holo/blocks/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Holo blocks harness · Vibe Tribe" };

/** H-3 dev harness: brand blocks on a stand-in map, or on H-2's map with ?map=holo (hidden in production like every /dev page). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <BlocksHarness onMap={sp.map === "holo"} />;
}
