import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { launches, launchInboxSeen, launchRsvps, launchTickets, roomFollows, roomUpdateReposts, roomUpdates, type Launch, type RoomUpdate } from "@/db/schema-launches";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { broadcast, emitEvent } from "@/lib/events";
import type { Inbox, LaunchDTO, MyLaunches, RoomLaunchInfo, UpdateDTO, UpdateKind, WorldLaunches } from "./types";

/* ------------------------------------------------------------------ rooms */

export type RoomRef = { id: string; slug: string; name: string; ownerId: string; tagline: string; brand: { primary: string; accent?: string } | null; x: number; y: number };

/** Every live (approved + placed) room, keyed by id. Small table; one query. */
export async function liveRooms(): Promise<Map<string, RoomRef>> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.rooms.id, slug: schema.rooms.slug, ownerId: schema.rooms.ownerId, profile: schema.roomVersions.profile, x: schema.rooms.gridX, y: schema.rooms.gridY })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(isNotNull(schema.rooms.gridX));
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        slug: r.slug,
        ownerId: r.ownerId,
        name: r.profile?.name ?? r.slug,
        tagline: r.profile?.tagline ?? "",
        brand: r.profile?.brand ? { primary: r.profile.brand.primary, accent: r.profile.brand.accent } : null,
        x: r.x ?? 0,
        y: r.y ?? 0,
      },
    ]),
  );
}

async function roomBySlug(slug: string): Promise<RoomRef> {
  const rooms = await liveRooms();
  for (const r of rooms.values()) if (r.slug === slug) return r;
  throw new HttpError(404, `No live room "${slug}"`);
}

/**
 * The room a user may manage launches for: their own live room, or (admins only) any live room by slug.
 */
export async function managedRoom(user: User, roomSlug?: string | null): Promise<RoomRef> {
  const rooms = await liveRooms();
  if (roomSlug) {
    const r = [...rooms.values()].find((x) => x.slug === roomSlug);
    if (!r) throw new HttpError(404, `No live room "${roomSlug}"`);
    if (r.ownerId !== user.id && user.role !== "admin") throw new HttpError(403, "You can only manage launches for your own room");
    return r;
  }
  const own = [...rooms.values()].find((x) => x.ownerId === user.id);
  if (!own) {
    throw new HttpError(
      409,
      user.role === "admin"
        ? "You don't own a live room. As an admin, pass room_slug to manage another room's launches."
        : "You need a live room on the map first (build it, submit it, and get it approved).",
    );
  }
  return own;
}

/* ------------------------------------------------------------- serializers */

async function toLaunchDTOs(rows: Launch[], viewer: User | null, rooms?: Map<string, RoomRef>): Promise<LaunchDTO[]> {
  if (!rows.length) return [];
  const db = await getDb();
  rooms ??= await liveRooms();
  const ids = rows.map((r) => r.id);
  const counts = await db
    .select({ id: launchRsvps.launchId, n: sql<number>`count(*)` })
    .from(launchRsvps)
    .where(inArray(launchRsvps.launchId, ids))
    .groupBy(launchRsvps.launchId);
  const count = new Map(counts.map((c) => [c.id, Number(c.n)]));
  const mine = viewer
    ? new Set(
        (await db.select({ id: launchRsvps.launchId }).from(launchRsvps).where(and(inArray(launchRsvps.launchId, ids), eq(launchRsvps.userId, viewer.id)))).map(
          (r) => r.id,
        ),
      )
    : new Set<string>();
  const sold = new Map(
    (
      await db
        .select({ id: launchTickets.launchId, n: sql<number>`count(*)` })
        .from(launchTickets)
        .where(inArray(launchTickets.launchId, ids))
        .groupBy(launchTickets.launchId)
    ).map((c) => [c.id, Number(c.n)]),
  );
  const myTickets = viewer
    ? new Map(
        (await db.select().from(launchTickets).where(and(inArray(launchTickets.launchId, ids), eq(launchTickets.userId, viewer.id)))).map((t) => [
          t.launchId,
          { code: t.code, priceCents: t.priceCents, currency: t.currency, createdAt: t.createdAt.toISOString() },
        ]),
      )
    : new Map<string, { code: string; priceCents: number; currency: string; createdAt: string }>();
  return rows
    .filter((r) => rooms!.has(r.roomId))
    .map((r) => {
      const room = rooms!.get(r.roomId)!;
      const rsvps = count.get(r.id) ?? 0;
      return {
        ticketPriceCents: r.ticketPriceCents ?? null,
        capacity: r.capacity ?? null,
        spotsLeft: r.capacity ? Math.max(0, r.capacity - rsvps) : null,
        ticketsSold: sold.get(r.id) ?? 0,
        viewerTicket: myTickets.get(r.id) ?? null,
        id: r.id,
        roomId: r.roomId,
        roomSlug: room.slug,
        roomName: room.name,
        title: r.title,
        description: r.description,
        startsAt: r.startsAt.toISOString(),
        durationMinutes: r.durationMinutes,
        url: r.url,
        rsvpCount: count.get(r.id) ?? 0,
        viewerRsvp: mine.has(r.id),
        cancelled: !!r.cancelledAt,
      };
    });
}

