import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import {
  showcaseAudio,
  showcaseAvailability,
  showcaseMeta,
  showcaseMilestones,
  showcaseProjects,
  showcaseTestimonials,
  type ShowcaseAvailability,
  type ShowcaseMilestone,
  type ShowcaseProject,
  type ShowcaseTestimonial,
} from "@/db/schema-showcase";
import { HttpError } from "@/lib/auth";
import { newId, sha256 } from "@/lib/crypto";
import { broadcast } from "@/lib/events";
import { availabilityLine, LIMITS, type AudioDTO, type AvailabilityDTO, type MapShowcase, type MilestoneDTO, type OwnerShowcase, type ProjectDTO, type RoomShowcase, type TestimonialDTO } from "../types";
import { checkEmbeddable } from "./frame-check";
import { canManage, liveRoomBySlug, liveRoomList, managedRoom, roomById, type ShowRoom } from "./rooms";
import { AvailabilityInput, MilestoneInput, MilestonePatch, ProjectInput, ProjectPatch, ReorderInput, TestimonialInput, TestimonialPatch, TestimonialSubmit } from "./validate";

/* ------------------------------------------------------------- serializers */

/** Never select the cover / audio bytes in list queries. */
const projectCols = {
  id: showcaseProjects.id,
  roomId: showcaseProjects.roomId,
  title: showcaseProjects.title,
  summary: showcaseProjects.summary,
  url: showcaseProjects.url,
  repoUrl: showcaseProjects.repoUrl,
  stack: showcaseProjects.stack,
  position: showcaseProjects.position,
  coverHash: showcaseProjects.coverHash,
  embedStatus: showcaseProjects.embedStatus,
  embedReason: showcaseProjects.embedReason,
  embedCheckedAt: showcaseProjects.embedCheckedAt,
  isDemo: showcaseProjects.isDemo,
};
type ProjectRow = Pick<ShowcaseProject, keyof typeof projectCols>;

const projectDTO = (p: ProjectRow): ProjectDTO => ({
  id: p.id,
  title: p.title,
  summary: p.summary,
  url: p.url,
  repoUrl: p.repoUrl,
  stack: p.stack ?? [],
  position: p.position,
  coverUrl: p.coverHash ? `/api/showcase/cover/${p.id}?v=${p.coverHash}` : null,
  embed: { status: p.embedStatus, reason: p.embedReason },
  isDemo: p.isDemo,
});
const milestoneDTO = (m: ShowcaseMilestone): MilestoneDTO => ({ id: m.id, title: m.title, body: m.body, date: m.happenedOn, url: m.url, shared: !!m.sharedUpdateId, isDemo: m.isDemo });
const testimonialDTO = (t: ShowcaseTestimonial): TestimonialDTO => ({
  id: t.id,
  name: t.name,
  role: t.role,
  company: t.company,
  quote: t.quote,
  rating: t.rating,
  status: t.status,
  source: t.source,
  createdAt: t.createdAt.toISOString(),
  isDemo: t.isDemo,
});
const availabilityDTO = (a: ShowcaseAvailability): AvailabilityDTO => ({
  status: a.status,
  bookedUntil: a.bookedUntil,
  services: a.services ?? [],
  rate: a.rate,
  bookingUrl: a.bookingUrl,
  responseTime: a.responseTime,
  updatedAt: a.updatedAt.toISOString(),
});

async function changed(room: ShowRoom, part: string): Promise<void> {
  // Ephemeral: clients refetch the room's showcase (and the map pills for availability/audio).
  await broadcast("showcase.changed", { slug: room.slug, part }, room.id).catch(() => {});
}

/* ------------------------------------------------------------------- read */

