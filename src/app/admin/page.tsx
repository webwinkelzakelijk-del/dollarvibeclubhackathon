import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { openSlots } from "@/lib/rooms";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { AdminQueue } from "@/components/admin/AdminQueue";
import { DemoBrandsToggle } from "@/components/admin/DemoBrandsToggle";
import { SeasonAdmin } from "@/features/holo/season/SeasonAdmin";
import { getSeason } from "@/features/holo/season/server";
import { loadOccupied, loadQueue, loadRecentlyReviewed } from "@/components/dashboard/data";
import "@/components/ui/ui.css";

export const metadata: Metadata = { title: "Admin · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "admin") {
    return (
      <div className="vt-page">
        <SiteHeader user={user} />
        <main className="mx-auto max-w-md px-4 py-24 text-center">
          <p className="hp-label text-[#F08A7E]">403</p>
          <h1 className="mt-2 text-2xl font-semibold">Admins only</h1>
          <p className="mt-2 text-sm text-[#F4F1E9]/60">The approval queue is for Vibe Tribe admins.</p>
          <Link href="/dashboard" className="mt-6 inline-block font-semibold text-[#9FD8D1] hover:underline">
            Back to your dashboard →
          </Link>
        </main>
      </div>
    );
  }
  const [queue, recent, slots, occupied, season] = await Promise.all([loadQueue(), loadRecentlyReviewed(), openSlots(), loadOccupied(), getSeason()]);
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <DemoBrandsToggle />
      <SeasonAdmin initial={season} />
      <AdminQueue initialQueue={queue} initialRecent={recent} initialSlots={slots} initialOccupied={occupied} />
    </div>
  );
}