async function toUpdateDTOs(rows: RoomUpdate[], viewer: User | null, rooms?: Map<string, RoomRef>): Promise<UpdateDTO[]> {
  if (!rows.length) return [];
  const db = await getDb();
  rooms ??= await liveRooms();
  const ids = rows.map((r) => r.id);
  const counts = await db
    .select({ id: roomUpdateReposts.updateId, n: sql<number>`count(*)` })
    .from(roomUpdateReposts)
    .where(inArray(roomUpdateReposts.updateId, ids))
    .groupBy(roomUpdateReposts.updateId);
  const count = new Map(counts.map((c) => [c.id, Number(c.n)]));
  const mine = viewer
    ? new Set(
        (
          await db
            .select({ id: roomUpdateReposts.updateId })
            .from(roomUpdateReposts)
            .where(and(inArray(roomUpdateReposts.updateId, ids), eq(roomUpdateReposts.userId, viewer.id)))
        ).map((r) => r.id),
      )
    : new Set<string>();
  return rows
    .filter((r) => rooms!.has(r.roomId))
    .map((r) => {
      const room = rooms!.get(r.roomId)!;
      return {
        id: r.id,
        roomId: r.roomId,
        roomSlug: room.slug,
        roomName: room.name,
        kind: r.kind,
        title: r.title,
        body: r.body,
        url: r.url,
        launchId: r.launchId,
        createdAt: r.createdAt.toISOString(),
        repostCount: count.get(r.id) ?? 0,
        viewerReposted: mine.has(r.id),
      };
    });
}

/* -------------------------------------------------------------- demo seed */

const g = globalThis as unknown as { __vtLaunchSeed?: Promise<void> };

/** Offset (ms) of `tz` from UTC at `date`. */
function tzOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - (date.getTime() - date.getMilliseconds());
}

/** Next instant (strictly after `from`) when the wall clock in `tz` reads hour:00. */
export function nextLocalTime(hour: number, tz: string, from = new Date()): Date {
  for (let d = 0; d < 3; d++) {
    const day = new Date(from.getTime() + d * 864e5);
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(day).split("-").map(Number);
    const guess = Date.UTC(p[0], p[1] - 1, p[2], hour, 0, 0);
    const t = guess - tzOffsetMs(new Date(guess), tz);
    if (t > from.getTime()) return new Date(t);
  }
  return new Date(from.getTime() + 864e5);
}

/** Lazily seeds the demo launches on an empty launches table (called from our API, not src/db/seed.ts). */
export function ensureDemoLaunches(): Promise<void> {
  g.__vtLaunchSeed ??= seedDemo().catch((e) => {
    g.__vtLaunchSeed = undefined;
    console.error("[launches] demo seed failed", e);
  });
  return g.__vtLaunchSeed;
}