async function audioMeta(roomId: string, slug: string): Promise<AudioDTO | null> {
  const db = await getDb();
  const [a] = await db
    .select({ mime: showcaseAudio.mime, bytes: showcaseAudio.bytes, durationMs: showcaseAudio.durationMs, peaks: showcaseAudio.peaks, hash: showcaseAudio.hash, showOnMap: showcaseAudio.showOnMap })
    .from(showcaseAudio)
    .where(eq(showcaseAudio.roomId, roomId))
    .limit(1);
  return a ? { url: `/api/showcase/audio/${slug}?v=${a.hash}`, durationMs: a.durationMs, peaks: a.peaks ?? [], bytes: a.bytes, mime: a.mime, showOnMap: a.showOnMap } : null;
}

async function bundle(room: ShowRoom, viewer: User | null): Promise<RoomShowcase> {
  await ensureDemoSeed();
  const db = await getDb();
  const [projects, milestones, testimonials, [availability], audio] = await Promise.all([
    db.select(projectCols).from(showcaseProjects).where(eq(showcaseProjects.roomId, room.id)).orderBy(asc(showcaseProjects.position), asc(showcaseProjects.createdAt)),
    db.select().from(showcaseMilestones).where(eq(showcaseMilestones.roomId, room.id)).orderBy(desc(showcaseMilestones.happenedOn), desc(showcaseMilestones.createdAt)),
    db
      .select()
      .from(showcaseTestimonials)
      .where(and(eq(showcaseTestimonials.roomId, room.id), eq(showcaseTestimonials.status, "approved")))
      .orderBy(asc(showcaseTestimonials.position), desc(showcaseTestimonials.decidedAt)),
    db.select().from(showcaseAvailability).where(eq(showcaseAvailability.roomId, room.id)).limit(1),
    audioMeta(room.id, room.slug),
  ]);
  return {
    slug: room.slug,
    roomName: room.name,
    ownerName: room.ownerName,
    projects: projects.map(projectDTO),
    milestones: milestones.map(milestoneDTO),
    testimonials: testimonials.map(testimonialDTO),
    availability: availability ? availabilityDTO(availability) : null,
    audio,
    canManage: await canManage(viewer, room),
  };
}

/** Public profile data for one live room. */
export async function roomShowcase(slug: string, viewer: User | null): Promise<RoomShowcase> {
  return bundle(await liveRoomBySlug(slug), viewer);
}

/** Owner view (+ pending visitor testimonials). */
export async function ownerShowcase(user: User, roomSlug?: string | null): Promise<OwnerShowcase> {
  const room = await managedRoom(user, roomSlug);
  const db = await getDb();
  const [base, pending] = await Promise.all([
    bundle(room, user),
    db
      .select()
      .from(showcaseTestimonials)
      .where(and(eq(showcaseTestimonials.roomId, room.id), eq(showcaseTestimonials.status, "pending")))
      .orderBy(desc(showcaseTestimonials.createdAt))
      .limit(100),
  ]);
  return {
    ...base,
    roomId: room.id,
    isLive: room.isLive,
    pending: pending.map(testimonialDTO),
    isAdmin: user.role === "admin",
    rooms: user.role === "admin" ? await liveRoomList() : undefined,
    canShareMilestones: room.isLive,
  };
}

/** Whole-map data for the tile pills: one small request. */
export async function mapShowcase(): Promise<MapShowcase> {
  await ensureDemoSeed();
  const db = await getDb();
  const live = and(isNotNull(schema.rooms.approvedVersionId), isNotNull(schema.rooms.gridX));
  const [avail, audio] = await Promise.all([
    db
      .select({ slug: schema.rooms.slug, s: showcaseAvailability.status, until: showcaseAvailability.bookedUntil })
      .from(showcaseAvailability)
      .innerJoin(schema.rooms, eq(schema.rooms.id, showcaseAvailability.roomId))
      .where(live),
    db
      .select({ slug: schema.rooms.slug })
      .from(showcaseAudio)
      .innerJoin(schema.rooms, eq(schema.rooms.id, showcaseAudio.roomId))
      .where(and(live, eq(showcaseAudio.showOnMap, true))),
  ]);
  const availability: MapShowcase["availability"] = {};
  for (const a of avail) if (a.s !== "closed") availability[a.slug] = a.s === "booked" ? { s: a.s, until: a.until } : { s: a.s };
  return { availability, audio: audio.map((a) => a.slug) };
}

