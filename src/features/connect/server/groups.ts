import "server-only";
import { and, desc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { LIMITS, type GroupDetail, type GroupSummary, type Message } from "../shared";
import { areFriends, assertRate, blockedBetween, cleanText, pingMany, ping, preview, pub, roomsBy, userByUsername, usersById } from "./core";
import { onlineSet } from "./presence";

type Group = typeof C.groups.$inferSelect;
type Member = typeof C.groupMembers.$inferSelect;

async function membership(me: User, id: unknown): Promise<{ group: Group; member: Member }> {
  if (typeof id !== "string" || !/^grp_[a-z0-9]{8,32}$/.test(id)) throw new HttpError(404, "Group not found");
  const db = await getDb();
  const [row] = await db
    .select({ group: C.groups, member: C.groupMembers })
    .from(C.groups)
    .innerJoin(C.groupMembers, and(eq(C.groupMembers.groupId, C.groups.id), eq(C.groupMembers.userId, me.id)))
    .where(eq(C.groups.id, id))
    .limit(1);
  // Private: non-members get a 404, never a hint that the group exists.
  if (!row) throw new HttpError(404, "Group not found");
  return row;
}

async function active(me: User, id: unknown) {
  const m = await membership(me, id);
  if (m.member.status !== "active") throw new HttpError(403, "Accept the invite to join this group first.");
  return m;
}

async function activeMemberIds(groupId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ u: C.groupMembers.userId })
    .from(C.groupMembers)
    .where(and(eq(C.groupMembers.groupId, groupId), eq(C.groupMembers.status, "active")));
  return rows.map((r) => r.u);
}

async function cleanPins(slugs: unknown): Promise<string[]> {
  if (slugs === undefined || slugs === null) return [];
  if (!Array.isArray(slugs)) throw new HttpError(400, "pinned must be a list of room slugs");
  const want = [...new Set(slugs.filter((s): s is string => typeof s === "string" && /^[a-z0-9-]{1,80}$/.test(s)))].slice(0, LIMITS.groupPinsMax);
  if (!want.length) return [];
  const live = (await roomsBy({ slugs: want })).filter((r) => r.live).map((r) => r.slug);
  return want.filter((s) => live.includes(s));
}

export async function createGroup(me: User, input: { name: unknown; about?: unknown; invite?: unknown; pinned?: unknown }): Promise<{ id: string; invited: string[]; skipped: string[] }> {
  const name = cleanText(input.name, LIMITS.groupNameMax, "Group name");
  const about = cleanText(input.about ?? "", LIMITS.groupAboutMax, "Description", { required: false });
  const db = await getDb();
  await assertRate(C.groups, C.groups.ownerId, C.groups.createdAt, me.id, LIMITS.groupsPerHour, 3600_000, "new groups");
  const mine = await db
    .select({ g: C.groupMembers.groupId })
    .from(C.groupMembers)
    .where(and(eq(C.groupMembers.userId, me.id), eq(C.groupMembers.status, "active")));
  if (mine.length >= LIMITS.groupsPerUserMax) throw new HttpError(409, `You can be in up to ${LIMITS.groupsPerUserMax} groups.`);
  const id = newId("grp");
  const pinned = await cleanPins(input.pinned);
  await db.insert(C.groups).values({ id, name, about, ownerId: me.id, pinned });
  await db.insert(C.groupMembers).values({ groupId: id, userId: me.id, role: "owner", status: "active", joinedAt: new Date(), lastReadAt: new Date() });
  const invited: string[] = [];
  const skipped: string[] = [];
  if (Array.isArray(input.invite))
    for (const u of input.invite.slice(0, 20)) {
      try {
        invited.push((await inviteToGroup(me, id, u)).username);
      } catch {
        skipped.push(String(u).slice(0, 40));
      }
    }
  return { id, invited, skipped };
}

