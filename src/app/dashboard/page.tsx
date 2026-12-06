import { qrSvg } from "@/features/share/qr";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { artUrls } from "@/lib/art";
import { getRoomByOwner, listVersionsForOwner } from "@/lib/rooms";
import { getPlanState, loadAnalytics } from "@/lib/business/server";
import { isProOrAbove, plotTier, TIERS } from "@/lib/business/plans";
import { requestOrigin } from "@/components/ui/origin";
import { hasRoute } from "@/components/dashboard/console/routes";
import { OverviewClient, type GrowCard, type OverviewDTO, type OverviewStep } from "@/components/dashboard/console/OverviewClient";
import type { PillTone } from "@/components/ui/Pill";

export const metadata: Metadata = { title: "Owner console · Vibe Tribe" };
export const dynamic = "force-dynamic";

async function upcomingLaunches(roomId: string): Promise<number | null> {
  try {
    const db = await getDb();
    const r = (await db.execute(
      // Lane G table; absent in builds without it.
      sql`SELECT count(*) AS n FROM launches WHERE room_id = ${roomId} AND cancelled_at IS NULL AND starts_at > now()`,
    )) as unknown;
    const rows = (Array.isArray(r) ? r : ((r as { rows?: { n: unknown }[] }).rows ?? [])) as { n: unknown }[];
    return Number(rows[0]?.n ?? 0);
  } catch {
    return null;
  }
}

