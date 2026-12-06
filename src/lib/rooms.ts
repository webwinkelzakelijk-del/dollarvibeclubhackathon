import "server-only";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Room, RoomVersion, User, VersionSource } from "@/db/schema";
import { HttpError } from "./auth";
import { newId, slugify } from "./crypto";
import { emitEvent } from "./events";
import { artHashOf, artUrls, ensureArtHashes, warmThumbs } from "./art";
import { MainframeSchema, ProfileSchema, type Mainframe, type Profile } from "./profile";
import { PLAZA_CELLS } from "./room-template";
import { sanitizeSvg, SvgRejected } from "./svg-sanitize";
import { DEMO_BRAND_SLUGS } from "@/features/demo/brands";

/** C-9: the fictional demo brands (src/features/demo) are seeded lazily and can be hidden (env flag / admin toggle). */
async function demoState(): Promise<{ hidden: boolean }> {
  const m = await import("@/features/demo/brands-seed");
  await m.ensureDemoBrands();
  return { hidden: await m.demoBrandsHidden() };
}
const isFictionalDemo = (r: { slug: string; isSeed: boolean }) => r.isSeed && DEMO_BRAND_SLUGS.has(r.slug);

/**
 * CORE ROOM LIFECYCLE — every route (MCP, REST API, PNG upload, web) goes through here.
 *
 *   createDraft()  -> version.status = "draft"      (private; only owner + admins can see it)
 *   submitDraft()  -> "submitted"                    (appears in the admin approval queue)
 *   approveVersion() -> "approved"; previous approved -> "superseded"; room placed if new
 *   requestChanges() -> "changes_requested" + admin note
 *
 * Visitors only ever see rooms.approved_version_id (brief p.9).
 */

export type DraftInput = {
  source: VersionSource;
  profile: unknown;
  mainframe: unknown;
  art: { kind: "svg"; svg: string } | { kind: "png"; png: Buffer };
};

/** Brief p.6: routes unlock after membership ($10, simulated) + a real MCP/API-key connection. */
export function assertCanBuild(user: User): void {
  if (!user.membershipPaidAt) throw new HttpError(402, "Membership required: complete the simulated $10 listing payment in your dashboard first.");
  if (!user.agentConnectedAt) throw new HttpError(403, "Connect an agent first (MCP or API key) — routes unlock after a real agent connection.");
}

export async function getRoomByOwner(userId: string): Promise<Room | null> {
  const db = await getDb();
  const [r] = await db.select().from(schema.rooms).where(eq(schema.rooms.ownerId, userId)).limit(1);
  return r ?? null;
}