async function seedDemo(): Promise<void> {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(launches);
  if (Number(n) > 0) return;
  const rooms = await liveRooms();
  const bySlug = new Map([...rooms.values()].map((r) => [r.slug, r]));
  const dvc = bySlug.get("dollarvibeclub");
  const breeze = bySlug.get("breezedeploy");
  const now = new Date();

  type Seed = { id: string; room: RoomRef; title: string; description: string; startsAt: Date; url: string; rsvps: number; updates: { kind: UpdateKind; title: string; body: string; agoMin: number }[] };
  const seeds: Seed[] = [];
  if (dvc)
    seeds.push({
      id: "launch_demo_dollarvibeclub",
      room: dvc,
      title: "Vibe Tribe launch night",
      description: "Every business in the district opens its doors at once. Walk the map, meet the owners, and celebrate together at Tribe Center.",
      startsAt: nextLocalTime(20, "Europe/Brussels", now),
      url: "https://dollarvibeclub.com",
      rsvps: 7,
      updates: [
        { kind: "milestone", title: "Ten businesses are open in the district", body: "From Vestige to YipLabs: the first ten businesses have moved in.", agoMin: 180 },
        { kind: "update", title: "Doors open at 20:00 Brussels", body: "Meet the owners, bring your agent, and celebrate with us at Tribe Center.", agoMin: 35 },
      ],
    });
  if (breeze) {
    const t = nextLocalTime(19, "Europe/Brussels", new Date(now.getTime() + 2 * 864e5 - 12 * 36e5));
    seeds.push({
      id: "launch_demo_breezedeploy",
      room: breeze,
      title: "breezedeploy 2.0: one-click deploys for agents",
      description: "Live demo: an agent ships a full-stack app to production in under a minute.",
      startsAt: t,
      url: "https://breezedeploy.com",
      rsvps: 4,
      updates: [{ kind: "update", title: "Agents can now deploy straight from MCP", body: "Point your agent at the MCP server and ship.", agoMin: 90 }],
    });
  }
  const userIds = (await db.select({ id: schema.users.id }).from(schema.users).where(sql`${schema.users.username} like 'owner-%'`)).map((u) => u.id);

  for (const s of seeds) {
    const inserted = await db
      .insert(launches)
      .values({ id: s.id, roomId: s.room.id, title: s.title, description: s.description, startsAt: s.startsAt, url: s.url, createdBy: s.room.ownerId })
      .onConflictDoNothing()
      .returning({ id: launches.id });
    if (!inserted.length) continue; // another instance seeded it
    const rsvpers = userIds.filter((id) => id !== s.room.ownerId).slice(0, s.rsvps);
    if (rsvpers.length) await db.insert(launchRsvps).values(rsvpers.map((userId) => ({ launchId: s.id, userId }))).onConflictDoNothing();
    if (rsvpers.length) await db.insert(roomFollows).values(rsvpers.map((userId) => ({ roomId: s.room.id, userId }))).onConflictDoNothing();
    await db.insert(roomUpdates).values([
      ...s.updates.map((u, i) => ({
        id: `${s.id}_u${i}`,
        roomId: s.room.id,
        authorId: s.room.ownerId,
        kind: u.kind,
        title: u.title,
        body: u.body,
        createdAt: new Date(now.getTime() - u.agoMin * 60_000),
      })),
      {
        id: `${s.id}_launch`,
        roomId: s.room.id,
        authorId: s.room.ownerId,
        launchId: s.id,
        kind: "launch" as const,
        title: `Launch event announced: ${s.title}`,
        body: s.description,
        url: s.url,
        createdAt: new Date(now.getTime() - 60 * 60_000),
      },
    ]).onConflictDoNothing();
  }
  if (seeds.length) console.log(`[launches] seeded ${seeds.length} demo launches`);
}

/* ------------------------------------------------------------------ reads */

/** Upcoming, live and just-ended launches across the world (for the map + upcoming panel). */
export async function worldLaunches(viewer: User | null): Promise<WorldLaunches> {
  await ensureDemoLaunches();
  const db = await getDb();
  const rows = await db
    .select()
    .from(launches)
    .where(and(isNull(launches.cancelledAt), sql`${launches.startsAt} + (${launches.durationMinutes} * interval '1 minute') > now() - interval '30 minutes'`))
    .orderBy(launches.startsAt)
    .limit(100);
  return { now: new Date().toISOString(), launches: await toLaunchDTOs(rows, viewer) };
}

export async function roomLaunchInfo(slug: string, viewer: User | null): Promise<RoomLaunchInfo> {
  await ensureDemoLaunches();
  const db = await getDb();
  const rooms = await liveRooms();
  const room = [...rooms.values()].find((r) => r.slug === slug);
  if (!room) throw new HttpError(404, `No live room "${slug}"`);
  const lrows = await db
    .select()
    .from(launches)
    .where(and(eq(launches.roomId, room.id), isNull(launches.cancelledAt)))
    .orderBy(desc(launches.startsAt))
    .limit(10);
  const urows = await db.select().from(roomUpdates).where(eq(roomUpdates.roomId, room.id)).orderBy(desc(roomUpdates.createdAt)).limit(30);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(roomFollows).where(eq(roomFollows.roomId, room.id));
  const following = viewer
    ? (await db.select({ r: roomFollows.roomId }).from(roomFollows).where(and(eq(roomFollows.roomId, room.id), eq(roomFollows.userId, viewer.id))).limit(1)).length > 0
    : false;
  const ls = await toLaunchDTOs(lrows, viewer, rooms);
  const now = Date.now();
  // Upcoming/live first (soonest first), then past (most recent first).
  const active = ls.filter((l) => Date.parse(l.startsAt) + l.durationMinutes * 60_000 > now).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const past = ls.filter((l) => !active.includes(l));
  return {
    now: new Date().toISOString(),
    room: { id: room.id, slug: room.slug, name: room.name },
    launches: [...active, ...past],
    updates: await toUpdateDTOs(urows, viewer, rooms),
    followerCount: Number(n),
    viewerFollowing: following,
    viewerIsOwner: !!viewer && viewer.id === room.ownerId,
    viewerSignedIn: !!viewer,
    viewerCanRepost: !!viewer && viewer.id !== room.ownerId,
  };
}

