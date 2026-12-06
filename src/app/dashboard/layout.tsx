import type { ReactNode } from "react";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { getPlanState } from "@/lib/business/server";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { ConsoleNav, type NavFlags } from "@/components/dashboard/console/ConsoleNav";
import { hasRoute } from "@/components/dashboard/console/routes";
import "@/components/ui/ui.css";

/**
 * The owner console: one shell (header + left nav) around every /dashboard page, including pages
 * other lanes own (upload, launches, poll, kits). Links to pages that are not in this build are hidden.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) return <>{children}</>; // pages redirect to /login themselves

  const flags: NavFlags = { kits: hasRoute("dashboard/kits"), launches: hasRoute("dashboard/launches"), poll: hasRoute("dashboard/poll"), upload: hasRoute("dashboard/upload"), showcase: hasRoute("dashboard/showcase"), space: hasRoute("dashboard/space"), building: hasRoute("dashboard/building"), live: hasRoute("dashboard/live") };
  const [plan, room] = await Promise.all([getPlanState(user.id), getRoomByOwner(user.id)]);
  let newLeads = 0;
  if (room) {
    const db = await getDb();
    const rows = await db
      .select({ id: schema.leads.id })
      .from(schema.leads)
      .where(and(eq(schema.leads.roomId, room.id), eq(schema.leads.status, "new"), eq(schema.leads.isDemo, false)));
    newLeads = rows.length;
  }
  const liveSlug = room?.approvedVersionId && room.gridX != null ? room.slug : null;
  const nav = { flags, plan: plan.plan, liveSlug, newLeads };

  return (
    <div className="vt-page">
      <SiteHeader user={user} wide />
      <div className="mx-auto flex w-full max-w-[1440px]">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-60 shrink-0 overflow-y-auto border-r border-white/[0.06] lg:block">
          <ConsoleNav {...nav} variant="sidebar" />
        </aside>
        <div className="vt-console-body min-w-0 flex-1">
          <div className="sticky top-14 z-30 border-b border-white/[0.06] bg-[#10151d]/90 backdrop-blur lg:hidden">
            <ConsoleNav {...nav} variant="bar" />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
