import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import ShowcaseDashboard from "@/features/showcase/client/dashboard/ShowcaseDashboard";

export const metadata: Metadata = { title: "Showcase · Vibe Tribe" };
export const dynamic = "force-dynamic";

/** Owner tools (Lane L): featured projects, milestones, testimonials, availability and the audio intro. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/showcase");
  const room = (await searchParams).room;
  return <ShowcaseDashboard initialRoom={typeof room === "string" ? room : ""} />;
}
