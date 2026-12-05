import "server-only";
import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import type { User } from "@/db/schema";
import { sponsorDistricts, sponsorSlots, type SponsorKind } from "@/db/schema-launches";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { broadcast } from "@/lib/events";
import { liveRooms, type RoomRef } from "./server";
import { AD_KINDS, type DistrictDTO, type SponsorsAdmin, type SponsorsPayload, type SponsorSlotDTO } from "./sponsor-types";

/**
 * Sponsorship (revenue stream, payments SIMULATED): plaza billboard slots, sponsored districts
 * and sponsored guided-tour stops. Everything is time-windowed in Postgres; the client rotates
 * billboard slots from the wall clock (no server timers).
 */

function slotDTO(s: typeof sponsorSlots.$inferSelect, room: RoomRef): SponsorSlotDTO {
  return {
    id: s.id,
    kind: s.kind,
    roomSlug: room.slug,
    roomName: room.name,
    tagline: room.tagline,
    brand: room.brand?.primary ?? "#F2C06B",
    accent: room.brand?.accent ?? null,
    headline: s.headline,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    priceCents: s.priceCents,
    isDemo: s.isDemo,
  };
}

function districtDTO(d: typeof sponsorDistricts.$inferSelect, rooms: Map<string, RoomRef>): DistrictDTO {
  const sp = d.sponsorRoomId ? rooms.get(d.sponsorRoomId) : undefined;
  return {
    id: d.id,
    name: d.name,
    sponsor: sp ? { slug: sp.slug, name: sp.name, brand: sp.brand?.primary ?? "#F2C06B" } : null,
    cells: d.cells,
    startsAt: d.startsAt.toISOString(),
    endsAt: d.endsAt?.toISOString() ?? null,
    isDemo: d.isDemo,
  };
}

/* --------------------------------------------------------------- demo seed */

const g = globalThis as unknown as { __vtSponsorSeed?: Promise<void> };

export function ensureDemoSponsors(): Promise<void> {
  g.__vtSponsorSeed ??= seed()
    .then(seedAdDemo)
    .catch((e) => {
      g.__vtSponsorSeed = undefined;
      console.error("[sponsors] demo seed failed", e);
    });
  return g.__vtSponsorSeed;
}

/** The 10 brief brands (src/db/seed-data.ts): the only ones that get DEMO ad content. */
const BRIEF_BRANDS = ["vestige", "breezedeploy", "vital", "colateral", "novafront", "hey-quad", "dollarvibeclub", "tommyyipxyz", "b2g-pomodoro", "yiplabs"];

/**
 * T-6 terrace-mall ad locations: DEMO bookings (isDemo, labelled DEMO on the screens) for the 10 brief
 * brands, inserted once when no ad-kind row exists yet (also on databases seeded before these kinds).
 */
async function seedAdDemo(): Promise<void> {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(sponsorSlots).where(inArray(sponsorSlots.kind, AD_KINDS));
  if (Number(n) > 0) return;
  const rooms = [...(await liveRooms()).values()];
  const brief = BRIEF_BRANDS.map((s) => rooms.find((r) => r.slug === s)).filter((r): r is RoomRef => !!r);
  if (!brief.length) return;
  const now = new Date();
  const until = new Date(now.getTime() + 30 * 864e5);
  const plan: Record<(typeof AD_KINDS)[number], number[]> = {
    fascia_led: brief.map((_, i) => i),
    atrium_banner: [1, 6, 2, 9],
    totem: [3, 4, 5, 7, 0],
    stage_wall: [6, 1, 7, 9],
    column_wrap: [8, 2],
  };
  const rows: (typeof sponsorSlots.$inferInsert)[] = [];
  for (const kind of AD_KINDS)
    for (const i of plan[kind]) {
      const r = brief[i % brief.length];
      rows.push({ id: `spon_demo_${kind}_${r.slug}`, roomId: r.id, kind, startsAt: now, endsAt: until, headline: null, isDemo: true });
    }
  await db.insert(sponsorSlots).values(rows).onConflictDoNothing();
  console.log(`[sponsors] seeded ${rows.length} DEMO ad-location bookings for ${brief.length} brief brands`);
}

