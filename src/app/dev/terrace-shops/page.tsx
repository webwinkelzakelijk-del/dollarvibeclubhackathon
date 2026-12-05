import { TerraceShopsHarness } from "@/features/terrace/shops/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Terrace storefronts harness · Vibe Tribe" };

/** T-2 dev harness: brand storefronts in their terrace slots (hidden in production like every /dev page). */
export default function Page() {
  return <TerraceShopsHarness />;
}