async function uniqueSlug(base: string): Promise<string> {
  const db = await getDb();
  const root = slugify(base);
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const [hit] = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.slug, candidate)).limit(1);
    if (!hit) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export async function createDraft(user: User, input: DraftInput): Promise<{ room: Room; version: RoomVersion }> {
  assertCanBuild(user);
  const profile: Profile = ProfileSchema.parse(input.profile);
  const mainframe: Mainframe = MainframeSchema.parse(input.mainframe);
  let artSvg: string | null = null;
  let artPng: Buffer | null = null;
  if (input.art.kind === "svg") {
    try {
      artSvg = sanitizeSvg(input.art.svg);
    } catch (e) {
      if (e instanceof SvgRejected) throw new HttpError(400, `SVG rejected: ${e.message}`);
      throw e;
    }
  } else {
    artPng = input.art.png; // validated by the PNG route (Lane B) before reaching here
  }

  const db = await getDb();
  let room = await getRoomByOwner(user.id);
  if (!room) {
    [room] = await db
      .insert(schema.rooms)
      .values({ id: newId("room"), slug: await uniqueSlug(profile.name), ownerId: user.id })
      .returning();
  }
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${schema.roomVersions.version}), 0)` })
    .from(schema.roomVersions)
    .where(eq(schema.roomVersions.roomId, room.id));

  const [version] = await db
    .insert(schema.roomVersions)
    .values({
      id: newId("ver"),
      roomId: room.id,
      version: Number(max) + 1,
      status: "draft",
      source: input.source,
      artKind: input.art.kind,
      artSvg,
      artPng,
      artHash: artHashOf({ artKind: input.art.kind, artSvg, artPng }),
      mainframe,
      profile,
    })
    .returning();
  await emitEvent("room.draft_created", room.id, { versionId: version.id, source: input.source });
  return { room, version };
}

export async function getVersionForViewer(versionId: string, viewer: User | null): Promise<{ room: Room; version: RoomVersion } | null> {
  const db = await getDb();
  const [row] = await db
    .select({ room: schema.rooms, version: schema.roomVersions })
    .from(schema.roomVersions)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.roomVersions.roomId))
    .where(eq(schema.roomVersions.id, versionId))
    .limit(1);
  if (!row) return null;
  const isPublic = row.room.approvedVersionId === row.version.id;
  const allowed = isPublic || (viewer && (viewer.role === "admin" || viewer.id === row.room.ownerId));
  return allowed ? row : null;
}

export async function listVersionsForOwner(userId: string): Promise<RoomVersion[]> {
  const room = await getRoomByOwner(userId);
  if (!room) return [];
  const db = await getDb();
  return db.select().from(schema.roomVersions).where(eq(schema.roomVersions.roomId, room.id)).orderBy(desc(schema.roomVersions.version));
}

export async function submitDraft(user: User, versionId: string): Promise<RoomVersion> {
  const row = await getVersionForViewer(versionId, user);
  if (!row || row.room.ownerId !== user.id) throw new HttpError(404, "Draft not found");
  if (!["draft", "changes_requested"].includes(row.version.status)) throw new HttpError(409, `Version is ${row.version.status}`);
  const db = await getDb();
  const [v] = await db
    .update(schema.roomVersions)
    .set({ status: "submitted", submittedAt: new Date() })
    .where(eq(schema.roomVersions.id, versionId))
    .returning();
  // SECURITY (lane S): public stream; an unapproved draft's business name stays private.
  await emitEvent("room.submitted", row.room.id, { versionId });
  return v;
}

export async function listReviewQueue(): Promise<{ room: Room; version: RoomVersion }[]> {
  const db = await getDb();
  return db
    .select({ room: schema.rooms, version: schema.roomVersions })
    .from(schema.roomVersions)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.roomVersions.roomId))
    .where(eq(schema.roomVersions.status, "submitted"))
    .orderBy(schema.roomVersions.submittedAt);
}

/* --------------------------------- placement -------------------------------- */

const key = (x: number, y: number) => `${x},${y}`;
const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * Open cells that share an edge with the plaza or with an already-placed room (brief p.4).
 * C-9: while the fictional demo brands are hidden they neither block nor anchor cells (the visible city decides);
 * the demo seeder passes includeHiddenDemo so it always grows from every placed room.
 */
export async function openSlots(opts: { includeHiddenDemo?: boolean } = {}): Promise<[number, number][]> {
  const db = await getDb();
  const hideDemo = !opts.includeHiddenDemo && (await import("@/features/demo/brands-seed").then((m) => m.demoBrandsHidden()));
  const placed = (
    await db
      .select({ x: schema.rooms.gridX, y: schema.rooms.gridY, slug: schema.rooms.slug, isSeed: schema.rooms.isSeed })
      .from(schema.rooms)
      .where(isNotNull(schema.rooms.gridX))
  ).filter((p) => !(hideDemo && isFictionalDemo(p)));
  const occupied = new Set<string>(PLAZA_CELLS.map(([x, y]) => key(x, y)));
  for (const p of placed) occupied.add(key(p.x!, p.y!));
  const anchors: [number, number][] = [...PLAZA_CELLS.map(([x, y]) => [x, y] as [number, number]), ...placed.map((p) => [p.x!, p.y!] as [number, number])];
  const out = new Map<string, [number, number]>();
  for (const [ax, ay] of anchors)
    for (const [dx, dy] of NEIGHBOURS) {
      const c: [number, number] = [ax + dx, ay + dy];
      if (!occupied.has(key(...c))) out.set(key(...c), c);
    }
  return [...out.values()].sort((a, b) => {
    const d = (c: [number, number]) => Math.hypot(c[0] - 0.5, c[1] - 0.5);
    return d(a) - d(b) || a[1] - b[1] || a[0] - b[0];
  });
}

export async function approveVersion(admin: User, versionId: string, slot?: [number, number]): Promise<{ room: Room; version: RoomVersion }> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const db = await getDb();
  const row = await getVersionForViewer(versionId, admin);
  if (!row) throw new HttpError(404, "Version not found");
  if (row.version.status !== "submitted") throw new HttpError(409, `Version is ${row.version.status}`);

  let { room } = row;
  const isNew = room.gridX == null;
  if (isNew) {
    const slots = await openSlots();
    const chosen = slot && slots.some(([x, y]) => x === slot[0] && y === slot[1]) ? slot : slots[0];
    if (!chosen) throw new HttpError(409, "No open slot");
    [room] = await db
      .update(schema.rooms)
      .set({ gridX: chosen[0], gridY: chosen[1], placedAt: new Date() })
      .where(eq(schema.rooms.id, room.id))
      .returning();
  }
  await db
    .update(schema.roomVersions)
    .set({ status: "superseded" })
    .where(and(eq(schema.roomVersions.roomId, room.id), eq(schema.roomVersions.status, "approved")));
  const [version] = await db
    .update(schema.roomVersions)
    .set({ status: "approved", reviewedAt: new Date(), reviewedBy: admin.id, adminNote: null })
    .where(eq(schema.roomVersions.id, versionId))
    .returning();
  [room] = await db.update(schema.rooms).set({ approvedVersionId: version.id }).where(eq(schema.rooms.id, room.id)).returning();
  warmThumbs(version);

  await emitEvent(isNew ? "room.placed" : "room.approved", room.id, {
    versionId,
    slug: room.slug,
    name: version.profile.name,
    x: room.gridX,
    y: room.gridY,
  });
  return { room, version };
}

export async function requestChanges(admin: User, versionId: string, note: string): Promise<RoomVersion> {
  if (admin.role !== "admin") throw new HttpError(403, "Admin only");
  const db = await getDb();
  const [v] = await db
    .update(schema.roomVersions)
    .set({ status: "changes_requested", adminNote: note, reviewedAt: new Date(), reviewedBy: admin.id })
    .where(and(eq(schema.roomVersions.id, versionId), eq(schema.roomVersions.status, "submitted")))
    .returning();
  if (!v) throw new HttpError(404, "Submitted version not found");
  // SECURITY (lane S): /api/events is public, so the curator's private note is not broadcast;
  // the owner reads it from their drafts (adminNote).
  await emitEvent("room.changes_requested", v.roomId, { versionId });
  return v;
}

/* --------------------------------- public world ------------------------------ */

export type LiveRoom = {
  id: string;
  slug: string;
  x: number;
  y: number;
  versionId: string;
  artKind: "svg" | "png";
  /** Full art (animated SVG / PNG). Load only when zoomed in or inside the room. Immutable-cached. */
  artUrl: string;
  /** 256 px PNG thumbnail for the zoomed-out map (fast). Immutable-cached. */
  thumbUrl: string;
  /** 512 px PNG thumbnail for mid zoom / retina. */
  thumbUrl2x: string;
  artHash: string | null;
  mainframe: Mainframe;
  profile: Profile;
  netVotes: number;
  placedAt: string | null;
  isSeed: boolean;
  /** C-9: a FICTIONAL demo business (not one of the brief's ten): label it "DEMO" wherever the room is shown. */
  isDemo?: boolean;
};

export async function listLiveRooms(): Promise<LiveRoom[]> {
  const db = await getDb();
  const demo = await demoState();
  await ensureArtHashes();
  // Never select the art bytes here — the map only needs URLs (perf).
  const v = schema.roomVersions;
  const rows = await db
    .select({
      room: schema.rooms,
      version: { id: v.id, artKind: v.artKind, artHash: v.artHash, mainframe: v.mainframe, profile: v.profile },
    })
    .from(schema.rooms)
    .innerJoin(v, eq(v.id, schema.rooms.approvedVersionId))
    .where(isNotNull(schema.rooms.gridX))
    .then((all) => {
      // hidden: drop the fictional demo rooms; shown: a member room placed on a demo cell while hidden wins the cell
      const taken = new Set(all.filter((r) => !isFictionalDemo(r.room)).map((r) => `${r.room.gridX},${r.room.gridY}`));
      return all.filter((r) => !isFictionalDemo(r.room) || (!demo.hidden && !taken.has(`${r.room.gridX},${r.room.gridY}`)));
    });
  const ids = rows.map((r) => r.room.id);
  const tallies = ids.length
    ? await db
        .select({ roomId: schema.votes.roomId, net: sql<number>`coalesce(sum(${schema.votes.value}), 0)` })
        .from(schema.votes)
        .where(inArray(schema.votes.roomId, ids))
        .groupBy(schema.votes.roomId)
    : [];
  const net = new Map(tallies.map((t) => [t.roomId, Number(t.net)]));
  return rows.map(({ room, version }) => ({
    id: room.id,
    slug: room.slug,
    x: room.gridX!,
    y: room.gridY!,
    versionId: version.id,
    artKind: version.artKind,
    ...artUrls(version.id, version.artHash),
    artHash: version.artHash,
    mainframe: version.mainframe,
    profile: version.profile,
    netVotes: net.get(room.id) ?? 0,
    placedAt: room.placedAt?.toISOString() ?? null,
    isSeed: room.isSeed,
    isDemo: isFictionalDemo(room),
  }));
}

/** One vote per member, changeable (brief p.16). value: 1, -1, or 0 to clear. */
export async function castVote(user: User, roomId: string, value: -1 | 0 | 1): Promise<number> {
  const db = await getDb();
  if (value === 0) {
    await db.delete(schema.votes).where(and(eq(schema.votes.roomId, roomId), eq(schema.votes.userId, user.id)));
  } else {
    await db
      .insert(schema.votes)
      .values({ roomId, userId: user.id, value })
      .onConflictDoUpdate({ target: [schema.votes.roomId, schema.votes.userId], set: { value, updatedAt: new Date() } });
  }
  const [{ net }] = await db
    .select({ net: sql<number>`coalesce(sum(${schema.votes.value}), 0)` })
    .from(schema.votes)
    .where(eq(schema.votes.roomId, roomId));
  await emitEvent("room.voted", roomId, { netVotes: Number(net) });
  return Number(net);
}