async function seed(): Promise<void> {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(sponsorSlots);
  const [{ d }] = await db.select({ d: sql<number>`count(*)` }).from(sponsorDistricts);
  if (Number(n) > 0 || Number(d) > 0) return;
  const rooms = [...(await liveRooms()).values()];
  const by = (slug: string) => rooms.find((r) => r.slug === slug);
  const now = new Date();
  const until = new Date(now.getTime() + 30 * 864e5);
  const slots: (typeof sponsorSlots.$inferInsert)[] = [];
  const breeze = by("breezedeploy");
  const tommy = by("tommyyipxyz");
  const dvc = by("dollarvibeclub");
  if (breeze) slots.push({ id: "spon_demo_breeze_billboard", roomId: breeze.id, kind: "billboard", startsAt: now, endsAt: until, headline: "Ship to production from your agent", isDemo: true });
  if (tommy) slots.push({ id: "spon_demo_tommy_billboard", roomId: tommy.id, kind: "billboard", startsAt: now, endsAt: until, headline: "New video every week on building with AI", isDemo: true });
  if (breeze) slots.push({ id: "spon_demo_breeze_tour", roomId: breeze.id, kind: "tour_stop", startsAt: now, endsAt: until, headline: "Sponsored stop", isDemo: true });
  if (slots.length) await db.insert(sponsorSlots).values(slots).onConflictDoNothing();
  if (breeze) {
    // The west column of the district (and its open lots) becomes "AI Valley".
    const cells: [number, number][] = [];
    for (let y = -1; y <= 1; y++) for (const x of [-2, -1]) cells.push([x, y]);
    await db
      .insert(sponsorDistricts)
      .values({ id: "dist_demo_ai_valley", name: "AI Valley", sponsorRoomId: breeze.id, cells, startsAt: now, endsAt: until, isDemo: true })
      .onConflictDoNothing();
  }
  void dvc;
  console.log(`[sponsors] seeded ${slots.length} demo sponsor slots + demo district`);
}

/* -------------------------------------------------------------------- read */

/** Public: billboard rotation, active districts and sponsored tour stops. */
export async function publicSponsors(): Promise<SponsorsPayload> {
  await ensureDemoSponsors();
  const db = await getDb();
  const rooms = await liveRooms();
  const now = new Date();
  const soon = new Date(now.getTime() + 864e5);
  // Active now, or starting within a day (the client switches at the window boundaries).
  const slotRows = await db
    .select()
    .from(sponsorSlots)
    .where(and(lte(sponsorSlots.startsAt, soon), gt(sponsorSlots.endsAt, now)))
    .orderBy(sponsorSlots.startsAt)
    .limit(160);
  const slots = slotRows.filter((s) => rooms.has(s.roomId)).map((s) => slotDTO(s, rooms.get(s.roomId)!));
  const distRows = await db
    .select()
    .from(sponsorDistricts)
    .where(and(lte(sponsorDistricts.startsAt, soon), or(isNull(sponsorDistricts.endsAt), gt(sponsorDistricts.endsAt, now))))
    .limit(40);
  return {
    now: now.toISOString(),
    billboard: slots.filter((s) => s.kind === "billboard"),
    districts: distRows.map((d) => districtDTO(d, rooms)),
    tourStops: slots.filter((s) => s.kind === "tour_stop" && Date.parse(s.startsAt) <= now.getTime()),
    ads: slots.filter((s) => (AD_KINDS as string[]).includes(s.kind)),
  };
}

/** For Lane H's guided tour: slugs of rooms with an active sponsored tour stop. */
export async function sponsoredTourSlugs(): Promise<string[]> {
  const p = await publicSponsors();
  return [...new Set(p.tourStops.map((s) => s.roomSlug))];
}

export async function adminSponsors(): Promise<SponsorsAdmin> {
  await ensureDemoSponsors();
  const db = await getDb();
  const rooms = await liveRooms();
  const since = new Date(Date.now() - 7 * 864e5);
  const slotRows = await db.select().from(sponsorSlots).where(gt(sponsorSlots.endsAt, since)).orderBy(desc(sponsorSlots.startsAt)).limit(200);
  const distRows = await db.select().from(sponsorDistricts).orderBy(desc(sponsorDistricts.createdAt)).limit(100);
  const slots = slotRows.filter((s) => rooms.has(s.roomId)).map((s) => slotDTO(s, rooms.get(s.roomId)!));
  const now = Date.now();
  return {
    now: new Date().toISOString(),
    slots,
    districts: distRows.map((d) => districtDTO(d, rooms)),
    rooms: [...rooms.values()].map((r) => ({ slug: r.slug, name: r.name, x: r.x, y: r.y, brand: r.brand?.primary ?? "#F2C06B" })).sort((a, b) => a.name.localeCompare(b.name)),
    bookedCents: slots.filter((s) => !s.isDemo).reduce((a, s) => a + s.priceCents, 0),
    activeCount: slots.filter((s) => Date.parse(s.startsAt) <= now && Date.parse(s.endsAt) > now).length,
  };
}

