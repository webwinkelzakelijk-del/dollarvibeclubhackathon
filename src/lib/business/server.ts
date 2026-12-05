import "server-only";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AnalyticsKind, PlanId, Room, User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId, sha256 } from "@/lib/crypto";
import { getRoomByOwner, openSlots } from "@/lib/rooms";
import { isProOrAbove, planById, plotTier } from "./plans";

/**
 * Lane D2 — the business layer: simulated plans, plot requests, owner analytics, lead capture.
 * Everything that costs money is SIMULATED (payments.status = "succeeded_simulated").
 */

/* --------------------------------- plans --------------------------------- */

export type PlanState = {
  plan: PlanId | null;
  subscription: { id: string; plan: PlanId; startedAt: string; customDomain: string | null; simulated: boolean } | null;
};

export async function getPlanState(userId: string): Promise<PlanState> {
  const db = await getDb();
  const [sub] = await db
    .select()
    .from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.userId, userId), eq(schema.subscriptions.status, "active")))
    .orderBy(desc(schema.subscriptions.startedAt))
    .limit(1);
  if (sub)
    return {
      plan: sub.plan,
      subscription: { id: sub.id, plan: sub.plan, startedAt: sub.startedAt.toISOString(), customDomain: sub.customDomain, simulated: sub.simulated },
    };
  const [u] = await db.select({ paid: schema.users.membershipPaidAt }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return { plan: u?.paid ? "starter" : null, subscription: null };
}

/** Simulated checkout. starter = the $10 listing; pro/flagship = a simulated monthly subscription (includes the listing). */
export async function choosePlan(user: User, plan: PlanId): Promise<PlanState> {
  const p = planById(plan);
  if (!p) throw new HttpError(400, "Unknown plan");
  const db = await getDb();
  const current = await getPlanState(user.id);
  if (current.plan === plan) return current;

  // End any active subscription (upgrade, downgrade or cancel).
  await db
    .update(schema.subscriptions)
    .set({ status: "cancelled", cancelledAt: new Date() })
    .where(and(eq(schema.subscriptions.userId, user.id), eq(schema.subscriptions.status, "active")));

  const needsListing = !user.membershipPaidAt;
  if (plan === "starter") {
    if (needsListing) {
      await db.insert(schema.payments).values({ id: newId("pay"), userId: user.id, amountCents: 1000, status: "succeeded_simulated" });
      await db.update(schema.users).set({ membershipPaidAt: new Date() }).where(eq(schema.users.id, user.id));
    }
    return getPlanState(user.id);
  }
  await db.insert(schema.payments).values({ id: newId("pay"), userId: user.id, amountCents: p.amountCents, status: "succeeded_simulated" });
  if (needsListing) await db.update(schema.users).set({ membershipPaidAt: new Date() }).where(eq(schema.users.id, user.id));
  await db.insert(schema.subscriptions).values({ id: newId("sub"), userId: user.id, plan, status: "active", simulated: true });
  return getPlanState(user.id);
}

export async function setCustomDomain(user: User, domain: string | null): Promise<PlanState> {
  const state = await getPlanState(user.id);
  if (state.plan !== "flagship" || !state.subscription) throw new HttpError(403, "Custom domains are part of Flagship");
  const db = await getDb();
  await db.update(schema.subscriptions).set({ customDomain: domain }).where(eq(schema.subscriptions.id, state.subscription.id));
  return getPlanState(user.id);
}

/** plan per user id, for many users at once (admin queue, badges). */
export async function plansFor(userIds: string[]): Promise<Map<string, PlanId>> {
  const out = new Map<string, PlanId>();
  if (!userIds.length) return out;
  const db = await getDb();
  const subs = await db
    .select({ userId: schema.subscriptions.userId, plan: schema.subscriptions.plan })
    .from(schema.subscriptions)
    .where(and(inArray(schema.subscriptions.userId, userIds), eq(schema.subscriptions.status, "active")));
  for (const s of subs) out.set(s.userId, s.plan);
  const users = await db
    .select({ id: schema.users.id, paid: schema.users.membershipPaidAt })
    .from(schema.users)
    .where(inArray(schema.users.id, userIds));
  for (const u of users) if (!out.has(u.id) && u.paid) out.set(u.id, "starter");
  return out;
}

