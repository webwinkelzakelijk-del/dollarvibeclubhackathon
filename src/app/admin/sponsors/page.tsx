import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SiteHeader } from "@/components/ui/SiteHeader";
import SponsorsAdmin from "./SponsorsAdmin";
import "@/components/ui/ui.css";

export const metadata: Metadata = { title: "Sponsors · Admin · Vibe Tribe" };
export const dynamic = "force-dynamic";

/** Lane G: book sponsored billboard slots, districts and tour stops (payments simulated). */
export default async function SponsorsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/sponsors");
  if (user.role !== "admin") {
    return (
      <div className="vt-page">
        <SiteHeader user={user} />
        <main className="mx-auto max-w-md px-4 py-24 text-center">
          <h1 className="text-2xl font-semibold">Admins only</h1>
          <Link href="/" className="mt-6 inline-block font-semibold text-[#F2C06B] hover:underline">
            Back to the map →
          </Link>
        </main>
      </div>
    );
  }
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <SponsorsAdmin />
    </div>
  );
}
