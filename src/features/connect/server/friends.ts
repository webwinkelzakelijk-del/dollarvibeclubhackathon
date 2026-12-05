import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { LIMITS, type FriendState } from "../shared";
import { assertRate, blockedBetween, friendship, pair, ping, stateOf, userByUsername } from "./core";

export type FriendAction = "request" | "accept" | "decline" | "cancel" | "remove";

/** Friend requests: request / accept / decline / cancel (own pending) / remove (unfriend). Returns the new state. */
export async function friendAction(me: User, action: FriendAction, username: unknown): Promise<FriendState> {
  const other = await userByUsername(username);
  if (other.id === me.id) throw new HttpError(400, "That's you.");
  const db = await getDb();
  const [lo, hi] = pair(me.id, other.id);
  const where = and(eq(C.friendships.userLo, lo), eq(C.friendships.userHi, hi));
  const f = await friendship(me.id, other.id);

  switch (action) {
    case "request": {
      const bl = await blockedBetween(me.id, other.id);
      if (bl.byA) throw new HttpError(409, `You blocked @${other.username}. Unblock them first.`);
      if (bl.byB) throw new HttpError(403, "You can't connect with this member.");
      if (f?.status === "accepted") return "friends";
      if (f?.status === "pending") {
        if (f.requesterId === me.id) return "outgoing";
        // they already asked us: requesting back = accepting
        await db.update(C.friendships).set({ status: "accepted", respondedAt: new Date() }).where(where);
        await ping(other.id, "friend");
        return "friends";
      }
      if (f?.status === "declined" && f.requesterId === me.id && f.respondedAt && Date.now() - f.respondedAt.getTime() < 3 * 864e5)
        throw new HttpError(409, "Your last request was declined recently. Give it a few days.");
      await assertRate(C.friendships, C.friendships.requesterId, C.friendships.createdAt, me.id, LIMITS.friendRequestsPerHour, 3600_000, "connection requests");
      if (f) await db.update(C.friendships).set({ requesterId: me.id, status: "pending", createdAt: new Date(), respondedAt: null }).where(where);
      else await db.insert(C.friendships).values({ userLo: lo, userHi: hi, requesterId: me.id, status: "pending" });
      await ping(other.id, "req");
      return "outgoing";
    }
    case "accept": {
      if (!f || f.status !== "pending" || f.requesterId === me.id) throw new HttpError(404, "No pending request from this member.");
      await db.update(C.friendships).set({ status: "accepted", respondedAt: new Date() }).where(where);
      await ping(other.id, "friend");
      return "friends";
    }
    case "decline": {
      if (!f || f.status !== "pending" || f.requesterId === me.id) throw new HttpError(404, "No pending request from this member.");
      // Keep the row so the requester can't re-send immediately; they are not notified.
      await db.update(C.friendships).set({ status: "declined", respondedAt: new Date() }).where(where);
      return "none";
    }
    case "cancel": {
      if (f?.status === "pending" && f.requesterId === me.id) await db.delete(C.friendships).where(where);
      return stateOf(me.id, f?.status === "pending" && f.requesterId === me.id ? null : f);
    }
    case "remove": {
      if (f) await db.delete(C.friendships).where(where);
      if (f?.status === "accepted") await ping(other.id, "friend");
      return "none";
    }
    default:
      throw new HttpError(400, "Unknown action");
  }
}

/** Block / unblock. Blocking also ends any friendship or pending request between the two. */
export async function setBlocked(me: User, username: unknown, blocked: boolean): Promise<void> {
  const other = await userByUsername(username);
  if (other.id === me.id) throw new HttpError(400, "That's you.");
  const db = await getDb();
  if (blocked) {
    await db.insert(C.blocks).values({ blockerId: me.id, blockedId: other.id }).onConflictDoNothing();
    const [lo, hi] = pair(me.id, other.id);
    await db.delete(C.friendships).where(and(eq(C.friendships.userLo, lo), eq(C.friendships.userHi, hi)));
    // drop pending group invites between them
    await db.delete(C.groupMembers).where(and(eq(C.groupMembers.userId, other.id), eq(C.groupMembers.invitedBy, me.id), eq(C.groupMembers.status, "invited")));
    await db.delete(C.groupMembers).where(and(eq(C.groupMembers.userId, me.id), eq(C.groupMembers.invitedBy, other.id), eq(C.groupMembers.status, "invited")));
  } else {
    await db.delete(C.blocks).where(and(eq(C.blocks.blockerId, me.id), eq(C.blocks.blockedId, other.id)));
  }
}