export async function myLaunches(user: User): Promise<MyLaunches> {
  await ensureDemoLaunches();
  const rooms = await liveRooms();
  const own = [...rooms.values()].find((r) => r.ownerId === user.id) ?? null;
  const isAdmin = user.role === "admin";
  const db = await getDb();
  const roomIds = own ? [own.id] : [];
  const lrows = roomIds.length
    ? await db.select().from(launches).where(and(inArray(launches.roomId, roomIds), isNull(launches.cancelledAt))).orderBy(desc(launches.startsAt)).limit(20)
    : [];
  const urows = roomIds.length ? await db.select().from(roomUpdates).where(inArray(roomUpdates.roomId, roomIds)).orderBy(desc(roomUpdates.createdAt)).limit(20) : [];
  const [{ n }] = roomIds.length
    ? await db.select({ n: sql<number>`count(*)` }).from(roomFollows).where(inArray(roomFollows.roomId, roomIds))
    : [{ n: 0 }];
  const pick = (r: RoomRef) => ({ id: r.id, slug: r.slug, name: r.name });
  return {
    now: new Date().toISOString(),
    room: own ? pick(own) : null,
    rooms: isAdmin ? [...rooms.values()].map(pick).sort((a, b) => a.name.localeCompare(b.name)) : own ? [pick(own)] : [],
    launches: await toLaunchDTOs(lrows, user, rooms),
    updates: await toUpdateDTOs(urows, user, rooms),
    followerCount: Number(n),
    isAdmin,
  };
}

/** Launches + updates for one managed room (dashboard when an admin picks a room). */
export async function managedRoomData(user: User, slug: string): Promise<MyLaunches> {
  const room = await managedRoom(user, slug);
  const base = await myLaunches(user);
  const db = await getDb();
  const rooms = await liveRooms();
  const lrows = await db.select().from(launches).where(and(eq(launches.roomId, room.id), isNull(launches.cancelledAt))).orderBy(desc(launches.startsAt)).limit(20);
  const urows = await db.select().from(roomUpdates).where(eq(roomUpdates.roomId, room.id)).orderBy(desc(roomUpdates.createdAt)).limit(20);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(roomFollows).where(eq(roomFollows.roomId, room.id));
  return {
    ...base,
    room: { id: room.id, slug: room.slug, name: room.name },
    launches: await toLaunchDTOs(lrows, user, rooms),
    updates: await toUpdateDTOs(urows, user, rooms),
    followerCount: Number(n),
  };
}

/* ----------------------------------------------------------------- writes */

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL");

export const LaunchInput = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(600).default(""),
  startsAt: z.coerce.date(),
  durationMinutes: z.coerce.number().int().min(15).max(720).default(120),
  url: z.union([httpUrl, z.literal(""), z.null()]).optional(),
  /** Ticket price in dollars (simulated payment). 0 / null = free RSVP. */
  ticketPrice: z.union([z.coerce.number().min(0).max(1000), z.null()]).optional(),
  /** Max attendees. null = unlimited. */
  capacity: z.union([z.coerce.number().int().min(1).max(100000), z.null()]).optional(),
});
const priceCents = (p: number | null | undefined) => (p ? Math.round(p * 100) : null);
export type LaunchInputT = z.input<typeof LaunchInput>;

function checkStart(d: Date) {
  if (Number.isNaN(d.getTime())) throw new HttpError(400, "startsAt must be an ISO date-time");
  if (d.getTime() < Date.now() - 2 * 60_000) throw new HttpError(400, "startsAt must be in the future");
  if (d.getTime() > Date.now() + 366 * 864e5) throw new HttpError(400, "startsAt must be within a year");
}

