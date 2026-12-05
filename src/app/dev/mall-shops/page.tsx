import { ShopsHarness } from "@/features/mall/shops/Harness";
import { FullMall } from "@/features/mall/shops/FullMall";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mall shops harness · Vibe Tribe" };

/**
 * MALL-2 dev harness (hidden in production like every /dev page):
 *  /dev/mall-shops          shop units in their mall slots with a minimal pixel pipeline
 *  /dev/mall-shops?full=1   MALL-1's real mall with MALL-2's units registered (integration check)
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return sp.full ? <FullMall /> : <ShopsHarness />;
}
