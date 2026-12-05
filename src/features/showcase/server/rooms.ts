import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { getCurrentUser, getUserFromBearer, HttpError } from "@/lib/auth";

/** Room lookups for Lane L. Reads the core tables; never writes them. */

export type ShowRoom = { id: string; slug: string; ownerId: string; name: string; ownerName: string; isLive: boolean };

async function profileName(roomId: string, approvedVersionId: string | null): Promise<{ name: string; ownerName: string } | null> {
  const db = await getDb();
  const v = schema.roomVersions;
  const [row] = approvedVersionId
    ? await db.select({ profile: v.profile }).from(v).where(eq(v.id, approvedVersionId)).limit(1)
    : await db.select({ profile: v.profile }).from(v).where(eq(v.roomId, roomId)).orderBy(desc(v.createdAt)).limit(1);
  return row?.profile ? { name: row.profile.name, ownerName: row.profile.ownerName } : null;
}

async function toShowRoom(r: typeof schema.rooms.$inferSelect): Promise<ShowRoom> {
  const p = await profileName(r.id, r.approvedVersionId);
  return { id: r.id, slug: r.slug, ownerId: r.ownerId, name: p?.name ?? r.slug, ownerName: p?.ownerName ?? "", isLive: !!r.approvedVersionId && r.gridX != null };
}

/** Public: a live (approved + placed) room by slug. */
export async function liveRoomBySlug(slug: string): Promise<ShowRoom> {
  const db = await getDb();
  const [r] = await db.select().from(schema.rooms).where(eq(schema.rooms.slug, slug)).limit(1);
  if (!r || !r.approvedVersionId || r.gridX == null) throw new HttpError(404, `No live room "${slug}"`);
  return toShowRoom(r);
}

/**
 * The room a user may manage: their own room (live or still a draft — they can prepare their
 * showcase before approval), or, for admins only, any room by slug.
 */
export async function managedRoom(user: User, roomSlug?: string | null): Promise<ShowRoom> {
  const db = await getDb();
  if (roomSlug) {
    const [r] = await db.select().from(schema.rooms).where(eq(schema.rooms.slug, roomSlug)).limit(1);
    if (!r) throw new HttpError(404, `No room "${roomSlug}"`);
    if (r.ownerId !== user.id && user.role !== "admin") throw new HttpError(403, "You can only manage the showcase of your own room");
    return toShowRoom(r);
  }
  const [own] = await db.select().from(schema.rooms).where(eq(schema.rooms.ownerId, user.id)).limit(1);
  if (!own)
    throw new HttpError(
      409,
      user.role === "admin"
        ? "You don't own a room. As an admin, pass room_slug (MCP) or ?room=<slug> to manage another room's showcase."
        : "Build your room first (MCP, API key or PNG upload) — then add your projects here.",
    );
  return toShowRoom(own);
}

export async function canManage(user: User | null, room: ShowRoom): Promise<boolean> {
  return !!user && (user.id === room.ownerId || user.role === "admin");
}

/** Session cookie (browser) or Bearer token (agents, API key / OAuth). */
export async function actor(req: Request): Promise<User | null> {
  if (/^Bearer\s+/i.test(req.headers.get("authorization") ?? "")) return getUserFromBearer(req);
  return getCurrentUser();
}
export async function requireActor(req: Request): Promise<User> {
  const u = await actor(req);
  if (!u) throw new HttpError(401, "Sign in first");
  return u;
}

/** Live rooms for an admin's room switcher. */
export async function liveRoomList(): Promise<{ slug: string; name: string }[]> {
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.rooms.slug, profile: schema.roomVersions.profile, x: schema.rooms.gridX })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId));
  return rows.filter((r) => r.x != null).map((r) => ({ slug: r.slug, name: r.profile?.name ?? r.slug })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The request's public origin (behind the breezedeploy proxy too). */
export function originOf(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}` : new URL(req.url).origin;
}

/** Any room by id (callers check permissions). */
export async function roomById(roomId: string): Promise<ShowRoom> {
  const db = await getDb();
  const [r] = await db.select().from(schema.rooms).where(eq(schema.rooms.id, roomId)).limit(1);
  if (!r) throw new HttpError(404, "Room not found");
  return toShowRoom(r);
}