/* ------------------------------ plot requests ------------------------------ */

export type PlotRequestDTO = { x: number; y: number; size: number; tier: ReturnType<typeof plotTier>; createdAt: string };

export async function getPlotRequest(roomId: string): Promise<PlotRequestDTO | null> {
  const db = await getDb();
  const [r] = await db.select().from(schema.plotRequests).where(eq(schema.plotRequests.roomId, roomId)).limit(1);
  return r ? { x: r.x, y: r.y, size: r.size, tier: plotTier(r.x, r.y), createdAt: r.createdAt.toISOString() } : null;
}

export async function plotRequestsFor(roomIds: string[]): Promise<Map<string, PlotRequestDTO>> {
  const out = new Map<string, PlotRequestDTO>();
  if (!roomIds.length) return out;
  const db = await getDb();
  const rows = await db.select().from(schema.plotRequests).where(inArray(schema.plotRequests.roomId, roomIds));
  for (const r of rows) out.set(r.roomId, { x: r.x, y: r.y, size: r.size, tier: plotTier(r.x, r.y), createdAt: r.createdAt.toISOString() });
  return out;
}

/** Pro/Flagship members pick the plot they'd like; the admin sees it preselected when approving. */
export async function requestPlot(user: User, slot: [number, number] | null): Promise<PlotRequestDTO | null> {
  const { plan } = await getPlanState(user.id);
  if (!isProOrAbove(plan)) throw new HttpError(402, "Choosing a plot is part of Pro and Flagship");
  const room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(409, "Build your room first — your first draft creates it");
  if (room.gridX != null) throw new HttpError(409, "Your room is already placed on the map");
  const db = await getDb();
  if (!slot) {
    await db.delete(schema.plotRequests).where(eq(schema.plotRequests.roomId, room.id));
    return null;
  }
  const open = await openSlots();
  if (!open.some(([x, y]) => x === slot[0] && y === slot[1])) throw new HttpError(409, "That plot isn't open — pick a highlighted plot");
  const [latest] = await db
    .select({ id: schema.roomVersions.id })
    .from(schema.roomVersions)
    .where(eq(schema.roomVersions.roomId, room.id))
    .orderBy(desc(schema.roomVersions.version))
    .limit(1);
  const values = { roomId: room.id, userId: user.id, versionId: latest?.id ?? null, x: slot[0], y: slot[1], size: plan === "flagship" ? 2 : 1, createdAt: new Date() };
  await db
    .insert(schema.plotRequests)
    .values(values)
    .onConflictDoUpdate({ target: schema.plotRequests.roomId, set: { versionId: values.versionId, x: values.x, y: values.y, size: values.size, createdAt: values.createdAt } });
  return getPlotRequest(room.id);
}

/* --------------------------------- badges --------------------------------- */

export type Badge = { verified: boolean; plan: PlanId; leadForm: boolean; flagship: boolean; billboard: boolean; tourStop: boolean };

/** slug -> badge for every live room whose owner is on Pro or Flagship. Public. */
export async function loadBadges(): Promise<Record<string, Badge>> {
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.rooms.slug, ownerId: schema.rooms.ownerId })
    .from(schema.rooms)
    .where(isNotNull(schema.rooms.approvedVersionId));
  const plans = await plansFor([...new Set(rows.map((r) => r.ownerId))]);
  const out: Record<string, Badge> = {};
  for (const r of rows) {
    const plan = plans.get(r.ownerId);
    if (!plan || !isProOrAbove(plan)) continue;
    const flagship = plan === "flagship";
    out[r.slug] = { verified: true, plan, leadForm: true, flagship, billboard: flagship, tourStop: flagship };
  }
  return out;
}

/* ------------------------------ rate limiting ------------------------------ */

const g = globalThis as unknown as { __vtRate?: Map<string, { n: number; reset: number }> };
const buckets = (g.__vtRate ??= new Map());