export default async function OverviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");
  const [room, versions, plan, origin] = await Promise.all([getRoomByOwner(user.id), listVersionsForOwner(user.id), getPlanState(user.id), requestOrigin()]);
  const paid = !!user.membershipPaidAt;
  const connected = !!user.agentConnectedAt;
  const latest = versions[0] ?? null;
  const liveVersion = room?.approvedVersionId ? (versions.find((v) => v.id === room.approvedVersionId) ?? null) : null;
  const live = !!room && !!liveVersion && room.gridX != null;
  const submittedEver = versions.some((v) => v.submittedAt);

  let overviewRoom: OverviewDTO["room"] = null;
  if (room && latest) {
    const shown = liveVersion ?? latest;
    let status: { label: string; tone: PillTone; note: string };
    if (latest.status === "submitted") status = { label: "In review", tone: "amber", note: live ? `v${latest.version} is with the curators; visitors still see v${liveVersion!.version}` : "A curator is reviewing your room" };
    else if (latest.status === "changes_requested")
      status = {
        label: "Changes requested",
        tone: "coral",
        // show the curator's words right on the overview, not only under My room
        note: latest.adminNote ? `Curator's note: “${latest.adminNote.length > 220 ? `${latest.adminNote.slice(0, 219)}…` : latest.adminNote}”` : "A curator left a note on your latest version",
      };
    else if (latest.status === "draft") status = { label: live ? "Live · draft pending" : "Private draft", tone: live ? "teal" : "neutral", note: live ? `v${latest.version} is a private draft` : "Submit it for review when it looks right" };
    else status = { label: "Live", tone: "teal", note: `Visitors see v${shown.version}` };
    overviewRoom = {
      id: room.id,
      slug: room.slug,
      name: shown.profile.name,
      tagline: shown.profile.tagline,
      thumb: artUrls(shown.id, shown.artHash).thumbUrl2x,
      brand: shown.profile.brand?.primary ?? "#9FD8D1",
      live,
      status,
      plot: live ? { x: room.gridX!, y: room.gridY!, tier: TIERS[plotTier(room.gridX!, room.gridY!)].label } : null,
    };
  }

  let kpis: OverviewDTO["kpis"] = null;
  if (room && live && !room.isSeed) {
    const db = await getDb();
    const [a, leads, launches] = await Promise.all([
      loadAnalytics({ ...room, name: overviewRoom?.name ?? room.slug }, 7),
      db
        .select({ id: schema.leads.id })
        .from(schema.leads)
        .where(and(eq(schema.leads.roomId, room.id), eq(schema.leads.status, "new"), eq(schema.leads.isDemo, false))),
      upcomingLaunches(room.id),
    ]);
    kpis = { visitors: a.totals.visitors, profileOpens: a.totals.profileOpens, ctaClicks: a.totals.ctaClicks, newLeads: leads.length, upcomingLaunches: launches };
  }

  const steps: OverviewStep[] = [
    { key: "pay", title: "Pay the listing fee", desc: "$10 one-time, simulated — no real money.", done: paid, action: "pay", cta: "Pay $10" },
    { key: "connect", title: "Connect your agent", desc: "MCP server or API key. Flips the moment your agent signs in.", done: connected, href: "/dashboard/build", cta: "Connect" },
    { key: "build", title: "Build your room", desc: hasRoute("dashboard/kits") ? "Pick a ready-made room kit, ask your agent, or upload a PNG." : "Ask your agent, POST with your key, or upload a PNG.", done: versions.length > 0, href: "/dashboard/build", cta: "Build" },
    {
      key: "submit",
      title: latest?.status === "changes_requested" ? "Update and resubmit" : "Submit for review",
      desc: latest?.status === "changes_requested" ? "A curator left a note — see My room." : "Preview on desktop and phone, then submit.",
      done: submittedEver && latest?.status !== "changes_requested" && latest?.status !== "draft",
      href: "/dashboard/room",
      cta: latest?.status === "changes_requested" ? "Read note" : "Review",
    },
    { key: "live", title: "Go live on the map", desc: "A curator approves your room and places it on a plot.", done: live, href: "/dashboard/room", cta: "Status" },
  ];

  const pro = isProOrAbove(plan.plan);
  const grow: GrowCard[] = [
    pro
      ? { key: "plot", title: "Your plot", desc: live ? "Your room is placed. Plot tiers and pricing live on the Plan page." : "Pick a prime plot near the plaza for your room.", href: "/dashboard/plan", cta: live ? "View plan" : "Choose a plot", done: live }
      : { key: "pro", title: "Upgrade to Pro", desc: "Prime plot choice, analytics, a lead form and a verified badge.", href: "/dashboard/plan?plan=pro", cta: "See plans" },
    ...(hasRoute("dashboard/launches") ? [{ key: "launch", title: "Host a launch", desc: kpis?.upcomingLaunches ? `${kpis.upcomingLaunches} upcoming — visitors can RSVP.` : "Schedule a launch night visitors can RSVP to.", href: "/dashboard/launches", cta: kpis?.upcomingLaunches ? "Manage launches" : "Schedule", done: !!kpis?.upcomingLaunches }] : []),
    ...(hasRoute("dashboard/poll") ? [{ key: "poll", title: "Ask your visitors", desc: "Run a quick poll in your room's profile.", href: "/dashboard/poll", cta: "Create a poll" }] : []),
    { key: "leads", title: "Answer your leads", desc: pro ? "Messages from your profile's contact form." : "The contact form comes with Pro.", href: "/dashboard/leads", cta: kpis?.newLeads ? `${kpis.newLeads} new` : "Open inbox" },
  ];

  const data: OverviewDTO = {
    name: user.displayName,
    paid,
    connected,
    room: overviewRoom,
    kpis,
    steps,
    grow,
    shareUrl: live && room ? `${origin}/p/${room.slug}?ref=share` : null,
    // C-9: the "you're live" share kit (QR as a data-URI SVG, made server-side; embed + poster links)
    shareKit:
      live && room
        ? {
            qr: `data:image/svg+xml;base64,${Buffer.from(qrSvg(`${origin}/p/${room.slug}?ref=qr`, { size: 160 })).toString("base64")}`,
            embed: `<iframe src="${origin}/embed/${room.slug}" title="${(overviewRoom?.name ?? room.slug).replace(/"/g, "&quot;")} on Vibe Tribe" width="100%" height="420" style="border:0" loading="lazy"></iframe>`,
            poster: `/share/${room.slug}/poster`,
          }
        : null,
    plan: plan.plan,
    templates:
      room && latest && hasRoute("dashboard/space/room")
        ? { category: (liveVersion ?? latest).profile.category, style: (liveVersion ?? latest).profile.building?.style ?? null }
        : null,
  };
  return <OverviewClient data={data} />;
}
