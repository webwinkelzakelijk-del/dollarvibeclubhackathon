import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { loadDrafts } from "@/components/dashboard/data";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { RoomClient } from "@/components/dashboard/console/RoomClient";

export const metadata: Metadata = { title: "My room · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function RoomPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/room");
  const drafts = await loadDrafts(user);
  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <PageHead eyebrow="My room" title="Drafts & versions" sub="Preview every version on desktop and phone, submit drafts for review, and see what visitors see." />
      <RoomClient drafts={drafts} canBuild={!!user.membershipPaidAt && !!user.agentConnectedAt} />
    </main>
  );
}