export async function scheduleLaunch(user: User, input: unknown, roomSlug?: string | null): Promise<LaunchDTO> {
  const room = await managedRoom(user, roomSlug);
  const data = LaunchInput.parse(input);
  checkStart(data.startsAt);
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(launches)
    .where(and(eq(launches.roomId, room.id), isNull(launches.cancelledAt), gt(launches.startsAt, new Date())));
  if (Number(n) >= 5) throw new HttpError(409, "This room already has 5 upcoming launches. Cancel one first.");
  const id = newId("launch");
  const [row] = await db
    .insert(launches)
    .values({
      id,
      roomId: room.id,
      title: data.title,
      description: data.description,
      startsAt: data.startsAt,
      durationMinutes: data.durationMinutes,
      url: data.url || null,
      createdBy: user.id,
      ticketPriceCents: priceCents(data.ticketPrice),
      capacity: data.capacity ?? null,
    })
    .returning();
  const updateId = newId("upd");
  await db.insert(roomUpdates).values({
    id: updateId,
    roomId: room.id,
    authorId: user.id,
    launchId: id,
    kind: "launch",
    title: `Launch event announced: ${data.title}`,
    body: data.description,
    url: data.url || null,
  });
  await emitEvent("launch.scheduled", room.id, { launchId: id, slug: room.slug, title: data.title, startsAt: data.startsAt.toISOString(), updateId });
  const [dto] = await toLaunchDTOs([row], user);
  return dto;
}

async function ownedLaunch(user: User, launchId: string): Promise<{ launch: Launch; room: RoomRef }> {
  const db = await getDb();
  const [launch] = await db.select().from(launches).where(eq(launches.id, launchId)).limit(1);
  if (!launch) throw new HttpError(404, "Launch not found");
  const rooms = await liveRooms();
  const room = rooms.get(launch.roomId);
  if (!room) throw new HttpError(404, "Launch room is not live");
  if (room.ownerId !== user.id && user.role !== "admin") throw new HttpError(403, "Not your launch");
  return { launch, room };
}

export async function editLaunch(user: User, launchId: string, input: unknown): Promise<LaunchDTO> {
  const { launch, room } = await ownedLaunch(user, launchId);
  if (launch.cancelledAt) throw new HttpError(409, "This launch was cancelled");
  const data = LaunchInput.partial().parse(input);
  if (data.startsAt) checkStart(data.startsAt);
  const db = await getDb();
  const [row] = await db
    .update(launches)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.startsAt !== undefined && { startsAt: data.startsAt }),
      ...(data.durationMinutes !== undefined && { durationMinutes: data.durationMinutes }),
      ...(data.url !== undefined && { url: data.url || null }),
      ...(data.ticketPrice !== undefined && { ticketPriceCents: priceCents(data.ticketPrice) }),
      ...(data.capacity !== undefined && { capacity: data.capacity ?? null }),
      updatedAt: new Date(),
    })
    .where(eq(launches.id, launchId))
    .returning();
  await emitEvent("launch.updated", room.id, { launchId, slug: room.slug, title: row.title, startsAt: row.startsAt.toISOString() });
  const [dto] = await toLaunchDTOs([row], user);
  return dto;
}

export async function cancelLaunch(user: User, launchId: string): Promise<void> {
  const { launch, room } = await ownedLaunch(user, launchId);
  if (launch.cancelledAt) return;
  const db = await getDb();
  await db.update(launches).set({ cancelledAt: new Date(), updatedAt: new Date() }).where(eq(launches.id, launchId));
  await emitEvent("launch.cancelled", room.id, { launchId, slug: room.slug });
}

export async function setRsvp(user: User, launchId: string, going: boolean): Promise<{ rsvpCount: number; viewerRsvp: boolean }> {
  const db = await getDb();
  const [launch] = await db.select().from(launches).where(eq(launches.id, launchId)).limit(1);
  if (!launch || launch.cancelledAt) throw new HttpError(404, "Launch not found");
  if (going) {
    if (launch.startsAt.getTime() + launch.durationMinutes * 60_000 < Date.now()) throw new HttpError(409, "This launch already ended");
    if (launch.ticketPriceCents) throw new HttpError(402, "This is a ticketed event: get a ticket to attend.");
    await assertCapacity(launch, user.id);
    await db.insert(launchRsvps).values({ launchId, userId: user.id }).onConflictDoNothing();
  } else {
    if (launch.ticketPriceCents) {
      const [t] = await db.select({ id: launchTickets.id }).from(launchTickets).where(and(eq(launchTickets.launchId, launchId), eq(launchTickets.userId, user.id))).limit(1);
      if (t) throw new HttpError(409, "You hold a ticket for this event; tickets are non-refundable in this demo.");
    }
    await db.delete(launchRsvps).where(and(eq(launchRsvps.launchId, launchId), eq(launchRsvps.userId, user.id)));
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(launchRsvps).where(eq(launchRsvps.launchId, launchId));
  await broadcast("launch.rsvp", { launchId, rsvpCount: Number(n) }, launch.roomId);
  return { rsvpCount: Number(n), viewerRsvp: going };
}

export async function setFollow(user: User, slug: string, follow: boolean): Promise<{ followerCount: number; viewerFollowing: boolean }> {
  const room = await roomBySlug(slug);
  const db = await getDb();
  if (follow) await db.insert(roomFollows).values({ roomId: room.id, userId: user.id }).onConflictDoNothing();
  else await db.delete(roomFollows).where(and(eq(roomFollows.roomId, room.id), eq(roomFollows.userId, user.id)));
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(roomFollows).where(eq(roomFollows.roomId, room.id));
  await broadcast("launch.follow", { slug, followerCount: Number(n) }, room.id);
  return { followerCount: Number(n), viewerFollowing: follow };
}

export const UpdateInput = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().max(1000).default(""),
  url: z.union([httpUrl, z.literal(""), z.null()]).optional(),
  kind: z.enum(["update", "launch", "milestone"]).default("update"),
  launchId: z.string().max(64).optional().nullable(),
});