/** Members invite their FRIENDS (no cold invites). */
export async function inviteToGroup(me: User, groupId: unknown, username: unknown): Promise<{ username: string; displayName: string }> {
  const { group } = await active(me, groupId);
  const other = await userByUsername(username);
  if (other.id === me.id) throw new HttpError(400, "You're already in this group.");
  if (!(await areFriends(me.id, other.id))) throw new HttpError(403, `You can only invite your connections. Connect with @${other.username} first.`);
  const bl = await blockedBetween(me.id, other.id);
  if (bl.byA || bl.byB) throw new HttpError(403, "You can't invite this member.");
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(C.groupMembers)
    .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, other.id)))
    .limit(1);
  if (existing) return pub(other);
  const all = await db.select({ u: C.groupMembers.userId }).from(C.groupMembers).where(eq(C.groupMembers.groupId, group.id));
  if (all.length >= LIMITS.groupMembersMax) throw new HttpError(409, `Groups can have up to ${LIMITS.groupMembersMax} members.`);
  await assertRate(C.groupMembers, C.groupMembers.invitedBy, C.groupMembers.createdAt, me.id, LIMITS.groupInvitesPerHour, 3600_000, "group invites");
  await db.insert(C.groupMembers).values({ groupId: group.id, userId: other.id, role: "member", status: "invited", invitedBy: me.id });
  await ping(other.id, "group", { g: group.id });
  return pub(other);
}

export async function respondGroup(me: User, groupId: unknown, accept: boolean): Promise<void> {
  const { group, member } = await membership(me, groupId);
  const db = await getDb();
  const where = and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, me.id));
  if (member.status === "active") return;
  if (accept) await db.update(C.groupMembers).set({ status: "active", joinedAt: new Date(), lastReadAt: new Date() }).where(where);
  else await db.delete(C.groupMembers).where(where);
  await pingMany((await activeMemberIds(group.id)).filter((u) => u !== me.id), "group", { g: group.id });
}

/** Leave (owner leaving hands the group to the longest-standing member, or deletes it when empty). */
export async function leaveGroup(me: User, groupId: unknown): Promise<void> {
  const { group } = await membership(me, groupId);
  const db = await getDb();
  await db.delete(C.groupMembers).where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, me.id)));
  const rest = await db
    .select()
    .from(C.groupMembers)
    .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.status, "active")))
    .orderBy(C.groupMembers.joinedAt);
  if (!rest.length) {
    await db.delete(C.groups).where(eq(C.groups.id, group.id));
    return;
  }
  if (group.ownerId === me.id) {
    await db.update(C.groups).set({ ownerId: rest[0].userId }).where(eq(C.groups.id, group.id));
    await db
      .update(C.groupMembers)
      .set({ role: "owner" })
      .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, rest[0].userId)));
  }
  await pingMany(rest.map((r) => r.userId), "group", { g: group.id });
}

/** Owner only: rename / describe / pin rooms. */
export async function updateGroup(me: User, groupId: unknown, input: { name?: unknown; about?: unknown; pinned?: unknown }): Promise<void> {
  const { group } = await active(me, groupId);
  if (group.ownerId !== me.id) throw new HttpError(403, "Only the group owner can change it.");
  const patch: Partial<Group> = {};
  if (input.name !== undefined) patch.name = cleanText(input.name, LIMITS.groupNameMax, "Group name");
  if (input.about !== undefined) patch.about = cleanText(input.about, LIMITS.groupAboutMax, "Description", { required: false });
  if (input.pinned !== undefined) patch.pinned = await cleanPins(input.pinned);
  if (!Object.keys(patch).length) return;
  const db = await getDb();
  await db.update(C.groups).set(patch).where(eq(C.groups.id, group.id));
  await pingMany((await activeMemberIds(group.id)).filter((u) => u !== me.id), "group", { g: group.id });
}