/** Fixed-window in-memory limiter (one container; resets on cold start, which is fine for abuse damping). */
export function rateLimit(key: string, max: number, windowMs: number): void {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    if (buckets.size > 20000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    return;
  }
  if (++b.n > max) throw new HttpError(429, "Too many requests — slow down");
}

/** Request fingerprint for rate limiting only; it is hashed and never stored. */
export function requesterKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  return sha256("rl:" + ip).slice(0, 24);
}

/* ------------------------------- live rooms ------------------------------- */

const slugCache = new Map<string, { room: Pick<Room, "id" | "ownerId" | "isSeed"> | null; at: number }>();

export async function liveRoomBySlug(slug: string): Promise<Pick<Room, "id" | "ownerId" | "isSeed"> | null> {
  const hit = slugCache.get(slug);
  if (hit && Date.now() - hit.at < 60_000) return hit.room;
  const db = await getDb();
  const [r] = await db
    .select({ id: schema.rooms.id, ownerId: schema.rooms.ownerId, isSeed: schema.rooms.isSeed })
    .from(schema.rooms)
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.approvedVersionId)))
    .limit(1);
  if (slugCache.size > 5000) slugCache.clear();
  slugCache.set(slug, { room: r ?? null, at: Date.now() });
  return r ?? null;
}

/* -------------------------------- analytics -------------------------------- */

export const ANALYTICS_KINDS: AnalyticsKind[] = ["map_view", "enter", "profile_open", "cta_click", "website_click", "share"];

export async function recordHit(input: { slug: string; kind: AnalyticsKind; clientId?: string | null; ref?: string | null }): Promise<boolean> {
  const room = await liveRoomBySlug(input.slug);
  if (!room) return false;
  const db = await getDb();
  await db.insert(schema.analyticsEvents).values({
    roomId: room.id,
    kind: input.kind,
    clientHash: input.clientId ? sha256("vtc:" + input.clientId).slice(0, 32) : null,
    ref: input.ref || null,
    isDemo: false,
  });
  return true;
}

export type AnalyticsDTO = {
  room: { id: string; slug: string; name: string; isSeed: boolean };
  demo: boolean;
  days: number;
  totals: { visitors: number; visitorsPrev: number; profileOpens: number; profileOpensPrev: number; ctaClicks: number; ctaClicksPrev: number; leads: number; leadsPrev: number; rsvps: number | null };
  series: { day: string; visitors: number; profileOpens: number; ctaClicks: number }[];
  funnel: { kind: AnalyticsKind; count: number }[];
  referrers: { ref: string; count: number }[];
};

type Row = Record<string, unknown>;
async function rows(q: ReturnType<typeof sql>): Promise<Row[]> {
  const db = await getDb();
  const r = (await db.execute(q)) as unknown;
  return (Array.isArray(r) ? r : ((r as { rows?: Row[] }).rows ?? [])) as Row[];
}

