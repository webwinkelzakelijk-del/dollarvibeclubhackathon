import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPlanState, loadAnalytics, resolveAnalyticsRoom, roomOptions } from "@/lib/business/server";
import { isProOrAbove } from "@/lib/business/plans";
import { requestOrigin } from "@/components/ui/origin";
import { AnalyticsView } from "@/components/business/AnalyticsView";

export const metadata: Metadata = { title: "Analytics · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/analytics");
  const sp = await searchParams;
  const slug = typeof sp.room === "string" ? sp.room : null;
  const days = sp.days === "30" ? 30 : 7;
  const [room, rooms, plan, origin] = await Promise.all([resolveAnalyticsRoom(user, slug), roomOptions(user), getPlanState(user.id), requestOrigin()]);
  return (
    <>
      {room ? (
        <AnalyticsView initial={await loadAnalytics(room, days)} rooms={rooms} locked={!isProOrAbove(plan.plan) && user.role !== "admin"} origin={origin} />
      ) : (
        <p className="mx-auto max-w-md px-4 py-24 text-center text-[#DCE6FF]/60">No rooms yet.</p>
      )}
    </>
  );
}