/** Any active member can pin / unpin one room (a shared shortlist: "our launch squad"). */
export async function togglePin(me: User, groupId: unknown, slug: unknown, on: boolean): Promise<string[]> {
  const { group } = await active(me, groupId);
  const pins = new Set(group.pinned);
  if (on) {
    if (pins.size >= LIMITS.groupPinsMax) throw new HttpError(409, `A group can pin up to ${LIMITS.groupPinsMax} rooms.`);
    for (const s of await cleanPins([slug])) pins.add(s);
  } else if (typeof slug === "string") pins.delete(slug);
  const pinned = [...pins];
  const db = await getDb();
  await db.update(C.groups).set({ pinned }).where(eq(C.groups.id, group.id));
  await pingMany((await activeMemberIds(group.id)).filter((u) => u !== me.id), "group", { g: group.id });
  return pinned;
}

export async function sendGroupMessage(me: User, groupId: unknown, textIn: unknown, via: "web" | "agent" = "web"): Promise<Message> {
  const { group } = await active(me, groupId);
  const text = cleanText(textIn, LIMITS.messageMax, "Message");
  await assertRate(C.groupMessages, C.groupMessages.senderId, C.groupMessages.createdAt, me.id, LIMITS.perMinute, 60_000, "messages");
  await assertRate(C.groupMessages, C.groupMessages.senderId, C.groupMessages.createdAt, me.id, LIMITS.perDay, 864e5, "messages today");
  const db = await getDb();
  const now = new Date();
  const id = newId("gmsg");
  await db.insert(C.groupMessages).values({ id, groupId: group.id, senderId: me.id, body: text, via, createdAt: now });
  await db.update(C.groups).set({ lastMessageAt: now }).where(eq(C.groups.id, group.id));
  await db
    .update(C.groupMembers)
    .set({ lastReadAt: now })
    .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, me.id)));
  await pingMany((await activeMemberIds(group.id)).filter((u) => u !== me.id), "groupmsg", { g: group.id });
  return { id, text, fromMe: true, at: now.toISOString(), via, sender: pub(me) };
}

export async function markGroupRead(me: User, groupId: unknown): Promise<void> {
  const { group } = await active(me, groupId);
  const db = await getDb();
  await db
    .update(C.groupMembers)
    .set({ lastReadAt: new Date() })
    .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.userId, me.id)));
}

async function summarize(me: User, group: Group, member: Member): Promise<GroupSummary> {
  const db = await getDb();
  const [last] = await db
    .select({ m: C.groupMessages, name: schema.users.displayName })
    .from(C.groupMessages)
    .leftJoin(schema.users, eq(schema.users.id, C.groupMessages.senderId))
    .where(eq(C.groupMessages.groupId, group.id))
    .orderBy(desc(C.groupMessages.createdAt))
    .limit(1);
  const unreadConds = [eq(C.groupMessages.groupId, group.id), ne(C.groupMessages.senderId, me.id)];
  if (member.lastReadAt) unreadConds.push(gt(C.groupMessages.createdAt, member.lastReadAt));
  const [u] = await db.select({ n: sql<number>`count(*)` }).from(C.groupMessages).where(and(...unreadConds));
  const [m] = await db
    .select({ n: sql<number>`count(*)` })
    .from(C.groupMembers)
    .where(and(eq(C.groupMembers.groupId, group.id), eq(C.groupMembers.status, "active")));
  const pins = group.pinned.length ? await roomsBy({ slugs: group.pinned }) : [];
  return {
    id: group.id,
    name: group.name,
    about: group.about,
    role: member.role,
    members: Number(m?.n ?? 0),
    pinned: group.pinned.map((s) => pins.find((r) => r.slug === s)).filter((r): r is NonNullable<typeof r> => !!r && r.live).map((r) => ({ slug: r.slug, name: r.name })),
    last: last ? { text: preview(last.m.body), from: last.m.senderId === me.id ? "You" : (last.name ?? "Member"), at: last.m.createdAt.toISOString() } : null,
    unread: member.status === "active" ? Number(u?.n ?? 0) : 0,
  };
}