export async function loadAnalytics(room: Room & { name: string }, days: 7 | 30): Promise<AnalyticsDTO> {
  const demo = room.isSeed;
  if (demo) await ensureDemoData();
  const id = room.id;
  const [t] = await rows(sql`
    SELECT
      count(DISTINCT client_hash) FILTER (WHERE created_at >= now() - interval '7 days') AS visitors,
      count(DISTINCT client_hash) FILTER (WHERE created_at < now() - interval '7 days' AND created_at >= now() - interval '14 days') AS visitors_prev,
      count(*) FILTER (WHERE kind = 'profile_open' AND created_at >= now() - interval '7 days') AS opens,
      count(*) FILTER (WHERE kind = 'profile_open' AND created_at < now() - interval '7 days' AND created_at >= now() - interval '14 days') AS opens_prev,
      count(*) FILTER (WHERE kind IN ('cta_click','website_click') AND created_at >= now() - interval '7 days') AS cta,
      count(*) FILTER (WHERE kind IN ('cta_click','website_click') AND created_at < now() - interval '7 days' AND created_at >= now() - interval '14 days') AS cta_prev
    FROM analytics_events WHERE room_id = ${id} AND is_demo = ${demo} AND created_at >= now() - interval '14 days'`);
  const [l] = await rows(sql`
    SELECT count(*) FILTER (WHERE created_at >= now() - interval '7 days') AS leads,
           count(*) FILTER (WHERE created_at < now() - interval '7 days' AND created_at >= now() - interval '14 days') AS leads_prev
    FROM leads WHERE room_id = ${id} AND is_demo = ${demo}`);
  let rsvps: number | null = null;
  try {
    const [r] = await rows(sql`SELECT count(*) AS n FROM launch_rsvps lr JOIN launches la ON la.id = lr.launch_id WHERE la.room_id = ${id}`);
    rsvps = Number(r?.n ?? 0);
  } catch {
    rsvps = null; // Lane G tables not present
  }
  const series = await rows(sql`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
      count(DISTINCT e.client_hash) AS visitors,
      count(e.id) FILTER (WHERE e.kind = 'profile_open') AS opens,
      count(e.id) FILTER (WHERE e.kind IN ('cta_click','website_click')) AS cta
    FROM generate_series(date_trunc('day', now()) - make_interval(days => ${days - 1}::int), date_trunc('day', now()), interval '1 day') AS d(day)
    LEFT JOIN analytics_events e ON e.room_id = ${id} AND e.is_demo = ${demo} AND e.created_at >= d.day AND e.created_at < d.day + interval '1 day'
    GROUP BY d.day ORDER BY d.day`);
  const funnel = await rows(sql`
    SELECT kind, count(*) AS n FROM analytics_events
    WHERE room_id = ${id} AND is_demo = ${demo} AND created_at >= now() - make_interval(days => ${days}::int) GROUP BY kind`);
  const refs = await rows(sql`
    SELECT ref, count(*) AS n FROM analytics_events
    WHERE room_id = ${id} AND is_demo = ${demo} AND ref IS NOT NULL AND created_at >= now() - make_interval(days => ${days}::int)
    GROUP BY ref ORDER BY n DESC LIMIT 6`);
  const fm = new Map(funnel.map((f) => [String(f.kind), Number(f.n)]));
  const n = (v: unknown) => Number(v ?? 0);
  return {
    room: { id, slug: room.slug, name: room.name, isSeed: room.isSeed },
    demo,
    days,
    totals: {
      visitors: n(t?.visitors),
      visitorsPrev: n(t?.visitors_prev),
      profileOpens: n(t?.opens),
      profileOpensPrev: n(t?.opens_prev),
      ctaClicks: n(t?.cta),
      ctaClicksPrev: n(t?.cta_prev),
      leads: n(l?.leads),
      leadsPrev: n(l?.leads_prev),
      rsvps,
    },
    series: series.map((s) => ({ day: String(s.day), visitors: n(s.visitors), profileOpens: n(s.opens), ctaClicks: n(s.cta) })),
    funnel: ANALYTICS_KINDS.map((k) => ({ kind: k, count: fm.get(k) ?? 0 })),
    referrers: refs.map((r) => ({ ref: String(r.ref), count: n(r.n) })),
  };
}

/** Rooms the viewer may open analytics/leads for: their own room; admins also every placed room. */
export async function viewableRooms(user: User): Promise<{ id: string; slug: string; name: string; isSeed: boolean; mine: boolean }[]> {
  const db = await getDb();
  const base = db
    .select({ id: schema.rooms.id, slug: schema.rooms.slug, ownerId: schema.rooms.ownerId, isSeed: schema.rooms.isSeed, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId));
  const list = user.role === "admin" ? await base.where(isNotNull(schema.rooms.approvedVersionId)) : await base.where(eq(schema.rooms.ownerId, user.id));
  const mine = await getRoomByOwner(user.id);
  if (mine && !list.some((r) => r.id === mine.id)) list.unshift({ id: mine.id, slug: mine.slug, ownerId: mine.ownerId, isSeed: mine.isSeed, profile: null });
  return list
    .map((r) => ({ id: r.id, slug: r.slug, name: r.profile?.name ?? r.slug, isSeed: r.isSeed, mine: r.ownerId === user.id }))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || Number(a.isSeed) - Number(b.isSeed) || a.name.localeCompare(b.name));
}

