import { BlocksHarness } from "@/features/holo/blocks/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Holo blocks harness · Vibe Tribe" };

/** H-3 dev harness: brand blocks on a stand-in map (hidden in production like every /dev page). */
export default function Page() {
  return <BlocksHarness />;
}