export async function postUpdate(user: User, input: unknown, roomSlug?: string | null): Promise<UpdateDTO> {
  const room = await managedRoom(user, roomSlug);
  const data = UpdateInput.parse(input);
  const db = await getDb();
  // Simple flood guard: max 20 updates per room per hour.
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(roomUpdates)
    .where(and(eq(roomUpdates.roomId, room.id), gt(roomUpdates.createdAt, new Date(Date.now() - 36e5))));
  if (Number(n) >= 20) throw new HttpError(429, "Slow down: at most 20 updates per hour");
  let launchId: string | null = null;
  if (data.launchId) {
    const [l] = await db.select({ id: launches.id, roomId: launches.roomId }).from(launches).where(eq(launches.id, data.launchId)).limit(1);
    if (l && l.roomId === room.id) launchId = l.id;
  }
  const [row] = await db
    .insert(roomUpdates)
    .values({ id: newId("upd"), roomId: room.id, authorId: user.id, launchId, kind: data.kind, title: data.title, body: data.body, url: data.url || null })
    .returning();
  await emitEvent("launch.update_posted", room.id, { updateId: row.id, slug: room.slug, roomName: room.name, title: row.title, kind: row.kind });
  const [dto] = await toUpdateDTOs([row], user);
  return dto;
}

export async function deleteUpdate(user: User, updateId: string): Promise<void> {
  const db = await getDb();
  const [u] = await db.select().from(roomUpdates).where(eq(roomUpdates.id, updateId)).limit(1);
  if (!u) throw new HttpError(404, "Update not found");
  const rooms = await liveRooms();
  const room = rooms.get(u.roomId);
  if (!room || (room.ownerId !== user.id && user.role !== "admin")) throw new HttpError(403, "Not your update");
  await db.delete(roomUpdates).where(eq(roomUpdates.id, updateId));
  await broadcast("launch.update_deleted", { updateId, slug: room.slug }, room.id);
}

export async function setRepost(user: User, updateId: string, on: boolean): Promise<{ repostCount: number; viewerReposted: boolean }> {
  const db = await getDb();
  const [u] = await db.select().from(roomUpdates).where(eq(roomUpdates.id, updateId)).limit(1);
  if (!u) throw new HttpError(404, "Update not found");
  if (on) await db.insert(roomUpdateReposts).values({ updateId, userId: user.id }).onConflictDoNothing();
  else await db.delete(roomUpdateReposts).where(and(eq(roomUpdateReposts.updateId, updateId), eq(roomUpdateReposts.userId, user.id)));
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(roomUpdateReposts).where(eq(roomUpdateReposts.updateId, updateId));
  if (on) {
    // Reposts reach the followers of the reposter's own room: persist so their bells pick it up.
    const own = [...(await liveRooms()).values()].find((r) => r.ownerId === user.id);
    await emitEvent("launch.update_reposted", u.roomId, { updateId, repostCount: Number(n), by: own ? { slug: own.slug, name: own.name } : null });
  } else {
    await broadcast("launch.update_reposted", { updateId, repostCount: Number(n) }, u.roomId);
  }
  return { repostCount: Number(n), viewerReposted: on };
}

/* ------------------------------------------------------------------ inbox */

const DEFAULT_LOOKBACK_MS = 7 * 864e5;