/* ------------------------------------------------------------------- write */

/** Simulated rate card (labelled as simulated in the UI). */
export const RATE_CARD_CENTS_PER_DAY: Record<SponsorKind, number> = { billboard: 4900, district: 9900, tour_stop: 2900, fascia_led: 3900, atrium_banner: 5900, totem: 1900, stage_wall: 7900, column_wrap: 2400 };

const SlotInput = z.object({
  roomSlug: z.string().min(1),
  kind: z.enum(["billboard", "district", "tour_stop", "fascia_led", "atrium_banner", "totem", "stage_wall", "column_wrap"]),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  headline: z.string().trim().max(80).optional().nullable(),
});

export async function createSlot(admin: User, input: unknown): Promise<SponsorSlotDTO> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const d = SlotInput.parse(input);
  if (d.endsAt <= d.startsAt) throw new HttpError(400, "End must be after start");
  if (d.endsAt.getTime() - d.startsAt.getTime() > 366 * 864e5) throw new HttpError(400, "Max one year per booking");
  const rooms = await liveRooms();
  const room = [...rooms.values()].find((r) => r.slug === d.roomSlug);
  if (!room) throw new HttpError(404, `No live room "${d.roomSlug}"`);
  const days = Math.max(1, Math.ceil((d.endsAt.getTime() - d.startsAt.getTime()) / 864e5));
  const db = await getDb();
  const [row] = await db
    .insert(sponsorSlots)
    .values({
      id: newId("spon"),
      roomId: room.id,
      kind: d.kind,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      headline: d.headline || null,
      priceCents: days * RATE_CARD_CENTS_PER_DAY[d.kind],
      createdBy: admin.id,
    })
    .returning();
  await broadcast("launch.sponsors_changed", { kind: d.kind, slug: room.slug });
  return slotDTO(row, room);
}

export async function deleteSlot(admin: User, id: string): Promise<void> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const db = await getDb();
  await db.delete(sponsorSlots).where(eq(sponsorSlots.id, id));
  await broadcast("launch.sponsors_changed", { removed: id });
}

const DistrictInput = z.object({
  name: z.string().trim().min(2).max(40),
  sponsorSlug: z.string().optional().nullable(),
  cells: z
    .array(z.tuple([z.number().int().min(-30).max(30), z.number().int().min(-30).max(30)]))
    .min(1)
    .max(80),
  endsAt: z.coerce.date().optional().nullable(),
});

export async function createDistrict(admin: User, input: unknown): Promise<DistrictDTO> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const d = DistrictInput.parse(input);
  const rooms = await liveRooms();
  const sponsor = d.sponsorSlug ? [...rooms.values()].find((r) => r.slug === d.sponsorSlug) : undefined;
  if (d.sponsorSlug && !sponsor) throw new HttpError(404, `No live room "${d.sponsorSlug}"`);
  const plaza = new Set(["0,0", "1,0", "0,1", "1,1"]);
  const cells = [...new Map(d.cells.filter(([x, y]) => !plaza.has(`${x},${y}`)).map((c) => [`${c[0]},${c[1]}`, c])).values()] as [number, number][];
  if (!cells.length) throw new HttpError(400, "Pick at least one cell outside Tribe Center");
  const db = await getDb();
  const [row] = await db
    .insert(sponsorDistricts)
    .values({ id: newId("dist"), name: d.name, sponsorRoomId: sponsor?.id ?? null, cells, endsAt: d.endsAt ?? null, createdBy: admin.id })
    .returning();
  await broadcast("launch.sponsors_changed", { district: row.id });
  return districtDTO(row, rooms);
}

export async function deleteDistrict(admin: User, id: string): Promise<void> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const db = await getDb();
  await db.delete(sponsorDistricts).where(eq(sponsorDistricts.id, id));
  await broadcast("launch.sponsors_changed", { removedDistrict: id });
}
