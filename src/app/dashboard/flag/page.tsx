import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { FlagEditor } from "@/features/holo/flags/FlagEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Flag · Vibe Tribe",
  description: "Design the rooftop flag on your brand's building: colour, transparent logo and a short banner line, with a live 3D preview.",
};

/** FLAGS: the owner's rooftop flag editor (the console shell comes from the dashboard layout). */
export default async function FlagPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/flag");
  const room = await getRoomByOwner(user.id);
  if (!room) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 text-[#F4F1E9]">
        <h1 className="text-2xl font-bold">Flag</h1>
        <p className="mt-2 text-[#8593A1]">
          You don&apos;t have a room yet. Create one first; the flag flies on your building&apos;s roof. <Link href="/dashboard" className="underline">Go to your dashboard</Link>
        </p>
      </main>
    );
  }
  return <FlagEditor />;
}