export async function inbox(user: User): Promise<Inbox> {
  await ensureDemoLaunches();
  const db = await getDb();
  const rooms = await liveRooms();
  const [seen] = await db.select().from(launchInboxSeen).where(eq(launchInboxSeen.userId, user.id)).limit(1);
  const lastSeen = seen?.lastSeenAt ?? new Date(Date.now() - DEFAULT_LOOKBACK_MS);
  const followed = (await db.select({ roomId: roomFollows.roomId }).from(roomFollows).where(eq(roomFollows.userId, user.id))).map((r) => r.roomId);
  if (!followed.length) return { now: new Date().toISOString(), lastSeenAt: lastSeen.toISOString(), unread: 0, items: [], following: [] };

  // Direct updates from rooms you follow.
  const direct = await db.select().from(roomUpdates).where(inArray(roomUpdates.roomId, followed)).orderBy(desc(roomUpdates.createdAt)).limit(30);
  // Updates reposted by the owners of rooms you follow.
  const ownerIds = followed.map((id) => rooms.get(id)?.ownerId).filter((x): x is string => !!x);
  const reposted = ownerIds.length
    ? await db
        .select({ update: roomUpdates, by: roomUpdateReposts.userId, at: roomUpdateReposts.createdAt })
        .from(roomUpdateReposts)
        .innerJoin(roomUpdates, eq(roomUpdates.id, roomUpdateReposts.updateId))
        .where(inArray(roomUpdateReposts.userId, ownerIds))
        .orderBy(desc(roomUpdateReposts.createdAt))
        .limit(20)
    : [];
  const ownerRoom = new Map([...rooms.values()].map((r) => [r.ownerId, r]));
  const seenIds = new Set(direct.map((d) => d.id));
  const extra = reposted.filter((r) => !seenIds.has(r.update.id));
  const rows: RoomUpdate[] = [...direct, ...extra.map((r) => ({ ...r.update, createdAt: r.at }))];
  const dtos = await toUpdateDTOs(rows, user, rooms);
  const byId = new Map(extra.map((r) => [r.update.id, ownerRoom.get(r.by)]));
  const items = dtos
    .map((d) => {
      const by = byId.get(d.id);
      return by ? { ...d, repostedBy: { slug: by.slug, name: by.name } } : d;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 30);
  return {
    now: new Date().toISOString(),
    lastSeenAt: lastSeen.toISOString(),
    unread: items.filter((i) => Date.parse(i.createdAt) > lastSeen.getTime()).length,
    items,
    following: followed.map((id) => rooms.get(id)?.slug).filter((x): x is string => !!x),
  };
}

export async function markInboxSeen(user: User): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db.insert(launchInboxSeen).values({ userId: user.id, lastSeenAt: now }).onConflictDoUpdate({ target: launchInboxSeen.userId, set: { lastSeenAt: now } });
}

/* ------------------------------------------------------------------- misc */

export async function launchById(id: string): Promise<LaunchDTO | null> {
  const db = await getDb();
  const [row] = await db.select().from(launches).where(eq(launches.id, id)).limit(1);
  if (!row) return null;
  const [dto] = await toLaunchDTOs([row], null);
  return dto ?? null;
}

export async function previewFireworks(admin: User, slug?: string | null): Promise<{ slug: string | null; durationMs: number }> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  let target: string | null = null;
  if (slug) target = (await roomBySlug(slug)).slug;
  const durationMs = 20_000;
  await broadcast("launch.fireworks_preview", { slug: target, durationMs, by: admin.displayName, at: Date.now() });
  return { slug: target, durationMs };
}

/** Public origin for links (ICS, MCP replies) - honours the proxy headers on breezedeploy. */
export function publicOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
/** Fold lines at 75 octets (RFC 5545). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function launchIcs(l: LaunchDTO, origin: string): string {
  const start = new Date(l.startsAt);
  const end = new Date(start.getTime() + l.durationMinutes * 60_000);
  const roomUrl = `${origin}/p/${l.roomSlug}`;
  const desc = [l.description, l.url ? `Link: ${l.url}` : "", `On the Vibe Tribe map: ${roomUrl}`].filter(Boolean).join("\n\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vibe Tribe//Launch nights//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${l.id}@vibetribe`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(`${l.roomName}: ${l.title}`)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    `URL:${roomUrl}`,
    `LOCATION:${icsEscape(`Vibe Tribe - ${l.roomName}'s room`)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(`${l.title} starts in 15 minutes`)}`,
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/* ---------------------------------------------------------------- tickets */

