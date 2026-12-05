import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPlanState, listLeads, resolveAnalyticsRoom, roomOptions } from "@/lib/business/server";
import { isProOrAbove } from "@/lib/business/plans";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { DashboardTabs } from "@/components/business/DashboardTabs";
import { LeadsInbox } from "@/components/business/LeadsInbox";
import "@/components/ui/ui.css";

export const metadata: Metadata = { title: "Leads · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/leads");
  const sp = await searchParams;
  const [room, rooms, plan] = await Promise.all([resolveAnalyticsRoom(user, typeof sp.room === "string" ? sp.room : null), roomOptions(user), getPlanState(user.id)]);
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <DashboardTabs plan={plan.plan} />
      {room ? (
        <LeadsInbox
          key={room.slug}
          room={{ slug: room.slug, name: room.name, demo: room.isSeed }}
          initial={await listLeads(room)}
          rooms={rooms}
          canReceive={isProOrAbove(plan.plan)}
        />
      ) : (
        <p className="mx-auto max-w-md px-4 py-24 text-center text-[#F4F1E9]/60">No rooms yet.</p>
      )}
    </div>
  );
}
