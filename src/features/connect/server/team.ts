import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { LIMITS, TEAM_EVENT_TYPES, teamEventText, type RoomTeam, type TeamActivity, type TeamInvite, type TeamRoom } from "../shared";
import { assertRate, blockedBetween, cleanText, friendState, ownedRoom, ping, pub, roomBySlug, roomsBy, userByUsername, usersById } from "./core";

/**
 * Room collaborators. A teammate is listed on the room's public profile ("Team") and receives the
 * room's notifications (inbox feed + live toasts). Ownership and draft permissions stay in the shared core.
 */
export async function inviteTeammate(me: User, username: unknown, roleIn?: unknown): Promise<{ roomSlug: string; roomName: string; status: "pending" | "accepted"; user: { username: string; displayName: string } }> {
  const room = await ownedRoom(me.id);
  if (!room) throw new HttpError(403, "Only room owners can invite teammates — open a room first.");
  const other = await userByUsername(username);
  if (other.id === me.id) throw new HttpError(400, "You already own this room.");
  const role = cleanText(roleIn ?? "Teammate", LIMITS.roleMax, "Role", { required: false }) || "Teammate";
  const bl = await blockedBetween(me.id, other.id);
  if (bl.byA || bl.byB) throw new HttpError(403, "You can't invite this member.");
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(C.roomTeam)
    .where(and(eq(C.roomTeam.roomId, room.id), eq(C.roomTeam.userId, other.id)))
    .limit(1);
  if (existing) {
    if (existing.role !== role) await db.update(C.roomTeam).set({ role }).where(and(eq(C.roomTeam.roomId, room.id), eq(C.roomTeam.userId, other.id)));
    return { roomSlug: room.slug, roomName: room.name, status: existing.status, user: pub(other) };
  }
  const team = await db.select({ u: C.roomTeam.userId }).from(C.roomTeam).where(eq(C.roomTeam.roomId, room.id));
  if (team.length >= LIMITS.teamMax) throw new HttpError(400, `A team can have up to ${LIMITS.teamMax} members.`);
  await assertRate(C.roomTeam, C.roomTeam.invitedBy, C.roomTeam.createdAt, me.id, LIMITS.teamInvitesPerHour, 3600_000, "team invites");
  await db.insert(C.roomTeam).values({ roomId: room.id, userId: other.id, invitedBy: me.id, role, status: "pending" });
  await ping(other.id, "team");
  return { roomSlug: room.slug, roomName: room.name, status: "pending", user: pub(other) };
}

export async function respondTeam(me: User, roomSlug: unknown, accept: boolean): Promise<void> {
  const room = await roomBySlug(roomSlug);
  const db = await getDb();
  const where = and(eq(C.roomTeam.roomId, room.id), eq(C.roomTeam.userId, me.id));
  const [row] = await db.select().from(C.roomTeam).where(where).limit(1);
  if (!row) throw new HttpError(404, "No team invite for this room.");
  if (accept) {
    if (row.status !== "accepted") await db.update(C.roomTeam).set({ status: "accepted", respondedAt: new Date() }).where(where);
  } else await db.delete(C.roomTeam).where(where);
  await ping(room.ownerId, "team");
}

/** Owner removes a teammate (or withdraws an invite). */
export async function removeTeammate(me: User, username: unknown): Promise<void> {
  const room = await ownedRoom(me.id);
  if (!room) throw new HttpError(403, "Only room owners can manage the team.");
  const other = await userByUsername(username);
  const db = await getDb();
  await db.delete(C.roomTeam).where(and(eq(C.roomTeam.roomId, room.id), eq(C.roomTeam.userId, other.id)));
  await ping(other.id, "team");
}