/** Search-friendly availability (Lane H): slug -> full status. */
export async function availabilityIndex(): Promise<Record<string, AvailabilityDTO & { label: string }>> {
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.rooms.slug, a: showcaseAvailability })
    .from(showcaseAvailability)
    .innerJoin(schema.rooms, eq(schema.rooms.id, showcaseAvailability.roomId))
    .where(and(isNotNull(schema.rooms.approvedVersionId), isNotNull(schema.rooms.gridX)));
  return Object.fromEntries(rows.map((r) => [r.slug, { ...availabilityDTO(r.a), label: availabilityLine(r.a) }]));
}

/* --------------------------------------------------------------- projects */

async function ownedProject(user: User, id: string): Promise<{ room: ShowRoom; project: ProjectRow }> {
  const db = await getDb();
  const [p] = await db.select(projectCols).from(showcaseProjects).where(eq(showcaseProjects.id, id)).limit(1);
  if (!p) throw new HttpError(404, "Project not found");
  const room = await roomById(p.roomId);
  if (!(await canManage(user, room))) throw new HttpError(403, "Not your project");
  return { room, project: p };
}

export async function addProject(user: User, input: unknown, roomSlug?: string | null, origin?: string): Promise<ProjectDTO> {
  const room = await managedRoom(user, roomSlug);
  const data = ProjectInput.parse(input);
  const db = await getDb();
  const [{ n, maxPos }] = await db
    .select({ n: sql<number>`count(*)`, maxPos: sql<number>`coalesce(max(${showcaseProjects.position}), -1)` })
    .from(showcaseProjects)
    .where(eq(showcaseProjects.roomId, room.id));
  if (Number(n) >= LIMITS.projects) throw new HttpError(409, `At most ${LIMITS.projects} projects per room — remove one first`);
  const [row] = await db
    .insert(showcaseProjects)
    .values({ id: newId("prj"), roomId: room.id, title: data.title, summary: data.summary, url: data.url, repoUrl: data.repoUrl, stack: data.stack, position: Number(maxPos) + 1 })
    .returning();
  if (origin) void refreshEmbed(row.id, row.url, origin);
  await changed(room, "projects");
  return projectDTO(row);
}