/**
 * Pick the room whose numbers to show: ?room=slug if allowed; else the member's own room;
 * else (no room yet) a seed room in DEMO mode so the page is never empty — clearly labelled.
 */
export async function resolveAnalyticsRoom(user: User, slug: string | null): Promise<(Room & { name: string }) | null> {
  const db = await getDb();
  const allowed = await viewableRooms(user);
  let pick = (slug && allowed.find((r) => r.slug === slug)) || allowed.find((r) => r.mine) || null;
  if (!pick) {
    // Demo preview: anyone may look at a seed room's DEMO numbers.
    const [seed] = await db
      .select({ slug: schema.rooms.slug })
      .from(schema.rooms)
      .where(slug ? and(eq(schema.rooms.isSeed, true), eq(schema.rooms.slug, slug)) : eq(schema.rooms.isSeed, true))
      .orderBy(schema.rooms.slug)
      .limit(1);
    if (seed) pick = { id: "", slug: seed.slug, name: seed.slug, isSeed: true, mine: false };
  }
  if (!pick) return null;
  const [r] = await db
    .select({ room: schema.rooms, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(schema.rooms.slug, pick.slug))
    .limit(1);
  return r ? { ...r.room, name: r.profile?.name ?? r.room.slug } : null;
}

/* ----------------------------------- leads ---------------------------------- */

export async function createLead(input: { slug: string; name: string; email: string; message: string }): Promise<{ id: string }> {
  const room = await liveRoomBySlug(input.slug);
  if (!room) throw new HttpError(404, "Room not found");
  const plans = await plansFor([room.ownerId]);
  if (!isProOrAbove(plans.get(room.ownerId)) && !room.isSeed) throw new HttpError(409, "This business isn't taking messages here yet");
  const db = await getDb();
  const id = newId("lead");
  await db.insert(schema.leads).values({ id, roomId: room.id, name: input.name, email: input.email, message: input.message, isDemo: false });
  return { id };
}

export type LeadDTO = { id: string; name: string; email: string; message: string; status: "new" | "contacted"; createdAt: string; demo: boolean };

export async function listLeads(room: Room): Promise<LeadDTO[]> {
  const demo = room.isSeed;
  if (demo) await ensureDemoData();
  const db = await getDb();
  const rs = await db
    .select()
    .from(schema.leads)
    .where(and(eq(schema.leads.roomId, room.id), eq(schema.leads.isDemo, demo)))
    .orderBy(desc(schema.leads.createdAt))
    .limit(500);
  return rs.map((l) => ({ id: l.id, name: l.name, email: l.email, message: l.message, status: l.status, createdAt: l.createdAt.toISOString(), demo: l.isDemo }));
}

export async function setLeadStatus(user: User, id: string, status: "new" | "contacted"): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .select({ lead: schema.leads, ownerId: schema.rooms.ownerId })
    .from(schema.leads)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.leads.roomId))
    .where(eq(schema.leads.id, id))
    .limit(1);
  if (!row || (row.ownerId !== user.id && user.role !== "admin")) throw new HttpError(404, "Lead not found");
  await db.update(schema.leads).set({ status }).where(eq(schema.leads.id, id));
}

/* ------------------------------- demo data -------------------------------- */

const demoState = globalThis as unknown as { __vtDemo?: { at: number; p?: Promise<void> } };

/**
 * DEMO analytics + leads for the ten seed rooms (is_demo = true), so analytics never looks empty.
 * Regenerated when older than 12 h so the chart always ends "today". Never touches real rows.
 */