async function assertCapacity(launch: Launch, userId?: string): Promise<void> {
  if (!launch.capacity) return;
  const db = await getDb();
  if (userId) {
    const [mine] = await db.select({ u: launchRsvps.userId }).from(launchRsvps).where(and(eq(launchRsvps.launchId, launch.id), eq(launchRsvps.userId, userId))).limit(1);
    if (mine) return;
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(launchRsvps).where(eq(launchRsvps.launchId, launch.id));
  if (Number(n) >= launch.capacity) throw new HttpError(409, "Sold out: this event is at capacity.");
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function ticketCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const c = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `VT-${c.slice(0, 5)}-${c.slice(5)}`;
}

export type TicketDTO = { code: string; priceCents: number; currency: string; createdAt: string; simulated: true; launch: LaunchDTO; holder: string };

/** Simulated checkout: no card is charged. Creates a ticket + RSVP, idempotent per user. */
export async function buyTicket(user: User, launchId: string): Promise<TicketDTO> {
  const db = await getDb();
  const [launch] = await db.select().from(launches).where(eq(launches.id, launchId)).limit(1);
  if (!launch || launch.cancelledAt) throw new HttpError(404, "Event not found");
  if (!launch.ticketPriceCents) throw new HttpError(400, "This event is free: RSVP instead.");
  if (launch.startsAt.getTime() + launch.durationMinutes * 60_000 < Date.now()) throw new HttpError(409, "This event already ended");
  let [ticket] = await db.select().from(launchTickets).where(and(eq(launchTickets.launchId, launchId), eq(launchTickets.userId, user.id))).limit(1);
  if (!ticket) {
    await assertCapacity(launch, user.id);
    [ticket] = await db
      .insert(launchTickets)
      .values({ id: newId("tkt"), launchId, userId: user.id, code: ticketCode(), priceCents: launch.ticketPriceCents })
      .returning();
    await db.insert(launchRsvps).values({ launchId, userId: user.id }).onConflictDoNothing();
    const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(launchRsvps).where(eq(launchRsvps.launchId, launchId));
    await broadcast("launch.rsvp", { launchId, rsvpCount: Number(n), ticketSold: true }, launch.roomId);
  }
  const [dto] = await toLaunchDTOs([launch], user);
  return { code: ticket.code, priceCents: ticket.priceCents, currency: ticket.currency, createdAt: ticket.createdAt.toISOString(), simulated: true, launch: dto, holder: user.displayName };
}

/** Public ticket check (what the QR code points at). Shows only the event + holder's display name. */
export async function verifyTicket(code: string): Promise<{ valid: boolean; holder?: string; launch?: LaunchDTO; issuedAt?: string }> {
  const db = await getDb();
  const [row] = await db
    .select({ t: launchTickets, holder: schema.users.displayName })
    .from(launchTickets)
    .innerJoin(schema.users, eq(schema.users.id, launchTickets.userId))
    .where(eq(launchTickets.code, code.toUpperCase()))
    .limit(1);
  if (!row) return { valid: false };
  const [launch] = await db.select().from(launches).where(eq(launches.id, row.t.launchId)).limit(1);
  const [dto] = launch ? await toLaunchDTOs([launch], null) : [];
  return { valid: !!dto && !dto.cancelled, holder: row.holder, launch: dto, issuedAt: row.t.createdAt.toISOString() };
}

export type Attendee = { name: string; username: string; rsvpAt: string; ticketCode: string | null; paidCents: number };

/** Owner/admin: who is coming, plus (simulated) ticket revenue. */
export async function attendees(user: User, launchId: string): Promise<{ attendees: Attendee[]; ticketsSold: number; revenueCents: number }> {
  await ownedLaunch(user, launchId);
  const db = await getDb();
  const rows = await db
    .select({ name: schema.users.displayName, username: schema.users.username, at: launchRsvps.createdAt, userId: launchRsvps.userId })
    .from(launchRsvps)
    .innerJoin(schema.users, eq(schema.users.id, launchRsvps.userId))
    .where(eq(launchRsvps.launchId, launchId))
    .orderBy(desc(launchRsvps.createdAt))
    .limit(500);
  const tickets = new Map((await db.select().from(launchTickets).where(eq(launchTickets.launchId, launchId))).map((t) => [t.userId, t]));
  const list = rows.map((r) => {
    const t = tickets.get(r.userId);
    return { name: r.name, username: r.username, rsvpAt: r.at.toISOString(), ticketCode: t?.code ?? null, paidCents: t?.priceCents ?? 0 };
  });
  const revenueCents = [...tickets.values()].reduce((a, t) => a + t.priceCents, 0);
  return { attendees: list, ticketsSold: tickets.size, revenueCents };
}
