import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { managedRooms } from "@/features/live/server/core";
import { LiveSettings } from "@/features/live/ui/LiveSettings";

export const metadata: Metadata = { title: "Live & doorbell · Vibe Tribe" };
export const dynamic = "force-dynamic";

/** R-3: who may enter the brand space (OPEN / RING / LOCKED), who hosts it (co-owners / admins), the block list. */
export default async function LiveDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/live");
  const rooms = await managedRooms(user);
  return (
    <main className="mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <PageHead
        eyebrow="Brand space"
        title="Live & doorbell"
        sub="Visitors chat, talk and share screens in your brand space. Choose who gets in, who hosts with you, and who stays out. Nothing is ever recorded."
      />
      <LiveSettings rooms={rooms} me={user.id} siteAdmin={user.role === "admin"} />
    </main>
  );
}