export async function ensureDemoData(): Promise<void> {
  const st = (demoState.__vtDemo ??= { at: 0 });
  if (Date.now() - st.at < 10 * 60_000) return st.p;
  st.at = Date.now();
  st.p = (async () => {
    const [fresh] = await rows(sql`SELECT max(created_at) > now() - interval '12 hours' AS ok FROM analytics_events WHERE is_demo`);
    if (fresh?.ok === true) return;
    const db = await getDb();
    await db.execute(sql`DELETE FROM analytics_events WHERE is_demo`);
    await db.execute(sql`DELETE FROM leads WHERE is_demo`);
    await db.execute(sql`
      INSERT INTO analytics_events (room_id, kind, client_hash, ref, is_demo, created_at)
      SELECT r.id,
        CASE WHEN q.x < 0.42 THEN 'map_view' WHEN q.x < 0.72 THEN 'enter' WHEN q.x < 0.88 THEN 'profile_open'
             WHEN q.x < 0.95 THEN 'cta_click' WHEN q.x < 0.98 THEN 'website_click' ELSE 'share' END,
        'demo_' || r.id || '_' || d.d || '_' || floor(q.c * greatest(2, (18 + abs(hashtext(r.id)) % 70) / 2.6))::int,
        CASE WHEN q.y < 0.10 THEN 'share' WHEN q.y < 0.16 THEN 'qr' WHEN q.y < 0.20 THEN 'embed' WHEN q.y < 0.25 THEN 'linkedin' WHEN q.y < 0.28 THEN 'x.com' END,
        true,
        date_trunc('day', now()) - make_interval(days => d.d) + q.t * (CASE WHEN d.d = 0 THEN now() - date_trunc('day', now()) ELSE interval '1 day' END)
      FROM rooms r
      CROSS JOIN generate_series(0, 29) AS d(d)
      CROSS JOIN LATERAL generate_series(1, greatest(4, ((18 + abs(hashtext(r.id)) % 70) * (1.35 - d.d / 45.0)
            * (CASE WHEN extract(dow FROM now() - make_interval(days => d.d)) IN (0, 6) THEN 0.72 ELSE 1 END)
            * (0.75 + ((abs(hashtext(r.id || d.d::text)) % 50) / 100.0)))::int)) AS n(n)
      CROSS JOIN LATERAL (SELECT random() + n.n * 0 AS x, random() + n.n * 0 AS y, random() + n.n * 0 AS c, random() + n.n * 0 AS t) AS q
      WHERE r.is_seed`);
    const names = ["Ava Martin", "Noah Peeters", "Lena Novak", "Sam Okafor", "Mia Rossi", "Jonas Berg", "Priya Shah", "Leo Dubois", "Emma Janssens", "Kai Tanaka"];
    const msgs = [
      "Loved your room on the map — do you offer a team plan?",
      "Could we book a quick call next week about a partnership?",
      "Is the launch event open to the public?",
      "Saw you on the Vibe Tribe tour. Do you ship to the Netherlands?",
      "We'd like to feature you in our newsletter. Interested?",
      "What does onboarding look like for a 10-person company?",
    ];
    const seedRooms = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.isSeed, true));
    const leadRows = seedRooms.flatMap((r, ri) =>
      Array.from({ length: 4 + (ri % 4) }, (_, i) => {
        const name = names[(ri * 3 + i) % names.length];
        return {
          id: newId("lead"),
          roomId: r.id,
          name,
          email: `${name.split(" ")[0].toLowerCase()}@example.com`,
          message: msgs[(ri + i) % msgs.length],
          status: (i > 1 ? "contacted" : "new") as "new" | "contacted",
          isDemo: true,
          createdAt: new Date(Date.now() - (i * 2.3 + (ri % 3)) * 864e5 - (ri * 37 + i * 11) * 60_000),
        };
      }),
    );
    if (leadRows.length) await db.insert(schema.leads).values(leadRows);
  })().catch((e) => {
    st.at = 0;
    console.error("[business] demo data", e);
  });
  return st.p;
}

/** Room picker options: what the viewer may open, or the DEMO seed rooms when they have nothing yet. */
export async function roomOptions(user: User): Promise<{ slug: string; name: string; demo: boolean; mine: boolean }[]> {
  const own = await viewableRooms(user);
  if (own.length) return own.map((r) => ({ slug: r.slug, name: r.name, demo: r.isSeed, mine: r.mine }));
  const db = await getDb();
  const seeds = await db
    .select({ slug: schema.rooms.slug, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(schema.rooms.isSeed, true))
    .orderBy(schema.rooms.slug);
  return seeds.map((s) => ({ slug: s.slug, name: s.profile?.name ?? s.slug, demo: true, mine: false }));
}