export async function roomTeam(slug: unknown, viewer: User | null): Promise<RoomTeam> {
  const room = await roomBySlug(slug);
  if (!room.live && viewer?.id !== room.ownerId) throw new HttpError(404, "Room not found");
  const db = await getDb();
  const rows = await db
    .select({ t: C.roomTeam, u: schema.users })
    .from(C.roomTeam)
    .innerJoin(schema.users, eq(schema.users.id, C.roomTeam.userId))
    .where(eq(C.roomTeam.roomId, room.id))
    .orderBy(asc(C.roomTeam.createdAt));
  const owner = (await usersById([room.ownerId])).get(room.ownerId);
  const accepted = rows.filter((r) => r.t.status === "accepted");
  const isOwner = viewer?.id === room.ownerId;
  return {
    // Seed rooms are owned by placeholder accounts: show the profile's owner name, never a fake handle.
    owner: { username: owner?.username ?? "", displayName: room.ownerName || owner?.displayName || "Owner", isSeed: room.isSeed },
    team: accepted.map((r) => ({ ...pub(r.u), role: r.t.role, since: (r.t.respondedAt ?? r.t.createdAt).toISOString() })),
    viewer: viewer
      ? {
          isOwner,
          isTeammate: accepted.some((r) => r.u.id === viewer.id),
          friend: await friendState(viewer.id, room.ownerId),
          pending: isOwner ? rows.filter((r) => r.t.status === "pending").map((r) => ({ ...pub(r.u), role: r.t.role, at: r.t.createdAt.toISOString() })) : undefined,
        }
      : null,
  };
}

export async function teamInvites(me: User): Promise<TeamInvite[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(C.roomTeam)
    .where(and(eq(C.roomTeam.userId, me.id), eq(C.roomTeam.status, "pending")))
    .orderBy(desc(C.roomTeam.createdAt));
  if (!rows.length) return [];
  const rooms = new Map((await roomsBy({ ids: rows.map((r) => r.roomId) })).map((r) => [r.id, r]));
  const users = await usersById(rows.map((r) => r.invitedBy));
  return rows
    .filter((r) => rooms.has(r.roomId) && users.has(r.invitedBy))
    .map((r) => ({ roomSlug: rooms.get(r.roomId)!.slug, roomName: rooms.get(r.roomId)!.name, role: r.role, from: pub(users.get(r.invitedBy)!), at: r.createdAt.toISOString() }));
}

/** Rooms I own + rooms I'm an accepted teammate of. */
export async function myTeams(me: User): Promise<TeamRoom[]> {
  const db = await getDb();
  const out: TeamRoom[] = [];
  const own = await ownedRoom(me.id);
  if (own) out.push({ roomId: own.id, roomSlug: own.slug, roomName: own.name, role: "Owner", isOwner: true, live: own.live });
  const rows = await db
    .select()
    .from(C.roomTeam)
    .where(and(eq(C.roomTeam.userId, me.id), eq(C.roomTeam.status, "accepted")));
  if (rows.length) {
    const rooms = new Map((await roomsBy({ ids: rows.map((r) => r.roomId) })).map((r) => [r.id, r]));
    for (const r of rows) {
      const room = rooms.get(r.roomId);
      if (room) out.push({ roomId: room.id, roomSlug: room.slug, roomName: room.name, role: r.role, isOwner: false, live: room.live });
    }
  }
  return out;
}

export async function teamRoomIds(me: User): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: C.roomTeam.roomId })
    .from(C.roomTeam)
    .where(and(eq(C.roomTeam.userId, me.id), eq(C.roomTeam.status, "accepted")));
  return rows.map((r) => r.id);
}

/** The room's notifications for its teammates: recent persisted world events of rooms I'm on the team of. */
export async function teamActivity(me: User, teams: TeamRoom[], limit = 20): Promise<TeamActivity[]> {
  const rooms = teams.filter((t) => !t.isOwner);
  if (!rooms.length) return [];
  const byId = new Map(rooms.map((t) => [t.roomId, t]));
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.events)
    .where(and(inArray(schema.events.roomId, [...byId.keys()]), inArray(schema.events.type, TEAM_EVENT_TYPES)))
    .orderBy(desc(schema.events.id))
    .limit(limit);
  return rows
    .map((e) => {
      const t = byId.get(e.roomId ?? "");
      const text = teamEventText(e.type, e.payload);
      return t && text ? { id: e.id, roomSlug: t.roomSlug, roomName: t.roomName, text, at: e.createdAt.toISOString() } : null;
    })
    .filter((x): x is TeamActivity => !!x);
}
