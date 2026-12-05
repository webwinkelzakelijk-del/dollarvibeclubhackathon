import { ShopsHarness } from "@/features/mall/shops/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mall shops harness · Vibe Tribe" };

/** MALL-2 dev harness: shop units for the live rooms in their mall slots (hidden in production like every /dev page). */
export default function Page() {
  return <ShopsHarness />;
}
