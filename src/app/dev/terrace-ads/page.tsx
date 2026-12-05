import { TerraceAdsHarness } from "@/features/terrace/ads/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · terrace ads" };

/** T-6: the terrace mall with its ad locations: /dev/terrace-ads[?day=1][&q=low|medium|high][&cx=&cy=&zoom=] */
export default function Page() {
  return <TerraceAdsHarness />;
}
