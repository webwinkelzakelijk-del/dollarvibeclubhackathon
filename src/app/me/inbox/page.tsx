import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SiteHeader } from "@/components/ui/SiteHeader";
import "@/components/ui/ui.css";
import { InboxPage } from "@/features/connect/client/InboxPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inbox · Vibe Tribe", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Full-page inbox (Lane M): conversations, requests, groups, team. Private: members only. */
export default async function Page({ searchParams }: Props) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 80) : undefined);
  if (!user) {
    const qs = new URLSearchParams(Object.entries({ c: one("c"), group: one("group"), tab: one("tab") }).filter((e): e is [string, string] => !!e[1])).toString();
    redirect(`/login?next=${encodeURIComponent(`/me/inbox${qs ? `?${qs}` : ""}`)}`);
  }
  return (
    <div className="vt-page hp-vtm">
      <SiteHeader user={user} />
      <InboxPage displayName={user.displayName} initial={{ c: one("c"), group: one("group"), tab: one("tab") }} />
    </div>
  );
}