export async function listGroups(me: User): Promise<{ groups: GroupSummary[]; invites: { id: string; name: string; from: { username: string; displayName: string } | null; at: string }[] }> {
  const db = await getDb();
  const rows = await db
    .select({ group: C.groups, member: C.groupMembers })
    .from(C.groupMembers)
    .innerJoin(C.groups, eq(C.groups.id, C.groupMembers.groupId))
    .where(eq(C.groupMembers.userId, me.id))
    .orderBy(desc(C.groups.lastMessageAt));
  const act = rows.filter((r) => r.member.status === "active");
  const inv = rows.filter((r) => r.member.status === "invited");
  const inviters = await usersById(inv.map((r) => r.member.invitedBy ?? ""));
  return {
    groups: await Promise.all(act.map((r) => summarize(me, r.group, r.member))),
    invites: inv.map((r) => {
      const u = inviters.get(r.member.invitedBy ?? "");
      return { id: r.group.id, name: r.group.name, from: u ? pub(u) : null, at: r.member.createdAt.toISOString() };
    }),
  };
}

export async function getGroup(me: User, groupId: unknown, before?: unknown, limit = 50): Promise<GroupDetail> {
  const { group, member } = await active(me, groupId);
  const db = await getDb();
  const conds = [eq(C.groupMessages.groupId, group.id)];
  if (typeof before === "string" && before) {
    const t = new Date(before);
    if (!Number.isNaN(t.getTime())) conds.push(lt(C.groupMessages.createdAt, t));
  }
  const rows = await db
    .select({ m: C.groupMessages, u: schema.users })
    .from(C.groupMessages)
    .leftJoin(schema.users, eq(schema.users.id, C.groupMessages.senderId))
    .where(and(...conds))
    .orderBy(desc(C.groupMessages.createdAt))
    .limit(limit + 1);
  const members = await db
    .select({ m: C.groupMembers, u: schema.users })
    .from(C.groupMembers)
    .innerJoin(schema.users, eq(schema.users.id, C.groupMembers.userId))
    .where(eq(C.groupMembers.groupId, group.id));
  const online = await onlineSet(members.map((m) => m.u.id));
  const base = await summarize(me, group, member);
  return {
    ...base,
    memberList: members
      .map((m) => ({ ...pub(m.u), role: m.m.role, status: m.m.status, online: online.has(m.u.id) }))
      .sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : 0) || (a.status === b.status ? 0 : a.status === "active" ? -1 : 1)),
    messages: rows
      .slice(0, limit)
      .reverse()
      .map((r) => ({
        id: r.m.id,
        text: r.m.body,
        fromMe: r.m.senderId === me.id,
        at: r.m.createdAt.toISOString(),
        via: r.m.via,
        sender: r.u ? pub(r.u) : { username: "deleted", displayName: "Former member" },
      })),
    hasMore: rows.length > limit,
  };
}

export async function groupUnreadCount(me: User): Promise<{ unread: number; invites: number }> {
  const db = await getDb();
  const rows = await db.select().from(C.groupMembers).where(eq(C.groupMembers.userId, me.id));
  let unread = 0;
  const activeRows = rows.filter((r) => r.status === "active");
  if (activeRows.length) {
    const ids = activeRows.map((r) => r.groupId);
    const msgs = await db
      .select({ g: C.groupMessages.groupId, at: C.groupMessages.createdAt })
      .from(C.groupMessages)
      .where(and(inArray(C.groupMessages.groupId, ids), ne(C.groupMessages.senderId, me.id), gt(C.groupMessages.createdAt, new Date(Date.now() - 30 * 864e5))))
      .orderBy(desc(C.groupMessages.createdAt))
      .limit(500);
    const readAt = new Map(activeRows.map((r) => [r.groupId, r.lastReadAt?.getTime() ?? 0]));
    unread = msgs.filter((m) => m.at.getTime() > (readAt.get(m.g) ?? 0)).length;
  }
  return { unread, invites: rows.filter((r) => r.status === "invited").length };
}