export async function updateProject(user: User, id: string, input: unknown, origin?: string): Promise<ProjectDTO> {
  const { room, project } = await ownedProject(user, id);
  const data = ProjectPatch.parse(input);
  const db = await getDb();
  const urlChanged = data.url !== undefined && data.url !== project.url;
  const [row] = await db
    .update(showcaseProjects)
    .set({
      ...data,
      ...(urlChanged ? { embedStatus: "unknown" as const, embedReason: null, embedCheckedAt: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(showcaseProjects.id, id))
    .returning();
  if (urlChanged && origin) void refreshEmbed(row.id, row.url, origin);
  await changed(room, "projects");
  return projectDTO(row);
}

export async function deleteProject(user: User, id: string): Promise<void> {
  const { room } = await ownedProject(user, id);
  const db = await getDb();
  await db.delete(showcaseProjects).where(eq(showcaseProjects.id, id));
  await changed(room, "projects");
}

/** ids = the room's project ids in the new order (missing ones keep their relative order at the end). */
export async function reorderProjects(user: User, input: unknown, roomSlug?: string | null): Promise<ProjectDTO[]> {
  const room = await managedRoom(user, roomSlug);
  const { ids } = ReorderInput.parse(input);
  const db = await getDb();
  const rows = await db.select(projectCols).from(showcaseProjects).where(eq(showcaseProjects.roomId, room.id)).orderBy(asc(showcaseProjects.position));
  const known = new Map(rows.map((r) => [r.id, r]));
  const unknown = ids.filter((i) => !known.has(i));
  if (unknown.length) throw new HttpError(400, `Not projects of ${room.name}: ${unknown.join(", ")}`);
  const order = [...new Set(ids), ...rows.map((r) => r.id).filter((i) => !ids.includes(i))];
  for (let i = 0; i < order.length; i++) {
    if (known.get(order[i])!.position !== i) await db.update(showcaseProjects).set({ position: i }).where(eq(showcaseProjects.id, order[i]));
  }
  await changed(room, "projects");
  return order.map((id, i) => projectDTO({ ...known.get(id)!, position: i }));
}

export async function setProjectCover(user: User, id: string, webp: { data: Buffer; hash: string } | null): Promise<ProjectDTO> {
  const { room } = await ownedProject(user, id);
  const db = await getDb();
  const [row] = await db
    .update(showcaseProjects)
    .set(webp ? { coverType: "image/webp", coverData: webp.data.toString("base64"), coverHash: webp.hash, updatedAt: new Date() } : { coverType: null, coverData: null, coverHash: null, updatedAt: new Date() })
    .where(eq(showcaseProjects.id, id))
    .returning();
  await changed(room, "projects");
  return projectDTO(row);
}

export async function projectCover(id: string): Promise<{ type: string; data: Buffer; hash: string } | null> {
  const db = await getDb();
  const [p] = await db
    .select({ type: showcaseProjects.coverType, data: showcaseProjects.coverData, hash: showcaseProjects.coverHash })
    .from(showcaseProjects)
    .where(eq(showcaseProjects.id, id))
    .limit(1);
  if (!p?.data || !p.type || !p.hash) return null;
  return { type: p.type, data: Buffer.from(p.data, "base64"), hash: p.hash };
}

const EMBED_TTL_MS = 12 * 60 * 60 * 1000;
const embedInflight = new Map<string, Promise<{ status: "yes" | "no"; reason: string }>>();

async function refreshEmbed(id: string, url: string, origin: string): Promise<{ status: "yes" | "no"; reason: string }> {
  let p = embedInflight.get(id);
  if (!p) {
    p = (async () => {
      const v = await checkEmbeddable(url, origin);
      const status = v.embeddable ? ("yes" as const) : ("no" as const);
      const db = await getDb();
      await db.update(showcaseProjects).set({ embedStatus: status, embedReason: v.reason.slice(0, 200), embedCheckedAt: new Date() }).where(eq(showcaseProjects.id, id));
      return { status, reason: v.reason };
    })()
      .catch(() => ({ status: "no" as const, reason: "Couldn't check the site." }))
      .finally(() => embedInflight.delete(id));
    embedInflight.set(id, p);
  }
  return p;
}

/** Public: can this project's demo be played inside the room? Cached on the project for 12 h. */
export async function projectEmbed(id: string, origin: string): Promise<{ id: string; url: string; embeddable: boolean; reason: string; checkedAt: string }> {
  const db = await getDb();
  const [p] = await db.select(projectCols).from(showcaseProjects).where(eq(showcaseProjects.id, id)).limit(1);
  if (!p) throw new HttpError(404, "Project not found");
  if (p.embedStatus !== "unknown" && p.embedCheckedAt && Date.now() - p.embedCheckedAt.getTime() < EMBED_TTL_MS) {
    return { id, url: p.url, embeddable: p.embedStatus === "yes", reason: p.embedReason ?? "", checkedAt: p.embedCheckedAt.toISOString() };
  }
  const v = await refreshEmbed(id, p.url, origin);
  return { id, url: p.url, embeddable: v.status === "yes", reason: v.reason, checkedAt: new Date().toISOString() };
}

/* ------------------------------------------------------------- milestones */

async function ownedMilestone(user: User, id: string) {
  const db = await getDb();
  const [m] = await db.select().from(showcaseMilestones).where(eq(showcaseMilestones.id, id)).limit(1);
  if (!m) throw new HttpError(404, "Milestone not found");
  const room = await roomById(m.roomId);
  if (!(await canManage(user, room))) throw new HttpError(403, "Not your milestone");
  return { room, milestone: m };
}

export async function addMilestone(user: User, input: unknown, roomSlug?: string | null, opts: { share?: boolean } = {}): Promise<MilestoneDTO & { shareResult?: string }> {
  const room = await managedRoom(user, roomSlug);
  const data = MilestoneInput.parse(input);
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(showcaseMilestones).where(eq(showcaseMilestones.roomId, room.id));
  if (Number(n) >= LIMITS.milestones) throw new HttpError(409, `At most ${LIMITS.milestones} milestones — remove an old one first`);
  const [row] = await db
    .insert(showcaseMilestones)
    .values({ id: newId("mst"), roomId: room.id, title: data.title, body: data.body, happenedOn: data.date, url: data.url })
    .returning();
  await changed(room, "milestones");
  if (opts.share) {
    const r = await shareMilestone(user, row.id).catch((e: Error) => ({ ok: false as const, message: e.message }));
    return { ...milestoneDTO({ ...row, sharedUpdateId: r.ok ? "shared" : null }), shareResult: r.message };
  }
  return milestoneDTO(row);
}

export async function updateMilestone(user: User, id: string, input: unknown): Promise<MilestoneDTO> {
  const { room } = await ownedMilestone(user, id);
  const data = MilestonePatch.parse(input);
  const db = await getDb();
  const { date, ...rest } = data;
  const [row] = await db
    .update(showcaseMilestones)
    .set({ ...rest, ...(date ? { happenedOn: date } : {}) })
    .where(eq(showcaseMilestones.id, id))
    .returning();
  await changed(room, "milestones");
  return milestoneDTO(row);
}

export async function deleteMilestone(user: User, id: string): Promise<void> {
  const { room } = await ownedMilestone(user, id);
  const db = await getDb();
  await db.delete(showcaseMilestones).where(eq(showcaseMilestones.id, id));
  await changed(room, "milestones");
}

/**
 * Share a milestone to followers through Lane G's room updates (kind "milestone").
 * Without Lane G (or for a room that isn't live yet) the milestone simply stays on the timeline.
 */
export async function shareMilestone(user: User, id: string): Promise<{ ok: boolean; message: string; updateId?: string }> {
  const { room, milestone } = await ownedMilestone(user, id);
  if (milestone.sharedUpdateId) return { ok: true, message: "Already shared with followers.", updateId: milestone.sharedUpdateId };
  if (!room.isLive) return { ok: false, message: "Saved on your timeline. Sharing to followers unlocks once your room is live on the map." };
  let launchesMod: typeof import("@/features/launches/server") | null = null;
  try {
    launchesMod = await import("@/features/launches/server");
  } catch {
    launchesMod = null;
  }
  if (!launchesMod?.postUpdate) return { ok: false, message: "Saved on your timeline (room updates are not available in this build)." };
  const update = await launchesMod.postUpdate(
    user,
    { title: milestone.title.slice(0, 100), body: [`Milestone · ${milestone.happenedOn}`, milestone.body].filter(Boolean).join("\n\n").slice(0, 1000), kind: "milestone", url: milestone.url ?? undefined },
    room.slug,
  );
  const db = await getDb();
  await db.update(showcaseMilestones).set({ sharedUpdateId: update.id }).where(eq(showcaseMilestones.id, id));
  await changed(room, "milestones");
  return { ok: true, message: `Shared with ${room.name}'s followers.`, updateId: update.id };
}

/* ----------------------------------------------------------- testimonials */

async function ownedTestimonial(user: User, id: string) {
  const db = await getDb();
  const [t] = await db.select().from(showcaseTestimonials).where(eq(showcaseTestimonials.id, id)).limit(1);
  if (!t) throw new HttpError(404, "Testimonial not found");
  const room = await roomById(t.roomId);
  if (!(await canManage(user, room))) throw new HttpError(403, "Not your testimonial");
  return { room, testimonial: t };
}

/** Owner-curated quote: published right away. */
export async function addTestimonial(user: User, input: unknown, roomSlug?: string | null): Promise<TestimonialDTO> {
  const room = await managedRoom(user, roomSlug);
  const data = TestimonialInput.parse(input);
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(showcaseTestimonials)
    .where(and(eq(showcaseTestimonials.roomId, room.id), eq(showcaseTestimonials.status, "approved")));
  if (Number(n) >= LIMITS.ownerTestimonials) throw new HttpError(409, `At most ${LIMITS.ownerTestimonials} published testimonials`);
  const now = new Date();
  const [row] = await db
    .insert(showcaseTestimonials)
    .values({ id: newId("tst"), roomId: room.id, ...data, status: "approved", source: "owner", submitterId: user.id, decidedAt: now, position: Number(n) })
    .returning();
  await changed(room, "testimonials");
  return testimonialDTO(row);
}

/**
 * Visitor submission: always PENDING until the owner approves it in the dashboard.
 * Rate limits live in Postgres (scale-to-zero safe): 3/hour and 8/day per visitor fingerprint,
 * 1 pending per signed-in member per room, and at most 50 pending per room.
 */
export async function submitTestimonial(slug: string, input: unknown, ctx: { viewer: User | null; ip: string; ua: string }): Promise<{ ok: true; pending: true }> {
  const room = await liveRoomBySlug(slug);
  const data = TestimonialSubmit.parse(input);
  if (data.website) return { ok: true, pending: true }; // honeypot: pretend success, store nothing
  if (ctx.viewer && ctx.viewer.id === room.ownerId) throw new HttpError(400, "Add your own curated quotes from the dashboard instead.");
  const db = await getDb();
  const hash = sha256(`showcase|${ctx.ip}|${ctx.ua.slice(0, 120)}`).slice(0, 32);
  const hourAgo = new Date(Date.now() - 36e5);
  const dayAgo = new Date(Date.now() - 864e5);
  const [[{ h }], [{ d }], [{ p }]] = await Promise.all([
    db.select({ h: sql<number>`count(*)` }).from(showcaseTestimonials).where(and(eq(showcaseTestimonials.submitterHash, hash), gt(showcaseTestimonials.createdAt, hourAgo))),
    db.select({ d: sql<number>`count(*)` }).from(showcaseTestimonials).where(and(eq(showcaseTestimonials.submitterHash, hash), gt(showcaseTestimonials.createdAt, dayAgo))),
    db.select({ p: sql<number>`count(*)` }).from(showcaseTestimonials).where(and(eq(showcaseTestimonials.roomId, room.id), eq(showcaseTestimonials.status, "pending"))),
  ]);
  if (Number(h) >= 3 || Number(d) >= 8) throw new HttpError(429, "Thanks! You've sent a few already — try again later.");
  if (Number(p) >= 50) throw new HttpError(429, `${room.name} has a lot of testimonials waiting for review. Please try again later.`);
  if (ctx.viewer) {
    const [{ m }] = await db
      .select({ m: sql<number>`count(*)` })
      .from(showcaseTestimonials)
      .where(and(eq(showcaseTestimonials.roomId, room.id), eq(showcaseTestimonials.submitterId, ctx.viewer.id), eq(showcaseTestimonials.status, "pending")));
    if (Number(m) >= 1) throw new HttpError(429, "Your testimonial is already waiting for the owner's review.");
  }
  await db.insert(showcaseTestimonials).values({
    id: newId("tst"),
    roomId: room.id,
    name: data.name,
    role: data.role,
    company: data.company,
    quote: data.quote,
    rating: data.rating,
    status: "pending",
    source: "visitor",
    submitterId: ctx.viewer?.id ?? null,
    submitterHash: hash,
  });
  // Owner-only notification (no public refetch needed: pending quotes never show).
  await broadcast("showcase.testimonial_pending", { slug: room.slug, ownerId: room.ownerId }, room.id).catch(() => {});
  return { ok: true, pending: true };
}

export async function decideTestimonial(user: User, id: string, decision: "approved" | "rejected"): Promise<TestimonialDTO> {
  const { room } = await ownedTestimonial(user, id);
  const db = await getDb();
  const [row] = await db.update(showcaseTestimonials).set({ status: decision, decidedAt: new Date() }).where(eq(showcaseTestimonials.id, id)).returning();
  await changed(room, "testimonials");
  return testimonialDTO(row);
}

export async function updateTestimonial(user: User, id: string, input: unknown): Promise<TestimonialDTO> {
  const { room, testimonial } = await ownedTestimonial(user, id);
  // A visitor's words are theirs: owners can approve/reject/remove, not rewrite them.
  if (testimonial.source === "visitor") throw new HttpError(403, "Visitor testimonials can be approved, hidden or removed, not edited.");
  const data = TestimonialPatch.parse(input);
  const db = await getDb();
  const [row] = await db.update(showcaseTestimonials).set(data).where(eq(showcaseTestimonials.id, id)).returning();
  await changed(room, "testimonials");
  return testimonialDTO(row);
}

export async function deleteTestimonial(user: User, id: string): Promise<void> {
  const { room } = await ownedTestimonial(user, id);
  const db = await getDb();
  await db.delete(showcaseTestimonials).where(eq(showcaseTestimonials.id, id));
  await changed(room, "testimonials");
}

/* ----------------------------------------------------------- availability */

export async function setAvailability(user: User, input: unknown, roomSlug?: string | null): Promise<AvailabilityDTO> {
  const room = await managedRoom(user, roomSlug);
  const data = AvailabilityInput.parse(input);
  if (data.status === "booked" && data.bookedUntil && data.bookedUntil < new Date().toISOString().slice(0, 10)) throw new HttpError(400, "bookedUntil is in the past — use status 'available' instead");
  const db = await getDb();
  const values = { roomId: room.id, ...data, updatedAt: new Date() };
  const [row] = await db.insert(showcaseAvailability).values(values).onConflictDoUpdate({ target: showcaseAvailability.roomId, set: { ...data, updatedAt: values.updatedAt } }).returning();
  await changed(room, "availability");
  return availabilityDTO(row);
}

export async function clearAvailability(user: User, roomSlug?: string | null): Promise<void> {
  const room = await managedRoom(user, roomSlug);
  const db = await getDb();
  await db.delete(showcaseAvailability).where(eq(showcaseAvailability.roomId, room.id));
  await changed(room, "availability");
}

/* ------------------------------------------------------------------ audio */

export async function setAudio(user: User, roomSlug: string | null | undefined, a: { mime: string; data: Buffer; durationMs: number; peaks: number[] }): Promise<AudioDTO> {
  const room = await managedRoom(user, roomSlug);
  const db = await getDb();
  const hash = sha256(a.data.toString("base64")).slice(0, 16);
  const values = { mime: a.mime, data: a.data.toString("base64"), bytes: a.data.length, durationMs: a.durationMs, peaks: a.peaks, hash, updatedAt: new Date() };
  await db
    .insert(showcaseAudio)
    .values({ roomId: room.id, ...values })
    .onConflictDoUpdate({ target: showcaseAudio.roomId, set: values });
  await changed(room, "audio");
  return (await audioMeta(room.id, room.slug))!;
}

export async function setAudioOnMap(user: User, roomSlug: string | null | undefined, show: boolean): Promise<void> {
  const room = await managedRoom(user, roomSlug);
  const db = await getDb();
  await db.update(showcaseAudio).set({ showOnMap: show }).where(eq(showcaseAudio.roomId, room.id));
  await changed(room, "audio");
}

export async function deleteAudio(user: User, roomSlug?: string | null): Promise<void> {
  const room = await managedRoom(user, roomSlug);
  const db = await getDb();
  await db.delete(showcaseAudio).where(eq(showcaseAudio.roomId, room.id));
  await changed(room, "audio");
}

export async function audioBytes(slug: string): Promise<{ mime: string; data: Buffer; hash: string } | null> {
  const room = await liveRoomBySlug(slug);
  const db = await getDb();
  const [a] = await db.select({ mime: showcaseAudio.mime, data: showcaseAudio.data, hash: showcaseAudio.hash }).from(showcaseAudio).where(eq(showcaseAudio.roomId, room.id)).limit(1);
  return a ? { mime: a.mime, data: Buffer.from(a.data, "base64"), hash: a.hash } : null;
}

/* ------------------------------------------------------------- demo seed */

/**
 * Demo content for the ten seed rooms — ONLY facts from the brief (seed-data.ts): each brand's own
 * product as a featured project (its real site + tagline), and the two dated counts the brief gives
 * as milestones. No invented stacks, numbers, customers or quotes; testimonials stay empty.
 * Every row is is_demo = true (labelled "Demo" in the UI). Runs once per database.
 */
const SEED_KEY = "demo-seed-v1";
const g = globalThis as unknown as { __vtShowcaseSeed?: Promise<void> };

export function ensureDemoSeed(): Promise<void> {
  g.__vtShowcaseSeed ??= seed().catch((e) => {
    g.__vtShowcaseSeed = undefined;
    console.error("[showcase] demo seed failed", e);
  });
  return g.__vtShowcaseSeed;
}

async function seed(): Promise<void> {
  const db = await getDb();
  const [done] = await db.select().from(showcaseMeta).where(eq(showcaseMeta.key, SEED_KEY)).limit(1);
  if (done) return;
  const { SEED_BRANDS } = await import("@/db/seed-data");
  const rooms = await db
    .select({ id: schema.rooms.id, slug: schema.rooms.slug })
    .from(schema.rooms)
    .where(and(eq(schema.rooms.isSeed, true), inArray(schema.rooms.slug, SEED_BRANDS.map((b) => b.slug))));
  if (!rooms.length) return; // core seed hasn't run yet; try again on the next request
  const bySlug = new Map(rooms.map((r) => [r.slug, r.id]));
  const projects: (typeof showcaseProjects.$inferInsert)[] = [];
  const milestones: (typeof showcaseMilestones.$inferInsert)[] = [];
  for (const b of SEED_BRANDS) {
    const roomId = bySlug.get(b.slug);
    if (!roomId) continue;
    const p = b.profile;
    let pos = 0;
    const site = p.website ?? p.cta.url;
    const isChannel = /youtube\.com/.test(site);
    if (!isChannel) projects.push({ id: `prj_demo_${b.slug}`, roomId, title: p.name, summary: p.tagline, url: site, stack: [], position: pos++, isDemo: true });
    for (const [i, w] of p.featuredWork.entries()) {
      if (!w.url) continue; // "Watch a build with Nic" has no link in the brief
      projects.push({ id: `prj_demo_${b.slug}_${i}`, roomId, title: w.title, summary: w.description ?? "", url: w.url, stack: [], position: pos++, isDemo: true });
    }
    if (p.metric) {
      milestones.push({
        id: `mst_demo_${b.slug}_metric`,
        roomId,
        title: `${p.metric.value} ${p.metric.label}`,
        body: "",
        happenedOn: p.metric.asOf,
        url: null,
        isDemo: true,
      });
    }
  }
  if (projects.length) await db.insert(showcaseProjects).values(projects).onConflictDoNothing();
  if (milestones.length) await db.insert(showcaseMilestones).values(milestones).onConflictDoNothing();
  await db.insert(showcaseMeta).values({ key: SEED_KEY, value: new Date().toISOString() }).onConflictDoNothing();
  console.log(`[showcase] seeded ${projects.length} demo projects + ${milestones.length} demo milestones`);
}
