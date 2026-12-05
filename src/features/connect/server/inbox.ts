import "server-only";
import { and, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import type { Counts, Inbox, Summary } from "../shared";
import { pingToken, pub, usersById } from "./core";
import { listConversations, unreadDmCount } from "./dm";
import { groupUnreadCount, listGroups } from "./groups";
import { getSettings, onlineSet } from "./presence";
import { myTeams, teamActivity, teamInvites, teamRoomIds } from "./team";

async function pendingIncoming(me: string): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ r: C.friendships.requesterId })
    .from(C.friendships)
    .where(and(eq(C.friendships.status, "pending"), or(eq(C.friendships.userLo, me), eq(C.friendships.userHi, me))));
  return rows.filter((r) => r.r !== me).length;
}

async function teamInviteCount(me: string): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ r: C.roomTeam.roomId })
    .from(C.roomTeam)
    .where(and(eq(C.roomTeam.userId, me), eq(C.roomTeam.status, "pending")));
  return rows.length;
}

export async function counts(me: User): Promise<Counts> {
  const [messages, requests, teamInv, groups] = await Promise.all([unreadDmCount(me.id), pendingIncoming(me.id), teamInviteCount(me.id), groupUnreadCount(me)]);
  const invites = teamInv + groups.invites;
  return { messages, requests, invites, groups: groups.unread, total: messages + requests + invites + groups.unread };
}

/** Lightweight: badge counts + my private ping token. */
export async function summary(me: User | null): Promise<Summary> {
  if (!me) return { signedIn: false };
  const [c, hash, team, s] = await Promise.all([counts(me), pingToken(me.id), teamRoomIds(me), getSettings(me.id)]);
  return { signedIn: true, me: { ...pub(me), hash }, counts: c, teamRoomIds: team, hideOnline: s.hideOnline };
}

export async function inbox(me: User): Promise<Inbox> {
  const db = await getDb();
  const friendRows = await db
    .select()
    .from(C.friendships)
    .where(or(eq(C.friendships.userLo, me.id), eq(C.friendships.userHi, me.id)));
  const otherOf = (r: (typeof friendRows)[number]) => (r.userLo === me.id ? r.userHi : r.userLo);
  const blockRows = await db.select().from(C.blocks).where(eq(C.blocks.blockerId, me.id));
  const users = await usersById([...friendRows.map(otherOf), ...blockRows.map((b) => b.blockedId)]);
  const friendIds = friendRows.filter((r) => r.status === "accepted").map(otherOf);
  const online = await onlineSet(friendIds);
  const teams = await myTeams(me);
  const [conversations, groups, invites, activity, c, hash, settings] = await Promise.all([
    listConversations(me),
    listGroups(me),
    teamInvites(me),
    teamActivity(me, teams),
    counts(me),
    pingToken(me.id),
    getSettings(me.id),
  ]);
  const person = (id: string, at: Date) => {
    const u = users.get(id);
    return u ? { ...pub(u), at: at.toISOString() } : null;
  };
  return {
    me: { ...pub(me), hash },
    settings,
    counts: c,
    conversations,
    requests: {
      incoming: friendRows
        .filter((r) => r.status === "pending" && r.requesterId !== me.id)
        .map((r) => person(otherOf(r), r.createdAt))
        .filter((x) => !!x),
      outgoing: friendRows
        .filter((r) => r.status === "pending" && r.requesterId === me.id)
        .map((r) => person(otherOf(r), r.createdAt))
        .filter((x) => !!x),
    },
    friends: friendIds
      .map((id) => users.get(id))
      .filter((u): u is User => !!u)
      .map((u) => ({ ...pub(u), online: online.has(u.id) }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName)),
    teamInvites: invites,
    teams,
    teamActivity: activity,
    groups: groups.groups,
    groupInvites: groups.invites,
    blocked: blockRows.map((b) => users.get(b.blockedId)).filter((u): u is User => !!u).map(pub),
  };
}
